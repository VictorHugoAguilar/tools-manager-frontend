import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': `
    export const ChangeDetectionStrategy = { OnPush: 0 };
    export const Component = () => (target) => target;
    export const Input = () => () => {};
    export const Output = () => () => {};
    export class EventEmitter { emit() {} }
    export const inject = (token) => globalThis.permissionTest[token];
    export const signal = (initial) => {
      let value = initial; const read = () => value;
      read.set = (next) => value = next; read.update = (callback) => value = callback(value);
      return read;
    };
  `,
  '@angular/common': 'export const CommonModule = {};',
  '@angular/common/http': 'export class HttpErrorResponse extends Error {}',
  '@angular/forms': 'export const FormsModule = {};',
  rxjs: 'export const firstValueFrom = (value) => value;',
  api: "export const AuthApiService = 'api';",
  auth: "export const AuthService = 'auth';",
  confirm: "export const ConfirmService = 'confirm';",
  toast: "export const ToastService = 'toast';"
};
const compiled = await build({
  entryPoints: ['src/app/pages/users/permissions-management.component.ts'],
  bundle: true, write: false, format: 'esm', platform: 'node',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'permissions-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|@angular\/common|@angular\/common\/http|@angular\/forms|rxjs)$/ },
        ({ path }) => ({ path, namespace: 'mock' }));
      plugin.onResolve({ filter: /auth-api\.service$/ }, () => ({ path: 'api', namespace: 'mock' }));
      plugin.onResolve({ filter: /(?:^|\/)auth\.service$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      plugin.onResolve({ filter: /confirm\.service$/ }, () => ({ path: 'confirm', namespace: 'mock' }));
      plugin.onResolve({ filter: /toast\.service$/ }, () => ({ path: 'toast', namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const { PermissionsManagementComponent } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

function setup(api = {}) {
  globalThis.permissionTest = {
    api, auth: { user: () => ({ id: 'manager', roleId: 'own', permissions: ['module:inventory'] }) },
    confirm: { confirm: async () => true },
    toast: { show: (notification) => globalThis.permissionNotifications.push(notification) }
  };
  globalThis.permissionNotifications = [];
  const component = new PermissionsManagementComponent();
  component.roleCounts = {};
  component.roles = [
    { id: 'own', name: 'Own', permissions: ['module:inventory'] },
    { id: 'other', name: 'Other', permissions: ['module:inventory', 'module:reports'] }
  ];
  return component;
}

test('own role cannot be edited and undelegable permissions are preserved', async () => {
  const calls = [];
  const component = setup({ updatePermissionRole: async (id, payload) => {
    calls.push({ id, payload });
    return { role: { id, name: payload.name, permissions: payload.permissions } };
  } });
  component.selectRole('own');
  component.togglePermission('module:inventory');
  await component.saveRole();
  assert.deepEqual(component.selected(), ['module:inventory']);
  assert.deepEqual(calls, []);
  component.selectRole('other');
  component.togglePermission('module:reports');
  component.togglePermission('module:inventory');
  await component.saveRole();
  assert.deepEqual(calls[0].payload.permissions, ['module:reports']);
  assert.deepEqual(globalThis.permissionNotifications, [{
    title: 'Perfil guardado', message: 'El perfil «Other» se ha guardado correctamente.', tone: 'success'
  }]);
});

test('duplicate uses the source profile and reports failed saves', async () => {
  const calls = [];
  const component = setup({ createPermissionRole: async (payload) => {
    calls.push(payload);
    throw new Error('offline');
  } });
  component.selectRole('other');
  component.beginRole('duplicate');
  component.newRoleId.set('copy');
  await component.saveRole();
  assert.equal(calls[0].sourceRoleId, 'other');
  assert.equal(calls[0].permissions, undefined);
  assert.match(component.message(), /No se pudo completar/);
  assert.deepEqual(globalThis.permissionNotifications, [{
    title: 'No se pudo duplicar el perfil', message: component.message(), tone: 'error'
  }]);
  assert.equal(component.saving(), false);
});

test('duplicating a profile reports the created copy', async () => {
  const component = setup({ createPermissionRole: async (payload) => ({
    role: { id: payload.id, name: payload.name, permissions: ['module:inventory'] }
  }) });
  component.selectRole('other');
  component.beginRole('duplicate');
  component.newRoleId.set('copy');
  await component.saveRole();
  assert.equal(component.roleId(), 'copy');
  assert.deepEqual(globalThis.permissionNotifications, [{
    title: 'Perfil duplicado', message: 'El perfil «Other (copia)» se ha duplicado correctamente.', tone: 'success'
  }]);
});

test('creating and deactivating profiles use the selected permissions and confirmation', async () => {
  const calls = [];
  const component = setup({
    createPermissionRole: async (payload) => {
      calls.push(payload);
      return { role: { id: payload.id, name: payload.name, permissions: payload.permissions } };
    },
    deactivatePermissionRole: async (id) => {
      calls.push(id);
      return { role: { id, name: 'Other', permissions: [], active: false } };
    }
  });
  component.beginRole('create');
  component.newRoleId.set('new');
  component.roleName.set('New');
  component.togglePermission('module:inventory');
  await component.saveRole();
  assert.deepEqual(calls[0], {
    id: 'new', name: 'New', description: '', permissions: ['module:inventory']
  });
  component.selectRole('other');
  await component.deactivateRole();
  assert.equal(calls[1], 'other');
  assert.equal(component.selectedRole().active, false);
  assert.deepEqual(globalThis.permissionNotifications, [
    { title: 'Perfil creado', message: 'El perfil «New» se ha creado correctamente.', tone: 'success' },
    { title: 'Perfil desactivado', message: 'El perfil «Other» se ha desactivado correctamente.', tone: 'success' }
  ]);
});

test('inactive profiles can be activated or deleted after confirmation', async () => {
  const calls = [];
  const component = setup({
    activatePermissionRole: async (id) => {
      calls.push(['activate', id]);
      return { role: { id, name: 'Other', permissions: ['module:inventory'], active: true } };
    },
    deactivatePermissionRole: async (id) => {
      calls.push(['deactivate', id]);
      return { role: { id, name: 'Other', permissions: ['module:inventory'], active: false } };
    },
    deletePermissionRole: async (id) => { calls.push(['delete', id]); }
  });
  component.roles[1].active = false;
  component.selectRole('other');
  await component.activateRole();
  assert.equal(component.selectedRole().active, true);
  await component.deleteRole();
  assert.deepEqual(calls, [['activate', 'other']]);
  await component.deactivateRole();
  await component.deleteRole();
  assert.deepEqual(calls, [['activate', 'other'], ['deactivate', 'other'], ['delete', 'other']]);
  assert.equal(component.roleId(), '');
  assert.equal(component.roles.some((role) => role.id === 'other'), false);
  assert.equal(component.message(), '');
  assert.deepEqual(globalThis.permissionNotifications, [
    { title: 'Perfil activado', message: 'El perfil «Other» se ha activado correctamente.', tone: 'success' },
    { title: 'Perfil desactivado', message: 'El perfil «Other» se ha desactivado correctamente.', tone: 'success' },
    { title: 'Perfil eliminado', message: 'El perfil «Other» se ha eliminado correctamente.', tone: 'success' }
  ]);
});

test('deletion preserves the selection on failure and refuses default or own profiles', async () => {
  let deletes = 0;
  const component = setup({ deletePermissionRole: async () => {
    deletes++;
    throw new Error('offline');
  } });
  component.roles.push({ id: 'user', name: 'User', permissions: [], active: false });
  component.roles[1].active = false;
  component.selectRole('other');
  await component.deleteRole();
  assert.equal(component.roleId(), 'other');
  assert.match(component.message(), /No se pudo completar/);
  assert.deepEqual(globalThis.permissionNotifications, [{
    title: 'No se pudo eliminar el perfil', message: component.message(), tone: 'error'
  }]);
  component.selectRole('user');
  await component.deleteRole();
  component.roles[0].active = false;
  component.selectRole('own');
  await component.deleteRole();
  assert.equal(deletes, 1);
});

test('cancelling deletion or deactivation does not change the selected profile', async () => {
  let deletes = 0;
  let deactivations = 0;
  const component = setup({
    deletePermissionRole: async () => { deletes++; },
    deactivatePermissionRole: async () => { deactivations++; }
  });
  globalThis.permissionTest.confirm.confirm = async () => false;
  component.roles[1].active = false;
  component.selectRole('other');
  await component.deleteRole();
  assert.equal(deletes, 0);
  assert.equal(component.roleId(), 'other');
  component.roles[1].active = true;
  await component.deactivateRole();
  assert.equal(deactivations, 0);
  assert.equal(component.selectedRole().active, true);
  assert.deepEqual(globalThis.permissionNotifications, []);
});

test('selecting another user discards late exception responses', async () => {
  const requests = {};
  const component = setup({ getUserModuleExceptions: (id) => new Promise((resolve) => { requests[id] = resolve; }) });
  const first = component.selectUser('first');
  const second = component.selectUser('second');
  requests.second({ exceptions: { 'module:inventory': 'deny' }, user: { id: 'second', roleId: 'other', permissions: [] } });
  await second;
  requests.first({ exceptions: { 'module:reports': 'allow' }, user: { id: 'first', roleId: 'other', permissions: [] } });
  await first;
  assert.equal(component.selectedUserId(), 'second');
  assert.deepEqual(component.exceptions(), { 'module:inventory': 'deny' });
  component.setException('module:inventory', 'inherit');
  assert.deepEqual(component.exceptions(), {});
});

test('profile action failures report errors without success notifications', async () => {
  const component = setup({
    updatePermissionRole: async () => { throw new Error('offline'); },
    createPermissionRole: async () => { throw new Error('offline'); },
    deactivatePermissionRole: async () => { throw new Error('offline'); },
    activatePermissionRole: async () => { throw new Error('offline'); }
  });
  component.selectRole('other');
  await component.saveRole();
  await component.deactivateRole();
  component.roles[1].active = false;
  await component.activateRole();
  component.beginRole('create');
  await component.saveRole();
  assert.deepEqual(globalThis.permissionNotifications.map(({ title, tone }) => ({ title, tone })), [
    { title: 'No se pudo guardar el perfil', tone: 'error' },
    { title: 'No se pudo desactivar el perfil', tone: 'error' },
    { title: 'No se pudo activar el perfil', tone: 'error' },
    { title: 'No se pudo crear el perfil', tone: 'error' }
  ]);
  assert.match(component.message(), /No se pudo completar/);
  assert.equal(component.saving(), false);
});

test('saving exceptions reports success and failures without losing the selection', async () => {
  const component = setup({
    getUserModuleExceptions: async () => ({
      exceptions: { 'module:inventory': 'deny' }, user: { id: 'target', roleId: 'other', permissions: [] }
    }),
    updateUserModuleExceptions: async () => ({ effectivePermissions: [] })
  });
  await component.selectUser('target');
  await component.saveExceptions();
  assert.deepEqual(globalThis.permissionNotifications, [{
    title: 'Excepciones guardadas',
    message: 'Los cambios en las excepciones se han guardado correctamente.',
    tone: 'success'
  }]);
  globalThis.permissionTest.api.updateUserModuleExceptions = async () => { throw new Error('offline'); };
  await component.saveExceptions();
  assert.equal(component.selectedUserId(), 'target');
  assert.deepEqual(globalThis.permissionNotifications[1], {
    title: 'No se pudieron guardar las excepciones', message: component.message(), tone: 'error'
  });
});

test('only the current exception request reports a load failure', async () => {
  const requests = {};
  const component = setup({ getUserModuleExceptions: (id) => new Promise((resolve, reject) => {
    requests[id] = { resolve, reject };
  }) });
  const first = component.selectUser('first');
  const second = component.selectUser('second');
  requests.first.reject(new Error('stale'));
  await first;
  assert.deepEqual(globalThis.permissionNotifications, []);
  requests.second.reject(new Error('offline'));
  await second;
  assert.equal(component.selectedUserId(), '');
  assert.deepEqual(globalThis.permissionNotifications, [{
    title: 'No se pudieron cargar las excepciones', message: component.message(), tone: 'error'
  }]);
});

test('bulk module changes preserve permissions the manager cannot administer', () => {
  const component = setup();
  component.modules = [
    { id: 'inventory', category: 'Tools', active: true, permission: 'module:inventory' },
    { id: 'reports', category: 'Tools', active: true, permission: 'module:reports' }
  ];
  component.selectRole('other');
  component.setAllModules(false);
  assert.deepEqual(component.selected(), ['module:reports']);
  component.setAllModules(true);
  assert.deepEqual(component.selected().sort(), ['module:inventory', 'module:reports']);
  assert.equal(component.moduleGroups()[0].modules.length, 2);
});

test('editing assigned profiles requires confirmation and reports the total users', async () => {
  let saved = 0;
  const component = setup({ updatePermissionRole: async () => {
    saved++;
    return { role: { id: 'other', name: 'Other', permissions: [] } };
  } });
  component.roleCounts = { other: 12 };
  globalThis.permissionTest.confirm.confirm = async (options) => {
    assert.match(options.message, /12 usuario/);
    return false;
  };
  component.selectRole('other');
  await component.saveRole();
  assert.equal(saved, 0);
  assert.deepEqual(globalThis.permissionNotifications, []);
});

test('user permissions display backend effective access and reset exceptions as a draft', async () => {
  let saved;
  const module = { id: 'inventory', active: true, permission: 'module:inventory' };
  const component = setup({
    getUserModuleExceptions: async () => ({
      exceptions: { 'module:inventory': 'deny' },
      user: { id: 'target', roleId: 'other', permissions: [] }
    }),
    updateUserModuleExceptions: async (_id, exceptions) => {
      saved = exceptions;
      return { exceptions, effectivePermissions: ['module:inventory'] };
    }
  });
  await component.selectUser('target');
  assert.equal(component.inherited(module), true);
  assert.equal(component.previewAccess(module), false);
  component.resetExceptions();
  assert.equal(component.previewAccess(module), true);
  assert.equal(saved, undefined);
  await component.saveExceptions();
  assert.deepEqual(saved, {});
  assert.deepEqual(component.selectedUser().permissions, ['module:inventory']);
});
