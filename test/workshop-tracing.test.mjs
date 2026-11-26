import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  '@angular/core': `
    export const DestroyRef = 'destroy';
    export const ChangeDetectionStrategy = { OnPush: 0 };
    export const Component = () => (target) => target;
    export const inject = (token) => globalThis.workshopTest[token];
    export const input = { required: () => () => globalThis.workshopTest.snapshot };
    export const computed = (fn) => fn;
    export const signal = (initial) => {
      let value = initial;
      const read = () => value;
      read.set = (next) => { value = next; };
      return read;
    };
  `,
  '@angular/core/rxjs-interop': `export const takeUntilDestroyed = () => (value) => value;`,
  '@angular/common': `export const CommonModule = {};`,
  '@angular/common/http': `export const HttpClient = 'http'; export class HttpErrorResponse extends Error {}`,
  '@angular/router': `export const RouterLink = {};`,
  auth: `export const AuthService = 'auth';`,
  category: `export const WorkshopMaterialCategoryStoreService = 'category';`,
  environment: `export const environment = { apiUrl: 'http://api.example' };`
};
const compiled = await build({
  entryPoints: ['src/app/components/workshop-tracing.component.ts'],
  bundle: true, write: false, format: 'esm', platform: 'node',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  plugins: [{
    name: 'workshop-tracing-mocks',
    setup(plugin) {
      plugin.onResolve({ filter: /^(?:@angular\/core|@angular\/core\/rxjs-interop|@angular\/common|@angular\/common\/http|@angular\/router)$/ },
        ({ path }) => ({ path, namespace: 'mock' }));
      plugin.onResolve({ filter: /auth\.service$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      plugin.onResolve({ filter: /workshop-material-category-store\.service$/ }, () => ({ path: 'category', namespace: 'mock' }));
      plugin.onResolve({ filter: /environments\/environment$/ }, () => ({ path: 'environment', namespace: 'mock' }));
      plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path], loader: 'js' }));
    }
  }]
});
const source = compiled.outputFiles[0].text;
const { WorkshopTracingComponent } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('workshop history selects categories, paginates and supports deleted ids', () => {
  const calls = [];
  const observers = [];
  globalThis.workshopTest = {
    destroy: {}, auth: {},
    category: { categories: () => [{ id: 'cat', name: 'Tornillos' }] },
    snapshot: { shelves: [{ id: 'shelf', name: 'S1' }], levels: [], organizers: [], compartments: [], materials: [] },
    http: { get(url) {
      calls.push(url);
      return { pipe() { return this; }, subscribe(observer) { observers.push(observer); return { unsubscribe() {} }; } };
    } }
  };
  const component = new WorkshopTracingComponent();
  assert.equal(component.describeEvent('workshop.materials.updated'), 'Material modificado');
  assert.deepEqual(component.changes({ changesBefore: { quantity: 1 }, changesAfter: { quantity: 2 } }),
    [{ label: 'Cantidad', before: '1', after: '2' }]);
  assert.deepEqual(component.options().map((option) => option.id), ['entity|shelf', 'category|cat']);
  component.selectOption('category|cat');
  component.load();
  assert.match(calls[0], /\/cat\/history\?type=category$/);
  observers[0].next({ events: [{ eventId: 'one' }], nextCursor: 'cursor' });
  component.loadMore();
  assert.match(calls[1], /type=category&cursor=cursor/);
  observers[1].next({ events: [{ eventId: 'two' }], nextCursor: null });
  assert.deepEqual(component.events().map((event) => event.eventId), ['one', 'two']);
  component.selectType('entity');
  component.selectId('deleted-id');
  component.selectEnvironment('current');
  component.load();
  assert.match(calls[2], /\/deleted-id\/history\?environment=current$/);
  assert.equal(component.events(), null);
});
