import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';

const S = globalThis.WPP.scheduler;
const base = { baseline: 5, step: 0.5, bufferDays: 0, overrides: {} };
const plan = (tasks, extra = {}) => S.plan({ today: '2026-12-01', tasks, done: {}, settings: base, ...extra });

test('a feasible plan reports no shortfall', () => {
  const p = plan([{ id: 't1', name: 'A', points: 20, deadline: '2026-12-05' }]);
  assert.equal(p.shortfalls.length, 0);
});

test('detects a real over-subscription', () => {
  const p = plan([{ id: 't1', name: 'A', points: 30, deadline: '2026-12-05' }]);
  assert.deepEqual(p.shortfalls, [
    { deadline: '2026-12-05', need: 30, available: 25, gap: 5 },
  ]);
});

test('overdue tasks are listed separately and excluded from shortfalls', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-11-29' }]);
  assert.deepEqual(p.overdue, [{ taskId: 't1', remaining: 10 }]);
  assert.equal(p.shortfalls.length, 0);
  assert.equal(p.days.length, 0);
});

test('a zero-capacity day receives nothing', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-12-03' }], {
    settings: { ...base, overrides: { '2026-12-02': 0 } },
  });
  assert.equal(p.days[1].total, 0);
  assert.equal(p.days[0].total, 5);
  assert.equal(p.days[2].total, 5);
});

test('bufferDays pulls the whole schedule forward', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-12-05' }], {
    settings: { ...base, bufferDays: 1 },
  });
  assert.equal(p.days.length, 4);
  assert.equal(p.days[3].date, '2026-12-04');
  assert.equal(p.days[0].total, 2.5);
});

test('negative or zero points never produce NaN', () => {
  const p = plan([{ id: 't1', name: 'A', points: 0, deadline: '2026-12-05' }]);
  assert.equal(p.days.length, 0);
  for (const d of p.days) assert.ok(Number.isFinite(d.total));
});
