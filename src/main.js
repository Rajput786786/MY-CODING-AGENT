import './style.css';
import { App } from './core/App.js';

/** True when running inside the Capacitor Android/iOS shell. */
export const isNativeShell =
  typeof window !== 'undefined' &&
  (!!window.Capacitor?.isNativePlatform?.() ||
    !!window.Capacitor?.isNative ||
    // Capacitor serves the bundle from https://localhost inside the WebView
    (location.protocol === 'https:' && location.hostname === 'localhost'));

function diagnostics(reason) {
  const lines = [];
  lines.push(`Reason: ${reason}`);
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    lines.push(`WebGL: ${gl ? (c.getContext('webgl2') ? 'webgl2' : 'webgl1') : 'unavailable'}`);
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) lines.push(`Renderer: ${gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)}`);
    }
  } catch (e) {
    lines.push('WebGL: probe threw');
  }
  lines.push(`Viewport: ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x`);
  lines.push(`Shell: ${isNativeShell ? 'native app' : 'browser'} · ${location.protocol}//${location.host}`);
  lines.push(`UA: ${navigator.userAgent}`);
  return lines.join('\n');
}

function fail(err) {
  console.error('[boot]', err);
  const box = document.getElementById('boot-error');
  const msg = document.getElementById('boot-error-msg');
  if (msg) {
    msg.textContent = diagnostics(String(err?.message || err || 'Unknown error'));
    msg.style.whiteSpace = 'pre-wrap';
    msg.style.textAlign = 'left';
    msg.style.fontFamily = 'ui-monospace, Menlo, monospace';
    msg.style.fontSize = '11px';
    msg.style.maxWidth = '640px';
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
    fail(new Error('This device or browser could not create a WebGL context.'));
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
    return;
  }

  // Startup watchdog: if nothing becomes visible, say so instead of hanging on
  // a black screen with no explanation.
  setTimeout(() => {
    if (!document.querySelector('.screen.is-active') && document.getElementById('boot-error')?.hidden) {
      fail(new Error('Startup stalled: no screen became active within 12 seconds.'));
    }
  }, 12000);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

// Offline support for the web build only. Inside the native shell the assets
// already live on the device, so a service worker can only cause stale-code
// problems — never register it there.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeShell) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[sw]', e));
  });
}
