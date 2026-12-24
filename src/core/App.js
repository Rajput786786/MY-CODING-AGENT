/**
 * Application shell: renderer, quality tiers, screen router, race lifecycle.
 *
 * One WebGLRenderer is shared by the showroom and the race scene so the GPU
 * context (and its compiled shader cache) survives across modes — that is what
 * keeps a race restart instant instead of a 2s hiccup.
 */

import * as THREE from 'three';
import { Save } from './Save.js';
import { Input } from './Input.js';
import { audio } from './Audio.js';
import { UI } from '../ui/UI.js';
import { Garage } from '../scenes/Garage.js';
import { Race } from '../scenes/Race.js';
import { CARS, getCar } from '../data/cars.js';
import { getTrack, LOADING_TIPS } from '../data/tracks.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const QUALITY = {
  low: { pixelRatio: 1, shadows: false, shadowMap: 512, env: false },
  balanced: { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.6), shadows: true, shadowMap: 1024, env: true },
  high: { pixelRatio: Math.min(window.devicePixelRatio || 1, 2), shadows: true, shadowMap: 2048, env: true },
};

export class App {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'boot';
    this.ui = new UI(document.getElementById('ui'));
    this.input = new Input();
    this.save = Save.load();
    this.quality = this._resolveQuality();
    this.clock = new THREE.Clock();
    this.race = null;
    this.garage = null;
    this.paused = false;
    this.settingsReturn = null;
    this._countdownActive = false;
    this._lastFrame = performance.now();
    this._fpsSamples = [];

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.setPixelRatio(QUALITY[this.quality].pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = QUALITY[this.quality].shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'racing' && !this.paused) this.pauseRace();
    });

    this._wireUI();
    this.resize();
  }

  /* -------------------------------- bootstrapping ------------------------------- */

  _resolveQuality() {
    const pref = Save.get('settings.quality', 'auto');
    if (pref !== 'auto') return pref;
    const mem = navigator.deviceMemory || navigator.hardwareConcurrency || 4;
    const dpr = window.devicePixelRatio || 1;
    if (mem <= 3 || dpr > 3) return 'low';
    if (mem >= 8 && dpr <= 2) return 'high';
    return 'balanced';
  }

  _wireUI() {
    const ui = this.ui;

    ui.on.menuAction = (act) => {
      audio.click();
      if (act === 'play') this.goTracks('menu');
      else if (act === 'garage') this.openGarage();
      else if (act === 'settings') this.openSettings('menu');
    };

    ui.on.garageAction = (act) => {
      audio.click();
      if (act === 'back') this.goMenu();
      else if (act === 'prev') this.cycleCar(-1);
      else if (act === 'next') this.cycleCar(1);
      else if (act === 'holo') this.toggleHologram();
      else if (act === 'drive') this.goTracks('garage');
      else if (act === 'settings') this.openSettings('garage');
    };
    ui.on.garagePaint = (hex) => this.pickPaint(hex);
    ui.on.garageSelect = (idx) => this.selectCarIndex(idx);

    ui.on.trackPick = (id) => {
      audio.select();
      this.trackId = id;
      this.modeId = getTrack(id).modes[0];
      this.ui.renderModes(getTrack(id), this.modeId);
      this.state = 'modes';
    };
    ui.on.trackBack = () => {
      audio.back();
      this.state === 'tracks' && this.goBackFromTracks();
    };
    ui.on.modePick = (id) => {
      audio.select();
      this.modeId = id;
      this.startRace();
    };
    ui.on.modeBack = () => {
      audio.back();
      this.ui.renderTracks(this.trackId);
      this.state = 'tracks';
    };

    ui.on.hudCamera = () => {
      if (!this.race) return;
      const cam = this.race.cycleCamera();
      this.saveSettings({ camera: this.race.cameraIndex });
      this.ui.toast(cam.name);
    };
    ui.on.hudPause = () => this.pauseRace();

    ui.on.pauseAction = (act) => {
      audio.click();
      if (act === 'resume') this.resumeRace();
      else if (act === 'restart') this.restartRace();
      else if (act === 'settings') this.openSettings('paused');
      else if (act === 'quit') this.quitToGarage();
    };

    ui.on.resultAction = (act) => {
      audio.click();
      if (act === 'retry') this.restartRace();
      else if (act === 'garage') this.quitToGarage();
    };

    ui.on.setting = (key, value) => {
      if (key === 'vibration') this.saveSettings({ vibration: value === 'true' });
      else if (key === 'quality') {
        this.saveSettings({ quality: value });
        this.quality = value === 'auto' ? this._resolveQuality() : value;
        // setPixelRatio only takes effect through the next setSize call
        this.renderer.setPixelRatio(QUALITY[this.quality].pixelRatio);
        this.resize();
        this.ui.toast(`Graphics: ${value}`);
      } else {
        this.saveSettings({ [key]: value });
        if (['engine', 'music', 'sfx', 'ui'].includes(key)) audio.setVolume(key, value);
      }
    };
    ui.on.settingsBack = () => {
      audio.back();
      const back = this.settingsReturn;
      this.ui.dismiss('settings', back);
      this.state = back || 'menu';
    };

    // first gesture unlocks Web Audio
    const unlock = () => {
      audio.init();
      audio.setVolume('engine', Save.get('settings.engine', 0.7));
      audio.setVolume('music', Save.get('settings.music', 0.45));
      audio.setVolume('sfx', Save.get('settings.sfx', 0.7));
      audio.setVolume('ui', Save.get('settings.ui', 0.8));
      audio.resume();
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);

    this.input.on('pause', () => {
      if (this.state === 'racing') this.pauseRace();
      else if (this.state === 'paused') this.resumeRace();
    });
  }

  saveSettings(patch) {
    for (const [k, v] of Object.entries(patch)) Save.set(`settings.${k}`, v);
  }

  /* ---------------------------------- start --------------------------------- */

  async start() {
    const splash = this.ui.splash();
    splash.progress(0.08, 'Starting engine');

    // give the browser a frame to paint the splash before heavy work
    await nextFrame();

    splash.progress(0.3, 'Building showroom');
    await nextFrame();
    this.garage = new Garage(this.renderer);
    this.garage.resize(this.width, this.height);

    const car = getCar(Save.get('carId', CARS[0].id));
    const paint = Save.get(`paint.${car.id}`, car.paints[0]);
    splash.progress(0.55, 'Loading cars');
    await nextFrame();
    this.garage.setCar(car, paint);

    splash.progress(0.8, 'Warming up shaders');
    await nextFrame();
    this.renderer.compile(this.garage.scene, this.garage.camera);

    splash.progress(1, 'Ready');
    await nextFrame();

    this.heroCarId = car.id;
    this.trackId = Save.get('lastTrack', 'nature');
    this.modeId = 'free';
    this.state = 'menu';

    if (!Save.get('seenIntro', false)) {
      this.runIntro();
    } else {
      this.goMenu();
    }
  }

  /* ---------------------------------- intro --------------------------------- */

  async runIntro() {
    this.state = 'intro';
    const intro = this.ui.intro();
    const shots = [
      { t: 0, text: 'LR <span>MOTORSPORT</span>' },
      { t: 1500, text: 'BUILT FOR <span>SPEED</span>' },
      { t: 3400, text: 'TAKE THE <span>WHEEL</span>' },
      { t: 5200, text: 'LR <span>3D</span>' },
    ];
    let cancelled = false;
    intro.onSkip(() => {
      cancelled = true;
      audio.back();
      this.finishIntro();
    });

    const start = performance.now();
    let idx = 0;
    const timer = setInterval(() => {
      idx++;
      if (idx < shots.length) intro.caption(shots[idx].text);
    }, 1750);

    const tick = () => {
      if (cancelled || this.state !== 'intro') return;
      const el = performance.now() - start;
      // cinematic orbit around the hero car
      const g = this.garage;
      g.turntable.rotation.y = -0.6 + el * 0.00016;
      const r = 7.4;
      const a = el * 0.00022;
      g.camera.position.set(Math.sin(a) * r, 1.5 + Math.sin(el * 0.0004) * 0.5 + 0.6, Math.cos(a) * r);
      g.camera.lookAt(0, 0.7, 0);
      g.camera.fov = 34;
      g.camera.updateProjectionMatrix();
      g.render();

      if (el > 7000) {
        this.finishIntro();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    this._introTimer = timer;
  }

  finishIntro() {
    if (this.state !== 'intro') return;
    clearInterval(this._introTimer);
    Save.set('seenIntro', true);
    const car = getCar(Save.get('carId', CARS[0].id));
    this.garage.setCar(car, Save.get(`paint.${car.id}`, car.paints[0]));
    this.goMenu();
  }

  /* --------------------------------- screens -------------------------------- */

  goMenu() {
    this.state = 'menu';
    this.disposeRace();
    this.ui.clearAll();
    const car = getCar(Save.get('carId', CARS[0].id));
    this.ui.renderMenu({ car });
    audio.startMusic();
    if (this.garage) {
      this.garage.hologramOn = false;
      this.garage.setCar(car, Save.get(`paint.${car.id}`, car.paints[0]));
    }
  }

  openGarage() {
    this.state = 'garage';
    this.ui.clearAll();
    const car = getCar(Save.get('carId', CARS[0].id));
    const paint = Save.get(`paint.${car.id}`, car.paints[0]);
    this.garage.hologramOn = Save.get('settings.holo', false);
    this.garage.setCar(car, paint);
    this.renderGarage();
    audio.startMusic();
  }

  renderGarage() {
    const car = getCar(Save.get('carId', CARS[0].id));
    const paint = Save.get(`paint.${car.id}`, car.paints[0]);
    const idx = CARS.findIndex((c) => c.id === car.id);
    this.ui.renderGarage({
      car,
      carIndex: idx < 0 ? 0 : idx,
      paint,
      hologram: this.garage.hologramOn,
    });
  }

  cycleCar(dir) {
    const cur = CARS.findIndex((c) => c.id === Save.get('carId', CARS[0].id));
    const next = (cur + dir + CARS.length) % CARS.length;
    this.selectCarIndex(next);
  }

  selectCarIndex(index) {
    const car = CARS[index];
    if (!car) return;
    audio.select();
    Save.set('carId', car.id);
    const paint = Save.get(`paint.${car.id}`, car.paints[0]);
    this.garage.setCar(car, paint);
    this.renderGarage();
  }

  pickPaint(hex) {
    const car = getCar(Save.get('carId', CARS[0].id));
    audio.click();
    Save.set(`paint.${car.id}`, hex);
    this.garage.setPaint(hex);
    this.renderGarage();
  }

  toggleHologram() {
    audio.click();
    this.garage.setHologram(!this.garage.hologramOn);
    Save.set('settings.holo', this.garage.hologramOn);
    this.renderGarage();
  }

  goTracks(from) {
    this.tracksFrom = from;
    this.state = 'tracks';
    this.ui.renderTracks(this.trackId || 'nature');
  }

  goBackFromTracks() {
    if (this.tracksFrom === 'garage') this.openGarage();
    else this.goMenu();
  }

  openSettings(returnTo) {
    this.settingsReturn = returnTo;
    this.state = 'settings';
    this.ui.renderSettings(Save.load().settings);
  }

  /* ----------------------------------- race --------------------------------- */

  async startRace() {
    this.state = 'loading';
    const car = getCar(Save.get('carId', CARS[0].id));
    const paint = Save.get(`paint.${car.id}`, car.paints[0]);
    const trackDef = getTrack(this.trackId);
    const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)];

    audio.stopMusic();
    const loader = this.ui.renderLoading({ track: trackDef, car, tip });
    loader.progress(0.06);
    await nextFrame();

    this.disposeRace();
    loader.progress(0.22);
    await nextFrame();

    const cameraIndex = Save.get('settings.camera', 1);
    const race = new Race(this.renderer, {
      car,
      paint,
      trackDef,
      mode: this.modeId,
      cameraIndex,
      quality: this.quality,
    });
    loader.progress(0.68);
    await nextFrame();

    race.resize(this.width, this.height);
    race.onFinish = () => this.onRaceFinish();
    loader.progress(0.85);
    await nextFrame();

    this.renderer.compile(race.scene, race.camera);
    loader.progress(1);
    await nextFrame();

    this.race = race;
    this.state = 'racing';
    this.paused = false;
    this.ui.clearAll();
    this.ui.renderHUD(this.modeId);
    this.ui.bindDriveControls(this.input);
    this.input.releaseAll();
    audio.startEngine();
    this.beginCountdown();
  }

  beginCountdown() {
    if (!this.race) return;
    this.race.reset();
    this._countdownActive = true;
    this._cd = this.ui.renderCountdown();
    this._cd.set('3', false);
    this.state = 'racing';
  }

  onRaceFinish() {
    if (!this.race) return;
    const car = getCar(Save.get('carId', CARS[0].id));
    const trackDef = getTrack(this.trackId);
    const data = this.race.resultsData(trackDef, car);

    const metric = this.race.bestMetric();
    const prev = Save.getBest(this.modeId, trackDef.id);
    let isBest = false;
    if (metric.type === 'time') isBest = !prev || metric.value < prev.value;
    else isBest = !prev || metric.value > prev.value;

    if (isBest) {
      Save.setBest(this.modeId, trackDef.id, { type: metric.type, value: metric.value, at: Date.now() });
      data.rows.push({ label: 'Personal best', value: 'New record', best: true });
    } else if (prev) {
      const fmt =
        prev.type === 'time'
          ? `${(prev.value / 1000).toFixed(3)}s`
          : `${Math.round(prev.value).toLocaleString('en-US')}`;
      data.rows.push({ label: 'Personal best', value: fmt });
    }

    Save.set('races', Save.get('races', 0) + 1);
    this.saveSettings({ camera: this.race.cameraIndex });

    setTimeout(() => {
      this.state = 'results';
      this.ui.renderResults(data);
    }, 1100);
  }

  pauseRace() {
    if (this.state !== 'racing' || !this.race) return;
    this.paused = true;
    this.state = 'paused';
    this.input.releaseAll();
    audio.setSkid(0);
    this.ui.renderPause();
  }

  resumeRace() {
    if (this.state !== 'paused') return;
    this.paused = false;
    this.state = 'racing';
    this.ui.dismiss('pause', 'hud');
    this.clock.getDelta();
  }

  restartRace() {
    if (!this.race) return;
    this.paused = false;
    this.state = 'racing';
    this.ui.clearAll();
    this.ui.renderHUD(this.modeId);
    this.ui.bindDriveControls(this.input);
    this.input.releaseAll();
    this.beginCountdown();
  }

  quitToGarage() {
    this.disposeRace();
    this.openGarage();
  }

  disposeRace() {
    if (this.race) {
      audio.stopEngine();
      audio.setWind(0);
      audio.setSkid(0);
      this.race.dispose();
      this.race = null;
    }
    this._countdownActive = false;
  }

  /* ---------------------------------- loop ---------------------------------- */

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    if (this.garage) this.garage.resize(w, h);
    if (this.race) this.race.resize(w, h);
  }

  frame() {
    const now = performance.now();
    let dt = (now - this._lastFrame) / 1000;
    this._lastFrame = now;
    if (!isFinite(dt) || dt < 0) dt = 0.016;
    dt = Math.min(dt, 0.05); // clamp so a background tab cannot teleport the car

    if (this.race) {
      // the race owns the canvas whenever a session exists (racing, paused,
      // results or the settings sheet opened over a pause)
      if (this.state === 'racing' && !this.paused) {
        if (this._countdownActive) {
          const ev = this.race.stepCountdown(dt);
          if (ev) {
            this._cd?.set(ev.text, ev.go);
            if (ev.go) {
              this._countdownActive = false;
              setTimeout(() => {
                if (this.state === 'racing' && !this.paused) this.ui.dismiss('countdown', 'hud');
              }, 620);
            }
          }
        }
        this.race.update(dt, this.input);
        this.ui.updateHUD(this.race.hudState());
      }
      this.race.render();
    } else if (this.garage && this.state !== 'intro') {
      // the intro sequence drives its own camera and render loop
      this.garage.update(dt);
      this.garage.render();
    }
  }

  run() {
    const loop = () => {
      this.frame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
