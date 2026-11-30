# 工作点排期器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做一个手机浏览器可用的单文件网页，把任务按「工作点」自动铺到每天，保证不超每日容量、不误截止日。

**Architecture:** 纯前端零依赖。源码拆成 `src/` 下的 4 个 IIFE 脚本（scheduler / store / commands / app），各自挂在 `window.WPP` 命名空间下；`tools/build.mjs` 把 CSS 与脚本内联进 `src/template.html`，产出单文件 `index.html`。逻辑层用 `node:test` 做单元测试，界面层用 Playwright 做视觉验收。

**Tech Stack:** 原生 HTML/CSS/JS（ES2020）、Node 24 内置测试运行器、localStorage。

**Spec:** `docs/2026-11-30-work-point-planner-design.md`

## Global Constraints

- **零外部依赖**：`index.html` 内不得出现任何 `http://` / `https://` 引用（无 CDN、无外链字体、无图片 URL）
- **单文件交付**：CSS 与全部 JS 内联进 `index.html`
- **中文界面**：所有用户可见文案用中文
- **日期格式**：内部统一 `YYYY-MM-DD` 字符串，比较用字符串比较
- **存储键**：`localStorage` 键名固定 `wpp.v1`
- **移动优先**：390×844 视口下无横向滚动；可点区域 ≥ 44px；基础字号 ≥ 16px（防 iOS 聚焦缩放）
- **Node 版本**：≥ 20（本机 24.16.0）
- **Git**：用户未授权建仓库。`git init` / `commit` 一律先经用户同意；本计划中的提交步骤标记为「可选」

## Review Focus

以下 5 类输入最容易在真实使用中把程序搞坏，每条都必须有对应测试：

1. **容量或点数为 0 / 负数** —— 用户手滑输入 `0` 或 `-1`，程序应拒绝保存或安全跳过该天，绝不能除零得到 `Infinity`/`NaN` 并让整张日历变成乱码
2. **截止日早于今天（逾期任务）** —— 应当单列为「欠账」、不参与「排不完」判据，而不是让报警永远消不掉
3. **任务重名或名称含 HTML 特殊字符** —— 命令层应明确报错，渲染层必须转义，不能把 `<script>` 当任务名执行
4. **截止日在一年之后** —— 日历必须限制渲染天数，不能一次渲染 365 行卡死手机
5. **localStorage 数据损坏或被清空** —— 必须回落到默认态并给出可见提示，不能白屏

---

### Task 1: 项目骨架、构建脚本与测试运行器

**Files:**
- Create: `package.json`, `src/template.html`, `src/style.css`, `src/scheduler.js`, `src/store.js`, `src/commands.js`, `src/app.js`, `tools/build.mjs`, `tests/build.test.mjs`, `index.html`（由构建产出）

**Interfaces:**
- Consumes: 无
- Produces: `node tools/build.mjs` 生成 `index.html`；`npm test` 跑 `node --test tests/`

- [ ] **Step 1: 写构建测试（先失败）**

`tests/build.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('build produces a single self-contained index.html', () => {
  execFileSync('node', ['tools/build.mjs'], { stdio: 'pipe' });
  const html = readFileSync('index.html', 'utf8');
  assert.ok(!html.includes('<!--STYLE-->'), 'style placeholder replaced');
  assert.ok(!html.includes('<!--SCRIPT-->'), 'script placeholder replaced');
  assert.ok(!/https?:\/\//.test(html), 'no external URLs');
  assert.ok(html.includes('WPP.scheduler'), 'scheduler inlined');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/build.test.mjs`
Expected: FAIL，`ENOENT` 找不到 `tools/build.mjs`

- [ ] **Step 3: 建骨架**

`package.json`：

```json
{
  "name": "work-point-planner",
  "private": true,
  "type": "commonjs",
  "scripts": { "test": "node --test tests/", "build": "node tools/build.mjs" }
}
```

`src/template.html`（占位符原样保留）：

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<title>工作点排期器</title>
<style><!--STYLE--></style>
</head>
<body>
<header id="topbar">
  <div class="brand">工作点排期器</div>
  <div id="summary"></div>
</header>
<div id="banner" hidden></div>
<form id="cmdbar"><input id="cmdInput" placeholder="输入命令，如：加 综述 8 12/6" autocomplete="off"><button type="submit">执行</button></form>
<main>
  <section id="view-today"></section>
  <section id="view-agenda" hidden></section>
  <section id="view-tasks" hidden></section>
