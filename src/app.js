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
    el('summary').textContent = '剩余 ' + fmtNum(total) + ' 点 · 今天容量 ' + fmtNum(todayCap) + ' 点';
  }

  function renderBanner(p) {
    const lines = [];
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

    let html = '<div class="day-head"><span>今天 · ' + weekdayOf(app.today) + '</span><span>容量 ' + fmtNum(cap) + '</span></div>';
    if (ids.length === 0) {
      html += '<div class="empty">今天是休息日</div>';
      box.innerHTML = html;
      return;
    }
    ids.forEach(function (id) {
      const t = map[id];
      const name = t ? t.name : '已删除的任务';
      const planned = snap[id];
      const did = Number(logged[id]) || 0;
      const doneCls = did >= planned ? ' done' : '';
      html +=
        '<div class="row' + doneCls + '">' +
        '<span class="row-name">' + escapeHtml(name) + '</span>' +
        '<span class="row-pts">' + fmtNum(planned) + ' 点</span>' +
        (did >= planned
          ? '<span class="tick done">✓ 已做 ' + fmtNum(did) + ' 点</span>'
          : '<button class="tick" data-done="' + escapeHtml(id) + '" data-pts="' + planned + '">✓</button>') +
        '</div>';
    });
    box.innerHTML = html;
  }

  function renderAgenda(p, state) {
    const box = el('view-agenda');
    if (state.tasks.length === 0) {
      box.innerHTML = '<div class="empty">还没有任务</div>';
      return;
    }
    const map = taskMap(state);
    const shown = p.days.slice(0, MAX_AGENDA_DAYS);
    let html = '';
    shown.forEach(function (d) {
      const isToday = d.date === app.today;
      html +=
        '<div class="day-block' + (isToday ? ' today' : '') + '">' +
        '<div class="day-head"><span>' + d.date.slice(5) + ' · ' + weekdayOf(d.date) +
        (isToday ? ' · 今天' : '') + '</span><span>容量 ' + fmtNum(d.capacity) + '</span></div>';
      if (d.items.length === 0) {
        html += '<div class="empty small">休息</div>';
      } else {
        d.items.forEach(function (it) {
          const t = map[it.taskId];
          html +=
            '<div class="row"><span class="row-name">' + escapeHtml(t ? t.name : '已删除的任务') +
            '</span><span class="row-pts">' + fmtNum(it.points) + ' 点</span></div>';
        });
        html += '<div class="row total"><span class="row-name">合计</span><span class="row-pts">' + fmtNum(d.total) + ' 点</span></div>';
      }
      html += '</div>';
    });
    if (p.days.length > MAX_AGENDA_DAYS) {
      html += '<div class="empty">后面还有 ' + (p.days.length - MAX_AGENDA_DAYS) + ' 天未显示</div>';
    }
    box.innerHTML = html;
  }

  function renderTasks(p, state) {
    const box = el('view-tasks');
    if (state.tasks.length === 0) {
      box.innerHTML = '<div class="empty">还没有任务</div>';
      return;
    }
    const done = doneOf(state);
    let html = '';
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
        '<div class="card-title">' + escapeHtml(t.name) + '</div>' +
        '<div class="bar"><i style="width:' + pct.toFixed(0) + '%"></i></div>' +
        '<div class="card-meta">' + fmtNum(d) + '/' + fmtNum(t.points) + ' 点 · 截止 ' +
        escapeHtml(t.deadline) + ' · 剩 ' + fmtNum(p.remaining[t.id] || 0) + '</div>' +
        '</div>';
    });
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
    g.WPP.store.save(state, window.localStorage);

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

  g.WPP = g.WPP || {};
  g.WPP.app = app;

  function boot() {
    app.state = g.WPP.store.load(window.localStorage);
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
