/**
 * Headless smoke test for the parts of the game that are pure logic/geometry.
 * Rendering needs WebGL, but everything that can silently produce NaN, infinite
 * loops, broken geometry or an undriveable car is covered here.
 *
 *   node tests/smoke.mjs
 */

/* ---- minimal DOM shim so the procedural canvas textures can run in Node ---- */
function makeCtx(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const noop = () => {};
  return {
    fillStyle: '#000', strokeStyle: '#000', font: '', textAlign: '', textBaseline: '', lineWidth: 1,
    fillRect: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, fill: noop, stroke: noop, save: noop, restore: noop,
    translate: noop, rotate: noop, scale: noop, fillText: noop, strokeText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    getImageData: (x, y, ww, hh) => ({ data: new Uint8ClampedArray(Math.max(1, ww * hh * 4)), width: ww, height: hh }),
    putImageData: noop,
    drawImage: noop,
  };
}
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') return { style: {}, appendChild() {}, remove() {} };
    const canvas = { width: 1, height: 1, style: {} };
    canvas.getContext = () => makeCtx(canvas);
    return canvas;
  },
  createElementNS() { return this.createElement('canvas'); },
};
globalThis.window = { devicePixelRatio: 2, innerWidth: 1280, innerHeight: 720 };

const { CARS, statBars } = await import('../src/data/cars.js');
const { TRACKS } = await import('../src/data/tracks.js');
const { buildCar } = await import('../src/cars/CarBuilder.js');
const { Track } = await import('../src/world/TrackBuilder.js');
const { Vehicle } = await import('../src/vehicle/Vehicle.js');

let failures = 0;
const ok = (cond, msg) => {
  if (cond) return;
  failures++;
  console.error('  FAIL:', msg);
};

/* ------------------------------- 1. car geometry ------------------------------ */
console.log('1. Car geometry (12 vehicles)');
for (const car of CARS) {
  const built = buildCar(car, car.paints[0]);
  const box = new (await import('three')).Box3().setFromObject(built.group);
  const size = box.getSize(new (await import('three')).Vector3());
  const tris = (() => {
    let t = 0;
    built.group.traverse((o) => {
      if (o.isMesh && o.geometry?.index) t += o.geometry.index.count / 3;
      else if (o.isMesh && o.geometry?.attributes?.position) t += o.geometry.attributes.position.count / 3;
    });
    return Math.round(t);
  })();
  ok(built.wheels.length === 4, `${car.id}: expected 4 wheels`);
  ok(size.x > car.dims.width * 0.75 && size.x < car.dims.width * 1.35, `${car.id}: width ${size.x.toFixed(2)} vs ${car.dims.width}`);
  ok(size.z > car.dims.length * 0.85 && size.z < car.dims.length * 1.3, `${car.id}: length ${size.z.toFixed(2)} vs ${car.dims.length}`);
  ok(size.y > car.dims.height * 0.85 && size.y < car.dims.height * 1.4, `${car.id}: height ${size.y.toFixed(2)} vs ${car.dims.height}`);
  ok(Number.isFinite(size.x) && Number.isFinite(size.z), `${car.id}: non-finite bounds`);
  ok(tris > 2000 && tris < 60000, `${car.id}: tri count ${tris} out of budget`);
  const bars = statBars(car);
  for (const [k, v] of Object.entries(bars)) ok(v >= 0 && v <= 1, `${car.id}: stat ${k}=${v}`);
  console.log(`   ${car.id.padEnd(14)} ${size.z.toFixed(2)}m x ${size.x.toFixed(2)}m x ${size.y.toFixed(2)}m  ~${tris} tris`);
}

