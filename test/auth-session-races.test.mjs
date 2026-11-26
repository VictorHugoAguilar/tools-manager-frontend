import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': `
    export const Injectable = () => (target) => target;
    export const inject = () => globalThis.authRaceApi;
    export const signal = (initial) => { let value = initial; const read = () => value; read.set = (next) => value = next; return read; };
  `,
  '@angular/common/http': 'export class HttpErrorResponse extends Error {}',
  rxjs: 'export const firstValueFrom = (value) => value;',
  api: 'export const AuthApiService = class {};'
};
const compiled = await build({
  entryPoints: ['src/app/services/auth.service.ts'], bundle: true, write: false,
  format: 'esm', platform: 'node', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'auth-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|@angular\/common\/http|rxjs)$/ },
        ({ path }) => ({ path, namespace: 'mock' }));
      plugin.onResolve({ filter: /auth-api\.service$/ }, () => ({ path: 'api', namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const { AuthService } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('a late initialization cannot restore a previous user after logout', async () => {
  let resolveUser;
  globalThis.authRaceApi = {
    currentUser: () => new Promise((resolve) => { resolveUser = resolve; }),
    logout: () => Promise.resolve()
  };
  const auth = new AuthService();
  const initial = auth.initialize();
  await auth.logout();
  resolveUser({ user: { id: 'previous' } });
  assert.equal(await initial, null);
  assert.equal(auth.user(), null);
});

test('a late refresh cannot overwrite the next account', async () => {
  let resolveUser;
  globalThis.authRaceApi = {
    currentUser: () => new Promise((resolve) => { resolveUser = resolve; })
  };
  const auth = new AuthService();
  auth.setUser({ id: 'previous' });
  const refresh = auth.refreshCurrentUser();
  auth.setUser({ id: 'next' });
  resolveUser({ user: { id: 'previous' } });
  assert.equal((await refresh).id, 'next');
  assert.equal(auth.user().id, 'next');
});
