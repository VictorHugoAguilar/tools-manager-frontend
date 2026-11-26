import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': 'export const inject = (token) => globalThis.guardTest[token];',
  '@angular/router': "export const Router = 'router';",
  auth: "export const AuthService = 'auth';"
};
const compiled = await build({
  entryPoints: ['src/app/guards/auth.guard.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{
    name: 'guard-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|@angular\/router)$/ },
        ({ path }) => ({ path, namespace: 'mock' }));
      plugin.onResolve({ filter: /auth\.service$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const { moduleGuard } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const route = { data: { moduleId: 'repairs' } };
const state = { url: '/arreglos' };

function setup(auth) {
  globalThis.guardTest = {
    auth,
    router: { createUrlTree: (segments, options) => ({ segments, ...options }) }
  };
}

test('legacy navigation does not refresh, while enabled navigation rechecks permissions', async () => {
  let refreshes = 0;
  setup({
    initialize: async () => ({ modulePermissionsEnabled: false }),
    refreshCurrentUser: async () => { refreshes++; }
  });
  assert.equal(await moduleGuard(route, state), true);
  assert.equal(refreshes, 0);
  setup({
    initialize: async () => ({ modulePermissionsEnabled: true }),
    refreshCurrentUser: async () => { refreshes++; return { modulePermissionsEnabled: true }; },
    canAccessModule: () => false
  });
  assert.deepEqual(await moduleGuard(route, state), {
    segments: ['/acceso-denegado'], queryParams: { returnUrl: '/arreglos' }
  });
  assert.equal(refreshes, 1);
});

test('missing session and network failure redirect distinctly to login', async () => {
  setup({ initialize: async () => null });
  assert.deepEqual(await moduleGuard(route, state), {
    segments: ['/login'], queryParams: { returnUrl: '/arreglos' }
  });
  setup({ initialize: async () => { throw new Error('offline'); } });
  assert.deepEqual(await moduleGuard(route, state), {
    segments: ['/login'], queryParams: { returnUrl: '/arreglos', sessionCheck: 'failed' }
  });
});
