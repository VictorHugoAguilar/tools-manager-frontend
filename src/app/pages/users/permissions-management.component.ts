import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApplicationModule, AuthUser, AvailablePermission, ModuleException, UserListItem, UserRole } from '../../models/auth.model';
import { AuthApiService } from '../../services/auth-api.service';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-permissions-management',
  imports: [CommonModule, FormsModule],
  templateUrl: './permissions-management.component.html',
  styleUrl: './permissions-management.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PermissionsManagementComponent {
  @Input({ required: true }) roles: UserRole[] = [];
  @Input({ required: true }) users: UserListItem[] = [];
  @Input({ required: true }) permissions: AvailablePermission[] = [];
  @Input({ required: true }) modules: ApplicationModule[] = [];
  @Input() roleCounts: Record<string, number> | null = null;
  @Input() set userToManage(user: UserListItem | null) {
    if (user && user.id !== this.selectedUserId()) void this.selectUser(user.id);
  }
  @Output() readonly rolesChanged = new EventEmitter<void>();

  private readonly api = inject(AuthApiService);
  protected readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly roleId = signal('');
  protected readonly mode = signal<'edit' | 'create' | 'duplicate'>('edit');
  protected readonly roleName = signal('');
  protected readonly roleDescription = signal('');
  protected readonly newRoleId = signal('');
  protected readonly selected = signal<string[]>([]);
  protected readonly selectedUserId = signal('');
  protected readonly exceptions = signal<Record<string, ModuleException>>({});
  protected readonly selectedUser = signal<AuthUser | null>(null);
  protected readonly exceptionsLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  private exceptionsRequest = 0;

  protected permissionOptions(): AvailablePermission[] {
    const options = new Map(this.permissions.map((permission) => [permission.id, permission]));
    for (const module of this.modules) {
      if (module.active && !options.has(module.permission)) {
        options.set(module.permission, { id: module.permission, description: module.description });
      }
    }
    return Array.from(options.values());
  }

  protected moduleGroups(): { category: string; modules: ApplicationModule[] }[] {
    const groups = new Map<string, ApplicationModule[]>();
    for (const module of this.modules.filter((item) => item.active)) {
      const items = groups.get(module.category) ?? [];
      items.push(module);
      groups.set(module.category, items);
    }
    return Array.from(groups, ([category, modules]) => ({ category, modules }));
  }

  protected otherPermissions(): AvailablePermission[] {
    const modulePermissions = new Set(this.modules.map((module) => module.permission));
    return this.permissionOptions().filter((permission) => !modulePermissions.has(permission.id));
  }

  protected roleUserCount(): number | null {
    return this.roleCounts ? (Object.hasOwn(this.roleCounts, this.roleId()) ? this.roleCounts[this.roleId()] : 0) : null;
  }

  protected moduleCount(role: UserRole): number {
    return this.modules.filter((module) => module.active && role.permissions.includes(module.permission)).length;
  }

  protected setAllModules(allow: boolean): void {
    if (!this.canEditRole() || this.saving()) return;
    const manageable = this.modules.filter((module) =>
      module.active && this.auth.user()?.permissions.includes(module.permission)).map((module) => module.permission);
    this.selected.update((selected) => allow
      ? [...new Set([...selected, ...manageable])]
      : selected.filter((permission) => !manageable.includes(permission)));
  }

  protected inherited(module: ApplicationModule): boolean | null {
    const role = this.roles.find((item) => item.id === this.selectedUser()?.roleId);
    return role ? role.permissions.includes(module.permission) : null;
  }

  protected previewAccess(module: ApplicationModule): boolean | null {
    const decision = this.exceptions()[module.permission];
    if (decision === 'allow') return true;
    if (decision === 'deny') return false;
    return this.inherited(module);
  }

  protected resetExceptions(): void {
    if (!this.saving() && !this.exceptionsLoading()) this.exceptions.set({});
  }

  protected selectRole(id: string): void {
    this.mode.set('edit');
    this.roleId.set(id);
    this.message.set('');
    const role = this.roles.find((item) => item.id === id);
    this.roleName.set(role?.name ?? '');
    this.roleDescription.set(role?.description ?? '');
    this.selected.set([...(role?.permissions ?? [])]);
  }

  protected beginRole(mode: 'create' | 'duplicate'): void {
    if (mode === 'duplicate' && !this.roleId()) return;
    this.mode.set(mode);
    this.newRoleId.set('');
    this.roleName.set(mode === 'duplicate' ? `${this.roleName()} (copia)` : '');
    if (mode === 'create') {
      this.roleDescription.set('');
      this.selected.set([]);
    }
    this.message.set('');
  }

  protected canEditRole(): boolean {
    return this.mode() !== 'edit' || (!!this.roleId() && this.roleId() !== this.auth.user()?.roleId);
  }

  protected selectedRole(): UserRole | undefined {
    return this.roles.find((role) => role.id === this.roleId());
  }

  protected togglePermission(id: string): void {
    if (!this.canEditRole() || !this.auth.user()?.permissions.includes(id)) return;
    this.selected.update((selected) => selected.includes(id)
      ? selected.filter((item) => item !== id)
      : [...selected, id]);
  }

  protected async saveRole(): Promise<void> {
    if (!this.canEditRole() || this.saving()) return;
    const mode = this.mode();
    const roleId = this.roleId();
    const count = this.roleUserCount();
    if (mode === 'edit' && (count === null || count > 0)) {
      const confirmed = await this.confirm.confirm({
        title: '¿Guardar cambios del perfil?',
        message: count === null
          ? 'No se pudo determinar cuántos usuarios utilizan este perfil. Los cambios pueden afectar a sus permisos.'
          : `Este perfil está asignado a ${count} usuario(s). Sus permisos pueden cambiar.`,
        confirmLabel: 'Guardar', cancelLabel: 'Cancelar', tone: 'primary'
      });
      if (!confirmed || this.mode() !== mode || this.roleId() !== roleId || this.saving()) return;
    }
    this.message.set('');
    this.saving.set(true);
    try {
      const details = { name: this.roleName().trim(), description: this.roleDescription().trim() };
      let role: UserRole;
      if (mode === 'edit') {
        ({ role } = await firstValueFrom(this.api.updatePermissionRole(this.roleId(), { ...details, permissions: this.selected() })));
      } else {
        ({ role } = await firstValueFrom(this.api.createPermissionRole({
          id: this.newRoleId().trim(), ...details,
          ...(mode === 'duplicate' ? { sourceRoleId: this.roleId() } : { permissions: this.selected() })
        })));
      }
      this.roleId.set(role.id);
      this.mode.set('edit');
      this.selected.set([...role.permissions]);
      const action = mode === 'create' ? 'creado' : mode === 'duplicate' ? 'duplicado' : 'guardado';
      this.toast.show({
        title: `Perfil ${action}`,
        message: `El perfil «${role.name}» se ha ${action} correctamente.`,
        tone: 'success'
      });
      this.rolesChanged.emit();
    } catch (error: unknown) {
      const action = mode === 'create' ? 'crear' : mode === 'duplicate' ? 'duplicar' : 'guardar';
      this.showError(`No se pudo ${action} el perfil`, error);
    } finally {
      this.saving.set(false);
    }
  }

  protected async deactivateRole(): Promise<void> {
    const role = this.selectedRole();
    if (this.mode() !== 'edit' || !this.canEditRole() || this.saving() || !role ||
        role.active === false || ['admin', 'user'].includes(role.id)) return;
    const confirmed = await this.confirm.confirm({
      title: '¿Desactivar perfil?', message: 'Solo se pueden desactivar perfiles sin usuarios asignados.',
      confirmLabel: 'Desactivar', cancelLabel: 'Cancelar', tone: 'danger'
    });
    if (!confirmed || this.roleId() !== role.id || this.mode() !== 'edit' || this.saving()) return;
    this.saving.set(true);
    this.message.set('');
    try {
      const { role: updated } = await firstValueFrom(this.api.deactivatePermissionRole(role.id));
      this.roles = this.roles.map((item) => item.id === updated.id ? updated : item);
      this.toast.show({
        title: 'Perfil desactivado',
        message: `El perfil «${updated.name}» se ha desactivado correctamente.`,
        tone: 'success'
      });
      this.rolesChanged.emit();
    } catch (error: unknown) {
      this.showError('No se pudo desactivar el perfil', error);
    } finally {
      this.saving.set(false);
    }
  }

  protected async activateRole(): Promise<void> {
    const role = this.selectedRole();
    if (this.mode() !== 'edit' || !this.canEditRole() || this.saving() || role?.active !== false) return;
    this.saving.set(true);
    this.message.set('');
    try {
      const { role: updated } = await firstValueFrom(this.api.activatePermissionRole(role.id));
      this.roles = this.roles.map((item) => item.id === updated.id ? updated : item);
      this.toast.show({
        title: 'Perfil activado',
        message: `El perfil «${updated.name}» se ha activado correctamente.`,
        tone: 'success'
      });
      this.rolesChanged.emit();
    } catch (error: unknown) {
      this.showError('No se pudo activar el perfil', error);
    } finally {
      this.saving.set(false);
    }
  }

  protected async deleteRole(): Promise<void> {
    const role = this.selectedRole();
    if (this.mode() !== 'edit' || !this.canEditRole() || this.saving() ||
        role?.active !== false || ['admin', 'user'].includes(role.id)) return;
    const confirmed = await this.confirm.confirm({
      title: '¿Eliminar perfil?',
      message: 'Esta acción es permanente y solo se permite para perfiles sin usuarios asignados.',
      confirmLabel: 'Eliminar', cancelLabel: 'Cancelar', tone: 'danger'
    });
    if (!confirmed || this.roleId() !== role.id || this.mode() !== 'edit' || this.saving()) return;
    this.saving.set(true);
    this.message.set('');
    try {
      await firstValueFrom(this.api.deletePermissionRole(role.id));
      this.roles = this.roles.filter((item) => item.id !== role.id);
      this.selectRole('');
      this.toast.show({
        title: 'Perfil eliminado',
        message: `El perfil «${role.name}» se ha eliminado correctamente.`,
        tone: 'success'
      });
      this.rolesChanged.emit();
    } catch (error: unknown) {
      this.showError('No se pudo eliminar el perfil', error);
    } finally {
      this.saving.set(false);
    }
  }

  protected async selectUser(userId: string): Promise<void> {
    const request = ++this.exceptionsRequest;
    this.selectedUserId.set(userId);
    this.selectedUser.set(null);
    this.exceptions.set({});
    this.message.set('');
    if (!userId) {
      this.exceptionsLoading.set(false);
      return;
    }
    this.exceptionsLoading.set(true);
    try {
      const result = await firstValueFrom(this.api.getUserModuleExceptions(userId));
      if (request === this.exceptionsRequest) {
        this.exceptions.set(result.exceptions);
        this.selectedUser.set(result.user);
      }
    } catch (error: unknown) {
      if (request === this.exceptionsRequest) {
        this.selectedUserId.set('');
        this.showError('No se pudieron cargar las excepciones', error);
      }
    } finally {
      if (request === this.exceptionsRequest) this.exceptionsLoading.set(false);
    }
  }

  protected setException(permission: string, decision: string): void {
    if (!['inherit', 'allow', 'deny'].includes(decision)) return;
    this.exceptions.update((current) => {
      const next = { ...current };
      if (decision === 'inherit') delete next[permission];
      else if (decision === 'allow' || decision === 'deny') next[permission] = decision;
      return next;
    });
  }

  protected async saveExceptions(): Promise<void> {
    const userId = this.selectedUserId();
    if (!userId || userId === this.auth.user()?.id || this.saving() || this.exceptionsLoading()) return;
    this.saving.set(true);
    this.message.set('');
    try {
      const result = await firstValueFrom(this.api.updateUserModuleExceptions(userId, this.exceptions()));
      this.selectedUser.update((user) => user && user.id === userId
        ? { ...user, permissions: result.effectivePermissions } : user);
      this.toast.show({
        title: 'Excepciones guardadas',
        message: 'Los cambios en las excepciones se han guardado correctamente.',
        tone: 'success'
      });
    } catch (error: unknown) {
      this.showError('No se pudieron guardar las excepciones', error);
    } finally {
      this.saving.set(false);
    }
  }

  private showError(title: string, error: unknown): void {
    const message = error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
      ? error.error.message : 'No se pudo completar la operación. Inténtalo de nuevo.';
    this.message.set(message);
    this.toast.show({ title, message, tone: 'error' });
  }
}
