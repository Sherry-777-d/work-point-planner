import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';

const S = globalThis.WPP.scheduler;
const base = { baseline: 5, step: 0.5, bufferDays: 0, overrides: {} };
const plan = (tasks, extra = {}) => S.plan({ today: '2026-12-01', tasks, done: {}, settings: base, ...extra });

test('single task spreads evenly across the window', () => {
  const p = plan([{ id: 't1', name: 'A', points: 30, deadline: '2026-12-10' }]);
  assert.equal(p.days.length, 10);
  assert.equal(p.days[0].date, '2026-12-01');
  for (const d of p.days) assert.equal(d.total, 3);
});

test('two tasks: earlier deadline gets capacity first', () => {
  const p = plan([
    { id: 't1', name: 'A', points: 10, deadline: '2026-12-05' },
    { id: 't2', name: 'B', points: 20, deadline: '2026-12-10' },
  ]);
  for (let i = 0; i < 5; i++) {
    assert.equal(item(p.days[i], 't1'), 2);
    assert.equal(item(p.days[i], 't2'), 1.5);
  }
  for (let i = 5; i < 10; i++) {
    assert.equal(item(p.days[i], 't1'), 0);
    assert.equal(item(p.days[i], 't2'), 2.5);
  }
});

test('an urgent task is not starved by a long one', () => {
  const p = plan([
    { id: 't1', name: 'A', points: 10, deadline: '2026-12-02' },
    { id: 't2', name: 'B', points: 40, deadline: '2026-12-10' },
  ]);
  assert.equal(item(p.days[0], 't1'), 5);
  assert.equal(item(p.days[0], 't2'), 0);
  assert.equal(item(p.days[2], 't2'), 5);
});

test('rounding keeps the total exactly equal to remaining', () => {
  const p = plan([{ id: 't1', name: 'A', points: 7, deadline: '2026-12-03' }]);
  const sum = p.days.reduce((s, d) => s + d.total, 0);
  assert.equal(sum, 7);
  assert.deepEqual(p.days.map((d) => d.total), [2.5, 2.5, 2]);
});

test('already finished points are subtracted', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 10, deadline: '2026-12-02' }],
    done: { t1: 6 },
    settings: base,
  });
  assert.equal(p.remaining.t1, 4);
  assert.equal(p.days[0].total, 2);
});

function item(day, taskId) {
  const it = day.items.find((x) => x.taskId === taskId);
  return it ? it.points : 0;
}
