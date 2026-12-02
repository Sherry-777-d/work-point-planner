import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');

const css = read('src/style.css');
const js = ['src/scheduler.js', 'src/store.js', 'src/cloud.js', 'src/commands.js', 'src/app.js']
  .map(read)
  .join('\n;\n');

let html = read('src/template.html');
html = html.replace('<!--STYLE-->', () => css);
html = html.replace('<!--SCRIPT-->', () => js);
writeFileSync(join(root, 'index.html'), html);
console.log('built index.html');
