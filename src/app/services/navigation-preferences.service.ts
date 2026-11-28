import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NavigationItem } from '../models/auth.model';
import { AuthApiService } from './auth-api.service';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class NavigationPreferencesService {
  private readonly api = inject(AuthApiService);
  private readonly auth = inject(AuthService);
  private owner: string | null = null;
  private generation = 0;
  private revision = 0;
  private readonly catalog = signal<NavigationItem[]>([]);
  private readonly preferences = signal<Record<string, boolean>>({});

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loaded = signal(false);
  readonly error = signal('');

  readonly available = computed(() => {
    const user = this.auth.user();
    if (!user || user.id !== this.owner || !this.loaded()) return [];
    return this.catalog().filter((item) => {
      if (!item.active) return false;
      if (!item.permission) return true;
      if (item.legacyRestricted || user.modulePermissionsEnabled) return user.permissions.includes(item.permission);
      return true;
    });
  });
  readonly visible = computed(() => this.available().filter((item) => this.isVisible(item)));

  constructor() {
    effect(() => this.selectUser(this.auth.user()?.id ?? null));
  }

  isVisible(item: NavigationItem): boolean {
    return this.preferences()[item.id] ?? item.defaultVisible;
  }

  async load(): Promise<void> {
    const owner = this.owner;
    if (!owner || this.auth.user()?.id !== owner) return;
    const revision = ++this.revision;
    this.loading.set(true);
    this.loaded.set(false);
    this.error.set('');
    try {
      const { navigation, preferences } = await firstValueFrom(this.api.getNavigation());
      if (!this.isCurrent(owner, revision)) return;
      if (!Array.isArray(navigation) || !preferences || typeof preferences !== 'object' ||
          Array.isArray(preferences) || Object.values(preferences).some((value) => typeof value !== 'boolean')) {
        throw new Error('Las preferencias recibidas no son válidas.');
      }
      this.catalog.set(navigation);
      this.preferences.set(preferences);
      this.loaded.set(true);
    } catch {
      if (this.isCurrent(owner, revision)) {
        this.error.set('No se pudieron cargar las preferencias de navegación. Reinténtalo.');
      }
    } finally {
      if (this.isCurrent(owner, revision)) this.loading.set(false);
    }
  }

  async setVisible(item: NavigationItem, visible: boolean): Promise<void> {
    if (!this.loaded() || this.saving() || !this.available().some((entry) => entry.id === item.id)) return;
    await this.save(() => this.api.updateNavigation(item.id, visible), {
      ...this.preferences(), [item.id]: visible
    });
  }

  async reset(): Promise<void> {
    if (!this.loaded() || this.saving()) return;
    await this.save(() => this.api.resetNavigation(), {});
  }

  private async save(request: () => ReturnType<AuthApiService['resetNavigation']>,
    next: Record<string, boolean>): Promise<void> {
    const owner = this.owner;
    if (!owner || this.auth.user()?.id !== owner) return;
    const revision = this.revision;
    const generation = this.generation;
    this.saving.set(true);
    this.error.set('');
    this.preferences.set(next);
    try {
      await firstValueFrom(request());
    } catch {
      if (this.isCurrent(owner, revision)) {
        await this.load();
        if (this.generation === generation && this.isCurrent(owner, revision + 1)) {
          this.error.set(this.loaded()
            ? 'No se pudo confirmar el cambio. Se ha recuperado la configuración guardada.'
            : 'No se pudo confirmar el cambio ni recuperar la configuración. Reinténtalo.');
        }
      }
    } finally {
      if (this.generation === generation && this.owner === owner && this.auth.user()?.id === owner) {
        this.saving.set(false);
      }
    }
  }

  private selectUser(id: string | null): void {
    if (id === this.owner) return;
    this.owner = id;
    ++this.generation;
    ++this.revision;
    this.catalog.set([]);
    this.preferences.set({});
    this.loaded.set(false);
    this.loading.set(false);
    this.saving.set(false);
    this.error.set('');
    if (id) void this.load();
  }

  private isCurrent(owner: string, revision: number): boolean {
    return this.owner === owner && this.auth.user()?.id === owner && this.revision === revision;
  }
}
