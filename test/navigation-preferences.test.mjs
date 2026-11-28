import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': `
    export const Injectable = () => (target) => target;
    export const inject = (token) => globalThis.navigationTest[token];
    export const signal = (initial) => {
      let value = initial;
      const read = () => value;
      read.set = (next) => value = next;
      return read;
    };
    export const computed = (fn) => fn;
    export const effect = (fn) => { globalThis.navigationEffect = fn; fn(); };
  `,
  rxjs: 'export const firstValueFrom = (value) => value;',
  api: "export const AuthApiService = 'api';",
  auth: "export const AuthService = 'auth';"
};
const compiled = await build({
  entryPoints: ['src/app/services/navigation-preferences.service.ts'],
  bundle: true, write: false, format: 'esm', platform: 'node',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'navigation-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|rxjs)$/ }, ({ path }) => ({ path, namespace: 'mock' }));
      plugin.onResolve({ filter: /auth-api\.service$/ }, () => ({ path: 'api', namespace: 'mock' }));
      plugin.onResolve({ filter: /auth\.service$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const { NavigationPreferencesService } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

const catalog = [
  { id: 'dashboard', permission: 'module:dashboard', active: true, defaultVisible: true },
  { id: 'repairs', permission: 'module:repairs', active: true, defaultVisible: true },
  { id: 'users', permission: 'users:manage', active: true, defaultVisible: true, legacyRestricted: true },
  { id: 'future', permission: 'module:future', active: true, defaultVisible: true }
];
const user = (id, permissions = ['module:dashboard', 'module:repairs', 'module:future']) =>
  ({ id, permissions, modulePermissionsEnabled: true });

function setup(initialUser = user('alice')) {
  let current = initialUser;
  const saved = new Map();
  let failSave = false;
  let failLoad = false;
  let loads = 0;
  const api = {
    getNavigation: async () => {
      loads++;
      if (failLoad) throw new Error('offline');
      return { navigation: catalog, preferences: { ...saved.get(current.id) } };
    },
    updateNavigation: async (id, visible) => {
      if (failSave) throw new Error('offline');
      saved.set(current.id, { ...saved.get(current.id), [id]: visible });
    },
    resetNavigation: async () => {
      if (failSave) throw new Error('offline');
      saved.delete(current.id);
    }
  };
  globalThis.navigationTest = { auth: { user: () => current }, api };
  const store = new NavigationPreferencesService();
  return {
    store, saved,
    switchUser: (next) => { current = next; globalThis.navigationEffect(); },
    failSave: (value) => { failSave = value; },
    failLoad: (value) => { failLoad = value; },
    loads: () => loads
  };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const ids = (items) => items.map((item) => item.id);

test('defaults, reactive visibility, persistence, isolation and reset', async () => {
  const fixture = setup();
  const { store } = fixture;
  await settle();
  assert.deepEqual(ids(store.visible()), ['dashboard', 'repairs', 'future']);
  const repairs = store.available().find((item) => item.id === 'repairs');
  await store.setVisible(repairs, false);
  assert.deepEqual(ids(store.visible()), ['dashboard', 'future']);
  assert.equal(fixture.loads(), 1);
  await store.setVisible(repairs, true);
  assert.deepEqual(ids(store.visible()), ['dashboard', 'repairs', 'future']);
  await store.setVisible(repairs, false);
  fixture.switchUser(null);
  assert.deepEqual(store.visible(), []);
  fixture.switchUser(user('bob'));
  await settle();
  assert.deepEqual(ids(store.visible()), ['dashboard', 'repairs', 'future']);
  fixture.switchUser(user('alice'));
  await settle();
  assert.deepEqual(ids(store.visible()), ['dashboard', 'future']);
  await store.reset();
  assert.deepEqual(ids(store.visible()), ['dashboard', 'repairs', 'future']);
  assert.equal(fixture.saved.has('alice'), false);
});

test('permission overrides visibility in enabled and legacy modes', async () => {
  const fixture = setup(user('alice', ['module:dashboard']));
  fixture.saved.set('alice', { repairs: true, users: true });
  await settle();
  assert.deepEqual(ids(fixture.store.available()), ['dashboard']);
  assert.deepEqual(ids(fixture.store.visible()), ['dashboard']);
  fixture.switchUser({ ...user('bob', []), modulePermissionsEnabled: false });
  await settle();
  assert.deepEqual(ids(fixture.store.available()), ['dashboard', 'repairs', 'future']);
});

test('failed save reconciles with server and failed reload hides unknown state until retry', async () => {
  const fixture = setup();
  const { store } = fixture;
  await settle();
  const repairs = store.available().find((item) => item.id === 'repairs');
  fixture.failSave(true);
  await store.setVisible(repairs, false);
  assert.equal(store.isVisible(repairs), true);
  assert.match(store.error(), /recuperado/);
  fixture.failLoad(true);
  await store.setVisible(repairs, false);
  assert.equal(store.loaded(), false);
  assert.deepEqual(store.visible(), []);
  assert.match(store.error(), /ni recuperar/);
  fixture.failLoad(false);
  fixture.failSave(false);
  await store.load();
  assert.equal(store.loaded(), true);
  assert.equal(store.isVisible(repairs), true);
});

test('late response for a previous account cannot populate the next account', async () => {
  const fixture = setup();
  await settle();
  let resolveSave;
  globalThis.navigationTest.api.updateNavigation = () => new Promise((resolve) => { resolveSave = resolve; });
  const pending = fixture.store.setVisible(fixture.store.available()[0], false);
  fixture.switchUser(user('bob'));
  await settle();
  resolveSave();
  await pending;
  assert.deepEqual(ids(fixture.store.visible()), ['dashboard', 'repairs', 'future']);
});

test('an old save cannot unlock a later session of the same account', async () => {
  const fixture = setup();
  await settle();
  const resolvers = [];
  globalThis.navigationTest.api.updateNavigation = () => new Promise((resolve) => resolvers.push(resolve));
  const first = fixture.store.setVisible(fixture.store.available()[0], false);
  fixture.switchUser(null);
  fixture.switchUser(user('alice'));
  await settle();
  const second = fixture.store.setVisible(fixture.store.available()[1], false);
  resolvers[0]();
  await first;
  assert.equal(fixture.store.saving(), true);
  resolvers[1]();
  await second;
  assert.equal(fixture.store.saving(), false);
});
