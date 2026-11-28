import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': `
    export const ChangeDetectionStrategy = { OnPush: 0 };
    export const Component = () => (target) => target;
    export const DestroyRef = 'destroy';
    export const inject = (token) => globalThis.shellTest[token];
    export const signal = (initial) => {
      let value = initial; const read = () => value;
      read.set = (next) => value = next; read.update = (fn) => value = fn(value); return read;
    };
    export const computed = (fn) => fn;
  `,
  '@angular/common': 'export const CommonModule = {};',
  '@angular/router': `
    export const Router = 'router'; export const ActivatedRoute = 'route';
    export class NavigationEnd {} export const RouterLink = {}; export const RouterLinkActive = {};
    export const RouterOutlet = {};
  `,
  rxjs: 'export const filter = () => (source) => source;',
  modal: 'export const ToolFormModalComponent = {};',
  store: "export const ToolStoreService = 'store';",
  properties: "export const PropertiesStorageService = 'properties';",
  auth: "export const AuthService = 'auth';",
  navigation: "export const NavigationPreferencesService = 'navigation';"
};
const compiled = await build({
  entryPoints: ['src/app/components/app-shell.component.ts'],
  bundle: true, write: false, format: 'esm', platform: 'node',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'shell-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|@angular\/common|@angular\/router|rxjs)$/ },
        ({ path }) => ({ path, namespace: 'mock' }));
      for (const [pattern, name] of [
        [/tool-form-modal\.component$/, 'modal'], [/tool-store\.service$/, 'store'],
        [/properties-storage\.service$/, 'properties'], [/auth\.service$/, 'auth'],
        [/navigation-preferences\.service$/, 'navigation']
      ]) plugin.onResolve({ filter: pattern }, () => ({ path: name, namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const { AppShellComponent } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('active authorization refresh hides revoked pages, redirects and skips hidden tabs', async (t) => {
  const previousDocument = globalThis.document;
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  let user = { id: 'one', modulePermissionsEnabled: true, permissions: ['module:inventory'] };
  let calls = 0;
  let destroy;
  t.after(() => {
    destroy?.();
    globalThis.document = previousDocument;
  });
  const navigations = [];
  globalThis.shellTest = {
    destroy: { onDestroy: (fn) => { destroy = fn; } },
    route: { firstChild: { firstChild: null, snapshot: { data: { moduleId: 'inventory' } } } },
    router: {
      url: '/inventario', events: { pipe: () => ({ subscribe() {} }) },
      navigate: async (segments, options) => { navigations.push({ segments, options }); return true; }
    },
    store: { ensureLoaded() {} },
    properties: { getValueOfLocalStorageByKey: () => false },
    auth: {
      user: () => user,
      canAccessModule: () => user.permissions.includes('module:inventory'),
      refreshCurrentUser: async () => { calls++; user = { ...user, permissions: [] }; return user; }
    },
    navigation: {}
  };
  const shell = new AppShellComponent();
  assert.equal(shell.routeAuthorized(), true);
  globalThis.document.visibilityState = 'hidden';
  await shell.refreshAuthorization();
  assert.equal(calls, 0);
  globalThis.document.visibilityState = 'visible';
  await shell.refreshAuthorization();
  assert.equal(calls, 1);
  assert.equal(shell.routeAuthorized(), false);
  assert.deepEqual(navigations[0], {
    segments: ['/acceso-denegado'], options: { queryParams: { returnUrl: '/inventario' } }
  });
  await shell.refreshAuthorization();
  assert.equal(calls, 1);
});
