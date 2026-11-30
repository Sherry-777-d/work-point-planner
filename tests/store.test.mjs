import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/store.js';

const W = globalThis.WPP.store;
const mem = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};

test('defaultState has the documented shape', () => {
  const s = W.defaultState();
  assert.equal(s.version, 2);
  assert.deepEqual(s.settings, { baseline: 5, step: 1, bufferDays: 0 });
  assert.deepEqual(s.tasks, []);
});

test('save then load round-trips', () => {
  const st = mem();
  const s = W.defaultState();
  s.tasks.push({ id: 't1', name: 'A', points: 10, start: '', deadline: '2026-12-05' });
  W.save(s, st);
  assert.deepEqual(W.load(st), s);
});

test('load falls back to a default state on corrupt data', () => {
  const st = mem();
  st.setItem('wpp.v1', '{not json');
  assert.deepEqual(W.load(st), W.defaultState());
});

test('totalDone sums every date for one task', () => {
  assert.equal(W.totalDone({ '2026-12-01': { t1: 2 }, '2026-12-02': { t1: 1.5 } }, 't1'), 3.5);
  assert.equal(W.totalDone({}, 't1'), 0);
});

test('snapshotOnce never overwrites an existing day', () => {
  const s = W.defaultState();
  W.snapshotOnce(s, '2026-12-01', [{ taskId: 't1', points: 2 }]);
  W.snapshotOnce(s, '2026-12-01', [{ taskId: 't1', points: 9 }]);
  assert.deepEqual(s.history['2026-12-01'], { t1: 2 });
});

test('export then import round-trips', () => {
  const s = W.defaultState();
  s.tasks.push({ id: 't1', name: 'A', points: 10, start: '', deadline: '2026-12-05' });
  const r = W.importJSON(W.exportJSON(s));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.tasks, s.tasks);
});

test('import rejects malformed or foreign JSON', () => {
  assert.equal(W.importJSON('{oops').ok, false);
  assert.equal(W.importJSON('{"version":99}').ok, false);
  assert.equal(W.importJSON('[]').ok, false);
});

test('newId is unique across calls', () => {
  const s = W.defaultState();
  const a = W.newId(s), b = W.newId(s);
  assert.notEqual(a, b);
});
