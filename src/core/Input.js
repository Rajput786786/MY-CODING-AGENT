/**
 * Unified input: keyboard for desktop testing, on-screen pedals for touch, and
 * an optional tilt axis. Values are normalised so the vehicle never needs to
 * know where they came from.
 */

export class Input {
  constructor() {
    this.key = Object.create(null);
    this.touch = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.actions = new Map(); // 'camera' | 'pause' | 'restart' | 'reset'
    this._steerKeys = 0;
    this._tilt = 0;
    this._tiltEnabled = false;
    this.enabled = true;

    this._onKeyDown = (e) => {
      if (!this.enabled) return;
      const k = e.key.toLowerCase();
      this.key[k] = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'c') this._fire('camera');
      if (k === 'escape' || k === 'p') this._fire('pause');
      if (k === 'r') this._fire('restart');
      if (k === 'x') this._fire('reset');
    };
    this._onKeyUp = (e) => {
      this.key[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this._onOrient = (e) => {
      if (!this._tiltEnabled) return;
      // gamma: left/right tilt in degrees, ~-90..90
      const g = e.gamma || 0;
      this._tilt = Math.max(-1, Math.min(1, g / 28));
    };
  }

  on(action, fn) {
    if (!this.actions.has(action)) this.actions.set(action, new Set());
    this.actions.get(action).add(fn);
    return () => this.actions.get(action)?.delete(fn);
  }

  _fire(action) {
    this.actions.get(action)?.forEach((fn) => fn());
  }

  /** Wire a DOM element to an analog channel (with pointer capture). */
  bindPedal(el, channel) {
    if (!el) return;
    const down = (e) => {
      e.preventDefault();
      el.classList.add('is-down');
      this.touch[channel] = 1;
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    };
    const up = (e) => {
      el.classList.remove('is-down');
      this.touch[channel] = 0;
    };
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  bindSteerButtons(leftEl, rightEl) {
    if (!leftEl || !rightEl) return;
    let l = false;
    let r = false;
    const apply = () => {
      this.touch.steer = (r ? 1 : 0) - (l ? 1 : 0);
    };
    const mk = (el, set) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('is-down');
        set(true);
        apply();
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      });
      const off = () => {
        el.classList.remove('is-down');
        set(false);
        apply();
      };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };
    mk(leftEl, (v) => (l = v));
    mk(rightEl, (v) => (r = v));
  }

  enableTilt(on) {
    this._tiltEnabled = on;
    if (on) window.addEventListener('deviceorientation', this._onOrient, true);
    else {
      window.removeEventListener('deviceorientation', this._onOrient, true);
      this._tilt = 0;
    }
  }

  get throttle() {
    const k = this.key['w'] || this.key['arrowup'] ? 1 : 0;
    return Math.max(k, this.touch.throttle);
  }

  get brake() {
    const k = this.key['s'] || this.key['arrowdown'] ? 1 : 0;
    return Math.max(k, this.touch.brake);
  }

  get handbrake() {
    const k = this.key[' '] ? 1 : 0;
    return Math.max(k, this.touch.handbrake);
  }

  get steer() {
    const k = (this.key['d'] || this.key['arrowright'] ? 1 : 0) - (this.key['a'] || this.key['arrowleft'] ? 1 : 0);
    const raw = Math.abs(k) > 0 ? k : this.touch.steer || this._tilt;
    return Math.max(-1, Math.min(1, raw));
  }

  /** Called when leaving the driving screen so pedals do not stick. */
  releaseAll() {
    this.key = Object.create(null);
    this.touch.throttle = 0;
    this.touch.brake = 0;
    this.touch.steer = 0;
    this.touch.handbrake = 0;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('deviceorientation', this._onOrient, true);
  }
}