/* --------------------------------- 2. tracks --------------------------------- */
console.log('2. Track construction + projection');
for (const def of TRACKS) {
  const t = new Track(def);
  ok(t.length > 1500, `${def.id}: length ${t.length.toFixed(0)}m too short`);
  ok(t.samples.length > 100, `${def.id}: too few samples`);
  const pose = t.getStartPose(0);
  ok(Number.isFinite(pose.x) && Number.isFinite(pose.z), `${def.id}: start pose not finite`);
  const p = t.project(pose.x, pose.z, -1);
  ok(Math.abs(p.lateral) < 1.5, `${def.id}: start lateral ${p.lateral.toFixed(2)} should be ~0`);
  ok(p.distance >= 0 && p.distance <= t.length, `${def.id}: distance out of range`);

  // a point 3 m left of the centreline must read lateral ~ -3 (or +3), but |lat|~3
  const s = t.sampleAtDistance(t.length * 0.5);
  const off = t.project(s.x + s.rx * 3, s.z + s.rz * 3, -1);
  ok(Math.abs(Math.abs(off.lateral) - 3) < 0.4, `${def.id}: lateral probe off (${off.lateral.toFixed(2)})`);
  ok(off.onRoad === true, `${def.id}: 3 m from centre should be on road`);

  // far off the road must be flagged off-road
  const far = t.project(s.x + s.rx * (t.halfWidth + 8), s.z + s.rz * (t.halfWidth + 8), -1);
  ok(far.onRoad === false, `${def.id}: far point should be off-road`);
  console.log(`   ${def.id.padEnd(8)} length ${t.length.toFixed(0)}m, ${t.samples.length} samples, width ${def.width}m`);
  t.dispose();
}

/* -------------------------------- 3. physics --------------------------------- */
console.log('3. Vehicle physics (straight-line, 30 s)');
for (const car of CARS) {
  const v = new Vehicle(car);
  v.reset(0, 0, 0);
  const dt = 1 / 60;
  let t100 = null;
  let maxSlip = 0;
  for (let i = 0; i < 60 * 30; i++) {
    v.update(dt, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, { grip: 1, drag: 0, offRoad: false });
    if (t100 === null && v.speedKph >= 100) t100 = (i + 1) * dt;
    maxSlip = Math.max(maxSlip, v.slip);
    if (!Number.isFinite(v.pos.x) || !Number.isFinite(v.pos.z) || !Number.isFinite(v.vLong)) {
      ok(false, `${car.id}: NaN in state at step ${i}`);
      break;
    }
  }
  const kph = v.speedKph;
  ok(kph > car.engine.topSpeedKph * 0.7, `${car.id}: only reached ${kph.toFixed(0)} of ${car.engine.topSpeedKph} km/h`);
  ok(kph < car.engine.topSpeedKph * 1.15, `${car.id}: exceeded top speed (${kph.toFixed(0)})`);
  ok(t100 !== null && t100 < car.engine.zeroTo100 * 2.2, `${car.id}: 0-100 took ${t100?.toFixed(2)}s`);
  ok(maxSlip < 0.5, `${car.id}: straight-line slip ${maxSlip.toFixed(2)} (should not drift)`);
  console.log(`   ${car.id.padEnd(14)} top ${kph.toFixed(0).padStart(3)} km/h  (spec ${car.engine.topSpeedKph})  0-100 ${t100?.toFixed(2)}s  gear ${v.gear}`);
}

/* ------------------------- 4. steering + drift behaviour ---------------------- */
console.log('4. Steering and drift behaviour');
{
  const car = CARS[0];
  const v = new Vehicle(car);
  v.reset(0, 0, 0);
  const dt = 1 / 60;
  // spin up to speed
  for (let i = 0; i < 60 * 8; i++) v.update(dt, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, { grip: 1, drag: 0, offRoad: false });
  const speedBefore = v.speedKph;
  const yawBefore = v.yaw;
  for (let i = 0; i < 60 * 2; i++) v.update(dt, { throttle: 0.6, brake: 0, steer: 1, handbrake: 0 }, { grip: 1, drag: 0, offRoad: false });
  ok(Math.abs(v.yaw - yawBefore) > 0.5, 'car did not turn under full lock');
  ok(Number.isFinite(v.yaw) && Number.isFinite(v.speed), 'NaN after cornering');
  console.log(`   turn test: yaw delta ${(v.yaw - yawBefore).toFixed(2)} rad, speed ${speedBefore.toFixed(0)} -> ${v.speedKph.toFixed(0)} km/h`);

  const v2 = new Vehicle(car);
  v2.reset(0, 0, 0);
  for (let i = 0; i < 60 * 6; i++) v2.update(dt, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, { grip: 1, drag: 0, offRoad: false });
  let drifted = false;
  for (let i = 0; i < 60 * 2; i++) {
    v2.update(dt, { throttle: 0.9, brake: 0, steer: 0.8, handbrake: 1 }, { grip: 1, drag: 0, offRoad: false });
    if (v2.isDrifting()) drifted = true;
  }
  ok(drifted, 'handbrake + steer did not produce a drift state');
  console.log(`   drift test: slip ${v2.slip.toFixed(2)} rad, drifting=${v2.isDrifting()}`);
}

