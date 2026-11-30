import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/store.js';

const S = globalThis.WPP.scheduler;
const W = globalThis.WPP.store;
const base = { baseline: 5, step: 0.5, bufferDays: 0, overrides: {} };

test('a task without a deadline does not hang or corrupt the calendar', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 5 }],
    done: {},
    settings: base,
  });
  assert.equal(p.days.length, 0);
  assert.equal(p.remaining.t1, 5);
});

test('a non-ISO deadline is ignored rather than parsed into a NaN date', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 5, deadline: '2026/12/05' }],
    done: {},
    settings: base,
  });
  assert.equal(p.days.length, 0);
});

test('an infinite capacity override never produces Infinity or NaN', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 5, deadline: '2026-12-02' }],
    done: {},
    settings: { ...base, overrides: { '2026-12-01': Infinity, '2026-12-02': '1e999' } },
  });
  for (const d of p.days) assert.ok(Number.isFinite(d.total));
  assert.equal(p.days[0].capacity, 0);
});

test('an infeasible plan never exceeds the daily capacity', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 30, deadline: '2026-12-05' }],
    done: {},
    settings: base,
  });
  assert.equal(p.shortfalls.length, 1);
  for (const d of p.days) {
    assert.ok(d.total <= d.capacity, d.date + ' total ' + d.total + ' > cap ' + d.capacity);
  }
});

test('normalize drops tasks with a missing or malformed deadline', () => {
  const r = W.importJSON(
    JSON.stringify({
      version: 1,
      tasks: [
        { id: 't1', name: 'A', points: 5 },
        { id: 't2', name: 'B', points: 5, deadline: '2026/12/05' },
        { id: 't3', name: 'C', points: 5, deadline: '2026-12-05' },
      ],
    })
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.tasks.map((t) => t.id), ['t3']);
});

test('loadWithStatus reports corrupt storage', () => {
  const mem = (v) => ({ getItem: () => v, setItem() {}, removeItem() {} });
  assert.equal(W.loadWithStatus(mem('{broken')).corrupt, true);
  assert.equal(W.loadWithStatus(mem(JSON.stringify(W.defaultState()))).corrupt, false);
  assert.equal(W.loadWithStatus(mem(null)).corrupt, false);
});
