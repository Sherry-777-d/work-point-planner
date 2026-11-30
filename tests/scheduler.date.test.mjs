import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';

const S = globalThis.WPP.scheduler;

test('addDays crosses month and year boundaries', () => {
  assert.equal(S.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(S.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(S.addDays('2026-12-01', 0), '2026-12-01');
});

test('diffDays counts whole days', () => {
  assert.equal(S.diffDays('2026-12-01', '2026-12-10'), 9);
  assert.equal(S.diffDays('2026-12-10', '2026-12-01'), -9);
});

test('capacityOf uses override when present, else baseline', () => {
  const settings = { baseline: 5, overrides: { '2026-12-03': 2, '2026-12-04': 0 } };
  assert.equal(S.capacityOf('2026-12-02', settings), 5);
  assert.equal(S.capacityOf('2026-12-03', settings), 2);
  assert.equal(S.capacityOf('2026-12-04', settings), 0);
});

test('capacityOf never returns negative', () => {
  assert.equal(S.capacityOf('2026-12-03', { baseline: 5, overrides: { '2026-12-03': -3 } }), 0);
});

test('roundToStep rounds to nearest step', () => {
  assert.equal(S.roundToStep(2.4, 0.5), 2.5);
  assert.equal(S.roundToStep(2.2, 0.5), 2);
  assert.equal(S.roundToStep(2.6, 1), 3);
  assert.equal(S.roundToStep(0, 0.5), 0);
});