</main>
<nav id="tabs">
  <button data-tab="today" class="on">今天</button>
  <button data-tab="agenda">全部日程</button>
  <button data-tab="tasks">任务</button>
</nav>
<div id="sheet" hidden></div>
<script><!--SCRIPT--></script>
</body>
</html>
```

四个 JS 文件此刻只放命名空间空壳，例如 `src/scheduler.js`：

```js
(function (g) {
  'use strict';
  g.WPP = g.WPP || {};
  g.WPP.scheduler = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

另外三个同样结构，`g.WPP.store` / `g.WPP.commands` / `g.WPP.app = {}`。

`src/style.css` 先放 `body{font-family:system-ui;margin:0}` 即可。

`tools/build.mjs`：

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');

const css = read('src/style.css');
const js = ['src/scheduler.js', 'src/store.js', 'src/commands.js', 'src/app.js']
  .map(read)
  .join('\n;\n');

let html = read('src/template.html');
html = html.replace('<!--STYLE-->', () => css);
html = html.replace('<!--SCRIPT-->', () => js);
writeFileSync(join(root, 'index.html'), html);
console.log('built index.html');
```

> `replace` 必须传函数形式，否则 CSS/JS 里的 `$&`、`$'` 会被当成替换模式。

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/build.test.mjs`
Expected: PASS（1 test）

- [ ] **Step 5: 提交（可选，需用户先批准建仓库）**

```bash
git add package.json src tools tests index.html
git commit -m "chore: scaffold single-file app with build script"
```

---

### Task 2: 日期与容量基础函数

**Files:**
- Modify: `src/scheduler.js`
- Test: `tests/scheduler.date.test.mjs`

**Interfaces:**
- Consumes: 无
- Produces: `WPP.scheduler` 上的
  - `addDays(dateStr: string, n: number): string`
  - `diffDays(a: string, b: string): number`（b − a，单位天）
  - `capacityOf(dateStr: string, settings: {baseline:number, overrides:Record<string,number>}): number`
  - `roundToStep(x: number, step: number): number`

- [ ] **Step 1: 写测试**

`tests/scheduler.date.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';

const S = globalThis.WPP.scheduler;

test('addDays crosses month and year boundaries', () => {
  assert.equal(S.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(S.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(S.addDays('2026-12-01', 0), '2026-12-01');
});

test('diffDays counts whole days', () => {
  assert.equal(S.diffDays('2026-12-01', '2026-12-10'), 9);
  assert.equal(S.diffDays('2026-12-10', '2026-12-01'), -9);
});

test('capacityOf uses override when present, else baseline', () => {
  const settings = { baseline: 5, overrides: { '2026-12-03': 2, '2026-12-04': 0 } };
  assert.equal(S.capacityOf('2026-12-02', settings), 5);
  assert.equal(S.capacityOf('2026-12-03', settings), 2);
  assert.equal(S.capacityOf('2026-12-04', settings), 0);
});

test('capacityOf never returns negative', () => {
  assert.equal(S.capacityOf('2026-12-03', { baseline: 5, overrides: { '2026-12-03': -3 } }), 0);
});

test('roundToStep rounds to nearest step', () => {
  assert.equal(S.roundToStep(2.4, 0.5), 2.5);
  assert.equal(S.roundToStep(2.2, 0.5), 2);
  assert.equal(S.roundToStep(2.6, 1), 3);
  assert.equal(S.roundToStep(0, 0.5), 0);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/scheduler.date.test.mjs`
Expected: FAIL，`S.addDays is not a function`

- [ ] **Step 3: 实现**

在 `src/scheduler.js` 的 IIFE 内实现。要点：

- 日期一律按**本地时区中午 12:00** 构造 `new Date(y, m-1, d, 12)`，避免夏令时/时区导致 `addDays` 少一天
- `addDays` 用 `d.setDate(d.getDate() + n)` 后格式化为 `YYYY-MM-DD`（手动补零，不用 `toISOString()`，那是 UTC）
- `capacityOf` 返回 `Math.max(0, Number(v) || 0)`，杜绝负数与 `NaN`
- `roundToStep` 用 `Math.round(x / step) * step`，再 `Number(result.toFixed(4))` 消掉浮点尾巴

挂在命名空间上：

```js
g.WPP.scheduler = { addDays, diffDays, capacityOf, roundToStep };
```

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/scheduler.date.test.mjs`
Expected: PASS（5 tests）

- [ ] **Step 5: 提交（可选）**

```bash
git add src/scheduler.js tests/scheduler.date.test.mjs
git commit -m "feat: date and capacity helpers"
```

---

### Task 3: 排期核心算法 `plan()`

**Files:**
- Modify: `src/scheduler.js`
- Test: `tests/scheduler.plan.test.mjs`

**Interfaces:**
- Consumes: Task 2 的 `addDays` / `diffDays` / `capacityOf` / `roundToStep`
- Produces:

```js
WPP.scheduler.plan({
  today: 'YYYY-MM-DD',
  tasks: [{ id, name, points, deadline }],
  done: { [taskId]: number },          // 累计已完成点数
  settings: { baseline, step, bufferDays, overrides }
}) -> {
  days: [{ date, capacity, items: [{ taskId, points }], total }],
  shortfalls: [{ deadline, need, available, gap }],
  overdue: [{ taskId, remaining }],
  remaining: { [taskId]: number }
}
```

- [ ] **Step 1: 写测试**

`tests/scheduler.plan.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';

const S = globalThis.WPP.scheduler;
const base = { baseline: 5, step: 0.5, bufferDays: 0, overrides: {} };
const plan = (tasks, extra = {}) => S.plan({ today: '2026-12-01', tasks, done: {}, settings: base, ...extra });

test('single task spreads evenly across the window', () => {
  const p = plan([{ id: 't1', name: 'A', points: 30, deadline: '2026-12-10' }]);
  assert.equal(p.days.length, 10);
  assert.equal(p.days[0].date, '2026-12-01');
  for (const d of p.days) assert.equal(d.total, 3);
});

test('two tasks: earlier deadline gets capacity first', () => {
  const p = plan([
    { id: 't1', name: 'A', points: 10, deadline: '2026-12-05' },
    { id: 't2', name: 'B', points: 20, deadline: '2026-12-10' },
  ]);
  for (let i = 0; i < 5; i++) {
    assert.equal(item(p.days[i], 't1'), 2);
    assert.equal(item(p.days[i], 't2'), 1.5);
  }
  for (let i = 5; i < 10; i++) {
    assert.equal(item(p.days[i], 't1'), 0);
    assert.equal(item(p.days[i], 't2'), 2.5);
  }
});

test('an urgent task is not starved by a long one', () => {
  const p = plan([
    { id: 't1', name: 'A', points: 10, deadline: '2026-12-02' },
    { id: 't2', name: 'B', points: 40, deadline: '2026-12-10' },
  ]);
  assert.equal(item(p.days[0], 't1'), 5);
  assert.equal(item(p.days[0], 't2'), 0);
  assert.equal(item(p.days[2], 't2'), 5);
});

test('rounding keeps the total exactly equal to remaining', () => {
  const p = plan([{ id: 't1', name: 'A', points: 7, deadline: '2026-12-03' }]);
  const sum = p.days.reduce((s, d) => s + d.total, 0);
  assert.equal(sum, 7);
  assert.deepEqual(p.days.map((d) => d.total), [2.5, 2.5, 2]);
});

test('already finished points are subtracted', () => {
  const p = S.plan({
    today: '2026-12-01',
    tasks: [{ id: 't1', name: 'A', points: 10, deadline: '2026-12-02' }],
    done: { t1: 6 },
    settings: base,
  });
  assert.equal(p.remaining.t1, 4);
  assert.equal(p.days[0].total, 2);
});

function item(day, taskId) {
  const it = day.items.find((x) => x.taskId === taskId);
  return it ? it.points : 0;
}
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/scheduler.plan.test.mjs`
Expected: FAIL，`S.plan is not a function`

- [ ] **Step 3: 实现 `plan()`**

算法（任务主循环，按截止日从早到晚依次占用容量）：

1. `remaining[i] = max(0, points - done[i])`
2. 有效截止日 `eff[i] = addDays(deadline, -bufferDays)`，若早于 `today` 则取 `today`
3. 活跃任务 = `remaining > 0 && deadline >= today`；其余（`remaining > 0 && deadline < today`）进 `overdue`
4. 时间轴 = `today` 到 `max(eff)`，每天生成 `{date, capacity: capacityOf(date), items: [], total: 0}`
5. `claimed[date] = 0`，记录已被更早截止任务占用的容量
6. 对每个活跃任务按 `(eff 升序, id 升序)` 排序后依次处理：
   - `avail[d] = max(0, capacity[d] - claimed[d])`，窗口为 `today..eff[i]`
   - `totalAvail = Σ avail[d]`
   - 若 `totalAvail <= 0`：本任务一个点也排不进去，跳过（由 Task 4 的可行性别报缺口）
   - 否则每天配额 `q[d] = r * avail[d] / totalAvail`（**按当天剩余容量的同一比例铺开**）
   - 用**最大余数法**把 `q` 取整到 `step` 网格，并强制 `Σ取整值 === roundToStep(r, step)`：先各自 `Math.floor(q/step)`，再把差额按小数部分从大到小逐份补 `step`（差额为负则从小到大扣）
   - 写进对应 `days[].items`，累加 `claimed[d]`
7. `items` 内按任务在当日首次出现的顺序排列；`days[].total` 为当日合计

> 除零保护：`totalAvail <= 0` 必须先返回，`avail[d]` 必须 `max(0, …)`，否则出 `Infinity`。

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/scheduler.plan.test.mjs`
Expected: PASS（5 tests）

- [ ] **Step 5: 提交（可选）**

```bash
git add src/scheduler.js tests/scheduler.plan.test.mjs
git commit -m "feat: even-spread scheduling algorithm"
```

---

### Task 4: 可行性检查、逾期与缓冲

**Files:**
- Modify: `src/scheduler.js`
- Test: `tests/scheduler.feasibility.test.mjs`

**Interfaces:**
- Consumes: Task 3 的 `plan()` 结构
- Produces: `plan()` 返回值中的 `shortfalls` / `overdue` 字段按设计文档语义填满

- [ ] **Step 1: 写测试**

`tests/scheduler.feasibility.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';

const S = globalThis.WPP.scheduler;
const base = { baseline: 5, step: 0.5, bufferDays: 0, overrides: {} };
const plan = (tasks, extra = {}) => S.plan({ today: '2026-12-01', tasks, done: {}, settings: base, ...extra });

test('a feasible plan reports no shortfall', () => {
  const p = plan([{ id: 't1', name: 'A', points: 20, deadline: '2026-12-05' }]);
  assert.equal(p.shortfalls.length, 0);
});

test('detects a real over-subscription', () => {
  const p = plan([{ id: 't1', name: 'A', points: 30, deadline: '2026-12-05' }]);
  assert.deepEqual(p.shortfalls, [
    { deadline: '2026-12-05', need: 30, available: 25, gap: 5 },
  ]);
});

test('overdue tasks are listed separately and excluded from shortfalls', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-11-29' }]);
  assert.deepEqual(p.overdue, [{ taskId: 't1', remaining: 10 }]);
  assert.equal(p.shortfalls.length, 0);
  assert.equal(p.days.length, 0);
});

test('a zero-capacity day receives nothing', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-12-03' }], {
    settings: { ...base, overrides: { '2026-12-02': 0 } },
  });
  assert.equal(p.days[1].total, 0);
  assert.equal(p.days[0].total, 5);
  assert.equal(p.days[2].total, 5);
});

test('bufferDays pulls the whole schedule forward', () => {
  const p = plan([{ id: 't1', name: 'A', points: 10, deadline: '2026-12-05' }], {
    settings: { ...base, bufferDays: 1 },
  });
  assert.equal(p.days.length, 4);
  assert.equal(p.days[3].date, '2026-12-04');
  assert.equal(p.days[0].total, 2.5);
});

test('negative or zero points never produce NaN', () => {
  const p = plan([{ id: 't1', name: 'A', points: 0, deadline: '2026-12-05' }]);
  assert.equal(p.days.length, 0);
  for (const d of p.days) assert.ok(Number.isFinite(d.total));
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/scheduler.feasibility.test.mjs`
Expected: FAIL（`shortfalls` 为 `undefined` 或断言不符）

- [ ] **Step 3: 实现**

在 `plan()` 里补：

- **可行性**：取所有活跃任务的**去重有效截止日**，升序；对每个 `d`，`need = Σ remaining[i]（eff[i] <= d）`，`available = Σ capacityOf(u) for u in today..d`（用原始容量，不是 `claimed` 后的余量），`gap = max(0, need - available)`
- **只输出 `gap > 0` 的条目**；按 `deadline` 升序
- **逾期**：`overdue = [{taskId, remaining}]`，只含 `deadline < today && remaining > 0`
- 逾期任务**不**进入上面的 `need` 统计

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/scheduler.feasibility.test.mjs`
Expected: PASS（6 tests）

- [ ] **Step 5: 提交（可选）**

```bash
git add src/scheduler.js tests/scheduler.feasibility.test.mjs
git commit -m "feat: feasibility, overdue and buffer handling"
```

---

### Task 5: 状态与持久化 `store.js`

**Files:**
- Create/Modify: `src/store.js`
- Test: `tests/store.test.mjs`

**Interfaces:**
- Consumes: 无
- Produces: `WPP.store` 上的
  - `defaultState(): State`
  - `load(storage: Storage): State`
  - `save(state: State, storage: Storage): void`
  - `newId(state: State): string`
  - `totalDone(logs: Record<string,Record<string,number>>, taskId: string): number`
  - `snapshotOnce(state: State, date: string, items: Array<{taskId,points}>): void`（`history[date]` 已存在则不动）
  - `exportJSON(state): string`
  - `importJSON(text): {ok:true, state:State} | {ok:false, message:string}`

State 形状：

```js
{
  version: 1,
  seq: 0,
  settings: { baseline: 5, step: 0.5, bufferDays: 0 },
  tasks: [{ id, name, points, deadline }],
  capacityOverrides: {},   // date -> number
  logs: {},                // date -> { taskId: points }
  history: {}              // date -> { taskId: plannedPoints }
}
```

- [ ] **Step 1: 写测试**

`tests/store.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/store.js';

const W = globalThis.WPP.store;
const mem = () => { const m = new Map(); return {
  getItem: (k) => (m.has(k) ? m.get(k) : null),
  setItem: (k, v) => m.set(k, String(v)),
  removeItem: (k) => m.delete(k),
}; };

test('defaultState has the documented shape', () => {
  const s = W.defaultState();
  assert.equal(s.version, 1);
  assert.deepEqual(s.settings, { baseline: 5, step: 0.5, bufferDays: 0 });
  assert.deepEqual(s.tasks, []);
});

test('save then load round-trips', () => {
  const st = mem();
  const s = W.defaultState();
  s.tasks.push({ id: 't1', name: 'A', points: 10, deadline: '2026-12-05' });
  W.save(s, st);
  assert.deepEqual(W.load(st), s);
});

test('load falls back to a default state on corrupt data', () => {
  const st = mem();
  st.setItem('wpp.v1', '{not json');
  assert.deepEqual(W.load(st), W.defaultState());
});

test('totalDone sums every date for one task', () => {
  assert.equal(W.totalDone({ '2026-12-01': { t1: 2 }, '2026-12-02': { t1: 1.5 } }, 't1'), 3.5);
  assert.equal(W.totalDone({}, 't1'), 0);
});

test('snapshotOnce never overwrites an existing day', () => {
  const s = W.defaultState();
  W.snapshotOnce(s, '2026-12-01', [{ taskId: 't1', points: 2 }]);
  W.snapshotOnce(s, '2026-12-01', [{ taskId: 't1', points: 9 }]);
  assert.deepEqual(s.history['2026-12-01'], { t1: 2 });
});

test('export then import round-trips', () => {
  const s = W.defaultState();
  s.tasks.push({ id: 't1', name: 'A', points: 10, deadline: '2026-12-05' });
  const r = W.importJSON(W.exportJSON(s));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.tasks, s.tasks);
});

test('import rejects malformed or foreign JSON', () => {
  assert.equal(W.importJSON('{oops').ok, false);
  assert.equal(W.importJSON('{"version":99}').ok, false);
  assert.equal(W.importJSON('[]').ok, false);
});

test('newId is unique across calls', () => {
  const s = W.defaultState();
  const a = W.newId(s), b = W.newId(s);
  assert.notEqual(a, b);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/store.test.mjs`
Expected: FAIL，`W.defaultState is not a function`

- [ ] **Step 3: 实现**

要点：

- `load` 用 `try/catch` 包住 `JSON.parse`，并对结果做 `version === 1 && Array.isArray(tasks)` 检查，不满足返回 `defaultState()`
- 缺字段时补齐（老数据升级用），但 `version` 不是 1 一律拒绝
- `importJSON` 同样校验，返回 `{ok:false, message:'这个文件不是本程序导出的数据'}`
- `newId` 用 `state.seq++` 生成 `t${seq}`，并保证与已有 id 不冲突
- `save` 除 `localStorage` 写失败（隐私模式）时 `console.warn`，不抛出

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/store.test.mjs`
Expected: PASS（8 tests）

- [ ] **Step 5: 提交（可选）**

```bash
git add src/store.js tests/store.test.mjs
git commit -m "feat: local state store with import/export"
```

---

### Task 6: 命令解析 `commands.js`

**Files:**
- Create/Modify: `src/commands.js`
- Test: `tests/commands.test.mjs`

**Interfaces:**
- Consumes: `WPP.scheduler.addDays`
- Produces: `WPP.commands.parse(line: string, ctx: {today: string}): Result`

```js
type Result =
  | { ok: true,  action: { type: 'add'|'edit'|'delete'|'capacity'|'baseline'|'done'|'help', ... } }
  | { ok: false, message: string }
```

各 action 字段：
- `add` / `edit` / `done`：`{ name: string, points?: number, deadline?: string }`
- `delete`：`{ name: string }`
- `capacity`：`{ date: string, points: number }`
- `baseline`：`{ points: number }`
- `help`：`{}`

- [ ] **Step 1: 写测试**

`tests/commands.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/scheduler.js';
import '../src/commands.js';

const P = globalThis.WPP.commands.parse;
const ctx = { today: '2026-12-01' };

test('加 with points and date', () => {
  assert.deepEqual(P('加 写报告 8 12/5', ctx), {
    ok: true,
    action: { type: 'add', name: '写报告', points: 8, deadline: '2026-12-05' },
  });
});

test('加 without a date leaves deadline undefined', () => {
  assert.deepEqual(P('加 综述 8', ctx), {
    ok: true,
    action: { type: 'add', name: '综述', points: 8, deadline: undefined },
  });
});

test('relative date words resolve against today', () => {
  const r = P('加 读书 3 明天', ctx);
  assert.equal(r.action.deadline, '2026-12-02');
});

test('edit keeps unspecified fields undefined', () => {
  assert.deepEqual(P('改 写报告 10', ctx).action, {
    type: 'edit', name: '写报告', points: 10, deadline: undefined,
  });
  assert.deepEqual(P('改 写报告 12/9', ctx).action, {
    type: 'edit', name: '写报告', points: undefined, deadline: '2026-12-09',
  });
});

test('delete, capacity and baseline', () => {
  assert.deepEqual(P('删 写报告', ctx).action, { type: 'delete', name: '写报告' });
  assert.deepEqual(P('容量 12/3 2', ctx).action, { type: 'capacity', date: '2026-12-03', points: 2 });
  assert.deepEqual(P('基准 4', ctx).action, { type: 'baseline', points: 4 });
});

test('done can omit the amount', () => {
  assert.deepEqual(P('完成 写报告 3', ctx).action, { type: 'done', name: '写报告', points: 3 });
  assert.deepEqual(P('完成 写报告', ctx).action, { type: 'done', name: '写报告', points: undefined });
});

test('english aliases work', () => {
  assert.equal(P('add A 3 12/5', ctx).action.type, 'add');
  assert.equal(P('cap 12/3 2', ctx).action.type, 'capacity');
});

test('help', () => {
  assert.deepEqual(P('帮助', ctx), { ok: true, action: { type: 'help' } });
});

test('bad input returns ok:false with a hint', () => {
  assert.equal(P('', ctx).ok, false);
  assert.equal(P('胡扯 123', ctx).ok, false);
  assert.equal(P('加', ctx).ok, false);
  assert.equal(P('加 写报告 abc', ctx).ok, false);
  assert.equal(P('加 写报告 8 13/45', ctx).ok, false);
  assert.equal(P('容量 12/3', ctx).ok, false);
  assert.match(P('加 写报告 abc', ctx).message, /点数/);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test tests/commands.test.mjs`
Expected: FAIL，`P is not a function`

- [ ] **Step 3: 实现**

- 命令别名：`加/add` `改/edit` `删/del/delete` `容量/cap` `基准/base` `完成/done` `帮助/help`
- 切分：`line.trim().split(/\s+/)`；名词（任务名）固定是第 2 个 token，含空格的任务名不支持（规则写进帮助文案）
- 数字判定：`/^\d+(\.\d+)?$/` 且 `> 0`
- 日期判定顺序：`YYYY-MM-DD` → `M/D` 或 `M-D`（补今年，若已过则算明年）→ `今天/明天/后天` → `N天后` → `周五`（取今天之后最近的那个）
- 非法日期（如 `13/45`）返回 `{ok:false, message:'日期看不懂，试试 12/5 或 2026-12-05'}`
- 解析失败提示要指出错在哪一段，例如 `{ok:false, message:'「abc」不是有效的点数'}`

- [ ] **Step 4: 运行确认通过**

Run: `node --test tests/commands.test.mjs`
Expected: PASS（9 tests）

- [ ] **Step 5: 提交（可选）**

```bash
git add src/commands.js tests/commands.test.mjs
git commit -m "feat: command line parser"
```

---

### Task 7: 页面渲染 — 今天 / 全部日程 / 任务

**Files:**
- Create/Modify: `src/app.js`
- Modify: `src/style.css`
- Verify: `index.html`（构建产物）

**Interfaces:**
- Consumes: `WPP.scheduler.plan`、`WPP.store.*`、DOM 契约（见 Task 1 模板中的 id）
- Produces:
  - `WPP.app.state: State`（全局状态）
  - `WPP.app.refresh(): void`（重算并重渲染，所有交互最后都调它）
  - `WPP.app.today: string`（启动时按本地日期算出）

- [ ] **Step 1: 实现渲染骨架**

`refresh()` 做四件事：

1. `today = fmtToday()`
2. 组装 `planInput`：`tasks`、`done`（由 `logs` 汇总）、`settings`（把 `capacityOverrides` 放进 `overrides`）
3. 调 `WPP.scheduler.plan(...)` 得到 `p`
4. `WPP.store.snapshotOnce(state, today, p.days.find(d => d.date === today)?.items ?? [])`，然后 `save`

渲染规则：

- `#summary`：`剩余 ${总剩余} 点 · 今天容量 ${今天的容量} 点`
- `#banner`：有 `shortfalls` 时显示红条「排不完：12/5 前需要 30 点，容量只有 25 点，缺口 5 点」；有 `overdue` 时显示黄条「有 N 项已逾期，共欠 X 点」。两者都没有则 `hidden`
- `#view-today`：取 `history[today]`（已冻结）渲染；每行格式 `任务名 …… 2 点`，右侧一个 `✓` 按钮
- `#view-agenda`：从今天起按天渲染，**最多渲染 60 天**，超出显示「后面还有 N 天未显示」；每行显示日期、星期、容量、各任务分配点数、合计
- `#view-tasks`：任务卡片，含名称、`已完成/总点数` 进度条、截止日、剩余点数；已完成的任务置灰
- 所有任务名必须经过 `escapeHtml()` 再插入 `innerHTML`

空态文案：

- 没有任务：今天页显示「还没有任务，在上面输入 `加 写报告 8 12/5` 试试」
- 今天没有分配：今天页显示「今天是休息日」

- [ ] **Step 2: 构建并打开验证**

Run: `node tools/build.mjs && open index.html`
Expected: 页面出现顶栏、命令框、三个页签；三个页签可以点击切换（切换逻辑在 Task 8，此处先确认静态结构在）

- [ ] **Step 3: Playwright 视觉核对**

用 Playwright MCP：视口设 390×844，打开 `file:///Users/daixuyang/projects/work-point-planner/index.html`，截图。检查：

- 无横向滚动条（`document.body.scrollWidth <= window.innerWidth`）
- 中文不出现方框/乱码
- 底部页签固定可见

- [ ] **Step 4: 提交（可选）**

```bash
git add src/app.js src/style.css
git commit -m "feat: three-view rendering"
```

---

### Task 8: 交互 — 命令执行、勾选完成、编辑弹层

**Files:**
- Modify: `src/app.js`
- Modify: `src/style.css`

**Interfaces:**
- Consumes: Task 7 的 `refresh()` / `state`；Task 6 的 `WPP.commands.parse`
- Produces: 无对外接口，纯界面行为

- [ ] **Step 1: 命令框**

`#cmdbar` 提交时：

1. `parse(line, {today})`
2. 失败 → `#banner` 显示红色错误，**不改动任何数据**
3. 成功 → 按 action 改 `state`，然后 `refresh()`

各 action 落库规则：

| action | 行为 |
|---|---|
| `add` | 名称重复则报错；`deadline` 缺省取现有任务中最晚的截止日（无任务则今天 + 7 天）；`points` 缺省报错「任务缺少数值点数」 |
| `edit` | 找不到任务报错；`points` 不得小于已完成量，否则报错 |
| `delete` | 有完成记录时先弹 `confirm('这会一并删除该任务的完成记录，确定？')` |
| `capacity` | 写入 `capacityOverrides[date]`；`0` 合法（休息日） |
| `baseline` | 写 `settings.baseline` |
| `done` | 缺省点数 = 今天计划里该项的配额；记录到 `logs[today][taskId]`，累加而非覆盖 |
| `help` | 在 `#banner` 里显示语法表，5 秒后自动隐藏 |

- [ ] **Step 2: 勾选完成**

今天页每行右侧的 `✓` 点击后：把该行计划点数记入 `logs[today][taskId]`，然后 `refresh()`。
已完成的行显示 `✓ 已做 2 点`，`✓` 变实心且不可再点。

> 勾选**只写 logs，不重排** —— 这是设计文档 §5.6 的规则：勾选不让列表跳动。

- [ ] **Step 3: 编辑弹层**

- 点日程页某天的「容量」→ `#sheet` 弹出数字输入，确定后写 `capacityOverrides`，`refresh()`
- 点任务卡片 → 弹层可改名称、总点数、截止日、删除
- 弹层点遮罩或「取消」关闭；输入非法（负数、空）时按钮禁用并提示

- [ ] **Step 4: 页签切换**

`#tabs button` 点击 → 三个 `section` 只显示一个，按钮加 `.on`。

- [ ] **Step 5: 数据备份入口**

任务页底部固定两个按钮：

- **导出**：`WPP.store.exportJSON(state)` → `Blob` → `URL.createObjectURL` → `<a download="工作点排期-YYYY-MM-DD.json">` 点击下载
- **导入**：`<input type="file" accept="application/json">` → `FileReader.readAsText` → `WPP.store.importJSON` → 成功先 `confirm('这会覆盖当前全部数据，确定？')`，确认后 `state = r.state; save(); refresh()`

> 移动端浏览器对 `download` 属性支持不一，导出失败时降级为把 JSON 显示在弹层里让用户长按复制。

- [ ] **Step 6: 浏览器验收**

用 Playwright MCP 走一遍：

1. 输入 `加 写报告 10 12/5` → 回车 → 任务页出现该任务，日程页出现若干天分配
2. 输入 `容量 12/2 0` → 刷新后 12/2 显示 0 点
3. 点今天页第一项的 `✓` → 出现「已做 X 点」，其他行数值不变
4. 输入 `加 坏 0` → 红条报错，数据未变
5. 输入 `删 写报告` → 弹确认

Expected: 5 条全部符合；截图存档

- [ ] **Step 7: 提交（可选）**

```bash
git add src/app.js src/style.css
git commit -m "feat: command execution, check-off and edit sheets"
```

---

### Task 9: 样式打磨、移动端适配与最终验收

**Files:**
- Modify: `src/style.css`, `src/template.html`（如需加图标）
- Modify: `src/app.js`（如需微调）
- Verify: `index.html`

**Interfaces:**
- Consumes: 前面所有任务
- Produces: 可交付的 `index.html`

- [ ] **Step 1: 样式**

- CSS 变量定义颜色，`@media (prefers-color-scheme: dark)` 切换深色
- `body { padding-bottom: calc(64px + env(safe-area-inset-bottom)); }` 给底部页签让位
- 页签 `position: fixed; bottom: 0;`，按钮高度 48px
- 命令输入框 `font-size: 16px`（低于 16px iOS 会自动放大页面）
- 进度条用 `linear-gradient` 或嵌套 div，不用图片
- 超长任务名 `text-overflow: ellipsis`

- [ ] **Step 2: 小屏与横屏检查**

Playwright 分别在 320×568、390×844、844×390 三个尺寸截图，确认无横向滚动、无元素重叠、弹层可完整滚动。

- [ ] **Step 3: 数据健壮性手工验证**

在浏览器控制台执行：

```js
localStorage.setItem('wpp.v1', '{broken');
location.reload();
```

Expected: 页面正常渲染默认空态，控制台无未捕获异常

再执行：

```js
localStorage.removeItem('wpp.v1');
location.reload();
```

Expected: 空态引导文案出现

- [ ] **Step 4: 异常输入手工验证**

在界面里依次试，逐条核对：

| 输入 | 期望 |
|---|---|
| `加 写报告 8 12/5`，再输入一遍完全相同的 | 红条提示「任务名重复」，任务列表仍只有一条 |
| `加 <img src=x onerror=alert(1)> 5 12/5` | 页面上原样显示这段文字，**不弹窗、不裂版** |
| `加 远期 10 2027-12-31` | 页面 1 秒内渲染完成，日程页只铺到 60 天并提示「后面还有 N 天」 |
| `加 零 0 12/5` | 红条提示点数必须大于 0，数据未变 |
| `容量 12/3 -2` | 红条提示容量不能为负，数据未变 |

- [ ] **Step 5: 全量测试**

Run: `npm test && node tools/build.mjs`
Expected: 全部 PASS，`index.html` 重新生成

- [ ] **Step 6: 交付前自检**

- `grep -n "https\?://" index.html` 无输出
- 文件大小 < 100 KB
- 顶层目录只有 `index.html`、`src/`、`tests/`、`tools/`、`docs/`、`package.json`

- [ ] **Step 7: 提交（可选）**

```bash
git add -A
git commit -m "feat: mobile polish and final build"
```
