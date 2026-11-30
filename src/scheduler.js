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

  g.WPP = g.WPP || {};
  g.WPP.scheduler = {
    addDays: addDays,
    diffDays: diffDays,
    capacityOf: capacityOf,
    roundToStep: roundToStep,
    parseDate: parseDate,
    fmtDate: fmtDate,
  };
})(typeof window !== 'undefined' ? window : globalThis);
