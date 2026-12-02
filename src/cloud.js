(function (g) {
  'use strict';

  const CLOUD_KEY = 'wpp.cloud';
  const FILE = 'wpp-backup.json';
  const API = 'https://api.github.com';

  function emptyConfig() {
    return { token: '', gistId: '', lastSync: '', lastError: '' };
  }

  function loadConfig(storage) {
    try {
      const raw = storage && storage.getItem(CLOUD_KEY);
      if (!raw) return emptyConfig();
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return emptyConfig();
      return {
        token: typeof o.token === 'string' ? o.token : '',
        gistId: typeof o.gistId === 'string' ? o.gistId : '',
        lastSync: typeof o.lastSync === 'string' ? o.lastSync : '',
        lastError: typeof o.lastError === 'string' ? o.lastError : '',
      };
    } catch (e) {
      return emptyConfig();
    }
  }

  function saveConfig(cfg, storage) {
    try {
      storage.setItem(CLOUD_KEY, JSON.stringify(cfg));
      return { ok: true };
    } catch (e) {
      return { ok: false };
    }
  }

  function headers(token) {
    return {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    };
  }

  function resolveFetch(fetchFn) {
    if (fetchFn) return fetchFn;
    return typeof fetch !== 'undefined' ? fetch : null;
  }

  function describeError(status) {
    if (status === 401) return 'token 无效或已过期';
    if (status === 403) return '被 GitHub 拒绝了（可能是频率限制）';
    if (status === 404) return '找不到这个 Gist（gistId 不对，或这个 token 没权限）';
    return 'GitHub 返回 ' + status;
  }

  async function push(state, cfg, fetchFn) {
    const f = resolveFetch(fetchFn);
    if (!f) return { ok: false, message: '当前环境不支持联网' };
    if (!cfg || !cfg.token) return { ok: false, message: '还没填 GitHub token' };

    const content = g.WPP.store.exportJSON(state);
    const body = cfg.gistId
      ? { files: { [FILE]: { content: content } } }
      : { description: '工作点排期器备份', public: false, files: { [FILE]: { content: content } } };

    try {
      const res = await f(cfg.gistId ? API + '/gists/' + cfg.gistId : API + '/gists', {
        method: cfg.gistId ? 'PATCH' : 'POST',
        headers: headers(cfg.token),
        body: JSON.stringify(body),
      });
      if (!res.ok) return { ok: false, message: describeError(res.status) };
      const data = await res.json();
      return { ok: true, gistId: data.id, syncedAt: new Date().toISOString() };
    } catch (e) {
      return { ok: false, message: '网络不通：' + ((e && e.message) || '未知错误') };
    }
  }

  // 本地被清空后 gistId 也没了，用 token 到账号里把带备份文件的 Gist 找回来。
  async function findGist(cfg, fetchFn) {
    const f = resolveFetch(fetchFn);
    if (!f) return { ok: false, message: '当前环境不支持联网' };
    if (!cfg || !cfg.token) return { ok: false, message: '还没填 GitHub token' };
    try {
      const res = await f(API + '/gists?per_page=100', { headers: headers(cfg.token) });
      if (!res.ok) return { ok: false, message: describeError(res.status) };
      const list = await res.json();
      const hit = (Array.isArray(list) ? list : []).filter(function (g) {
        return g && g.files && g.files[FILE];
      })[0];
      if (!hit) return { ok: false, message: '这个账号里没有找到备份' };
      return { ok: true, gistId: hit.id };
    } catch (e) {
      return { ok: false, message: '网络不通：' + ((e && e.message) || '未知错误') };
    }
  }

  async function pull(cfg, fetchFn) {
    const f = resolveFetch(fetchFn);
    if (!f) return { ok: false, message: '当前环境不支持联网' };
    if (!cfg || !cfg.token || !cfg.gistId) return { ok: false, message: '还没配置云备份' };

    try {
      const res = await f(API + '/gists/' + cfg.gistId, { headers: headers(cfg.token) });
      if (!res.ok) return { ok: false, message: describeError(res.status) };
      const data = await res.json();
      const file = data.files && data.files[FILE];
      if (!file) return { ok: false, message: '云端没有备份文件' };

      let content = file.content;
      if ((!content || file.truncated) && file.raw_url) {
        const raw = await f(file.raw_url, { headers: headers(cfg.token) });
        if (!raw.ok) return { ok: false, message: '下载备份失败' };
        content = await raw.text();
      }
      const parsed = g.WPP.store.importJSON(content);
      if (!parsed.ok) return { ok: false, message: '云端备份格式不对' };
      return { ok: true, state: parsed.state, syncedAt: data.updated_at || '' };
    } catch (e) {
      return { ok: false, message: '网络不通：' + ((e && e.message) || '未知错误') };
    }
  }

  g.WPP = g.WPP || {};
  g.WPP.cloud = {
    CLOUD_KEY: CLOUD_KEY,
    FILE: FILE,
    emptyConfig: emptyConfig,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    push: push,
    pull: pull,
    findGist: findGist,
  };
})(typeof window !== 'undefined' ? window : globalThis);
