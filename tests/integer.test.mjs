import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/store.js';
import '../src/commands.js';

const S = globalThis.WPP.scheduler;
const W = globalThis.WPP.store;

test('default step is one whole point', () => {
  const s = W.defaultState();
  assert.equal(s.version, 2);
  assert.equal(s.settings.step, 1);
});

test('version 1 data migrates to whole-point steps', () => {
  const v1 = {
    version: 1,
    settings: { baseline: 5, step: 0.5, bufferDays: 0 },
    tasks: [{ id: 't1', name: 'A', points: 10, deadline: '2026-12-05' }],
    capacityOverrides: {},
    logs: { '2026-12-01': { t1: 1.5 } },
    history: {},
  };
  const r = W.importJSON(JSON.stringify(v1));
  assert.equal(r.ok, true);
  assert.equal(r.state.version, 2);
  assert.equal(r.state.settings.step, 1);
  assert.equal(r.state.logs['2026-12-01'].t1, 2);
});

test('plan with step 1 allocates whole points only', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [
      { id: 't1', name: 'A', points: 7, deadline: '2026-12-05' },
      { id: 't2', name: 'B', points: 4, deadline: '2026-12-03' },
    ],
    done: {},
    settings: { baseline: 5, step: 1, bufferDays: 0, overrides: {} },
  });
  for (const d of p.days) {
    for (const it of d.items) assert.equal(it.points, Math.round(it.points));
    assert.equal(d.total, Math.round(d.total));
  }
});

test('leftover fractional points from old data still schedule as whole points', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 8, deadline: '2026-12-04' }],
    done: { t1: 1.5 },
    settings: { baseline: 5, step: 1, bufferDays: 0, overrides: {} },
  });
  for (const d of p.days) {
    for (const it of d.items) assert.equal(it.points, Math.round(it.points));
  }
});

test('步长 command changes the granularity', () => {
  const r = globalThis.WPP.commands.parse('步长 2', { today: '2026-12-01' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.action, { type: 'step', points: 2 });
});

test('步长 rejects zero or non-numeric input', () => {
  assert.equal(globalThis.WPP.commands.parse('步长 0', { today: '2026-12-01' }).ok, false);
  assert.equal(globalThis.WPP.commands.parse('步长 半', { today: '2026-12-01' }).ok, false);
});
