/**
 * All 2D UI lives here as DOM layered over the WebGL canvas.
 *
 * DOM beats CSS3D/canvas text for crisp typography, native scrolling in the
 * settings sheet and free responsiveness. During a race only textContent and a
 * stroke-dashoffset are touched, so there is no layout thrash per frame.
 *
 * Screens are single-instance: rendering a screen again replaces the old node.
 * `show()` replaces the active set, `overlay()` adds to it (used for pause /
 * results on top of the HUD).
 */

import { CARS, statBars } from '../data/cars.js';
import { MODES, TRACKS } from '../data/tracks.js';

const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};

export function formatTime(ms) {
  if (!isFinite(ms) || ms < 0) return '--:--.--';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const cs = Math.floor((total % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export class UI {
  constructor(root) {
    this.root = root;
    this.screens = new Map();
    this.active = new Set();
    this.hud = null;
    this._hudCache = {};
    this.on = {};
  }

  /* -------------------------------- plumbing -------------------------------- */

  _mount(name, node) {
    node.classList.add('screen');
    const old = this.screens.get(name);
    if (old) {
      old.replaceWith(node);
      if (this.active.has(name)) node.classList.add('is-active');
    } else {
      this.root.appendChild(node);
    }
    this.screens.set(name, node);
    return node;
  }

  _applyActive() {
    for (const [name, node] of this.screens) {
      node.classList.toggle('is-active', this.active.has(name));
    }
  }

  /** Replace the visible screen(s). */
  show(name) {
    this.active.clear();
    this.active.add(name);
    this._applyActive();
  }

  /** Show a screen on top of whatever is already visible. */
  overlay(name) {
    this.active.add(name);
    this._applyActive();
  }

  /** Drop an overlay, falling back to `fallback` if nothing is left. */
  dismiss(name, fallback) {
    this.active.delete(name);
    if (this.active.size === 0 && fallback) this.active.add(fallback);
    this._applyActive();
  }

  currentName() {
    const list = [...this.active];
    return list.length ? list[list.length - 1] : null;
  }

  clearAll() {
    for (const node of this.screens.values()) node.remove();
    this.screens.clear();
    this.active.clear();
    this.hud = null;
    this._hudCache = {};
  }

  /* --------------------------------- splash --------------------------------- */

  splash() {
    const s = el('div', 'screen screen--center splash');
    s.innerHTML = `
      <img class="splash__logo" src="./logo.jpg" alt="LR Motorsport" />
      <div class="splash__bar"><div class="splash__fill" id="splash-fill"></div></div>
      <p class="splash__note" id="splash-note">Preparing the garage</p>
    `;
    this._mount('splash', s);
    this.show('splash');
    return {
      progress: (p, note) => {
        const f = s.querySelector('#splash-fill');
        if (f) f.style.width = `${Math.round(p * 100)}%`;
        const n = s.querySelector('#splash-note');
        if (n && note) n.textContent = note;
      },
    };
  }

  /* ---------------------------------- intro --------------------------------- */

  intro() {
    const s = el('div', 'screen intro');
    s.innerHTML = `
      <div class="intro__caption" id="intro-caption">LR <span>MOTORSPORT</span></div>
      <button class="btn btn--ghost btn--sm intro__skip" id="intro-skip">Skip ›</button>
    `;
    this._mount('intro', s);
    this.show('intro');
    const cap = s.querySelector('#intro-caption');
    cap.style.transition = 'opacity .45s ease';
    return {
      caption: (html) => {
        cap.style.opacity = '0';
        setTimeout(() => {
          cap.innerHTML = html;
          cap.style.opacity = '1';
        }, 200);
      },
      onSkip: (fn) => s.querySelector('#intro-skip').addEventListener('click', fn),
    };
  }

  /* ---------------------------------- menu ---------------------------------- */

  renderMenu({ car }) {
    const s = el('div', 'screen menu');
    s.innerHTML = `
      <div class="menu__top">
        <img class="menu__logo" src="./logo.jpg" alt="LR Motorsport" />
      </div>
      <div class="menu__actions">
        <button class="btn btn--primary" data-act="play"><span class="ico">▶</span> Play</button>
        <button class="btn" data-act="garage"><span class="ico">▤</span> Garage</button>
        <button class="btn" data-act="settings"><span class="ico">⚙</span> Settings</button>
      </div>
      <div class="menu__foot">
        <div class="menu__build">LR MOTORSPORT 3D</div>
        <div class="menu__car">
          <div class="menu__car-name">${car ? car.name : ''}</div>
          <div class="menu__car-class">${car ? car.klass : ''}</div>
        </div>
      </div>
    `;
    s.querySelectorAll('[data-act]').forEach((b) =>
      b.addEventListener('click', () => this.on.menuAction?.(b.dataset.act))
    );
    this._mount('menu', s);
    this.show('menu');
    return s;
  }

  /* --------------------------------- garage --------------------------------- */

  renderGarage({ car, carIndex, paint, hologram }) {
    const s = el('div', 'screen garage');
    const bars = statBars(car);
    const idx = Math.max(0, car.paints.indexOf(paint));

    const statRow = (label, v) =>
      `<div class="stat-row"><span class="stat-row__label">${label}</span>
        <span class="stat-row__track"><span class="stat-row__fill" style="width:${Math.round(v * 100)}%"></span></span>
      </div>`;

    s.innerHTML = `
      <div class="garage__head">
        <button class="btn btn--ghost btn--sm" data-act="back">‹ Menu</button>
        <div class="garage__title">Garage</div>
        <button class="btn btn--ghost btn--sm" data-act="settings">⚙</button>
      </div>

      <div class="garage__bottom">
        <div>
          <div class="carousel">
            <button class="btn btn--icon" data-act="prev">‹</button>
            <div class="carousel__dots">
              ${CARS.map((c, i) => `<span class="carousel__dot ${i === carIndex ? 'is-active' : ''}" data-idx="${i}"></span>`).join('')}
            </div>
            <button class="btn btn--icon" data-act="next">›</button>
          </div>
          <div style="margin-top:10px">
            <div class="garage__name">${car.name}</div>
            <div class="garage__class">${car.klass}</div>
          </div>
        </div>

        <div class="garage__panel">
          <div class="toggle ${hologram ? 'is-on' : ''}" data-act="holo">
            <span>Hologram</span><span class="toggle__sw"></span>
          </div>
          <div class="swatches">
            ${car.paints
              .map(
                (c, i) =>
                  `<div class="swatch ${i === idx ? 'is-active' : ''}" data-paint="${c}" style="background:${c}"></div>`
              )
              .join('')}
          </div>
          ${statRow('Speed', bars.speed)}
          ${statRow('Accel', bars.accel)}
          ${statRow('Grip', bars.handling)}
          ${statRow('Brake', bars.braking)}
          ${statRow('Drift', bars.drift)}
          <button class="btn btn--primary" data-act="drive" style="margin-top:2px">Select &amp; Drive</button>
        </div>
      </div>
    `;

    s.querySelectorAll('[data-act]').forEach((b) => {
      const act = b.dataset.act;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.on.garageAction?.(act);
      });
    });
    s.querySelectorAll('[data-paint]').forEach((b) =>
      b.addEventListener('click', () => this.on.garagePaint?.(b.dataset.paint))
    );
    s.querySelectorAll('[data-idx]').forEach((b) =>
      b.addEventListener('click', () => this.on.garageSelect?.(parseInt(b.dataset.idx, 10)))
    );

    this._mount('garage', s);
    this.show('garage');
    return s;
  }

  /* ------------------------------ track select ------------------------------ */

  renderTracks(trackId) {
    const s = el('div', 'screen');
    const sheet = el('div', 'sheet');
    sheet.innerHTML = `
      <div class="sheet__head">
        <button class="btn btn--ghost btn--sm" data-act="back">‹ Back</button>
        <div class="sheet__title">Select Track</div>
        <div style="width:70px"></div>
      </div>
    `;
    const body = el('div', 'sheet__body');
    const grid = el('div', 'cards');
    grid.innerHTML = TRACKS.map(
      (t) => `
      <div class="card ${t.id === trackId ? 'is-selected' : ''}" data-track="${t.id}">
        <div class="card__eyebrow">${t.klass}</div>
        <div class="card__title">${t.name}</div>
        <div class="card__desc">${t.desc}</div>
        <div class="card__meta">
          <span class="pill">${t.id === 'airport' ? '2.3' : '2.2'} km</span>
          <span class="pill">${t.modes.length} modes</span>
        </div>
      </div>`
    ).join('');
    body.appendChild(grid);
    sheet.appendChild(body);
    s.appendChild(sheet);

    s.querySelector('[data-act="back"]').addEventListener('click', () => this.on.trackBack?.());
    s.querySelectorAll('[data-track]').forEach((c) =>
      c.addEventListener('click', () => this.on.trackPick?.(c.dataset.track))
    );

    this._mount('tracks', s);
    this.show('tracks');
    return s;
  }

  renderModes(track, modeId) {
    const s = el('div', 'screen');
    const sheet = el('div', 'sheet');
    const modes = track.modes.map((id) => MODES[id]).filter(Boolean);
    sheet.innerHTML = `
      <div class="sheet__head">
        <button class="btn btn--ghost btn--sm" data-act="back">‹ Tracks</button>
        <div class="sheet__title">${track.name}</div>
        <div style="width:70px"></div>
      </div>
    `;
    const body = el('div', 'sheet__body');
    const grid = el('div', 'cards');
    grid.innerHTML = modes
      .map(
        (m) => `
      <div class="card ${m.id === modeId ? 'is-selected' : ''}" data-mode="${m.id}">
        <div class="card__eyebrow">${m.icon} mode</div>
        <div class="card__title">${m.name}</div>
        <div class="card__desc">${m.desc}</div>
      </div>`
      )
      .join('');
    body.appendChild(grid);
    sheet.appendChild(body);
    s.appendChild(sheet);

    s.querySelector('[data-act="back"]').addEventListener('click', () => this.on.modeBack?.());
    s.querySelectorAll('[data-mode]').forEach((c) =>
      c.addEventListener('click', () => this.on.modePick?.(c.dataset.mode))
    );

    this._mount('modes', s);
    this.show('modes');
    return s;
  }

  /* -------------------------------- loading --------------------------------- */

  renderLoading({ track, car, tip }) {
    const s = el('div', 'screen loading');
    const wrap = el('div', 'loading__wrap');
    wrap.innerHTML = `
      <div class="loading__car">${car.name}</div>
      <div class="loading__track">${track.name}</div>
      <div class="loading__bar"><div class="loading__fill" id="load-fill"></div></div>
      <div class="loading__pct" id="load-pct">0%</div>
      <div class="loading__tip">Tip: ${tip}</div>
    `;
    s.appendChild(wrap);
    this._mount('loading', s);
    this.show('loading');
    return {
      progress: (p) => {
        const pct = Math.round(Math.max(0, Math.min(1, p)) * 100);
        const f = s.querySelector('#load-fill');
        const t = s.querySelector('#load-pct');
        if (f) f.style.width = `${pct}%`;
        if (t) t.textContent = `${pct}%`;
      },
    };
  }

  /* ------------------------------- countdown -------------------------------- */

  renderCountdown() {
    const s = el('div', 'screen screen--center countdown');
    s.innerHTML = `<div class="countdown__num" id="cd-num">3</div>`;
    this._mount('countdown', s);
    this.overlay('countdown');
    return {
      set: (text, isGo) => {
        const n = s.querySelector('#cd-num');
        if (!n) return;
        n.textContent = text;
        n.classList.toggle('is-go', !!isGo);
        n.classList.remove('pop');
        void n.offsetWidth;
        n.classList.add('pop');
      },
    };
  }

  /* ----------------------------------- HUD ---------------------------------- */

  renderHUD(mode) {
    const s = el('div', 'screen hud');
    const isDrift = mode === 'drift';
    s.innerHTML = `
      <div class="hud__top">
        <div style="display:flex;gap:7px">
          <div class="hud__chip">
            <div class="hud__chip-label" id="hud-timer-label">Time</div>
            <div class="hud__chip-value" id="hud-timer">00:00.00</div>
          </div>
          <div class="hud__chip">
            <div class="hud__chip-label" id="hud-extra-label">Distance</div>
            <div class="hud__chip-value" id="hud-extra">0 m</div>
          </div>
        </div>
        <div class="hud__right">
          <button class="hud__btn" id="hud-cam">◎</button>
          <button class="hud__btn" id="hud-pause">❚❚</button>
        </div>
      </div>

      ${isDrift ? `<div class="drift" id="drift">
        <div class="drift__score" id="drift-score">0</div>
        <div class="drift__mult" id="drift-mult">x1.0</div>
      </div>` : ''}

      <div class="speedo">
        <svg class="speedo__ring" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="5"/>
          <circle id="speedo-arc" cx="50" cy="50" r="44" fill="none" stroke="#e11d2a" stroke-width="5"
            stroke-linecap="round" stroke-dasharray="276" stroke-dashoffset="276"
            transform="rotate(135 50 50)" />
        </svg>
        <div class="speedo__inner">
          <div class="speedo__val" id="hud-speed">0</div>
          <div class="speedo__unit">km/h</div>
          <div class="speedo__gear" id="hud-gear">N</div>
        </div>
      </div>

      <div class="controls">
        <div class="controls__side">
          <div class="pedal pedal--small" id="btn-left">◀</div>
          <div class="pedal pedal--small" id="btn-right">▶</div>
          <div class="pedal pedal--hb" id="btn-hb">HB</div>
        </div>
        <div class="controls__side">
          <div class="pedal pedal--brake" id="btn-brake">Brake</div>
          <div class="pedal pedal--accel" id="btn-accel">Gas</div>
        </div>
      </div>
    `;
    this._mount('hud', s);
    this.show('hud');
    this.hud = s;
    this._hudCache = {};

    s.querySelector('#hud-cam').addEventListener('click', () => this.on.hudCamera?.());
    s.querySelector('#hud-pause').addEventListener('click', () => this.on.hudPause?.());
    return s;
  }

  updateHUD({ speedKph, gear, timeMs, extraLabel, extraValue, driftScore, driftMult, timerLabel }) {
    if (!this.hud) return;
    const c = this._hudCache;
    const set = (id, text) => {
      if (c[id] === text) return;
      c[id] = text;
      const n = this.hud.querySelector(`#${id}`);
      if (n) n.textContent = text;
    };
    const spd = Math.round(speedKph);
    set('hud-speed', String(spd));
    set('hud-gear', speedKph < 1 ? 'N' : String(gear));
    set('hud-timer', formatTime(timeMs));
    if (timerLabel) set('hud-timer-label', timerLabel);
    if (extraLabel) set('hud-extra-label', extraLabel);
    if (extraValue != null) set('hud-extra', extraValue);

    if (driftScore != null) {
      set('drift-score', Math.round(driftScore).toLocaleString('en-US'));
      set('drift-mult', `x${(driftMult || 1).toFixed(1)}`);
      if (c._driftOn !== driftScore > 0) {
        c._driftOn = driftScore > 0;
        this.hud.querySelector('#drift')?.classList.toggle('is-on', c._driftOn);
      }
    }

    const arc = this.hud.querySelector('#speedo-arc');
    if (arc) {
      const frac = Math.max(0, Math.min(1, speedKph / 360));
      const off = String(Math.round(276 - 276 * frac));
      if (c._arc !== off) {
        c._arc = off;
        arc.setAttribute('stroke-dashoffset', off);
      }
    }
  }

  /* --------------------------------- pause ---------------------------------- */

  renderPause() {
    const s = el('div', 'screen screen--center results');
    s.innerHTML = `
      <div class="results__card">
        <div class="results__verdict">Paused</div>
        <div class="results__actions" style="flex-direction:column;margin-top:14px">
          <button class="btn btn--primary" data-act="resume">Resume</button>
          <button class="btn" data-act="restart">Restart</button>
          <button class="btn" data-act="settings">Settings</button>
          <button class="btn btn--ghost" data-act="quit">Quit to Garage</button>
        </div>
      </div>
    `;
    s.querySelectorAll('[data-act]').forEach((b) =>
      b.addEventListener('click', () => this.on.pauseAction?.(b.dataset.act))
    );
    this._mount('pause', s);
    this.overlay('pause');
    return s;
  }

  /* -------------------------------- results --------------------------------- */

  renderResults(data) {
    const s = el('div', 'screen screen--center results');
    const rows = data.rows
      .map(
        (r) =>
          `<div class="results__row ${r.best ? 'results__row--best' : ''}"><span>${r.label}</span><span>${
            r.best ? '★ ' : ''
          }${r.value}</span></div>`
      )
      .join('');
    s.innerHTML = `
      <div class="results__card">
        <div class="results__verdict">${data.verdict}</div>
        <div class="results__sub">${data.sub}</div>
        <div class="results__rows">${rows}</div>
        <div class="results__actions">
          <button class="btn btn--primary" data-act="retry">Retry</button>
          <button class="btn" data-act="garage">Garage</button>
        </div>
      </div>
    `;
    s.querySelectorAll('[data-act]').forEach((b) =>
      b.addEventListener('click', () => this.on.resultAction?.(b.dataset.act))
    );
    this._mount('results', s);
    this.active.delete('pause');
    this.show('results');
    return s;
  }

  /* -------------------------------- settings -------------------------------- */

  renderSettings(settings) {
    const s = el('div', 'screen');
    const sheet = el('div', 'sheet');
    sheet.innerHTML = `
      <div class="sheet__head">
        <button class="btn btn--ghost btn--sm" data-act="back">‹ Back</button>
        <div class="sheet__title">Settings</div>
        <div style="width:70px"></div>
      </div>
    `;
    const body = el('div', 'sheet__body');
    const list = el('div', 'settings__list');

    const seg = (label, hint, key, opts) => {
      const row = el('div', 'setting');
      const cur = String(settings[key]);
      row.innerHTML = `
        <div><div class="setting__label">${label}</div>${hint ? `<div class="setting__hint">${hint}</div>` : ''}</div>
        <div class="seg">
          ${opts
            .map((o) => `<button class="seg__opt ${String(o.v) === cur ? 'is-active' : ''}" data-v="${o.v}">${o.l}</button>`)
            .join('')}
        </div>`;
      row.querySelectorAll('.seg__opt').forEach((b) =>
        b.addEventListener('click', () => {
          row.querySelectorAll('.seg__opt').forEach((x) => x.classList.remove('is-active'));
          b.classList.add('is-active');
          this.on.setting?.(key, b.dataset.v);
        })
      );
      return row;
    };

    const slider = (label, key, min, max, step) => {
      const row = el('div', 'setting');
      row.innerHTML = `
        <div class="setting__label">${label}</div>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${settings[key]}" />`;
      row.querySelector('input').addEventListener('input', (e) => this.on.setting?.(key, parseFloat(e.target.value)));
      return row;
    };

    list.appendChild(
      seg('Graphics', 'Lower this if the game stutters', 'quality', [
        { v: 'auto', l: 'Auto' },
        { v: 'low', l: 'Low' },
        { v: 'balanced', l: 'Mid' },
        { v: 'high', l: 'High' },
      ])
    );
    list.appendChild(slider('Steering sensitivity', 'sensitivity', 0.2, 1, 0.05));
    list.appendChild(slider('Engine volume', 'engine', 0, 1, 0.05));
    list.appendChild(slider('Music volume', 'music', 0, 1, 0.05));
    list.appendChild(slider('Effects volume', 'sfx', 0, 1, 0.05));
    list.appendChild(slider('UI volume', 'ui', 0, 1, 0.05));
    list.appendChild(
      seg('Vibration', 'Haptics on supported phones', 'vibration', [
        { v: 'true', l: 'On' },
        { v: 'false', l: 'Off' },
      ])
    );

    body.appendChild(list);
    sheet.appendChild(body);
    s.appendChild(sheet);

    s.querySelector('[data-act="back"]').addEventListener('click', () => this.on.settingsBack?.());
    this._mount('settings', s);
    this.overlay('settings');
    return s;
  }

  /* --------------------------------- misc ----------------------------------- */

  bindDriveControls(input) {
    if (!this.hud) return;
    input.bindPedal(this.hud.querySelector('#btn-accel'), 'throttle');
    input.bindPedal(this.hud.querySelector('#btn-brake'), 'brake');
    input.bindPedal(this.hud.querySelector('#btn-hb'), 'handbrake');
    input.bindSteerButtons(this.hud.querySelector('#btn-left'), this.hud.querySelector('#btn-right'));
  }

  toast(message) {
    const t = el('div', '', message);
    t.style.cssText =
      'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);background:rgba(10,12,16,.92);border:1px solid rgba(255,255,255,.15);padding:10px 16px;border-radius:10px;font-size:12.5px;letter-spacing:.04em;z-index:50;transition:opacity .3s;pointer-events:none;';
    this.root.appendChild(t);
    setTimeout(() => (t.style.opacity = '0'), 1700);
    setTimeout(() => t.remove(), 2100);
  }
}
