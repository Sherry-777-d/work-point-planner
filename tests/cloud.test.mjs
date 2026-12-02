import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/store.js';
import '../src/cloud.js';

const C = globalThis.WPP.cloud;
const S = globalThis.WPP.store;

function mem() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function stateWith(name) {
  const s = S.defaultState();
  s.tasks.push({ id: 't1', name: name, points: 5, start: '', deadline: '2026-12-05' });
  return s;
}

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('unexpected call ' + url);
    return next;
  };
  fn.calls = calls;
  return fn;
}

test('config round-trips through storage', () => {
  const st = mem();
  const cfg = { token: 'ghp_x', gistId: 'abc', lastSync: '', lastError: '' };
  C.saveConfig(cfg, st);
  assert.deepEqual(C.loadConfig(st), cfg);
});

test('loadConfig falls back to empty on junk', () => {
  const st = mem();
  st.setItem('wpp.cloud', '{bad');
  assert.deepEqual(C.loadConfig(st), C.emptyConfig());
});

test('push without token refuses', async () => {
  const r = await C.push(stateWith('A'), C.emptyConfig(), async () => {});
  assert.equal(r.ok, false);
});

test('push creates a private gist when there is no gistId', async () => {
  const f = fakeFetch([{ ok: true, status: 201, json: async () => ({ id: 'newgist' }) }]);
  const r = await C.push(stateWith('A'), { token: 't', gistId: '', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, true);
  assert.equal(r.gistId, 'newgist');
  const call = f.calls[0];
  assert.equal(call.url, 'https://api.github.com/gists');
  assert.equal(call.init.method, 'POST');
  const body = JSON.parse(call.init.body);
  assert.equal(body.public, false);
  assert.match(body.files['wpp-backup.json'].content, /"A"/);
});

test('push patches the existing gist', async () => {
  const f = fakeFetch([{ ok: true, status: 200, json: async () => ({ id: 'g1' }) }]);
  const r = await C.push(stateWith('B'), { token: 't', gistId: 'g1', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, true);
  assert.equal(f.calls[0].url, 'https://api.github.com/gists/g1');
  assert.equal(f.calls[0].init.method, 'PATCH');
});

test('push explains an invalid token', async () => {
  const f = fakeFetch([{ ok: false, status: 401, json: async () => ({}) }]);
  const r = await C.push(stateWith('A'), { token: 'bad', gistId: '', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, false);
  assert.match(r.message, /token/);
});

test('findGist locates the backup by its file name', async () => {
  const f = fakeFetch([
    {
      ok: true,
      status: 200,
      json: async () => [
        { id: 'other', files: { 'x.txt': {} } },
        { id: 'g1', files: { 'wpp-backup.json': {} } },
      ],
    },
  ]);
  const r = await C.findGist({ token: 't', gistId: '', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, true);
  assert.equal(r.gistId, 'g1');
});

test('findGist reports when the account has no backup', async () => {
  const f = fakeFetch([{ ok: true, status: 200, json: async () => [] }]);
  const r = await C.findGist({ token: 't', gistId: '', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, false);
  assert.match(r.message, /没有找到/);
});

test('pull restores the saved state', async () => {
  const content = S.exportJSON(stateWith('恢复我'));
  const f = fakeFetch([
    { ok: true, status: 200, json: async () => ({ files: { 'wpp-backup.json': { content } }, updated_at: '2026-12-02T01:00:00Z' }) },
  ]);
  const r = await C.pull({ token: 't', gistId: 'g1', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, true);
  assert.equal(r.state.tasks[0].name, '恢复我');
});

test('pull downloads raw content when the API truncates it', async () => {
  const content = S.exportJSON(stateWith('长内容'));
  const f = fakeFetch([
    { ok: true, status: 200, json: async () => ({ files: { 'wpp-backup.json': { content: '', truncated: true, raw_url: 'https://gist.example/raw' } } }) },
    { ok: true, status: 200, text: async () => content },
  ]);
  const r = await C.pull({ token: 't', gistId: 'g1', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, true);
  assert.equal(r.state.tasks[0].name, '长内容');
});

test('pull reports a missing backup file', async () => {
  const f = fakeFetch([{ ok: true, status: 200, json: async () => ({ files: {} }) }]);
  const r = await C.pull({ token: 't', gistId: 'g1', lastSync: '', lastError: '' }, f);
  assert.equal(r.ok, false);
});
