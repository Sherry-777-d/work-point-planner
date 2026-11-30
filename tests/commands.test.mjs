import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/commands.js';

const P = globalThis.WPP.commands.parse;
const ctx = { today: '2026-12-01' };

test('加 with points and date', () => {
  assert.deepEqual(P('加 写报告 8 12/5', ctx), {
    ok: true,
    action: { type: 'add', name: '写报告', points: 8, start: undefined, deadline: '2026-12-05' },
  });
});

test('加 without a date leaves deadline undefined', () => {
  assert.deepEqual(P('加 综述 8', ctx), {
    ok: true,
    action: { type: 'add', name: '综述', points: 8, start: undefined, deadline: undefined },
  });
});

test('relative date words resolve against today', () => {
  const r = P('加 读书 3 明天', ctx);
  assert.equal(r.action.deadline, '2026-12-02');
});

test('edit keeps unspecified fields undefined', () => {
  assert.deepEqual(P('改 写报告 10', ctx).action, {
    type: 'edit', name: '写报告', points: 10, start: undefined, deadline: undefined,
  });
  assert.deepEqual(P('改 写报告 12/9', ctx).action, {
    type: 'edit', name: '写报告', points: undefined, start: undefined, deadline: '2026-12-09',
  });
});

test('delete, capacity and baseline', () => {
  assert.deepEqual(P('删 写报告', ctx).action, { type: 'delete', name: '写报告' });
  assert.deepEqual(P('容量 12/3 2', ctx).action, { type: 'capacity', date: '2026-12-03', points: 2 });
  assert.deepEqual(P('基准 4', ctx).action, { type: 'baseline', points: 4 });
});

test('done can omit the amount', () => {
  assert.deepEqual(P('完成 写报告 3', ctx).action, { type: 'done', name: '写报告', points: 3 });
  assert.deepEqual(P('完成 写报告', ctx).action, { type: 'done', name: '写报告', points: undefined });
});

test('english aliases work', () => {
  assert.equal(P('add A 3 12/5', ctx).action.type, 'add');
  assert.equal(P('cap 12/3 2', ctx).action.type, 'capacity');
});

test('help', () => {
  assert.deepEqual(P('帮助', ctx), { ok: true, action: { type: 'help' } });
});

test('bad input returns ok:false with a hint', () => {
  assert.equal(P('', ctx).ok, false);
  assert.equal(P('胡扯 123', ctx).ok, false);
  assert.equal(P('加', ctx).ok, false);
  assert.equal(P('加 写报告 abc', ctx).ok, false);
  assert.equal(P('加 写报告 8 13/45', ctx).ok, false);
  assert.equal(P('容量 12/3', ctx).ok, false);
  assert.match(P('加 写报告 abc', ctx).message, /点数/);
});
