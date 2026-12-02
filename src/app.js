(function (g) {
  'use strict';

  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const MAX_AGENDA_DAYS = 60;

  function fmtToday() {
    return g.WPP.scheduler.fmtDate(new Date());
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtNum(n) {
    return String(Number(Number(n).toFixed(2)));
  }

  const PALETTE = ['#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#06b6d4', '#ef4444', '#84cc16'];

  function colorFor(id) {
    const s = String(id);
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  function weekdayOf(dateStr) {
    return WEEK[g.WPP.scheduler.parseDate(dateStr).getDay()];
  }

  const app = {
    state: null,
    today: '',
    plan: null,
  };

  function taskMap(state) {
    const map = {};
    state.tasks.forEach(function (t) {
      map[t.id] = t;
    });
    return map;
  }

  function doneOf(state) {
    const done = {};
    state.tasks.forEach(function (t) {
      done[t.id] = g.WPP.store.totalDone(state.logs, t.id);
    });
    return done;
  }

  function planInput(state, today) {
    return {
      today: today,
      tasks: state.tasks,
      done: doneOf(state),
      settings: {
        baseline: state.settings.baseline,
        step: state.settings.step,
        bufferDays: state.settings.bufferDays,
        overrides: state.capacityOverrides,
      },
    };
  }

  function el(id) {
    return document.getElementById(id);
  }

  function showBanner(html, kind) {
    const box = el('banner');
    if (!html) {
      box.hidden = true;
      box.innerHTML = '';
      box.className = '';
      return;
    }
    box.hidden = false;
    box.className = 'banner ' + (kind || 'error');
    box.innerHTML = html;
  }

  function renderSummary(p, state) {
    let total = 0;
    Object.keys(p.remaining).forEach(function (id) {
      total += p.remaining[id];
    });
    const todayCap = g.WPP.scheduler.capacityOf(app.today, {
      baseline: state.settings.baseline,
      overrides: state.capacityOverrides,
    });
    el('summary').innerHTML =
      '<span class="chip">剩 <b>' + fmtNum(total) + '</b> 点</span>' +
      '<span class="chip">今天 <b>' + fmtNum(todayCap) + '</b> 点</span>';
  }

  function renderBanner(p) {
    const lines = [];
    if (app.saveFailed) {
      lines.push(
        '<div class="banner-line error">数据没能保存到本机，关掉页面就会丢。检查是否用了无痕模式，或浏览器禁止了网站数据。</div>'
      );
    }
    if (app.recovered) {
      lines.push(
        '<div class="banner-line warn">主数据读不出来，已自动恢复上一版备份。请尽快导出备份。</div>'
      );
    }
    if (app.needsRestore) {
      lines.push(
        '<div class="banner-line warn">本地是空的，但云端有备份。' +
          '<button class="link-btn" data-restore>从云端恢复</button></div>'
      );
    }
    if (app.corrupt) {
      lines.push(
        '<div class="banner-line warn">本地数据读不出来，已重置为空白（原始内容暂未覆盖）。如果你导出过备份，请到「任务」页导入恢复。</div>'
      );
    }
    p.shortfalls.forEach(function (s) {
      lines.push(
        '<div class="banner-line error">排不完：' + escapeHtml(s.deadline) + ' 前需要 ' +
          fmtNum(s.need) + ' 点，容量只有 ' + fmtNum(s.available) + ' 点，缺口 ' + fmtNum(s.gap) + ' 点</div>'
      );
    });
    if (p.overdue.length > 0) {
      let owe = 0;
      p.overdue.forEach(function (o) {
        owe += o.remaining;
      });
      lines.push(
        '<div class="banner-line warn">有 ' + p.overdue.length + ' 项已逾期，共欠 ' + fmtNum(owe) + ' 点</div>'
      );
    }
    showBanner(lines.join(''), '');
  }

  function renderToday(p, state) {
    const box = el('view-today');
    if (state.tasks.length === 0) {
      box.innerHTML =
        '<div class="empty">还没有任务，在上面输入 <code>加 写报告 8 12/5</code> 试试</div>';
      return;
    }
    const snap = state.history[app.today] || {};
    const logged = state.logs[app.today] || {};
    const map = taskMap(state);
    const ids = Object.keys(snap).filter(function (id) {
      return snap[id] > 0;
    });
    const cap = g.WPP.scheduler.capacityOf(app.today, {
      baseline: state.settings.baseline,
      overrides: state.capacityOverrides,
    });

    let html =
      '<div class="day-block today">' +
      '<div class="day-head"><span class="day-title">今天 · ' + weekdayOf(app.today) + '</span>' +
      '<button class="cap-btn" data-date="' + app.today + '">容量 ' + fmtNum(cap) + '</button></div>';
    if (ids.length === 0) {
      box.innerHTML = html + '<div class="empty small">今天是休息日</div></div>';
      return;
    }
    let sum = 0;
    ids.forEach(function (id) {
      const t = map[id];
      const name = t ? t.name : '已删除的任务';
      const planned = snap[id];
      const did = Number(logged[id]) || 0;
      const doneCls = did >= planned ? ' done' : '';
      sum += Number(planned) || 0;
      html +=
        '<div class="row' + doneCls + '">' +
        '<span class="dot" style="background:' + colorFor(id) + '"></span>' +
        '<span class="row-name">' + escapeHtml(name) + '</span>' +
        '<span class="row-pts">' + fmtNum(planned) + '<small>点</small></span>' +
        (did >= planned
          ? '<button class="tick done" data-undo="' + escapeHtml(id) + '" title="点击取消完成">✓</button>'
          : '<button class="tick" data-done="' + escapeHtml(id) + '" data-pts="' + planned + '">✓</button>') +
        '</div>';
    });
    html +=
      '<div class="row total"><span class="row-name">合计</span><span class="row-pts">' +
      fmtNum(sum) + ' 点</span></div></div>';
    box.innerHTML = html;
  }

  let agendaPast = false;

  function renderPastDays(state) {
    const map = taskMap(state);
    const seen = {};
    Object.keys(state.history || {}).forEach(function (d) {
      if (d < app.today) seen[d] = 1;
    });
    Object.keys(state.logs || {}).forEach(function (d) {
      if (d < app.today) seen[d] = 1;
    });
    const list = Object.keys(seen).sort().reverse().slice(0, 60);
    if (list.length === 0) return '<div class="empty">还没有过去的日子</div>';

    let html = '';
    list.forEach(function (d) {
      const planned = state.history[d] || {};
      const actual = state.logs[d] || {};
      const ids = [];
      Object.keys(planned).forEach(function (id) {
        if (ids.indexOf(id) < 0) ids.push(id);
      });
      Object.keys(actual).forEach(function (id) {
        if (ids.indexOf(id) < 0) ids.push(id);
      });

      let pSum = 0;
      let aSum = 0;
      let rows = '';
      ids.forEach(function (id) {
        const t = map[id];
        const pl = Number(planned[id]) || 0;
        const ac = Number(actual[id]) || 0;
        if (pl <= 0 && ac <= 0) return;
        pSum += pl;
        aSum += ac;
        rows +=
          '<div class="row' + (pl > 0 && ac >= pl ? ' done' : '') + '">' +
          '<span class="dot" style="background:' + colorFor(id) + '"></span>' +
          '<span class="row-name">' + escapeHtml(t ? t.name : '已删除的任务') + '</span>' +
          '<span class="row-pts">' + fmtNum(ac) + '<small>点</small></span>' +
          (ac > 0 ? '<span class="tick done">✓</span>' : '<span class="tick"></span>') +
          '</div>';
      });

      html +=
        '<div class="day-block">' +
        '<div class="day-head"><span class="day-title">' + d.slice(5) + ' · ' + weekdayOf(d) + '</span>' +
        '<span class="pill">完成 ' + fmtNum(aSum) + ' / ' + fmtNum(pSum) + ' 点</span></div>' +
        (rows || '<div class="empty small">这天没有安排</div>') +
        '</div>';
    });
    return html;
  }

  function renderAgenda(p, state) {
    const box = el('view-agenda');
    const seg =
      '<div class="seg">' +
      '<button data-seg="future" class="' + (agendaPast ? '' : 'on') + '">未来</button>' +
      '<button data-seg="past" class="' + (agendaPast ? 'on' : '') + '">过去</button>' +
      '</div>';

    if (agendaPast) {
      box.innerHTML = seg + renderPastDays(state);
      return;
    }

    if (state.tasks.length === 0) {
      box.innerHTML = seg + '<div class="empty">还没有任务</div>';
      return;
    }
    const map = taskMap(state);
    const shown = p.days.slice(0, MAX_AGENDA_DAYS);
    let html = '';
    shown.forEach(function (d) {
      const isToday = d.date === app.today;
      html +=
        '<div class="day-block' + (isToday ? ' today' : '') + '">' +
        '<div class="day-head"><span class="day-title">' + d.date.slice(5) + ' · ' + weekdayOf(d.date) +
        (isToday ? ' · 今天' : '') + '</span>' +
        '<button class="cap-btn" data-date="' + d.date + '">容量 ' + fmtNum(d.capacity) + '</button></div>';
      if (d.items.length === 0) {
        html += '<div class="empty small">休息</div>';
      } else {
        d.items.forEach(function (it) {
          const t = map[it.taskId];
          html +=
            '<div class="row"><span class="dot" style="background:' + colorFor(it.taskId) + '"></span>' +
            '<span class="row-name">' + escapeHtml(t ? t.name : '已删除的任务') +
            '</span><span class="row-pts">' + fmtNum(it.points) + '<small>点</small></span></div>';
        });
        html += '<div class="row total"><span class="row-name">合计</span><span class="row-pts">' + fmtNum(d.total) + ' 点</span></div>';
      }
      html += '</div>';
    });
    if (p.days.length > MAX_AGENDA_DAYS) {
      html += '<div class="empty">后面还有 ' + (p.days.length - MAX_AGENDA_DAYS) + ' 天未显示</div>';
    }
    box.innerHTML = seg + html;
  }

  const TOOLS_HTML =
    '<div class="tools">' +
    '<button data-act="export">导出备份</button>' +
    '<button data-act="import">导入备份</button>' +
    '<button data-act="cloud">云备份</button>' +
    '<input id="fileImport" type="file" accept="application/json" hidden>' +
    '</div>';

  function renderTasks(p, state) {
    const box = el('view-tasks');
    const addBtn = '<button class="add-btn" data-act="add">＋ 新建任务</button>';
    const hint = backupHint(state);
    const hintHtml = hint ? '<div class="backup-hint">' + escapeHtml(hint) + '</div>' : '';
    if (state.tasks.length === 0) {
      box.innerHTML =
        addBtn + '<div class="empty">还没有任务，点上面的按钮新建</div>' + hintHtml + TOOLS_HTML;
      return;
    }
    const done = doneOf(state);
    let html = addBtn;
    if (p.overdue.length > 0) {
      html += '<div class="section-title">逾期</div>';
      p.overdue.forEach(function (o) {
        const t = state.tasks.find(function (x) {
          return x.id === o.taskId;
        });
        if (!t) return;
        html +=
          '<div class="card overdue"><div class="card-title">' + escapeHtml(t.name) + '</div>' +
          '<div class="card-meta">还欠 ' + fmtNum(o.remaining) + ' 点 · 截止 ' + escapeHtml(t.deadline) + '</div></div>';
      });
    }
    html += '<div class="section-title">全部任务</div>';
    state.tasks.forEach(function (t) {
      const d = done[t.id] || 0;
      const pct = t.points > 0 ? Math.min(100, (d / t.points) * 100) : 100;
      const finished = d >= t.points;
      html +=
        '<div class="card' + (finished ? ' finished' : '') + '" data-task="' + escapeHtml(t.id) + '">' +
        '<div class="card-title"><span class="dot" style="background:' + colorFor(t.id) + '"></span>' +
        escapeHtml(t.name) + '</div>' +
        '<div class="bar"><i style="width:' + pct.toFixed(0) + '%;background:' + colorFor(t.id) + '"></i></div>' +
        '<div class="card-meta">' + fmtNum(d) + '/' + fmtNum(t.points) + ' 点 · ' +
        (t.start ? escapeHtml(t.start.slice(5)) + ' 起 · ' : '') +
        '截止 ' + escapeHtml(t.deadline.slice(5)) + ' · 剩 ' + fmtNum(p.remaining[t.id] || 0) + '</div>' +
        '</div>';
    });
    html += hintHtml + TOOLS_HTML;
    box.innerHTML = html;
  }

  function refresh() {
    const state = app.state;
    app.today = fmtToday();
    const p = g.WPP.scheduler.plan(planInput(state, app.today));
    const todayDay = p.days.filter(function (d) {
      return d.date === app.today;
    })[0];
    g.WPP.store.snapshotOnce(state, app.today, todayDay ? todayDay.items : []);
    if (app.canSave !== false) {
      const res = g.WPP.store.save(state, window.localStorage);
      app.saveFailed = !res.ok;
      if (res.ok) schedulePush();
    }

    app.plan = p;
    renderSummary(p, state);
    renderBanner(p);
    renderToday(p, state);
    renderAgenda(p, state);
    renderTasks(p, state);
  }

  app.refresh = refresh;
  app.escapeHtml = escapeHtml;
  app.fmtNum = fmtNum;
  app.showBanner = showBanner;

  // ---------- 交互 ----------

  const HELP = [
    '加 名称 点数 [日期]　例：加 写报告 8 12/5',
    '加 名称 点数 12/3至12/10　从 12/3 开始，12/10 截止',
    '改 名称 [点数] [日期]',
    '删 名称',
    '容量 日期 点数　例：容量 12/3 2',
    '基准 点数',
    '步长 1（1 = 整点，0.5 = 半点）',
    '完成 名称 [点数]',
    '日期写法：12/5 · 2026-12-05 · 明天 · 周五 · 3天后',
    '任务名不能带空格',
  ].join('<br>');

  function capOf(date) {
    return g.WPP.scheduler.capacityOf(date, {
      baseline: app.state.settings.baseline,
      overrides: app.state.capacityOverrides,
    });
  }

  function err(message) {
    return '<div class="banner-line error">' + escapeHtml(message) + '</div>';
  }

  function markDirty() {
    app.canSave = true;
    app.corrupt = false;
  }

  function addLog(taskId, pts) {
    markDirty();
    const state = app.state;
    state.logs[app.today] = state.logs[app.today] || {};
    const cur = Number(state.logs[app.today][taskId]) || 0;
    state.logs[app.today][taskId] = Number((cur + pts).toFixed(4));
  }

  function findByName(name) {
    return app.state.tasks.filter(function (t) {
      return t.name === name;
    })[0];
  }

  function applyAction(a) {
    const state = app.state;
    const today = app.today;

    if (a.type === 'add') {
      if (findByName(a.name)) return { ok: false, message: '任务名重复：' + a.name };
      if (!(a.points > 0)) return { ok: false, message: '点数必须大于 0' };
      let deadline = a.deadline;
      if (!deadline) {
        if (state.tasks.length > 0) {
          deadline = state.tasks.reduce(function (max, t) {
            return t.deadline > max ? t.deadline : max;
          }, state.tasks[0].deadline);
        } else {
          deadline = g.WPP.scheduler.addDays(today, 7);
        }
      }
      const start = a.start || '';
      if (start && start > deadline) {
        return { ok: false, message: '开始日不能晚于截止日' };
      }
      state.tasks.push({
        id: g.WPP.store.newId(state),
        name: a.name,
        points: a.points,
        start: start,
        deadline: deadline,
      });
      return { ok: true };
    }

    if (a.type === 'edit') {
      const t = findByName(a.name);
      if (!t) return { ok: false, message: '找不到任务：' + a.name };
      const done = g.WPP.store.totalDone(state.logs, t.id);
      if (a.points != null) {
        if (!(a.points > 0)) return { ok: false, message: '点数必须大于 0' };
        if (a.points < done) return { ok: false, message: '点数不能小于已完成量 ' + fmtNum(done) };
      }
      const nextDeadline = a.deadline || t.deadline;
      const nextStart = a.start !== undefined ? a.start : t.start || '';
      if (nextStart && nextStart > nextDeadline) {
        return { ok: false, message: '开始日不能晚于截止日' };
      }
      if (a.points != null) t.points = a.points;
      t.deadline = nextDeadline;
      t.start = nextStart;
      return { ok: true };
    }

    if (a.type === 'delete') {
      const t = findByName(a.name);
      if (!t) return { ok: false, message: '找不到任务：' + a.name };
      const done = g.WPP.store.totalDone(state.logs, t.id);
      if (done > 0 && typeof window !== 'undefined' && !window.confirm('这会一并删除该任务的完成记录，确定？')) {
        return { ok: false, message: '已取消删除' };
      }
      state.tasks = state.tasks.filter(function (x) {
        return x.id !== t.id;
      });
      Object.keys(state.logs).forEach(function (d) {
        delete state.logs[d][t.id];
      });
      return { ok: true };
    }

    if (a.type === 'capacity') {
      if (!(a.points >= 0)) return { ok: false, message: '容量不能为负' };
      state.capacityOverrides[a.date] = a.points;
      return { ok: true };
    }

    if (a.type === 'baseline') {
      if (!(a.points >= 0)) return { ok: false, message: '基准不能为负' };
      state.settings.baseline = a.points;
      return { ok: true };
    }

    if (a.type === 'step') {
      if (!(a.points > 0)) return { ok: false, message: '步长必须大于 0' };
      state.settings.step = a.points;
      return { ok: true };
    }

    if (a.type === 'undo') {
      const day = state.logs[today] || {};
      if (!(Number(day[a.taskId]) > 0)) {
        return { ok: false, message: '今天没有这项的完成记录' };
      }
      delete day[a.taskId];
      markDirty();
      return { ok: true };
    }

    if (a.type === 'done') {
      const t = findByName(a.name);
      if (!t) return { ok: false, message: '找不到任务：' + a.name };
      let pts = a.points;
      if (pts == null) {
        const snap = state.history[today] || {};
        pts = snap[t.id];
        if (pts == null) {
          return {
            ok: false,
            message: '今天没安排这项任务，请写明点数：完成 ' + a.name + ' 3',
          };
        }
      }
      if (!(pts > 0)) return { ok: false, message: '点数必须大于 0' };
      addLog(t.id, pts);
      return { ok: true };
    }

    return { ok: false, message: '不认识的操作' };
  }

  function runCommand(line) {
    const r = g.WPP.commands.parse(line, { today: app.today });
    if (!r.ok) return showBanner(err(r.message), '');

    if (r.action.type === 'help') {
      showBanner('<div class="banner-line info">' + HELP + '</div>', '');
      setTimeout(function () {
        renderBanner(app.plan);
      }, 5000);
      return;
    }

    const res = applyAction(r.action);
    if (!res.ok) return showBanner(err(res.message), '');

    markDirty();
    if (r.action.type !== 'done') delete app.state.history[app.today];
    refresh();
  }

  // ---------- 弹层 ----------

  function openSheet(html) {
    const sheet = el('sheet');
    sheet.hidden = false;
    sheet.innerHTML = '<div class="sheet-box">' + html + '</div>';
  }

  function closeSheet() {
    const sheet = el('sheet');
    sheet.hidden = true;
    sheet.innerHTML = '';
  }

  function openCapacitySheet(date) {
    const cur = capOf(date);
    openSheet(
      '<h3>' + escapeHtml(date.slice(5)) + ' 的容量</h3>' +
      '<label>当天可用工作点<input id="capInput" type="number" min="0" step="' +
        fmtNum(app.state.settings.step) + '" value="' + fmtNum(cur) + '"></label>' +
      '<div class="sheet-actions"><button data-close>取消</button>' +
      '<button id="capSave" class="primary">保存</button></div>'
    );
    const input = el('capInput');
    input.focus();
    function save() {
      const v = Number(input.value);
      if (!isFinite(v) || v < 0) {
        showBanner(err('容量不能为负'), '');
        return;
      }
      app.state.capacityOverrides[date] = v;
      delete app.state.history[app.today];
      markDirty();
      closeSheet();
      refresh();
    }
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') save();
    });
    el('capSave').addEventListener('click', save);
  }

  function defaultDeadline() {
    const state = app.state;
    if (state.tasks.length === 0) return g.WPP.scheduler.addDays(app.today, 7);
    return state.tasks.reduce(function (max, t) {
      return t.deadline > max ? t.deadline : max;
    }, state.tasks[0].deadline);
  }

  function openTaskSheet(taskId) {
    const isNew = !taskId;
    const found = app.state.tasks.filter(function (x) {
      return x.id === taskId;
    })[0];
    if (!isNew && !found) return;
    const t = isNew
      ? { name: '', points: 1, start: '', deadline: defaultDeadline() }
      : found;
    const done = isNew ? 0 : g.WPP.store.totalDone(app.state.logs, t.id);

    openSheet(
      '<h3>' + (isNew ? '新建任务' : '编辑任务') + '</h3>' +
      '<label>名称<input id="tName" type="text" value="' + escapeHtml(t.name) + '" placeholder="例如 写报告"></label>' +
      '<label>总点数<input id="tPoints" type="number" min="0" step="' +
        fmtNum(app.state.settings.step) + '" value="' + fmtNum(t.points) + '"></label>' +
      '<label>开始日（可留空）<input id="tStart" type="date" value="' +
        escapeHtml(t.start || '') + '"></label>' +
      '<label>截止日<input id="tDeadline" type="date" value="' + escapeHtml(t.deadline) + '"></label>' +
      (isNew ? '' : '<div class="hint">已完成 ' + fmtNum(done) + ' 点</div>') +
      '<div class="sheet-actions">' +
      '<button data-close>取消</button>' +
      (isNew ? '' : '<button id="tDelete" class="danger">删除</button>') +
      '<button id="tSave" class="primary">' + (isNew ? '创建' : '保存') + '</button></div>'
    );

    if (isNew) el('tName').focus();

    el('tSave').addEventListener('click', function () {
      const name = el('tName').value.trim();
      const points = Number(el('tPoints').value);
      const start = el('tStart').value;
      const deadline = el('tDeadline').value;
      if (!name) return showBanner(err('任务名不能为空'), '');
      if (!(points > 0)) return showBanner(err('点数必须大于 0'), '');
      if (!deadline) return showBanner(err('请选择截止日'), '');
      if (start && start > deadline) return showBanner(err('开始日不能晚于截止日'), '');

      if (isNew) {
        const res = applyAction({
          type: 'add',
          name: name,
          points: points,
          start: start,
          deadline: deadline,
        });
        if (!res.ok) return showBanner(err(res.message), '');
      } else {
        if (points < done) return showBanner(err('点数不能小于已完成量 ' + fmtNum(done)), '');
        const dup = findByName(name);
        if (dup && dup.id !== t.id) return showBanner(err('任务名重复：' + name), '');
        t.name = name;
        t.points = points;
        t.start = start;
        t.deadline = deadline;
      }
      delete app.state.history[app.today];
      markDirty();
      closeSheet();
      refresh();
    });

    if (isNew) return;

    el('tDelete').addEventListener('click', function () {
      if (done > 0 && !window.confirm('这会一并删除该任务的完成记录，确定？')) return;
      app.state.tasks = app.state.tasks.filter(function (x) {
        return x.id !== t.id;
      });
      Object.keys(app.state.logs).forEach(function (d) {
        delete app.state.logs[d][t.id];
      });
      delete app.state.history[app.today];
      markDirty();
      closeSheet();
      refresh();
    });
  }

  // ---------- 备份 ----------

  // ---------- 云备份 ----------

  let pushTimer = null;

  function cloudOn() {
    return !!(app.cloud && app.cloud.token && app.cloud.gistId);
  }

  function shortTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return (d.getMonth() + 1) + '-' + d.getDate() + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function saveCloudConfig() {
    g.WPP.cloud.saveConfig(app.cloud, window.localStorage);
  }

  async function ensureGistId() {
    if (app.cloud.gistId || !app.cloud.token) return;
    const found = await g.WPP.cloud.findGist(app.cloud);
    if (found.ok) {
      app.cloud.gistId = found.gistId;
      saveCloudConfig();
    }
  }

  async function doPush() {
    if (!app.cloud.token) return { ok: false, message: '还没填 token' };
    await ensureGistId();
    const res = await g.WPP.cloud.push(app.state, app.cloud);
    if (res.ok) {
      app.cloud.gistId = res.gistId || app.cloud.gistId;
      app.cloud.lastSync = res.syncedAt || new Date().toISOString();
      app.cloud.lastError = '';
    } else {
      app.cloud.lastError = res.message || '同步失败';
    }
    saveCloudConfig();
    if (app.plan) renderTasks(app.plan, app.state);
    return res;
  }

  function schedulePush() {
    if (!cloudOn()) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      doPush();
    }, 3000);
  }

  async function doPull() {
    await ensureGistId();
    if (!app.cloud.gistId) {
      const found = await g.WPP.cloud.findGist(app.cloud);
      if (!found.ok) {
        showBanner(err('从云端恢复失败：' + found.message), '');
        return;
      }
      app.cloud.gistId = found.gistId;
      saveCloudConfig();
    }
    const res = await g.WPP.cloud.pull(app.cloud);
    if (!res.ok) {
      showBanner(err('从云端恢复失败：' + res.message), '');
      return;
    }
    if (!window.confirm('用云端备份覆盖当前数据？')) return;
    app.state = res.state;
    app.needsRestore = false;
    markDirty();
    g.WPP.store.save(app.state, window.localStorage);
    closeSheet();
    refresh();
  }

  function openCloudSheet() {
    const cfg = app.cloud || g.WPP.cloud.emptyConfig();
    let status;
    if (!cfg.token) status = '未开启';
    else if (!cfg.gistId) status = '已填 token，还没建立备份';
    else status = '已开启 · ' + (cfg.lastSync ? '上次同步 ' + shortTime(cfg.lastSync) : '还没同步过');
    const errLine = cfg.lastError
      ? '<div class="hint err-text">上次失败：' + escapeHtml(cfg.lastError) + '</div>'
      : '';

    openSheet(
      '<h3>云备份</h3>' +
      '<div class="hint">' + escapeHtml(status) + '<br>数据会存到你自己的私有 Gist，换手机或本地被清空都能拉回来。</div>' +
      errLine +
      '<label>GitHub token（只需 gist 权限）<input id="cloudToken" type="password" value="' +
        escapeHtml(cfg.token || '') + '" placeholder="ghp_..."></label>' +
      '<div class="sheet-actions">' +
      '<button data-close>关闭</button>' +
      '<button id="cloudSync" class="primary">保存并同步</button></div>' +
      '<div class="sheet-actions">' +
      '<button id="cloudPull">从云端恢复</button>' +
      (cfg.token ? '<button id="cloudOff" class="danger">关闭云备份</button>' : '') +
      '</div>'
    );

    el('cloudSync').addEventListener('click', async function () {
      app.cloud = app.cloud || g.WPP.cloud.emptyConfig();
      app.cloud.token = el('cloudToken').value.trim();
      app.cloud.lastError = '';
      saveCloudConfig();
      if (!app.cloud.token) {
        showBanner(err('请先填 token'), '');
        return;
      }
      const res = await doPush();
      if (res.ok) openCloudSheet();
      else showBanner(err('同步失败：' + res.message), '');
    });

    el('cloudPull').addEventListener('click', function () {
      app.cloud = app.cloud || g.WPP.cloud.emptyConfig();
      const typed = el('cloudToken').value.trim();
      if (typed) app.cloud.token = typed;
      saveCloudConfig();
      doPull();
    });

    const off = el('cloudOff');
    if (off) {
      off.addEventListener('click', function () {
        if (!window.confirm('关闭后会停止自动同步，云端那份备份不会删除。')) return;
        app.cloud = g.WPP.cloud.emptyConfig();
        saveCloudConfig();
        closeSheet();
        refresh();
      });
    }
  }

  function backupHint(state) {
    if (cloudOn()) return '';
    if (!state.lastExportAt) return '还没有导出过备份，建议现在导出一份存到网盘或备忘录';
    const days = Math.floor((Date.now() - new Date(state.lastExportAt).getTime()) / 86400000);
    if (!(days >= 7)) return '';
    return '上次备份是 ' + days + ' 天前了，建议再导出一份';
  }

  function exportData() {
    app.state.lastExportAt = new Date().toISOString();
    markDirty();
    refresh();
    const text = g.WPP.store.exportJSON(app.state);
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = '工作点排期-' + app.today + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (e) {
      openSheet(
        '<h3>长按复制下面的内容备份</h3><textarea class="export-text" readonly rows="12">' +
          escapeHtml(text) + '</textarea><div class="sheet-actions"><button data-close>关闭</button></div>'
      );
    }
  }

  function importFile(file) {
    const reader = new FileReader();
    reader.onload = function () {
      const r = g.WPP.store.importJSON(String(reader.result));
      if (!r.ok) return showBanner(err(r.message), '');
      if (!window.confirm('这会覆盖当前全部数据，确定？')) return;
      app.state = r.state;
      g.WPP.store.save(app.state, window.localStorage);
      refresh();
    };
    reader.readAsText(file);
  }

  // ---------- 页签 ----------

  function setTab(name) {
    ['today', 'agenda', 'tasks'].forEach(function (n) {
      el('view-' + n).hidden = n !== name;
    });
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === name);
    });
  }

  function bindUI() {
    el('cmdbar').addEventListener('submit', function (e) {
      e.preventDefault();
      const input = el('cmdInput');
      runCommand(input.value);
      input.value = '';
    });

    el('view-today').addEventListener('click', function (e) {
      const capBtn = e.target.closest('.cap-btn');
      if (capBtn) return openCapacitySheet(capBtn.getAttribute('data-date'));
      const undoBtn = e.target.closest('[data-undo]');
      if (undoBtn) {
        const res = applyAction({ type: 'undo', taskId: undoBtn.getAttribute('data-undo') });
        if (res.ok) refresh();
        else showBanner(err(res.message), '');
        return;
      }
      const btn = e.target.closest('[data-done]');
      if (!btn) return;
      const id = btn.getAttribute('data-done');
      const pts = Number(btn.getAttribute('data-pts'));
      if (!(pts > 0)) return;
      addLog(id, pts);
      refresh();
    });

    el('view-agenda').addEventListener('click', function (e) {
      const segBtn = e.target.closest('[data-seg]');
      if (segBtn) {
        agendaPast = segBtn.getAttribute('data-seg') === 'past';
        refresh();
        return;
      }
      const btn = e.target.closest('.cap-btn');
      if (!btn) return;
      openCapacitySheet(btn.getAttribute('data-date'));
    });

    el('view-tasks').addEventListener('click', function (e) {
      const act = e.target.closest('[data-act]');
      if (act) {
        const kind = act.getAttribute('data-act');
        if (kind === 'export') return exportData();
        if (kind === 'import') return el('fileImport').click();
        if (kind === 'cloud') return openCloudSheet();
        if (kind === 'add') return openTaskSheet(null);
      }
      const card = e.target.closest('[data-task]');
      if (card) openTaskSheet(card.getAttribute('data-task'));
    });

    el('view-tasks').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'fileImport' && e.target.files && e.target.files[0]) {
        importFile(e.target.files[0]);
      }
    });

    el('tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-tab]');
      if (btn) setTab(btn.getAttribute('data-tab'));
    });

    el('sheet').addEventListener('click', function (e) {
      if (e.target.id === 'sheet' || e.target.hasAttribute('data-close')) closeSheet();
    });

    el('banner').addEventListener('click', function (e) {
      if (e.target.closest('[data-restore]')) doPull();
    });
  }

  app.runCommand = runCommand;
  app.applyAction = applyAction;
  app.setTab = setTab;
  app.openTaskSheet = openTaskSheet;
  app.openCapacitySheet = openCapacitySheet;

  g.WPP = g.WPP || {};
  g.WPP.app = app;

  function boot() {
    const loaded = g.WPP.store.loadWithStatus(window.localStorage);
    app.state = loaded.state;
    app.corrupt = !!loaded.corrupt;
    app.recovered = !!loaded.recovered;
    app.canSave = !loaded.corrupt;
    app.cloud = g.WPP.cloud.loadConfig(window.localStorage);
    app.needsRestore =
      cloudOn() &&
      app.state.tasks.length === 0 &&
      Object.keys(app.state.logs || {}).length === 0 &&
      !loaded.corrupt &&
      !loaded.recovered;
    bindUI();
    refresh();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
