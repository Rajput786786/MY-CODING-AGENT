/**
 * Arcade-sim vehicle model.
 *
 * Longitudinal: engine force with a speed falloff, brakes, drag, rolling
 * resistance. Lateral: grip-limited spring pulling sideways velocity back to
 * zero, which is what produces believable slides instead of ice-skating.
 * Handbrake drops the lateral force ceiling so the rear steps out.
 *
 * Deliberately NOT a full 4-wheel Pacejka sim: this stays stable at 30/60 Hz on
 * a phone, never explodes, and is tuned per car.
 */

import * as THREE from 'three';

const G = 9.81;

export class Vehicle {
  constructor(car) {
    this.car = car;
    this.e = car.engine;

    this.pos = new THREE.Vector3(); // ground position (y = 0)
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;

    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.gear = 1;
    this.rpm = 0.15;

    this.slip = 0;
    this.speed = 0;
    this.vLong = 0;
    this.vLat = 0;

    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.shake = 0;

    this.topSpeedMs = this.e.topSpeedKph / 3.6;
    this.maxSteer = 0.58;
    this.accel0 = (27.78 / Math.max(1.8, this.e.zeroTo100)) * 1.15 * this.e.power;
    this.brakeDecel = 15.5 * this.e.grip;

    // Quadratic drag is derived from the car's own top speed so the engine curve
    // and the drag curve balance exactly at the spec top speed instead of the car
    // stalling out at some arbitrary fraction of it.
    this.rollResist = 0.35;
    this.dragK = Math.max(1e-5, (this.accel0 * 0.14 - this.rollResist) / (this.topSpeedMs * this.topSpeedMs));

    this.surfaceGrip = 1;
    this.surfaceDrag = 0;
    this.offRoad = false;
    this.throttle = 0;
    this.braking = 0;
    this._lastLongAccel = 0;
  }

