import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/store.js';

const W = globalThis.WPP.store;

function mem(failWrites) {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
  };
}

function withTask(id, name) {
  const s = W.defaultState();
  s.tasks.push({ id: id, name: name, points: 5, start: '', deadline: '2026-12-05' });
  return s;
}

test('save reports failure instead of swallowing it', () => {
  const r = W.save(W.defaultState(), mem(true));
  assert.equal(r.ok, false);
  assert.match(r.message, /保存/);
});

test('save keeps the previous version as a backup', () => {
  const st = mem();
  W.save(withTask('t1', 'A'), st);
  W.save(withTask('t2', 'B'), st);
  const bak = JSON.parse(st.getItem('wpp.v1.bak'));
  assert.equal(bak.tasks[0].name, 'A');
});

test('an emptied state never overwrites a good backup', () => {
  const st = mem();
  W.save(withTask('t1', 'A'), st);
  W.save(W.defaultState(), st);
  const emptiedAgain = W.defaultState();
  emptiedAgain.history['2026-12-01'] = {};
  W.save(emptiedAgain, st);
  const bak = JSON.parse(st.getItem('wpp.v1.bak'));
  assert.equal(bak.tasks.length, 1);
  assert.equal(bak.tasks[0].name, 'A');
});

test('load recovers the backup when the main key is gone', () => {
  const st = mem();
  W.save(withTask('t1', 'A'), st);
  W.save(W.defaultState(), st);
  st.removeItem('wpp.v1');
  const r = W.loadWithStatus(st);
  assert.equal(r.recovered, true);
  assert.equal(r.state.tasks.length, 1);
  assert.equal(r.state.tasks[0].name, 'A');
});

test('load recovers the backup when the main key is corrupt', () => {
  const st = mem();
  W.save(withTask('t1', 'A'), st);
  W.save(W.defaultState(), st);
  st.setItem('wpp.v1', '{broken');
  const r = W.loadWithStatus(st);
  assert.equal(r.recovered, true);
  assert.equal(r.state.tasks[0].name, 'A');
});

test('storageUsable detects a store that refuses writes', () => {
  assert.equal(W.storageUsable(mem()), true);
  assert.equal(W.storageUsable(mem(true)), false);
});

test('lastExportAt survives a round trip', () => {
  const s = W.defaultState();
  s.lastExportAt = '2026-12-01T09:00:00.000Z';
  const r = W.importJSON(W.exportJSON(s));
  assert.equal(r.state.lastExportAt, '2026-12-01T09:00:00.000Z');
});
