/**
 * Real-browser end-to-end test.
 *
 * Boots the production build in headless Chromium, walks every screen, fails on
 * any console error / page error / unhandled rejection, verifies the 3D canvas
 * is actually drawing (not a black rectangle), and saves a screenshot of each
 * screen so the result can be eyeballed as well as asserted.
 *
 *   node tests/browser.mjs [baseUrl] [outDir]
 */

import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

/** Find a Chrome binary: explicit env, CI's puppeteer, or the Lambda build. */
async function resolveChrome() {
  if (process.env.CHROME_PATH) return { exe: process.env.CHROME_PATH, args: [] };
  try {
    const p = await import('puppeteer');
    return { exe: p.default.executablePath(), args: [] };
  } catch (_) {}
  try {
    const c = (await import('@sparticuz/chromium')).default;
    return {
      exe: await c.executablePath(),
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    };
  } catch (_) {}
  throw new Error('No Chrome binary found. Set CHROME_PATH, or install puppeteer.');
}

const baseUrl = process.argv[2] || 'http://127.0.0.1:4173/';
const outDir = process.argv[3] || 'screens';
fs.mkdirSync(outDir, { recursive: true });

let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures++;
    console.error('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};

const chrome = await resolveChrome();
const browser = await puppeteer.launch({
  args: [
    ...chrome.args,
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--window-size=1280,720',
  ],
  executablePath: chrome.exe,
  headless: true,
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => {
  const u = r.url();
  if (!u.startsWith('data:')) errors.push(`requestfailed: ${u} ${r.failure()?.errorText}`);
});

const shot = async (name) => {
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

const visible = async (sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.05 && r.width > 2 && r.height > 2;
  }, sel);

const clickSel = async (sel) => {
  await page.waitForSelector(sel, { visible: true, timeout: 15000 });
  await page.click(sel);
};

/** Are real pixels being drawn, or is the canvas a flat colour? */
const canvasStats = async () =>
  page.evaluate(() => {
    const c = document.getElementById('stage');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const w = 160;
    const h = 90;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let min = 255;
    let max = 0;
    let sum = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const v = (buf[i] + buf[i + 1] + buf[i + 2]) / 3;
      min = Math.min(min, v);
      max = Math.max(max, v);
      sum += v;
    }
    return { min, max, mean: sum / (buf.length / 4), spread: max - min };
  });

try {
  console.log('1. Boot');
  await page.goto(baseUrl, { waitUntil: 'networkidle2', timeout: 45000 });

  // the fatal overlay must never be visible on a healthy boot
  ok(!(await visible('#boot-error')), 'boot-error overlay is hidden');
  const bootMsg = await page.$eval('#boot-error-msg', (e) => e.textContent.trim());
  ok(bootMsg === '', `boot-error message is empty (got "${bootMsg.slice(0, 80)}")`);

  await page.waitForSelector('.scr-splash, .scr-intro, .scr-menu', { timeout: 30000 });
  await shot('01-boot');

  // --- intro (only on a fresh profile)
  console.log('2. Intro');
  if (await visible('.scr-intro')) {
    await shot('02-intro');
    await clickSel('#intro-skip');
  }
  await page.waitForSelector('.scr-menu.is-active', { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1200));
  ok(await visible('.scr-menu'), 'main menu visible');
  const c1 = await canvasStats();
  ok(c1.spread > 8, `menu canvas is drawing (spread ${c1.spread})`);
  await shot('03-menu');

  // --- garage
  console.log('3. Garage');
  await clickSel('.scr-menu [data-act="garage"]');
  await page.waitForSelector('.scr-garage.is-active', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  const c2 = await canvasStats();
  ok(c2.spread > 8, `garage canvas is drawing (spread ${c2.spread})`);
  ok((await page.$$('.scr-garage .carousel__dot')).length === 12, '12 cars in the carousel');
  await shot('04-garage');

  // cycle a few cars and check nothing throws
  for (const idx of [3, 7, 0]) {
    await page.click(`.scr-garage .carousel__dot[data-idx="${idx}"]`);
    await new Promise((r) => setTimeout(r, 450));
  }
  await shot('05-garage-car');

  // paint
  const swatches = await page.$$('.scr-garage .swatch');
  ok(swatches.length > 0, 'paint swatches present');
  if (swatches.length > 1) await swatches[1].click();
  await new Promise((r) => setTimeout(r, 350));

  // hologram
  await clickSel('.scr-garage [data-act="holo"]');
  await new Promise((r) => setTimeout(r, 900));
  const c3 = await canvasStats();
  ok(c3.spread > 6, `hologram canvas is drawing (spread ${c3.spread})`);
  await shot('06-hologram');
  await clickSel('.scr-garage [data-act="holo"]');
  await new Promise((r) => setTimeout(r, 400));

  // --- track select
  console.log('4. Track select');
  await clickSel('.scr-garage [data-act="drive"]');
  await page.waitForSelector('.scr-tracks.is-active', { timeout: 15000 });
  ok((await page.$$('.scr-tracks [data-track]')).length === 2, 'two tracks listed');
  await shot('07-tracks');

  // --- race
  console.log('5. Race (airport drag)');
  await clickSel('.scr-tracks [data-track="airport"]');
  await page.waitForSelector('.scr-modes.is-active', { timeout: 15000 });
  await shot('08-modes');
  await clickSel('.scr-modes [data-mode="drag"]');

  await page.waitForSelector('.scr-hud.is-active', { timeout: 45000 });
  await shot('09-countdown');

  const hudText = async () => page.$eval('.scr-hud', (e) => e.innerText);
  const t0 = await hudText();
  await new Promise((r) => setTimeout(r, 5200)); // countdown 3-2-1-GO + a moment
  const t1 = await hudText();
  ok(t0 !== t1, 'HUD is updating after the countdown');
  await shot('10-race');

  // hold the throttle for a few seconds and confirm the speed climbs
  const box = await page.$eval('#btn-accel', (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await new Promise((r) => setTimeout(r, 4000));
  await page.mouse.up();
  const speed = await page.$eval('#hud-speed', (e) => parseInt(e.textContent, 10) || 0);
  ok(speed > 40, `speed climbed under throttle (${speed} km/h)`);
  const c4 = await canvasStats();
  ok(c4.spread > 12, `race canvas is drawing (spread ${c4.spread})`);
  await shot('11-racing');

  // camera cycling
  await clickSel('#hud-cam');
  await new Promise((r) => setTimeout(r, 600));
  await shot('12-cockpit');

  // pause + resume
  console.log('6. Pause / resume');
  await clickSel('#hud-pause');
  await page.waitForSelector('.scr-pause.is-active', { timeout: 10000 });
  ok(await visible('.scr-pause'), 'pause overlay visible');
  await shot('13-pause');
  await clickSel('.scr-pause [data-act="resume"]');
  await new Promise((r) => setTimeout(r, 700));
  ok(!(await visible('.scr-pause')), 'pause overlay dismissed');
  ok(await visible('.scr-hud'), 'HUD restored after resume');

  // --- settings
  console.log('7. Settings');
  await clickSel('#hud-pause');
  await clickSel('.scr-pause [data-act="settings"]');
  await page.waitForSelector('.scr-settings.is-active', { timeout: 10000 });
  ok((await page.$$('.scr-settings .setting')).length >= 6, 'settings rows rendered');
  await shot('14-settings');
  await clickSel('.scr-settings [data-act="back"]');
  await new Promise((r) => setTimeout(r, 500));

  // back to the garage
  await clickSel('.scr-pause [data-act="quit"]');
  await page.waitForSelector('.scr-garage.is-active', { timeout: 20000 });
  ok(true, 'quit returns to garage');
  await shot('15-back-to-garage');

  // reload: save must survive
  console.log('8. Persistence');
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('.scr-menu.is-active, .scr-intro.is-active', { timeout: 30000 });
  if (await visible('.scr-intro')) await clickSel('#intro-skip');
  await page.waitForSelector('.scr-menu.is-active', { timeout: 20000 });
  const carName = await page.$eval('.menu__car-name', (e) => e.textContent.trim());
  ok(carName.length > 0, `selected car persisted ("${carName}")`);

  // --- console hygiene
  console.log('9. Console');
  const realErrors = errors.filter((e) => !/favicon/i.test(e));
  ok(realErrors.length === 0, `no console/page errors (${realErrors.length})`);
  if (realErrors.length) realErrors.slice(0, 12).forEach((e) => console.error('     ', e));

  await shot('16-final');
} catch (e) {
  failures++;
  console.error('\nTHREW:', e.message);
  try {
    await shot('99-failure');
    console.error('failure screenshot: ' + path.join(outDir, '99-failure.png'));
    console.error('boot msg:', await page.$eval('#boot-error-msg', (x) => x.textContent).catch(() => '(none)'));
  } catch (_) {}
} finally {
  await browser.close();
}

console.log(failures === 0 ? '\nALL BROWSER CHECKS PASSED' : `\n${failures} BROWSER CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
