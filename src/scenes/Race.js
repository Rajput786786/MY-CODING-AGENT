/**
 * Race session: owns one track, one player car, an optional AI opponent, the
 * camera rig, surface detection, particles and all five game modes.
 *
 * The session is disposable — the App tears it down between races so memory does
 * not creep up across a long playing session on a phone.
 */

import * as THREE from 'three';
import { buildCar, disposeTree } from '../cars/CarBuilder.js';
import { Vehicle } from '../vehicle/Vehicle.js';
import { Track, buildSky } from '../world/TrackBuilder.js';
import { audio } from '../core/Audio.js';

const DRAG_DISTANCE = 400;
const DRIFT_DURATION = 60000;

export const CAMERAS = [
  { id: 'cockpit', name: 'Cockpit' },
  { id: 'chase', name: 'Close chase' },
  { id: 'far', name: 'Far chase' },
  { id: 'elevated', name: 'Elevated' },
];

/* --------------------------------- particles -------------------------------- */

class Particles {
  constructor(max = 220) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.cursor = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (260.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.05, d) * vAlpha;
          gl_FragColor = vec4(vColor, a);
        }`,
    });

    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.geometry = g;
    this.material = mat;
    for (let i = 0; i < max; i++) this.alpha[i] = 0;
  }

  spawn(x, y, z, { spread = 0.5, up = 0.7, size = 22, life = 1.1, color = [0.85, 0.86, 0.9] } = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = x + (Math.random() - 0.5) * spread;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
    this.vel[i * 3] = (Math.random() - 0.5) * 1.6;
    this.vel[i * 3 + 1] = up * (0.5 + Math.random());
    this.vel[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
    this.size[i] = size * (0.7 + Math.random() * 0.6);
    this.maxLife[i] = life * (0.7 + Math.random() * 0.6);
    this.life[i] = this.maxLife[i];
    this.color[i * 3] = color[0];
    this.color[i * 3 + 1] = color[1];
    this.color[i * 3 + 2] = color[2];
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = f * f * 0.55;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.vel[i * 3 + 1] += 0.6 * dt;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/* ----------------------------------- race ----------------------------------- */

export class Race {
  constructor(renderer, { car, paint, trackDef, mode, cameraIndex = 1, quality = 'balanced' }) {
    this.renderer = renderer;
    this.carDef = car;
    this.trackDef = trackDef;
    this.mode = mode;
    this.quality = quality;
    this.cameraIndex = cameraIndex;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, 1, 0.25, 2200);
    this.camera.position.set(0, 3, -8);

    const { sun } = buildSky(this.scene, trackDef.decor);
    this.sun = sun;

    this.track = new Track(trackDef);
    this.scene.add(this.track.group);

    // ---- player car
    const built = buildCar(car, paint);
    this.carRoot = new THREE.Group();
    this.tilt = new THREE.Group();
    this.tilt.position.y = 0.3;
    built.group.position.y = -0.3;
    this.tilt.add(built.group);
    this.carRoot.add(this.tilt);
    this.scene.add(this.carRoot);
    this.carVisual = built;

    this.vehicle = new Vehicle(car);

    // ---- opponent (drag race only)
    this.opponent = null;
    if (mode === 'drag') {
      const other = { ...car, id: `${car.id}_rival`, name: 'Rival' };
      const rivPaint = car.paints.find((p) => p !== paint) || '#c8102e';
      const rival = buildCar(other, rivPaint);
      rival.group.visible = true;
      this.rivalRoot = new THREE.Group();
      this.rivalRoot.add(rival.group);
      this.scene.add(this.rivalRoot);
      this.opponent = { visual: rival, dist: 10, speed: 0, finished: false, time: 0 };
    }

    // ---- finish gantry for timed/straight-line modes
    if (mode === 'drag') this.track.addGantry(10 + DRAG_DISTANCE, 'FINISH', '400 M');

    // ---- particles
    this.particles = new Particles(mode === 'drift' ? 260 : 160);
    this.scene.add(this.particles.points);

    this.hint = -1;
    this.elapsed = 0;
    this.running = false;
    this.finished = false;
    this.result = null;
    this.countdownLeft = 3.6;
    this._countdownStage = 4;
    this.topSpeed = 0;
    this.t100 = null;
    this.t200 = null;
    this.driftScore = 0;
    this.driftMult = 1;
    this._driftHold = 0;
    this._driftChain = 0;
    this.checkpoints = [];
    this.nextCheckpoint = 0;
    this.speedTrap = 0;

    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
    this._camInit = false;

    this.reset();
  }

  /* --------------------------------- setup ---------------------------------- */

  get startDistance() {
    return 10;
  }

  reset() {
    const lane = this.mode === 'drag' ? -2.6 : 0;
    const pose = this.track.getStartPose(lane);
    this.vehicle.reset(pose.x, pose.z, pose.yaw);
    this.carRoot.position.set(pose.x, 0, pose.z);
    this.carRoot.rotation.y = pose.yaw;
    this.tilt.rotation.set(0, 0, 0);

    if (this.opponent) {
      this.opponent.dist = this.startDistance;
      this.opponent.speed = 0;
      this.opponent.finished = false;
      this.opponent.time = 0;
      this.opponent.finishTime = null;
      const s = this.track.sampleAtDistance(this.opponent.dist);
      this.rivalRoot.position.set(s.x + s.rx * 2.6, 0, s.z + s.rz * 2.6);
      this.rivalRoot.rotation.y = Math.atan2(s.tx, s.tz);
    }

    this.distance = this.startDistance;
    this.lateral = lane;
    this.elapsed = 0;
    this.running = false;
    this.finished = false;
    this.result = null;
    this.countdownLeft = 3.6;
    this._countdownStage = 4;
    this.topSpeed = 0;
    this.t100 = null;
    this.t200 = null;
    this.driftScore = 0;
    this.driftMult = 1;
    this._driftHold = 0;
    this._driftChain = 0;
    this.nextCheckpoint = 0;
    this.hint = -1;

    const cpFractions = this.trackDef.checkpoints || [1];
    this.checkpoints = cpFractions.map((f) => this.track.length * f);

    this._camInit = false;
    this.updateCamera(0.016, true);
  }

  /* -------------------------------- countdown -------------------------------- */

  /** @returns {null | {text:string, go:boolean}} */
  stepCountdown(dt) {
    if (this.running) return null;
    const before = Math.ceil(this.countdownLeft);
    this.countdownLeft -= dt;
    const after = Math.ceil(this.countdownLeft);

    if (this.countdownLeft <= 0 && !this.running) {
      this.running = true;
      audio.countdownBeep(true);
      return { text: 'GO', go: true };
    }
    if (after !== before && after >= 1 && after <= 3) {
      audio.countdownBeep(false);
      return { text: String(after), go: false };
    }
    return null;
  }

  /* ---------------------------------- update -------------------------------- */

  update(dt, input) {
    if (this.finished) {
      this.particles.update(dt);
      this.updateCamera(dt);
      return;
    }

    if (this.running) this.elapsed += dt * 1000;

    // --- surface lookup
    const proj = this.track.project(this.vehicle.pos.x, this.vehicle.pos.z, this.hint);
    this.hint = proj.index;
    const absLat = Math.abs(proj.lateral);
    const shoulderEdge = this.track.halfWidth + (this.trackDef.shoulder || 2);
    const offRoad = absLat > shoulderEdge;
    this.offRoad = offRoad;
    this.lateral = proj.lateral;
    this.distance = proj.distance;

    const surface = {
      grip: offRoad ? (this.trackDef.decor === 'airport' ? 0.8 : 0.58) : 1,
      drag: offRoad ? (this.trackDef.decor === 'airport' ? 0.25 : 1.1) : 0,
      offRoad,
    };

    // --- drive
    const driving = this.running;
    const inputState = driving
      ? {
          throttle: input.throttle,
          brake: input.brake,
          steer: input.steer,
          handbrake: input.handbrake,
        }
      : { throttle: 0, brake: 0, steer: 0, handbrake: 1 };

    this.vehicle.update(dt, inputState, surface);

    // --- keep the car inside the barrier line (visible posts, never a hidden wall)
    const barrier = shoulderEdge + 2.2;
    if (absLat > barrier) {
      const over = absLat - barrier;
      const sign = Math.sign(proj.lateral);
      const s = this.track.samples[proj.index];
      this.vehicle.pos.x = this.vehicle.pos.x - s.rx * sign * over;
      this.vehicle.pos.z = this.vehicle.pos.z - s.rz * sign * over;
      // scrub speed like a real barrier scrape
      this.vehicle.vx *= 0.965;
      this.vehicle.vz *= 0.965;
      this.vehicle.vLong *= 0.965;
    }

    // --- transform
    this.carRoot.position.set(this.vehicle.pos.x, 0, this.vehicle.pos.z);
    this.carRoot.rotation.y = this.vehicle.yaw;
    this.tilt.rotation.z = this.vehicle.bodyRoll;
    this.tilt.rotation.x = this.vehicle.bodyPitch;

    // --- wheels
    for (const w of this.carVisual.wheels) {
      w.spin.rotation.x = this.vehicle.wheelSpin;
      if (w.front) w.steer.rotation.y = this.vehicle.steerAngle;
    }

    // --- opponent
    if (this.opponent && this.running) this._updateOpponent(dt);

    // --- records
    this.topSpeed = Math.max(this.topSpeed, this.vehicle.speedKph);
    if (this.t100 === null && this.vehicle.speedKph >= 100) this.t100 = this.elapsed;
    if (this.t200 === null && this.vehicle.speedKph >= 200) this.t200 = this.elapsed;

    // --- drift
    this._updateDrift(dt);

    // --- particles
    this._emitParticles(dt);
    this.particles.update(dt);

    // --- audio
    audio.updateEngine({
      rpm: this.vehicle.rpm,
      throttle: this.vehicle.throttle,
      speed: this.vehicle.speed,
    });
    audio.setWind(Math.min(1, this.vehicle.speed / 90));
    audio.setSkid(this.vehicle.isDrifting() ? Math.min(1, this.vehicle.slip * 2.2) : 0);

    // --- camera
    this.updateCamera(dt);

    // --- sun follows the car so the shadow camera stays tight
    this.sun.position.set(this.vehicle.pos.x - 70, 110, this.vehicle.pos.z + 50);
    this.sun.target.position.set(this.vehicle.pos.x, 0, this.vehicle.pos.z);
    this.sun.target.updateMatrixWorld();

    // --- auto recover if the car ends up somewhere odd
    if (absLat > barrier + 40) this.respawnOnTrack();

    // --- finish checks
    this._checkFinish();
  }

  _updateOpponent(dt) {
    const o = this.opponent;
    const targetAccel = 300 / (this.carDef.engine.zeroTo100 * 3.4);
    o.speed = Math.min(this.vehicle.topSpeedMs * 0.97, o.speed + targetAccel * dt);
    o.dist += o.speed * dt;
    o.time += dt;

    const s = this.track.sampleAtDistance(o.dist);
    if (s) {
      this.rivalRoot.position.set(s.x + s.rx * 2.6, 0, s.z + s.rz * 2.6);
      this.rivalRoot.rotation.y = Math.atan2(s.tx, s.tz);
      for (const w of o.visual.wheels) w.spin.rotation.x += (o.speed / 0.34) * dt;
    }
    if (!o.finished && o.dist >= this.startDistance + DRAG_DISTANCE) {
      o.finished = true;
      o.finishTime = o.time * 1000;
    }
  }

  _updateDrift(dt) {
    if (this.mode !== 'drift' || !this.running) return;
    const drifting = this.vehicle.isDrifting();
    if (drifting) {
      this._driftHold += dt;
      this._driftChain += dt;
      this.driftMult = Math.min(8, 1 + this._driftChain * 0.55);
      const angleFactor = Math.min(1.6, this.vehicle.slip * 2.1);
      const speedFactor = Math.min(1.4, this.vehicle.speed / 26);
      this.driftScore += this.vehicle.speed * angleFactor * speedFactor * this.driftMult * dt * 6;
    } else {
      this._driftHold = Math.max(0, this._driftHold - dt);
      if (this._driftHold <= 0) {
        this._driftChain = 0;
        this.driftMult = 1;
      }
    }
  }

  _emitParticles(dt) {
    const v = this.vehicle;
    if (v.speed < 2) return;
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const rgtX = Math.cos(v.yaw);
    const rgtZ = -Math.sin(v.yaw);
    const rearX = v.pos.x - fwdX * (this.carDef.dims.wheelbase / 2);
    const rearZ = v.pos.z - fwdZ * (this.carDef.dims.wheelbase / 2);

    if (this.offRoad && v.speed > 6) {
      this.particles.spawn(rearX + rgtX * 0.8, 0.15, rearZ + rgtZ * 0.8, {
        spread: 0.7,
        up: 1.1,
        size: 30,
        life: 0.9,
        color: [0.62, 0.54, 0.4],
      });
      return;
    }
    if (v.isDrifting()) {
      for (const side of [-1, 1]) {
        this.particles.spawn(rearX + rgtX * 0.9 * side, 0.1, rearZ + rgtZ * 0.9 * side, {
          spread: 0.6,
          up: 0.9,
          size: 26,
          life: 1.0,
          color: [0.86, 0.87, 0.92],
        });
      }
    }
  }

  /* --------------------------------- camera --------------------------------- */

  updateCamera(dt, snap = false) {
    const v = this.vehicle;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const speedNorm = Math.min(1, v.speed / 90);

    let desiredPos;
    let lookAt;

    const cp = new THREE.Vector3();
    switch (this.cameraIndex) {
      case 0: {
        // cockpit: eye just behind the windscreen, no smoothing (avoids nausea)
        const eyeUp = this.carDef.dims.height * 0.86;
        cp.set(v.pos.x + fx * 0.1, eyeUp, v.pos.z + fz * 0.1);
        this.camera.position.copy(cp);
        this._camLook.set(v.pos.x + fx * 30, eyeUp - 0.08, v.pos.z + fz * 30);
        this.camera.lookAt(this._camLook);
        this.camera.fov = 68 + speedNorm * 8;
        this.camera.updateProjectionMatrix();
        this._camInit = true;
        return;
      }
      case 2: {
        desiredPos = new THREE.Vector3(v.pos.x - fx * 9.2, 3.1, v.pos.z - fz * 9.2);
        lookAt = new THREE.Vector3(v.pos.x + fx * 6, 1.0, v.pos.z + fz * 6);
        break;
      }
      case 3: {
        desiredPos = new THREE.Vector3(v.pos.x - fx * 7.4, 6.4, v.pos.z - fz * 7.4);
        lookAt = new THREE.Vector3(v.pos.x + fx * 10, 0.4, v.pos.z + fz * 10);
        break;
      }
      case 1:
      default: {
        desiredPos = new THREE.Vector3(v.pos.x - fx * 6.0, 2.15, v.pos.z - fz * 6.0);
        lookAt = new THREE.Vector3(v.pos.x + fx * 8, 0.95, v.pos.z + fz * 8);
        break;
      }
    }

    if (snap || !this._camInit) {
      this.camera.position.copy(desiredPos);
      this._camLook.copy(lookAt);
      this._camInit = true;
    } else {
      const k = 1 - Math.exp(-dt * 6.5);
      this.camera.position.lerp(desiredPos, k);
      this._camLook.lerp(lookAt, 1 - Math.exp(-dt * 9));
    }

    // slight shake off-road and at speed
    if (this.offRoad && v.speed > 5) {
      const a = Math.min(0.06, v.speed * 0.0012);
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }

    this.camera.lookAt(this._camLook);
    this.camera.fov = 62 + speedNorm * 12;
    this.camera.updateProjectionMatrix();
  }

  cycleCamera() {
    this.cameraIndex = (this.cameraIndex + 1) % CAMERAS.length;
    this._camInit = false;
    return CAMERAS[this.cameraIndex];
  }

  /* --------------------------------- finish --------------------------------- */

  _checkFinish() {
    if (this.finished || !this.running) return;

    const d = this.distance;

    if (this.mode === 'drag' && d >= this.startDistance + DRAG_DISTANCE) {
      this.finish('FINISH');
    } else if (this.mode === 'speedtest' && d >= this.track.length - 30) {
      this.finish('FINISH');
    } else if (this.mode === 'timetrial') {
      if (this.nextCheckpoint < this.checkpoints.length && d >= this.checkpoints[this.nextCheckpoint]) {
        this.nextCheckpoint++;
        if (this.nextCheckpoint >= this.checkpoints.length) this.finish('FINISH');
        else audio.click();
      }
    } else if (this.mode === 'drift' && this.elapsed >= DRIFT_DURATION) {
      this.finish('TIME');
    } else if (this.mode === 'free' && d >= this.track.length - 6) {
      this._loopToStart();
    }
  }

  /** Free drive never ends: reaching the end of the road returns you to the start. */
  _loopToStart() {
    const pose = this.track.getStartPose(0);
    this.vehicle.reset(pose.x, pose.z, pose.yaw);
    this.hint = -1;
    this._camInit = false;
    this.updateCamera(0.016, true);
  }

  finish(reason) {
    if (this.finished) return;
    this.finished = true;
    this.running = false;
    this.result = { reason, time: this.elapsed };
    audio.finish();
    this.onFinish?.(this.result);
  }

  respawnOnTrack() {
    const proj = this.track.project(this.vehicle.pos.x, this.vehicle.pos.z, this.hint);
    const s = this.track.sampleAtDistance(Math.max(4, proj.distance));
    this.vehicle.reset(s.x, s.z, Math.atan2(s.tx, s.tz));
    this.hint = -1;
    this._camInit = false;
  }

  /* ---------------------------------- HUD ----------------------------------- */

  hudState() {
    const v = this.vehicle;
    const base = {
      speedKph: v.speedKph,
      gear: v.gear,
      timeMs: this.elapsed,
    };

    switch (this.mode) {
      case 'drag': {
        const remaining = Math.max(0, this.startDistance + DRAG_DISTANCE - this.distance);
        return { ...base, timerLabel: 'Time', extraLabel: 'Remaining', extraValue: `${Math.round(remaining)} m` };
      }
      case 'speedtest':
        return { ...base, timerLabel: 'Time', extraLabel: 'Top', extraValue: `${Math.round(this.topSpeed)} km/h` };
      case 'drift':
        return {
          ...base,
          timerLabel: 'Time',
          extraLabel: 'Left',
          extraValue: `${Math.max(0, Math.ceil((DRIFT_DURATION - this.elapsed) / 1000))} s`,
          driftScore: this.driftScore,
          driftMult: this.driftMult,
        };
      case 'timetrial':
        return {
          ...base,
          timerLabel: 'Time',
          extraLabel: 'Checkpoint',
          extraValue: `${Math.min(this.nextCheckpoint, this.checkpoints.length)}/${this.checkpoints.length}`,
        };
      default:
        return { ...base, timerLabel: 'Time', extraLabel: 'Distance', extraValue: `${Math.round(this.distance)} m` };
    }
  }

  resultsData(track, car) {
    const v = this.vehicle;
    if (this.mode === 'drag') {
      const win = !this.opponent?.finished || this.elapsed <= (this.opponent.finishTime || Infinity);
      return {
        verdict: win ? 'You win' : 'You lose',
        sub: `${track.name} · ${car.name}`,
        rows: [
          { label: 'Time', value: `${(this.elapsed / 1000).toFixed(3)}s` },
          { label: 'Rival', value: this.opponent?.finishTime ? `${(this.opponent.finishTime / 1000).toFixed(3)}s` : 'DNF' },
          { label: 'Top speed', value: `${Math.round(this.topSpeed)} km/h` },
        ],
      };
    }
    if (this.mode === 'drift') {
      return {
        verdict: 'Drift complete',
        sub: `${track.name} · ${car.name}`,
        rows: [
          { label: 'Drift score', value: Math.round(this.driftScore).toLocaleString('en-US') },
          { label: 'Top speed', value: `${Math.round(this.topSpeed)} km/h` },
        ],
      };
    }
    if (this.mode === 'speedtest') {
      return {
        verdict: 'Speed test',
        sub: `${track.name} · ${car.name}`,
        rows: [
          { label: '0–100 km/h', value: this.t100 ? `${(this.t100 / 1000).toFixed(2)}s` : '—' },
          { label: '0–200 km/h', value: this.t200 ? `${(this.t200 / 1000).toFixed(2)}s` : '—' },
          { label: 'Top speed', value: `${Math.round(this.topSpeed)} km/h` },
        ],
      };
    }
    if (this.mode === 'timetrial') {
      return {
        verdict: 'Time trial',
        sub: `${track.name} · ${car.name}`,
        rows: [
          { label: 'Time', value: `${(this.elapsed / 1000).toFixed(3)}s` },
          { label: 'Checkpoints', value: `${this.nextCheckpoint}/${this.checkpoints.length}` },
          { label: 'Top speed', value: `${Math.round(this.topSpeed)} km/h` },
        ],
      };
    }
    return {
      verdict: 'Run complete',
      sub: `${track.name} · ${car.name}`,
      rows: [
        { label: 'Distance', value: `${Math.round(this.distance)} m` },
        { label: 'Top speed', value: `${Math.round(this.topSpeed)} km/h` },
      ],
    };
  }

  /** Comparable number per mode, used for localStorage best records. */
  bestMetric() {
    switch (this.mode) {
      case 'drift':
        return { type: 'score', value: Math.round(this.driftScore) };
      case 'speedtest':
        return { type: 'speed', value: Math.round(this.topSpeed) };
      default:
        return { type: 'time', value: Math.round(this.elapsed) };
    }
  }

  /* --------------------------------- render --------------------------------- */

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.track.dispose();
    disposeTree(this.carRoot);
    if (this.rivalRoot) disposeTree(this.rivalRoot);
    this.particles.dispose();
    this.scene.clear();
  }
}
