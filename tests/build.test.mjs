import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('build produces a single self-contained index.html', () => {
  execFileSync('node', ['tools/build.mjs'], { stdio: 'pipe' });
  const html = readFileSync('index.html', 'utf8');
  assert.ok(!html.includes('<!--STYLE-->'), 'style placeholder replaced');
  assert.ok(!html.includes('<!--SCRIPT-->'), 'script placeholder replaced');
  assert.ok(!/(src|href)\s*=\s*["']https?:/.test(html), 'no external assets');
  assert.ok(html.includes('WPP.scheduler'), 'scheduler inlined');
});
