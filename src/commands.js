(function (g) {
  'use strict';

  const ALIASES = {
    加: 'add',
    add: 'add',
    改: 'edit',
    edit: 'edit',
    删: 'delete',
    del: 'delete',
    delete: 'delete',
    容量: 'capacity',
    cap: 'capacity',
    基准: 'baseline',
    base: 'baseline',
    步长: 'step',
    step: 'step',
    完成: 'done',
    done: 'done',
    帮助: 'help',
    help: 'help',
  };

  const NUM = /^\d+(\.\d+)?$/;
  const WEEKDAYS = {
    周日: 0, 周天: 0, 周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6,
    星期日: 0, 星期天: 0, 星期一: 1, 星期二: 2, 星期三: 3, 星期四: 4, 星期五: 5, 星期六: 6,
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function isRealDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d, 12);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function fmt(y, m, d) {
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  // 12/5至12/10 或 12/5~12/10 → { start, deadline }
  function parseDateRange(tk, today) {
    const parts = String(tk).split(/[~至]/);
    if (parts.length !== 2) return null;
    const start = parseDateToken(parts[0], today);
    const end = parseDateToken(parts[1], today);
    if (!start || !end) return { invalid: true };
    if (start > end) return { reversed: true };
    return { start: start, deadline: end };
  }

  function looksLikeDate(tk) {
    return /[\/\-]/.test(tk) || /^(今天|明天|后天|周|星期)/.test(tk) || /天后$/.test(tk);
  }

  function parseDateToken(tk, today) {
    const S = g.WPP.scheduler;
    let m;

    m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(tk);
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      return isRealDate(y, mo, d) ? fmt(y, mo, d) : null;
    }

    m = /^(\d{1,2})[\/-](\d{1,2})$/.exec(tk);
    if (m) {
      const mo = Number(m[1]);
      const d = Number(m[2]);
      const y = Number(today.slice(0, 4));
      if (!isRealDate(y, mo, d)) return null;
      const out = fmt(y, mo, d);
      return out < today ? fmt(y + 1, mo, d) : out;
    }

    if (tk === '今天') return today;
    if (tk === '明天') return S.addDays(today, 1);
    if (tk === '后天') return S.addDays(today, 2);

    m = /^(\d+)天后$/.exec(tk);
    if (m) return S.addDays(today, Number(m[1]));

    if (Object.prototype.hasOwnProperty.call(WEEKDAYS, tk)) {
      const current = S.parseDate(today).getDay();
      let delta = (WEEKDAYS[tk] - current + 7) % 7;
      if (delta === 0) delta = 7;
      return S.addDays(today, delta);
    }

    return null;
  }

  function parse(line, ctx) {
    const today = (ctx && ctx.today) || '';
    const text = String(line == null ? '' : line).trim();
    if (!text) return { ok: false, message: '输入为空。试试：加 写报告 8 12/5' };

    const tokens = text.split(/\s+/);
    const cmd = ALIASES[tokens[0]];
    if (!cmd) return { ok: false, message: '不认识「' + tokens[0] + '」，输入 帮助 查看用法' };

    if (cmd === 'help') return { ok: true, action: { type: 'help' } };

    if (cmd === 'capacity') {
      const dateTok = tokens[1];
      const numTok = tokens[2];
      if (!dateTok || !numTok) return { ok: false, message: '格式：容量 12/3 2' };
      const date = parseDateToken(dateTok, today);
      if (!date) return { ok: false, message: '日期看不懂，试试 12/5 或 2026-12-05' };
      if (!NUM.test(numTok)) return { ok: false, message: '「' + numTok + '」不是有效的点数' };
      return { ok: true, action: { type: 'capacity', date: date, points: Number(numTok) } };
    }

    if (cmd === 'baseline') {
      const numTok = tokens[1];
      if (!numTok) return { ok: false, message: '格式：基准 4' };
      if (!NUM.test(numTok)) return { ok: false, message: '「' + numTok + '」不是有效的点数' };
      return { ok: true, action: { type: 'baseline', points: Number(numTok) } };
    }

    if (cmd === 'step') {
      const numTok = tokens[1];
      if (!numTok) return { ok: false, message: '格式：步长 1（1 = 整点，0.5 = 半点）' };
      if (!NUM.test(numTok) || !(Number(numTok) > 0)) {
        return { ok: false, message: '步长必须是大于 0 的数，比如 1 或 0.5' };
      }
      return { ok: true, action: { type: 'step', points: Number(numTok) } };
    }

    const name = tokens[1];
    if (!name) return { ok: false, message: '任务名不能为空，格式：' + tokens[0] + ' 名称 点数 日期' };

    if (cmd === 'delete') return { ok: true, action: { type: 'delete', name: name } };

    let points;
    let start;
    let deadline;
    for (let i = 2; i < tokens.length; i++) {
      const tk = tokens[i];
      if (NUM.test(tk)) {
        points = Number(tk);
        continue;
      }
      const range = parseDateRange(tk, today);
      if (range) {
        if (range.reversed) return { ok: false, message: '日期范围反了：开始日不能晚于截止日' };
        if (range.invalid) return { ok: false, message: '日期看不懂，试试 12/5至12/10' };
        start = range.start;
        deadline = range.deadline;
        continue;
      }
      const d = parseDateToken(tk, today);
      if (d) {
        deadline = d;
        continue;
      }
      return {
        ok: false,
        message: looksLikeDate(tk)
          ? '日期看不懂，试试 12/5 或 2026-12-05'
          : '「' + tk + '」不是有效的点数',
      };
    }

    if (cmd === 'add' && points == null) {
      return { ok: false, message: '任务缺少数值点数，格式：加 名称 8 12/5' };
    }

    if (cmd === 'done') return { ok: true, action: { type: 'done', name: name, points: points } };

    return {
      ok: true,
      action: { type: cmd, name: name, points: points, start: start, deadline: deadline },
    };
  }

  g.WPP = g.WPP || {};
  g.WPP.commands = {
    parse: parse,
    parseDateToken: parseDateToken,
  };
})(typeof window !== 'undefined' ? window : globalThis);
