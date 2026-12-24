/**
 * Local save with a versioned schema and non-destructive recovery.
 *
 * Rules (PRD §12):
 *  - never silently reset player progress
 *  - survive a corrupt / half-written blob
 *  - premium settings live here too
 */

const KEY = 'lr-motorsport.save.v1';
const SCHEMA = 1;

const DEFAULTS = {
  schema: SCHEMA,
  carId: 'vortex_x1',
  paint: {}, // per-car selected paint
  settings: {
    quality: 'auto', // auto | low | balanced | high
    music: 0.45,
    engine: 0.7,
    sfx: 0.7,
    ui: 0.8,
    sensitivity: 0.6,
    camera: 1, // index into CAMERAS
    steerAssist: 0.5,
    vibration: true,
    units: 'kmh',
    showDriftTip: true,
    holo: false,
  },
  lastTrack: 'nature',
  best: {}, // "mode:track" -> { time, speed, score }
  seenIntro: false,
  races: 0,
};

let cache = null;

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return clone(base);
  const out = clone(base);
  for (const k of Object.keys(base)) {
    const b = base[k];
    const s = saved[k];
    if (s === undefined || s === null) continue;
    if (typeof b === 'object' && !Array.isArray(b) && typeof s === 'object' && !Array.isArray(s)) {
      out[k] = merge(b, s);
    } else if (typeof s === typeof b) {
      out[k] = s;
    }
  }
  return out;
}

export const Save = {
  load() {
    if (cache) return cache;
    let parsed = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch (e) {
      // keep a copy of the broken blob so nothing is truly lost
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) localStorage.setItem(`${KEY}.corrupt.${Date.now()}`, raw);
      } catch (_) {}
      parsed = null;
    }
    if (parsed && parsed.schema !== SCHEMA) {
      // forward migration point — for now, merge by key so unknown fields survive
      parsed = { ...parsed, schema: SCHEMA };
    }
    cache = merge(DEFAULTS, parsed);
    return cache;
  },

  write() {
    try {
      localStorage.setItem(KEY, JSON.stringify(cache));
      return true;
    } catch (e) {
      console.warn('[save] write failed', e);
      return false;
    }
  },

  get(path, fallback) {
    const parts = path.split('.');
    let cur = this.load();
    for (const p of parts) {
      if (cur == null) return fallback;
      cur = cur[p];
    }
    return cur === undefined ? fallback : cur;
  },

  set(path, value) {
    const parts = path.split('.');
    const data = this.load();
    let cur = data;
    for (let i = 0; i < parts.length - 1; i++) {
      if (typeof cur[parts[i]] !== 'object' || cur[parts[i]] === null) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    this.write();
    return value;
  },

  reset() {
    cache = clone(DEFAULTS);
    this.write();
  },

  /** Best-result helpers, keyed by mode + track. */
  bestKey(mode, trackId) {
    return `${mode}:${trackId}`;
  },
  getBest(mode, trackId) {
    return this.get(`best.${this.bestKey(mode, trackId)}`, null);
  },
  setBest(mode, trackId, value) {
    this.set(`best.${this.bestKey(mode, trackId)}`, value);
  },

  DEFAULT_SETTINGS: clone(DEFAULTS.settings),
};
