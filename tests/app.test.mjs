import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/store.js';
import '../src/commands.js';
import '../src/app.js';

const A = globalThis.WPP.app;

function fresh() {
  A.state = globalThis.WPP.store.defaultState();
  A.state.tasks = [{ id: 't1', name: 'A', points: 40, deadline: '2026-12-05' }];
  A.today = '2026-12-01';
  A.plan = { remaining: { t1: 40 } };
}

test('完成 without an amount is refused when the task is not planned today', () => {
  fresh();
  const r = A.applyAction({ type: 'done', name: 'A' });
  assert.equal(r.ok, false);
  assert.match(r.message, /点数/);
  assert.deepEqual(A.state.logs, {});
});

test('undo clears today\'s completion for a task', () => {
  fresh();
  A.state.logs['2026-12-01'] = { t1: 2 };
  const r = A.applyAction({ type: 'undo', taskId: 't1' });
  assert.equal(r.ok, true);
  assert.equal(A.state.logs['2026-12-01'].t1, undefined);
});

test('undo on a task with nothing logged reports an error', () => {
  fresh();
  const r = A.applyAction({ type: 'undo', taskId: 't1' });
  assert.equal(r.ok, false);
});

test("完成 without an amount logs exactly today's planned points", () => {
  fresh();
  A.state.history['2026-12-01'] = { t1: 2 };
  const r = A.applyAction({ type: 'done', name: 'A' });
  assert.equal(r.ok, true);
  assert.equal(A.state.logs['2026-12-01'].t1, 2);
});