  reset(x, z, yaw = 0) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;
    this.speed = 0;
    this.slip = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.gear = 1;
    this.rpm = 0.15;
    this.steerAngle = 0;
  }

  get forward() {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }
  get right() {
    return { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
  }

  get speedKph() {
    return Math.abs(this.vLong) * 3.6;
  }

  /**
   * @param {number} dt seconds (already clamped)
   * @param {{throttle:number,brake:number,steer:number,handbrake:number}} input
   * @param {{grip:number, drag:number, offRoad:boolean}} surface
   */
  update(dt, input, surface = { grip: 1, drag: 0, offRoad: false }) {
    const e = this.e;
    const fwd = this.forward;
    const rt = this.right;

    this.surfaceGrip = surface.grip;
    this.surfaceDrag = surface.drag || 0;
    this.offRoad = !!surface.offRoad;

    // --- decompose velocity into the car frame
    let vLong = this.vx * fwd.x + this.vz * fwd.z;
    let vLat = this.vx * rt.x + this.vz * rt.z;

    const throttle = Math.max(0, Math.min(1, input.throttle));
    const brake = Math.max(0, Math.min(1, input.brake));
    const hb = Math.max(0, Math.min(1, input.handbrake));
    this.throttle = throttle;
    this.braking = brake;

    // --- steering (less lock at speed, smoothed)
    const speedAbs = Math.abs(vLong);
    const speedFactor = 1 / (1 + speedAbs / 18);
    const assist = 0.85; // keeps touch steering usable without feeling dead
    const steerTarget = input.steer * this.maxSteer * speedFactor * assist;
    this.steerAngle += (steerTarget - this.steerAngle) * Math.min(1, dt * 9);

    // --- longitudinal forces
    const grip = e.grip * this.surfaceGrip;
    let accelLong = 0;

    const vRel = vLong / this.topSpeedMs;
    const engineForce = this.accel0 * throttle * Math.max(0, 1 - vRel * vRel * 0.86);
    accelLong += engineForce;

    if (brake > 0) {
      const dir = vLong > 0.2 ? -1 : vLong < -0.2 ? 1 : 0;
      accelLong += dir * this.brakeDecel * brake;
    }

    // aerodynamic drag + rolling resistance + extra surface penalty
    accelLong -= this.dragK * vLong * Math.abs(vLong);
    if (Math.abs(vLong) > 0.12) {
      accelLong -= Math.sign(vLong) * (this.rollResist + this.surfaceDrag * 2.2);
    }

    // engine braking off throttle
    if (throttle < 0.02 && brake < 0.02) accelLong -= Math.sign(vLong) * 1.6;
    if (throttle < 0.02 && Math.abs(vLong) < 0.4) accelLong *= 0.2;

    vLong += accelLong * dt;

    // --- lateral grip
    //
    // Lateral acceleration is a stiff spring on sideways velocity, capped by the
    // friction circle. Steady-state slip angle is then atan(gripCeil / baseK):
    // because the stiffness is divided by speed, that angle stays CONSTANT as
    // speed rises — 0.03 rad when gripping, ~0.22 rad of angle on the handbrake.
    // (Scaling stiffness with speed is what stops the car from either sliding
    // like ice at 300 km/h or feeling dead at 30 km/h.)
    const gripCeil = 11.2 * grip * (1 - hb * 0.55);
    const speedRef = Math.max(6, Math.abs(vLong));
    const baseK = 430 * (1 - hb * 0.94) * Math.max(0.5, this.surfaceGrip);
    const latStiffness = baseK / speedRef;

    let latAccel = -vLat * latStiffness;
    if (Math.abs(latAccel) > gripCeil) latAccel = Math.sign(latAccel) * gripCeil;
    if (hb > 0) vLong *= 1 - 0.75 * hb * dt;
    vLat += latAccel * dt;

    // Hard cap on sideways velocity: ~24 degrees of slip. Without this the
    // saturating spring lets a sustained handbrake turn into an endless spin.
    const maxLat = Math.abs(vLong) * 0.45;
    if (Math.abs(vLat) > maxLat) vLat = Math.sign(vLat) * maxLat;

    // --- yaw: bicycle model steered by the front wheels
    const targetYawRate = (vLong * Math.tan(this.steerAngle)) / Math.max(1.6, this.car.dims.wheelbase);
    const yawAuthority = hb > 0.1 ? 1.35 : 1;
    const yawTargetLimited = targetYawRate * yawAuthority;
    const yawResp = 1 - Math.exp(-dt * (7.5 + hb * 6));
    this.yawRate += (yawTargetLimited - this.yawRate) * yawResp;
    // grip ceiling stops the car rotating faster than friction can support
    const maxYawRate = (gripCeil * 1.9) / Math.max(6, speedAbs + 4);
    if (Math.abs(this.yawRate) > maxYawRate) this.yawRate = Math.sign(this.yawRate) * maxYawRate;

    this._lastLongAccel = accelLong;

    // --- integrate
    //
    // Order matters: rebuild the world-space velocity from the CURRENT heading,
    // and only then rotate the body. Rotating first would re-project the velocity
    // onto the new heading, silently deleting every bit of slip — the car could
    // never drift no matter how the tyres were tuned.
    this.vx = fwd.x * vLong + rt.x * vLat;
    this.vz = fwd.z * vLong + rt.z * vLat;

    this.yaw += this.yawRate * dt;

    this.pos.x += this.vx * dt;
    this.pos.z += this.vz * dt;

    this.vLong = vLong;
    this.vLat = vLat;
    this.speed = Math.hypot(this.vx, this.vz);
    this.slip = Math.abs(vLong) > 3 ? Math.atan2(Math.abs(vLat), Math.abs(vLong)) : 0;

    // --- gearbox + rpm (used by HUD and the synthesised engine)
    const fr = Math.max(0, Math.min(0.9999, Math.abs(vLong) / this.topSpeedMs));
    const gears = this.e.gears;
    const gearF = fr * gears;
    this.gear = Math.min(gears, Math.floor(gearF) + 1);
    const withinGear = gearF - Math.floor(gearF);
    const rpmTarget = 0.22 + withinGear * 0.78;
    this.rpm += (rpmTarget - this.rpm) * Math.min(1, dt * 8);
    if (Math.abs(vLong) < 0.5) this.rpm += (0.1 + throttle * 0.25 - this.rpm) * Math.min(1, dt * 5);

    // --- visual body attitude
    const targetRoll = Math.max(-0.09, Math.min(0.09, -vLat * 0.012));
    const targetPitch = Math.max(-0.055, Math.min(0.055, -accelLong * 0.0035));
    this.bodyRoll += (targetRoll - this.bodyRoll) * Math.min(1, dt * 6);
    this.bodyPitch += (targetPitch - this.bodyPitch) * Math.min(1, dt * 5);

    this.shake = this.offRoad ? Math.min(1, this.speed / 22) : 0;

    // wheel spin
    this.wheelSpin += (vLong / Math.max(0.22, this.car.dims.wheelRadius)) * dt;
  }

  isDrifting() {
    return this.slip > 0.11 && this.speed > 7 && !this.offRoad;
  }
}
