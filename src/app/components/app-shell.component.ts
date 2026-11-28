import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ToolFormModalComponent } from './tool-form-modal.component';
import { ToolStoreService } from '../services/tool-store.service';
import { PropertiesStorageService } from '../services/properties-storage.service';
import { AuthService } from '../services/auth.service';
import { NavigationPreferencesService } from '../services/navigation-preferences.service';
import packageInfo from '../../../package.json';

interface ShellRouteData {
  moduleId?: string;
  eyebrow: string;
  title: string;
  description: string;
  showCreateAction: boolean;
  showPageHeader?: boolean;
  showGlobalSearch?: boolean;
}

@Component({
  selector: 'app-shell',
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, ToolFormModalComponent],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppShellComponent {
  protected readonly store = inject(ToolStoreService);
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly propertiesStorage = inject(PropertiesStorageService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  protected readonly navigation = inject(NavigationPreferencesService);
  protected readonly userMenuOpen = signal(false);
  protected readonly logoutError = signal('');
  protected readonly authorizationError = signal('');
  private lastAuthorizationCheck = 0;
  private authorizationCheckInFlight = false;

  protected readonly sidebarOpen = signal(this.getInitialSidebarState());
  protected readonly appVersion = packageInfo.version;

  private readonly routeData = signal<ShellRouteData>({
    eyebrow: 'Panel Operativo',
    title: 'Tablero de Herramientas',
    description: 'Gestion centralizada de disponibilidad, uso y mantenimiento.',
    showCreateAction: true
  });

  protected readonly showCreateAction = computed(() => this.routeData().showCreateAction);
  protected readonly showPageHeader = computed(() => this.routeData().showPageHeader ?? true);
  protected readonly showGlobalSearch = computed(() => this.routeData().showGlobalSearch ?? this.showPageHeader());
  protected readonly routeAuthorized = computed(() => {
    const user = this.auth.user();
    const moduleId = this.routeData().moduleId;
    return !!user && (!user.modulePermissionsEnabled || !moduleId || this.auth.canAccessModule(moduleId));
  });

  constructor() {
    if (!this.auth.user()?.modulePermissionsEnabled ||
      this.auth.canAccessModule('dashboard') || this.auth.canAccessModule('inventory')) {
      this.store.ensureLoaded();
    }
    this.syncRouteData();

    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.syncRouteData();
      });
    const check = () => void this.refreshAuthorization();
    const timer = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    });
  }

  protected get currentRoute(): ShellRouteData {
    return this.routeData();
  }

  protected toggleSidebar(): void {
    this.sidebarOpen.update((current) => {
      const next = !current;
      this.propertiesStorage.setValueOfLocalStorageByKey('tool-frontend-sidebar-open', next);
      return next;
    });

  }

  protected closeSidebar(): void {
    this.sidebarOpen.set(false);
    this.propertiesStorage.setValueOfLocalStorageByKey('tool-frontend-sidebar-open', false);
  }

  protected userInitials(): string {
    const user = this.auth.user();
    return `${user?.firstName.charAt(0) || ''}${user?.lastName.charAt(0) || ''}`.toUpperCase() || 'U';
  }

  protected async logout(): Promise<void> {
    this.logoutError.set('');
    try {
      await this.auth.logout();
      this.userMenuOpen.set(false);
      await this.router.navigateByUrl('/login');
    } catch {
      this.logoutError.set('No se pudo cerrar la sesión. Inténtalo de nuevo.');
    }
  }

  private syncRouteData(): void {
    let route = this.activatedRoute.firstChild;

    while (route?.firstChild) {
      route = route.firstChild;
    }

    const data = route?.snapshot?.data as Partial<ShellRouteData> | undefined;

    this.routeData.set({
      moduleId: data?.moduleId,
      eyebrow: data?.eyebrow ?? 'Panel Operativo',
      title: data?.title ?? 'Gestion de Herramientas',
      description: data?.description ?? 'Operacion diaria de herramientas.',
      showCreateAction: data?.showCreateAction ?? true,
      showPageHeader: data?.showPageHeader ?? true,
      showGlobalSearch: data?.showGlobalSearch ?? false
    });
  }

  private async refreshAuthorization(): Promise<void> {
    const actor = this.auth.user();
    if (!actor?.modulePermissionsEnabled || document.visibilityState !== 'visible' ||
        this.authorizationCheckInFlight || Date.now() - this.lastAuthorizationCheck < 60000) return;
    this.authorizationCheckInFlight = true;
    this.lastAuthorizationCheck = Date.now();
    try {
      const user = await this.auth.refreshCurrentUser();
      if (!user) {
        await this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      } else if (user.id === actor.id && !this.routeAuthorized()) {
        await this.router.navigate(['/acceso-denegado'], { queryParams: { returnUrl: this.router.url } });
      }
      this.authorizationError.set('');
    } catch (error: unknown) {
      if (!this.authorizationError()) console.error('No se pudieron actualizar los permisos de la sesión.', error);
      this.authorizationError.set('No se pudieron actualizar tus permisos. Se intentará de nuevo.');
    } finally {
      this.authorizationCheckInFlight = false;
    }
  }

  private getInitialSidebarState(): boolean {
    return this.propertiesStorage.getValueOfLocalStorageByKey('tool-frontend-sidebar-open');
  }
}
