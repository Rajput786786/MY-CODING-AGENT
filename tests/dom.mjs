/**
 * DOM/CSS contract test (jsdom, no browser needed).
 *
 * This exists because of a real shipped bug: `.boot-error { display:flex }`
 * silently beat the UA `[hidden] { display:none }` rule, so a full-screen
 * "UNABLE TO START" panel covered a perfectly healthy game on Android.
 * Logic tests could never catch that; this can.
 *
 *   node tests/dom.mjs
 */

import { JSDOM } from 'jsdom';
import fs from 'node:fs';

let failures = 0;
const ok = (c, m) => {
  if (c) console.log('  ok:', m);
  else {
    failures++;
    console.error('  FAIL:', m);
  }
};

const css = fs.readFileSync('src/style.css', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');

const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { pretendToBeVisual: false });
const { window } = dom;
const { document } = window;

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

const display = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return 'MISSING';
  return window.getComputedStyle(el).display;
};

console.log('1. Overlays that must stay hidden by default');
for (const sel of ['#boot-error', '.rotate-hint']) {
  ok(display(sel) === 'none', `${sel} is display:none on a healthy boot (got "${display(sel)}")`);
}

console.log('2. Screens are hidden until activated');
{
  const s = document.createElement('div');
  s.className = 'screen';
  s.id = 'zz';
  s.textContent = 'x';
  document.getElementById('ui').appendChild(s);
  const st = window.getComputedStyle(s);
  ok(st.visibility === 'hidden' || st.opacity === '0', 'a .screen without .is-active is not visible');
  s.classList.add('is-active');
  const st2 = window.getComputedStyle(s);
  ok(st2.visibility === 'visible', '.screen.is-active is visible');
  s.remove();
}

console.log('3. The UI layer never swallows the canvas');
{
  const ui = window.getComputedStyle(document.getElementById('ui'));
  ok(ui.pointerEvents === 'none', '#ui is pointer-events:none by default');
}

console.log('4. Required boot elements exist');
for (const sel of ['#stage', '#ui', '#boot-error', '#boot-error-msg']) {
  ok(!!document.querySelector(sel), `${sel} present in index.html`);
}

console.log('5. Critical CSS rules present');
ok(/\[hidden\]\s*\{[^}]*display:\s*none\s*!important/.test(css), '[hidden] { display:none !important } guard exists');
ok(css.includes('pointer-events: none'), 'ui pointer-events rule exists');

console.log(failures === 0 ? '\nALL DOM CHECKS PASSED' : `\n${failures} DOM CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
