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
    const n = Number(raw);
    if (!isFinite(n) || n < 0) return 0;
    return n;
  }

  function isValidISO(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const parts = s.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];
    const dt = new Date(y, m - 1, d, 12);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function roundToStep(x, step) {
    if (!(step > 0)) return Math.round(Number(x) || 0);
    return Number((Math.round(x / step) * step).toFixed(4));
  }

  // 把一组理想配额 qs 按 step 取整（最大余数法），且每天的取整结果不超过当天可用容量 avails。
  function distribute(qs, avails, step, target) {
    if (qs.length === 0) return [];
    const caps = avails.map(function (a) {
      return Math.max(0, Math.floor(a / step + 1e-9));
    });
    const ideal = qs.map(function (q) {
      return q > 0 && isFinite(q) ? q / step : 0;
    });
    const result = ideal.map(function (x, i) {
      return Math.min(Math.floor(x + 1e-9), caps[i]);
    });
    const baseSum = result.reduce(function (s, v) {
      return s + v;
    }, 0);
    const capSum = caps.reduce(function (s, v) {
      return s + v;
    }, 0);
    const targetSteps = Math.min(Math.max(0, Math.round(target / step)), capSum);
    let diff = targetSteps - baseSum;

    if (diff > 0) {
      const order = ideal
        .map(function (x, i) {
          return { i: i, frac: x - Math.floor(x + 1e-9), room: caps[i] - result[i] };
        })
        .filter(function (o) {
          return o.room > 0;
        })
        .sort(function (a, b) {
          return b.frac - a.frac || a.i - b.i;
        });
      let roomLeft = order.reduce(function (s, o) {
        return s + o.room;
      }, 0);
      let k = 0;
      while (diff > 0 && roomLeft > 0 && k < 200000) {
        const o = order[k % order.length];
        if (o.room > 0) {
          result[o.i] += 1;
          o.room -= 1;
          roomLeft -= 1;
          diff -= 1;
        }
        k += 1;
      }
    } else if (diff < 0) {
      const order = ideal
        .map(function (x, i) {
          return { i: i, frac: x - Math.floor(x + 1e-9) };
        })
        .sort(function (a, b) {
          return a.frac - b.frac || a.i - b.i;
        });
      let left = result.reduce(function (s, v) {
        return s + v;
      }, 0);
      let k = 0;
      while (diff < 0 && left > 0 && k < 200000) {
        const idx = order[k % order.length].i;
        if (result[idx] > 0) {
          result[idx] -= 1;
          left -= 1;
          diff += 1;
        }
        k += 1;
      }
    }

    return result.map(function (v) {
      return Number((v * step).toFixed(4));
    });
  }

  function plan(input) {
    const today = input.today;
    const tasks = input.tasks || [];
    const done = input.done || {};
    const settings = input.settings || {};
    const rawBuffer = Number(settings.bufferDays);
    const bufferDays = isFinite(rawBuffer) && rawBuffer > 0 ? Math.floor(rawBuffer) : 0;
    const rawStep = Number(settings.step);
    const step = isFinite(rawStep) && rawStep > 0 ? rawStep : 1;

    const remaining = {};
    const active = [];
    const overdue = [];

    tasks.forEach(function (t) {
      const r = Math.max(0, (Number(t.points) || 0) - (Number(done[t.id]) || 0));
      remaining[t.id] = r;
      if (r <= 0) return;
      if (!isValidISO(t.deadline)) return;
      if (t.start && !isValidISO(t.start)) return;
      if (t.deadline < today) {
        overdue.push({ taskId: t.id, remaining: r });
        return;
      }
      let eff = addDays(t.deadline, -bufferDays);
      if (eff < today) eff = today;
      const from = t.start && t.start > today ? t.start : today;
      if (from > eff) return;
      active.push({ task: t, r: r, eff: eff, from: from });
    });

    // 截止日早的先排；同一天截止时，开始得晚的（窗口更窄）先占容量，避免被长任务挤掉。
    active.sort(function (a, b) {
      if (a.eff !== b.eff) return a.eff < b.eff ? -1 : 1;
      if (a.from !== b.from) return a.from > b.from ? -1 : 1;
      return a.task.id < b.task.id ? -1 : 1;
    });

    const dates = [];
    if (active.length > 0) {
      let horizon = today;
      active.forEach(function (a) {
        if (a.eff > horizon) horizon = a.eff;
      });
      let guard = 0;
      for (let d = today; d <= horizon && guard < 3650; d = addDays(d, 1)) {
        dates.push(d);
        guard += 1;
      }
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
      const first = indexOf[a.from];
      const last = indexOf[a.eff];
      if (first == null || last == null) return;
      const window = dates.slice(first, last + 1);
      const avail = window.map(function (d) {
        return Math.max(0, capacityOf(d, settings) - (claimed[d] || 0));
      });
      const totalAvail = avail.reduce(function (s, v) {
        return s + v;
      }, 0);
      if (totalAvail <= 0) return;

      const qs = avail.map(function (v) {
        return Math.min(v, (a.r * v) / totalAvail);
      });
      const rounded = distribute(qs, avail, step, roundToStep(a.r, step));

      window.forEach(function (date, i) {
        const pts = rounded[i];
        claimed[date] = Number(((claimed[date] || 0) + pts).toFixed(4));
        if (pts <= 0) return;
        const day = days[indexOf[date]];
        day.items.push({ taskId: a.task.id, points: pts });
        day.total = Number((day.total + pts).toFixed(4));
      });
    });

    // 可行性：对每个截止日，再按各个开始日切分区间检查。
    // 任务是可抢占的，但开始日之前的容量它用不上，所以要逐个窗口算。
    const shortfalls = [];
    const deadlines = [];
    const starts = [];
    active.forEach(function (a) {
      if (deadlines.indexOf(a.eff) < 0) deadlines.push(a.eff);
      if (starts.indexOf(a.from) < 0) starts.push(a.from);
    });
    deadlines.sort();
    starts.sort();

    deadlines.forEach(function (d) {
      let worst = null;
      starts.forEach(function (s) {
        if (s > d) return;
        const need = active
          .filter(function (a) {
            return a.eff <= d && a.from >= s;
          })
          .reduce(function (sum, a) {
            return sum + a.r;
          }, 0);
        if (need <= 0) return;
        let available = 0;
        for (let u = s; u <= d; u = addDays(u, 1)) available += capacityOf(u, settings);
        const gap = Number((need - available).toFixed(4));
        if (gap > 0 && (!worst || gap > worst.gap)) {
          worst = {
            deadline: d,
            need: Number(need.toFixed(4)),
            available: Number(available.toFixed(4)),
            gap: gap,
          };
        }
      });
      if (worst) shortfalls.push(worst);
    });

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
