(function (g) {
  'use strict';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function parseDate(s) {
    const parts = String(s).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12);
  }

  function fmtDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addDays(dateStr, n) {
    const d = parseDate(dateStr);
    d.setDate(d.getDate() + n);
    return fmtDate(d);
  }

  function diffDays(a, b) {
    return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
  }

  function capacityOf(dateStr, settings) {
    const overrides = (settings && settings.overrides) || {};
    const has = Object.prototype.hasOwnProperty.call(overrides, dateStr);
    const raw = has ? overrides[dateStr] : settings && settings.baseline;
    return Math.max(0, Number(raw) || 0);
  }

  function roundToStep(x, step) {
    if (!(step > 0)) return Math.round(Number(x) || 0);
    return Number((Math.round(x / step) * step).toFixed(4));
  }

  // 把一组理想配额 qs 按 step 取整，且保证总和等于 target（最大余数法）。
  function distribute(qs, step, target) {
    const floors = qs.map(function (q) {
      return Math.floor(q / step + 1e-9);
    });
    const result = floors.map(function (f) {
      return Number((f * step).toFixed(4));
    });
    let sum = result.reduce(function (s, v) {
      return s + v;
    }, 0);
    let diff = Math.round((target - sum) / step);
    if (diff === 0 || qs.length === 0) return result;

    const upward = diff > 0;
    const order = qs
      .map(function (q, i) {
        return { i: i, frac: q / step - floors[i] };
      })
      .sort(function (a, b) {
        const byFrac = upward ? b.frac - a.frac : a.frac - b.frac;
        return byFrac !== 0 ? byFrac : a.i - b.i;
      });

    let k = 0;
    while (diff !== 0) {
      const idx = order[k % order.length].i;
      const delta = upward ? step : -step;
      result[idx] = Number(Math.max(0, result[idx] + delta).toFixed(4));
      diff += upward ? -1 : 1;
      k++;
    }
    return result;
  }

  function plan(input) {
    const today = input.today;
    const tasks = input.tasks || [];
    const done = input.done || {};
    const settings = input.settings || {};
    const bufferDays = Number(settings.bufferDays) || 0;
    const step = Number(settings.step) > 0 ? Number(settings.step) : 0.5;

    const remaining = {};
    const active = [];
    const overdue = [];

    tasks.forEach(function (t) {
      const r = Math.max(0, (Number(t.points) || 0) - (Number(done[t.id]) || 0));
      remaining[t.id] = r;
      if (r <= 0) return;
      if (t.deadline < today) {
        overdue.push({ taskId: t.id, remaining: r });
        return;
      }
      let eff = addDays(t.deadline, -bufferDays);
      if (eff < today) eff = today;
      active.push({ task: t, r: r, eff: eff });
    });

    active.sort(function (a, b) {
      if (a.eff !== b.eff) return a.eff < b.eff ? -1 : 1;
      return a.task.id < b.task.id ? -1 : 1;
    });

    const dates = [];
    if (active.length > 0) {
      let horizon = today;
      active.forEach(function (a) {
        if (a.eff > horizon) horizon = a.eff;
      });
      for (let d = today; d <= horizon; d = addDays(d, 1)) dates.push(d);
    }

    const days = dates.map(function (date) {
      return { date: date, capacity: capacityOf(date, settings), items: [], total: 0 };
    });
    const indexOf = {};
    days.forEach(function (day, i) {
      indexOf[day.date] = i;
    });
    const claimed = {};

    active.forEach(function (a) {
      const last = indexOf[a.eff];
      const window = dates.slice(0, last + 1);
      const avail = window.map(function (d) {
        return Math.max(0, capacityOf(d, settings) - (claimed[d] || 0));
      });
      const totalAvail = avail.reduce(function (s, v) {
        return s + v;
      }, 0);
      if (totalAvail <= 0) return;

      const qs = avail.map(function (v) {
        return (a.r * v) / totalAvail;
      });
      const rounded = distribute(qs, step, roundToStep(a.r, step));

      window.forEach(function (date, i) {
        const pts = rounded[i];
        claimed[date] = Number(((claimed[date] || 0) + pts).toFixed(4));
        if (pts <= 0) return;
        const day = days[indexOf[date]];
        day.items.push({ taskId: a.task.id, points: pts });
        day.total = Number((day.total + pts).toFixed(4));
      });
    });

    const shortfalls = [];
    if (active.length > 0) {
      const deadlines = active
        .map(function (a) {
          return a.eff;
        })
        .filter(function (d, i, arr) {
          return arr.indexOf(d) === i;
        })
        .sort();
      deadlines.forEach(function (d) {
        const need = active
          .filter(function (a) {
            return a.eff <= d;
          })
          .reduce(function (s, a) {
            return s + a.r;
          }, 0);
        let available = 0;
        for (let u = today; u <= d; u = addDays(u, 1)) available += capacityOf(u, settings);
        const gap = Number((need - available).toFixed(4));
        if (gap > 0) {
          shortfalls.push({
            deadline: d,
            need: Number(need.toFixed(4)),
            available: Number(available.toFixed(4)),
            gap: gap,
          });
        }
      });
    }

    return {
      days: days,
      shortfalls: shortfalls,
      overdue: overdue,
      remaining: remaining,
    };
  }

  g.WPP = g.WPP || {};
  g.WPP.scheduler = {
    addDays: addDays,
    diffDays: diffDays,
    capacityOf: capacityOf,
    roundToStep: roundToStep,
    parseDate: parseDate,
    fmtDate: fmtDate,
    plan: plan,
  };
})(typeof window !== 'undefined' ? window : globalThis);
