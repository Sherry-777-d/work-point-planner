import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/store.js';
import '../src/commands.js';

const S = globalThis.WPP.scheduler;
const W = globalThis.WPP.store;
const P = globalThis.WPP.commands.parse;
const base = { baseline: 5, step: 1, bufferDays: 0, overrides: {} };
const plan = (tasks, extra = {}) =>
  S.plan({ today: '2026-12-01', tasks, done: {}, settings: base, ...extra });

test('a task is not scheduled before its start date', () => {
  const p = plan([{ id: 't1', name: 'A', points: 6, start: '2026-12-04', deadline: '2026-12-06' }]);
  assert.equal(p.days.length, 6);
  for (const d of p.days.slice(0, 3)) assert.equal(d.total, 0);
  for (const d of p.days.slice(3, 6)) assert.equal(d.total, 2);
});

test('a late narrow window is not starved by an earlier long task', () => {
  const p = plan([
    { id: 't1', name: 'A', points: 50, deadline: '2026-12-20' },
    { id: 't2', name: 'B', points: 6, start: '2026-12-18', deadline: '2026-12-20' },
  ]);
  let got = 0;
  for (const d of p.days) {
    if (d.date < '2026-12-18') continue;
    for (const it of d.items) if (it.taskId === 't2') got += it.points;
  }
  assert.equal(got, 6);
});

test('a window too short for the points is reported', () => {
  const p = plan([{ id: 't1', name: 'A', points: 9, start: '2026-12-05', deadline: '2026-12-05' }]);
  assert.equal(p.shortfalls.length, 1);
  assert.equal(p.shortfalls[0].gap, 4);
  assert.equal(p.shortfalls[0].available, 5);
});

test('start later than deadline is ignored rather than crashing', () => {
  const p = plan([{ id: 't1', name: 'A', points: 5, start: '2026-12-10', deadline: '2026-12-05' }]);
  assert.equal(p.days.length, 0);
  assert.equal(p.shortfalls.length, 0);
});

test('a task without start still schedules from today', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-12-02' }]);
  assert.equal(p.days[0].total, 5);
});

test('import keeps a valid start and rejects an invalid one', () => {
  const ok = W.importJSON(
    JSON.stringify({
      version: 2,
      tasks: [
        { id: 't1', name: 'A', points: 5, start: '2026-12-03', deadline: '2026-12-05' },
        { id: 't2', name: 'B', points: 5, start: '2026/12/03', deadline: '2026-12-05' },
        { id: 't3', name: 'C', points: 5, start: '2026-12-09', deadline: '2026-12-05' },
      ],
    })
  );
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.state.tasks.map((t) => t.id), ['t1']);
  assert.equal(ok.state.tasks[0].start, '2026-12-03');
});

test('加 parses a range with 至', () => {
  assert.deepEqual(P('加 写报告 8 12/5至12/10', { today: '2026-12-01' }).action, {
    type: 'add',
    name: '写报告',
    points: 8,
    start: '2026-12-05',
    deadline: '2026-12-10',
  });
});

test('加 parses a range with ~', () => {
  const r = P('加 写报告 8 12/5~12/10', { today: '2026-12-01' });
  assert.equal(r.ok, true);
  assert.equal(r.action.start, '2026-12-05');
  assert.equal(r.action.deadline, '2026-12-10');
});

test('a reversed range is rejected', () => {
  const r = P('加 写报告 8 12/10至12/5', { today: '2026-12-01' });
  assert.equal(r.ok, false);
  assert.match(r.message, /日期/);
});

test('a single date still means deadline only', () => {
  const r = P('加 写报告 8 12/5', { today: '2026-12-01' });
  assert.equal(r.action.start, undefined);
  assert.equal(r.action.deadline, '2026-12-05');
});
