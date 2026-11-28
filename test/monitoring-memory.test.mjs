import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/app/pages/monitoring/monitoring-memory.ts'], bundle: true, write: false,
  format: 'esm', platform: 'node'
});
const { buildMemoryView, memoryLevel, sparklinePoints } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

const thresholds = { warnRatio: 0.7, criticalRatio: 0.85 };
const memory = (heapRatio, growth = 1.5, recent = [10, 20, 15]) => ({
  service: 'api', samples: 3, alerts: 0, thresholds, growthMbPerMinute: growth,
  current: { rssMb: 1, heapUsedMb: 1, heapTotalMb: 1, heapLimitMb: 256, heapAvailableMb: 255, externalMb: 0, arrayBuffersMb: 0, heapRatio },
  recentHeapUsedMb: recent
});

test('the level follows the backend thresholds', () => {
  assert.equal(memoryLevel(0.5, thresholds), 'ok');
  assert.equal(memoryLevel(0.7, thresholds), 'warning');
  assert.equal(memoryLevel(0.85, thresholds), 'critical');
});

test('the view reports percentage, growth and bounded sparkline', () => {
  const view = buildMemoryView(memory(0.9123));
  assert.equal(view.level, 'critical');
  assert.equal(view.percent, 91.2);
  assert.equal(view.growthLabel, '+1.5 MB/min');
  assert.equal(view.sparkline.split(' ').length, 3);
  assert.equal(buildMemoryView(memory(0.1, null, [5])).growthLabel, 'Sin datos suficientes');
  assert.equal(sparklinePoints([5]), '');
  assert.equal(sparklinePoints([4, 4, 4]).split(' ').length, 3);
});

test('missing samples produce no view', () => {
  assert.equal(buildMemoryView({ ...memory(0.1), current: null }), null);
});
