import './style.css';
import { App } from './core/App.js';

function fail(err) {
  console.error(err);
  const box = document.getElementById('boot-error');
  const msg = document.getElementById('boot-error-msg');
  if (msg) {
    msg.textContent =
      'This device or browser could not start WebGL. Try Chrome or Safari with hardware acceleration enabled. ' +
      String(err?.message || err || '');
  }
  if (box) box.hidden = false;
}

function boot() {
  const canvas = document.getElementById('stage');
  if (!canvas) return;

  // Fail fast and clearly when WebGL is unavailable, instead of a blank screen.
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) {
    fail(new Error('WebGL is not available.'));
    return;
  }
  // hand the probe context back — browsers cap the number of live contexts
  gl.getExtension('WEBGL_lose_context')?.loseContext();

  try {
    const app = new App(canvas);
    window.__lr = app; // handy for debugging on a phone via remote console
    app.run();
    app.start().catch(fail);
  } catch (e) {
    fail(e);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

// Offline support (production builds only — the dev server must stay live).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[sw]', e));
  });
}
