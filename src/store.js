(function (g) {
  'use strict';

  const KEY = 'wpp.v1';

  function defaultState() {
    return {
      version: 1,
      seq: 0,
      settings: { baseline: 5, step: 0.5, bufferDays: 0 },
      tasks: [],
      capacityOverrides: {},
      logs: {},
      history: {},
    };
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function normalize(obj) {
    if (!isPlainObject(obj)) return null;
    if (obj.version !== 1) return null;
    if (!Array.isArray(obj.tasks)) return null;
    const s = defaultState();
    s.seq = Number(obj.seq) || 0;
    if (isPlainObject(obj.settings)) {
      s.settings = {
        baseline: Number(obj.settings.baseline),
        step: Number(obj.settings.step),
        bufferDays: Number(obj.settings.bufferDays) || 0,
      };
      if (!isFinite(s.settings.baseline)) s.settings.baseline = 5;
      if (!(s.settings.step > 0)) s.settings.step = 0.5;
    }
    s.tasks = obj.tasks;
    if (isPlainObject(obj.capacityOverrides)) s.capacityOverrides = obj.capacityOverrides;
    if (isPlainObject(obj.logs)) s.logs = obj.logs;
    if (isPlainObject(obj.history)) s.history = obj.history;
    return s;
  }

  function load(storage) {
    try {
      const raw = storage.getItem(KEY);
      if (!raw) return defaultState();
      return normalize(JSON.parse(raw)) || defaultState();
    } catch (e) {
      return defaultState();
    }
  }

  function save(state, storage) {
    try {
      storage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('保存失败', e);
    }
  }

  function newId(state) {
    state.seq = (Number(state.seq) || 0) + 1;
    let id = 't' + state.seq;
    const taken = {};
    state.tasks.forEach(function (t) {
      taken[t.id] = true;
    });
    while (taken[id]) {
      state.seq += 1;
      id = 't' + state.seq;
    }
    return id;
  }

  function totalDone(logs, taskId) {
    let sum = 0;
    Object.keys(logs || {}).forEach(function (date) {
      const day = logs[date] || {};
      sum += Number(day[taskId]) || 0;
    });
    return Number(sum.toFixed(4));
  }

  function snapshotOnce(state, date, items) {
    state.history = state.history || {};
    if (state.history[date]) return;
    const snap = {};
    (items || []).forEach(function (it) {
      snap[it.taskId] = it.points;
    });
    state.history[date] = snap;
  }

  function exportJSON(state) {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return { ok: false, message: '这个文件不是有效的 JSON' };
    }
    const s = normalize(parsed);
    if (!s) return { ok: false, message: '这个文件不是本程序导出的数据' };
    return { ok: true, state: s };
  }

  g.WPP = g.WPP || {};
  g.WPP.store = {
    KEY: KEY,
    defaultState: defaultState,
    load: load,
    save: save,
    newId: newId,
    totalDone: totalDone,
    snapshotOnce: snapshotOnce,
    exportJSON: exportJSON,
    importJSON: importJSON,
  };
})(typeof window !== 'undefined' ? window : globalThis);
