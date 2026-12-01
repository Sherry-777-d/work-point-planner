(function (g) {
  'use strict';

  const KEY = 'wpp.v1';
  const BAK = 'wpp.v1.bak';
  const CANARY = 'wpp.canary';

  function defaultState() {
    return {
      version: 2,
      seq: 0,
      settings: { baseline: 5, step: 1, bufferDays: 0 },
      tasks: [],
      capacityOverrides: {},
      logs: {},
      history: {},
      lastExportAt: '',
    };
  }

  function storageUsable(storage) {
    if (!storage) return false;
    try {
      storage.setItem(CANARY, '1');
      const v = storage.getItem(CANARY);
      storage.removeItem(CANARY);
      return v === '1';
    } catch (e) {
      return false;
    }
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function isValidDeadline(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const p = s.split('-').map(Number);
    const dt = new Date(p[0], p[1] - 1, p[2], 12);
    return dt.getFullYear() === p[0] && dt.getMonth() === p[1] - 1 && dt.getDate() === p[2];
  }

  function validTask(t) {
    return (
      isPlainObject(t) &&
      typeof t.id === 'string' &&
      t.id.length > 0 &&
      typeof t.name === 'string' &&
      t.name.length > 0 &&
      isFinite(Number(t.points)) &&
      Number(t.points) > 0 &&
      isValidDeadline(t.deadline) &&
      (t.start == null || t.start === '' || (typeof t.start === 'string' && isValidDeadline(t.start))) &&
      (!t.start || t.start <= t.deadline)
    );
  }

  function normalize(obj) {
    if (!isPlainObject(obj)) return null;
    if (obj.version !== 1 && obj.version !== 2) return null;
    if (!Array.isArray(obj.tasks)) return null;
    const legacy = obj.version === 1;
    const s = defaultState();
    s.seq = Number(obj.seq) || 0;
    if (isPlainObject(obj.settings)) {
      s.settings = {
        baseline: Number(obj.settings.baseline),
        step: Number(obj.settings.step),
        bufferDays: Number(obj.settings.bufferDays) || 0,
      };
      if (!isFinite(s.settings.baseline)) s.settings.baseline = 5;
      if (!(s.settings.step > 0) || !isFinite(s.settings.step)) s.settings.step = 1;
    }
    // v1 没有改步长的入口，存着的 0.5 只是旧默认值，统一升级为整点。
    if (legacy) s.settings.step = 1;
    s.tasks = obj.tasks.filter(validTask).map(function (t) {
      return {
        id: t.id,
        name: t.name,
        points: Number(t.points),
        start: t.start || '',
        deadline: t.deadline,
      };
    });
    if (isPlainObject(obj.capacityOverrides)) s.capacityOverrides = obj.capacityOverrides;
    if (isPlainObject(obj.logs)) s.logs = JSON.parse(JSON.stringify(obj.logs));
    if (isPlainObject(obj.history)) s.history = obj.history;
    s.lastExportAt = typeof obj.lastExportAt === 'string' ? obj.lastExportAt : '';
    if (legacy) {
      // 旧数据里可能有 1.5 点这种记录，对齐到整点网格，避免剩余量永远差半格排不完。
      Object.keys(s.logs).forEach(function (d) {
        const day = s.logs[d];
        if (!isPlainObject(day)) return;
        Object.keys(day).forEach(function (id) {
          day[id] = Math.round(Number(day[id]) || 0);
        });
      });
    }
    return s;
  }

  function tryRead(storage, key) {
    try {
      const raw = storage && storage.getItem(key);
      if (!raw) return null;
      return normalize(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function loadWithStatus(storage) {
    let raw = null;
    try {
      raw = storage && storage.getItem(KEY);
    } catch (e) {
      return { state: defaultState(), corrupt: false, recovered: false };
    }

    let broken = false;
    if (raw) {
      try {
        const s = normalize(JSON.parse(raw));
        if (s) return { state: s, corrupt: false, recovered: false };
        broken = true;
      } catch (e) {
        broken = true;
      }
    }

    const bak = tryRead(storage, BAK);
    if (bak) return { state: bak, corrupt: false, recovered: true };

    return { state: defaultState(), corrupt: broken, recovered: false };
  }

  function load(storage) {
    return loadWithStatus(storage).state;
  }

  function save(state, storage) {
    try {
      const next = JSON.stringify(state);
      const prev = storage.getItem(KEY);
      if (prev && prev !== next) {
        let prevState = null;
        try {
          prevState = normalize(JSON.parse(prev));
        } catch (e) {
          // 旧数据已经坏了，别拿它覆盖掉好的备份
        }
        if (prevState) {
          const bakState = tryRead(storage, BAK);
          const wipingOut = prevState.tasks.length === 0 && bakState && bakState.tasks.length > 0;
          if (!wipingOut) storage.setItem(BAK, prev);
        }
      }
      storage.setItem(KEY, next);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: '数据没能保存到本机' };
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
    loadWithStatus: loadWithStatus,
    storageUsable: storageUsable,
    save: save,
    newId: newId,
    totalDone: totalDone,
    snapshotOnce: snapshotOnce,
    exportJSON: exportJSON,
    importJSON: importJSON,
  };
})(typeof window !== 'undefined' ? window : globalThis);
