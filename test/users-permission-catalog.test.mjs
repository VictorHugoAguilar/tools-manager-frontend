import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': `
    export const ChangeDetectionStrategy = { OnPush: 0 };
    export const Component = () => (target) => target;
    export const Input = () => () => {};
    export const Output = () => () => {};
    export class EventEmitter { emit() {} }
    export const inject = (token) => globalThis.usersTest[token];
    export const signal = (initial) => {
      let value = initial;
      const read = () => value;
      read.set = (next) => { value = next; };
      read.update = (callback) => { value = callback(value); };
      return read;
    };
    export const computed = (callback) => callback;
  `,
  '@angular/common': `export const CommonModule = {};`,
  '@angular/common/http': `export class HttpErrorResponse extends Error {}`,
  '@angular/forms': `export const FormsModule = {};`,
  rxjs: `export const firstValueFrom = (value) => value;`,
  'auth-api': `export const AuthApiService = 'api';`,
  auth: `export const AuthService = 'auth';`,
  confirm: `export const ConfirmService = 'confirm';`,
  toast: `export const ToastService = 'toast';`
};

const compiled = await build({
  entryPoints: ['src/app/pages/users/users-page.component.ts'],
  bundle: true, write: false, format: 'esm', platform: 'node',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'users-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|@angular\/common|@angular\/common\/http|@angular\/forms|rxjs)$/ },
        ({ path }) => ({ path, namespace: 'mock' }));
      plugin.onResolve({ filter: /auth-api\.service$/ }, () => ({ path: 'auth-api', namespace: 'mock' }));
      plugin.onResolve({ filter: /(?:^|\/)auth\.service$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      plugin.onResolve({ filter: /confirm\.service$/ }, () => ({ path: 'confirm', namespace: 'mock' }));
      plugin.onResolve({ filter: /toast\.service$/ }, () => ({ path: 'toast', namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const source = compiled.outputFiles[0].text;
const { UsersPageComponent } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function setup() {
  const calls = [];
  globalThis.usersTest = {
    auth: { user: () => ({ id: 'actor', roleId: 'admin' }) },
    confirm: {},
    api: {
      listRoles: async () => ({ roles: [
        { id: 'user', name: 'Usuario', permissions: ['app:access', 'module:inventory'] },
        { id: 'admin', name: 'Administrador', permissions: ['app:access', 'roles:manage'] }
      ] }),
      listPermissions: async () => ({ permissions: [
        { id: 'app:access', description: 'Acceso' }, { id: 'roles:manage', description: 'Roles' }
      ] }),
      listUsers: async () => ({ users: [], total: 0, page: 1, pages: 0 }),
      listModules: async () => {
        calls.push('modules');
        return { modules: [
          { id: 'inventory', name: 'Inventario', category: 'Herramientas', active: true },
          { id: 'users', name: 'Usuarios', category: 'Administración', active: false },
          { id: 'reports', name: 'Reportes', category: 'Herramientas', active: true }
        ] };
      },
      updateRolePermissions: async (id, permissions) => {
        calls.push({ id, permissions });
        return { role: { id, name: 'Usuario', permissions } };
      }
    }
  };
  const component = new UsersPageComponent();
  await tick();
  return { component, calls };
}

test('module catalog loads only on demand and groups results without repeated requests', async () => {
  const { component, calls } = await setup();
  assert.deepEqual(calls, []);
  component.toggleCatalog();
  await tick();
  assert.deepEqual(calls, ['modules']);
  assert.deepEqual(component.moduleGroups().map(({ category, modules }) => ({
    category, ids: modules.map((module) => module.id)
  })), [
    { category: 'Herramientas', ids: ['inventory', 'reports'] },
    { category: 'Administración', ids: ['users'] }
  ]);
  component.toggleCatalog();
  component.toggleCatalog();
  await tick();
  assert.deepEqual(calls, ['modules']);
});

test('catalog failures are visible and can be retried', async () => {
  const { component, calls } = await setup();
  const original = globalThis.usersTest.api.listModules;
  globalThis.usersTest.api.listModules = async () => { calls.push('failed'); throw new Error('offline'); };
  component.toggleCatalog();
  await tick();
  assert.match(component.modulesError(), /No se pudo completar/);
  assert.equal(component.modulesLoaded(), false);
  globalThis.usersTest.api.listModules = original;
  await component.loadModules();
  assert.equal(component.modulesError(), '');
  assert.equal(component.modulesLoaded(), true);
  assert.deepEqual(calls, ['failed', 'modules']);
});

test('the legacy editor excludes unseen module permissions and refuses changes to the caller role', async () => {
  const { component, calls } = await setup();
  assert.deepEqual(component.selectedPermissions(), ['app:access']);
  component.selectPermissionRole('admin');
  component.togglePermission('roles:manage');
  await component.savePermissions();
  assert.deepEqual(component.selectedPermissions(), ['app:access', 'roles:manage']);
  assert.match(component.permissionMessage(), /propio rol/);
  assert.deepEqual(calls, []);
  component.selectPermissionRole('user');
  await component.savePermissions();
  assert.deepEqual(calls, [{ id: 'user', permissions: ['app:access'] }]);
});

test('the interface identifies the catalog as informational and disables edits to the caller role', async () => {
  const template = await readFile('src/app/pages/users/users-page.component.html', 'utf8');
  assert.match(template, /catálogo es informativo/i);
  assert.match(template, /asignación y protección por módulo aún no están activas/i);
  assert.match(template, /\[disabled\]="ownPermissionRole\(\)/);
});

test('secure administration redirects self-editing to the personal profile', async () => {
  const { component } = await setup();
  globalThis.usersTest.auth.user = () => ({
    id: 'actor', roleId: 'admin', secureAdministration: true,
    permissions: ['app:access', 'users:manage', 'roles:manage']
  });
  const secure = new UsersPageComponent();
  await tick();
  secure.openEdit({ id: 'actor' });
  assert.equal(secure.modalOpen(), false);
  assert.match(secure.error(), /Mi perfil/);
  component.ngOnDestroy();
});

test('secure users without role management can list users without requesting administrative catalogs', async () => {
  const calls = [];
  globalThis.usersTest = {
    auth: { user: () => ({
      id: 'viewer', roleId: 'viewer', secureAdministration: true, modulePermissionsEnabled: true,
      permissions: ['app:access', 'users:manage']
    }) },
    confirm: {},
    api: {
      listUsers: async () => {
        calls.push('users');
        return { users: [{ id: 'target' }], total: 1, page: 1, pages: 1 };
      },
      listRoles: async () => { calls.push('roles'); throw new Error('forbidden'); },
      listPermissions: async () => { calls.push('permissions'); throw new Error('forbidden'); },
      listModules: async () => { calls.push('modules'); throw new Error('unexpected'); }
    }
  };
  const component = new UsersPageComponent();
  await tick();
  assert.equal(component.canManageUsers(), false);
  assert.deepEqual(component.users(), [{ id: 'target' }]);
  assert.deepEqual(calls, ['users']);
  assert.equal(component.error(), '');
});

test('inactive profiles cannot be selected in the user editor', async () => {
  const template = await readFile('src/app/pages/users/users-page.component.html', 'utf8');
  const editor = template.slice(template.indexOf('<select name="roleId"'));
  assert.match(editor, /role\.active !== false \|\| role\.id === draft\.roleId/);
  assert.match(editor, /\[disabled\]="role\.active === false"/);
});
