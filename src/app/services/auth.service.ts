import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApplicationModule, AuthUser, UserProfilePayload } from '../models/auth.model';
import { AuthApiService } from './auth-api.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApiService);
  private initialization: Promise<AuthUser | null> | null = null;
  private moduleLoading: Promise<void> | null = null;
  private modulesLoaded = false;
  private revision = 0;

  readonly user = signal<AuthUser | null>(null);
  readonly modules = signal<ApplicationModule[]>([]);

  private async ensureModules(user: AuthUser): Promise<void> {
    if (!user.modulePermissionsEnabled || this.modulesLoaded) return;
    if (!this.moduleLoading) {
      this.moduleLoading = firstValueFrom(this.api.listModules()).then(({ modules }) => {
        this.modules.set(modules);
        this.modulesLoaded = true;
      }).finally(() => { this.moduleLoading = null; });
    }
    return this.moduleLoading;
  }

  canAccessModule(id: string): boolean {
    const user = this.user();
    if (!user) return false;
    if (!user.modulePermissionsEnabled) return true;
    const module = this.modules().find((item) => item.id === id && item.active);
    return !!module && user.permissions.includes(module.permission);
  }

  landingRoute(): string {
    if (!this.user()?.modulePermissionsEnabled) return '/tablero';
    return this.modules().find((module) => this.canAccessModule(module.id))?.route ?? '/mi-perfil';
  }

  initialize(): Promise<AuthUser | null> {
    if (!this.initialization) {
      const revision = this.revision;
      this.initialization = firstValueFrom(this.api.currentUser())
        .then(async ({ user }) => {
          await this.ensureModules(user);
          if (revision !== this.revision) return this.user();
          this.user.set(user);
          return user;
        })
        .catch((error: unknown) => {
          if (revision !== this.revision) return this.user();
          if (error instanceof HttpErrorResponse && error.status === 401) {
            this.user.set(null);
            return null;
          }
          this.initialization = null;
          throw error;
        });
    }
    return this.initialization;
  }

  async refreshCurrentUser(): Promise<AuthUser | null> {
    const revision = this.revision;
    try {
      const { user } = await firstValueFrom(this.api.currentUser());
      await this.ensureModules(user);
      if (revision !== this.revision) return this.user();
      this.setUser(user);
      return user;
    } catch (error: unknown) {
      if (revision !== this.revision) return this.user();
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.setUser(null);
        return null;
      }
      throw error;
    }
  }

  async login(email: string, password: string): Promise<AuthUser> {
    const revision = ++this.revision;
    const { user } = await firstValueFrom(this.api.login(email, password));
    await this.ensureModules(user);
    if (revision !== this.revision) throw new Error('La sesión cambió durante el inicio de sesión.');
    this.setUser(user);
    return user;
  }

  async register(payload: UserProfilePayload & { email: string; password: string }, image?: File): Promise<AuthUser> {
    const revision = ++this.revision;
    const { user } = await firstValueFrom(this.api.register(payload, image));
    await this.ensureModules(user);
    if (revision !== this.revision) throw new Error('La sesión cambió durante el registro.');
    this.setUser(user);
    return user;
  }

  async logout(): Promise<void> {
    ++this.revision;
    await firstValueFrom(this.api.logout());
    this.setUser(null);
  }

  setUser(user: AuthUser | null): void {
    ++this.revision;
    this.user.set(user);
    this.initialization = Promise.resolve(user);
  }
}