/* ------------------------- 5. off-road must slow the car --------------------- */
console.log('5. Off-road penalty');
{
  const car = CARS[1];
  const onRoad = new Vehicle(car);
  const offRoad = new Vehicle(car);
  onRoad.reset(0, 0, 0);
  offRoad.reset(0, 0, 0);
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 10; i++) {
    onRoad.update(dt, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, { grip: 1, drag: 0, offRoad: false });
    offRoad.update(dt, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, { grip: 0.58, drag: 1.1, offRoad: true });
  }
  ok(offRoad.speedKph < onRoad.speedKph * 0.95, 'off-road did not reduce speed');
  console.log(`   on-road ${onRoad.speedKph.toFixed(0)} vs off-road ${offRoad.speedKph.toFixed(0)} km/h`);
}

/* ---------------------------- 6. drive a full track --------------------------- */
console.log('6. Autopilot lap (track projection + steering loop)');
for (const def of TRACKS) {
  const t = new Track(def);
  const car = CARS[4];
  const v = new Vehicle(car);
  const pose = t.getStartPose(0);
  v.reset(pose.x, pose.z, pose.yaw);
  const dt = 1 / 60;
  let hint = -1;
  let maxDev = 0;
  let steps = 0;
  const maxSteps = 60 * 120;
  let finished = false;
  while (steps < maxSteps) {
    steps++;
    const p = t.project(v.pos.x, v.pos.z, hint);
    hint = p.index;
    maxDev = Math.max(maxDev, Math.abs(p.lateral));
    if (p.distance >= t.length - 10) {
      finished = true;
      break;
    }
    // simple pure-pursuit steering toward a point further down the track
    const ahead = t.sampleAtDistance(Math.min(t.length - 1, p.distance + 26));
    const dx = ahead.x - v.pos.x;
    const dz = ahead.z - v.pos.z;
    const desired = Math.atan2(dx, dz);
    let err = desired - v.yaw;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, err * 2.4));
    const targetSpeed = 26; // m/s ~ 94 km/h
    const throttle = v.speed < targetSpeed ? 1 : 0;
    const brake = v.speed > targetSpeed + 6 ? 0.6 : 0;
    v.update(dt, { throttle, brake, steer, handbrake: 0 }, { grip: 1, drag: 0, offRoad: false });
    if (!Number.isFinite(v.pos.x)) { ok(false, `${def.id}: NaN during lap`); break; }
  }
  ok(finished, `${def.id}: autopilot could not finish the track in 120 s`);
  ok(maxDev < def.width, `${def.id}: autopilot drifted ${maxDev.toFixed(1)}m off centre (width ${def.width})`);
  console.log(`   ${def.id.padEnd(8)} finished=${finished} in ${(steps / 60).toFixed(1)}s, max deviation ${maxDev.toFixed(2)}m`);
  t.dispose();
}


/* --------------------- 7. showroom framing (all 12 cars) --------------------- */
console.log('7. Showroom camera framing');
{
  const THREE = await import('three');
  const { frameCar } = await import('../src/scenes/Garage.js');
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 120);
  for (const car of CARS) {
    frameCar(cam, car);
    const built = buildCar(car, car.paints[0]);
    const box = new THREE.Box3().setFromObject(built.group);
    // project all 8 corners: the whole car must sit inside the frustum
    let maxNdc = 0;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y, box.max.y * 0.5]) {
        for (const z of [box.min.z, box.max.z]) {
          const p = new THREE.Vector3(x, y, z).project(cam);
          maxNdc = Math.max(maxNdc, Math.abs(p.x), Math.abs(p.y));
        }
      }
    }
    ok(maxNdc < 1, `${car.id}: car is cropped in the garage (ndc ${maxNdc.toFixed(2)})`);
    ok(maxNdc > 0.35, `${car.id}: car is too small in the garage (ndc ${maxNdc.toFixed(2)})`);
  }
  console.log('   all 12 cars fully framed, none cropped');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
