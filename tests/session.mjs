/**
 * Session-level integration test: builds a real Race object per track/mode and
 * drives it with an autopilot for a full run. Catches construction crashes, NaN
 * propagation, countdown bugs and finish-detection bugs without needing WebGL.
 *
 *   node tests/session.mjs
 */

function makeCtx(canvas) {
  const w = canvas.width, h = canvas.height;
  const noop = () => {};
  return {
    fillStyle: '#000', strokeStyle: '#000', font: '', textAlign: '', textBaseline: '', lineWidth: 1,
    fillRect: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, fill: noop, stroke: noop, save: noop, restore: noop,
    translate: noop, rotate: noop, scale: noop, fillText: noop, strokeText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    getImageData: (x, y, ww, hh) => ({ data: new Uint8ClampedArray(Math.max(4, ww * hh * 4)), width: ww, height: hh }),
    putImageData: noop, drawImage: noop,
  };
}
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') return { style: {}, appendChild() {}, remove() {} };
    const canvas = { width: 1, height: 1, style: {} };
    canvas.getContext = () => makeCtx(canvas);
    return canvas;
  },
};
globalThis.window = { devicePixelRatio: 2, innerWidth: 1280, innerHeight: 720 };
globalThis.performance = globalThis.performance || { now: () => Date.now() };

const { CARS } = await import('../src/data/cars.js');
const { TRACKS } = await import('../src/data/tracks.js');
const { Race } = await import('../src/scenes/Race.js');

const fakeRenderer = { render() {}, setSize() {}, getPixelRatio: () => 1, capabilities: {}, properties: {} };

let failures = 0;
const ok = (c, m) => { if (!c) { failures++; console.error('  FAIL:', m); } };

const car = CARS[0];
const dt = 1 / 60;

for (const trackDef of TRACKS) {
  for (const mode of trackDef.modes) {
    const race = new Race(fakeRenderer, { car, paint: car.paints[0], trackDef, mode, cameraIndex: 1 });

    // countdown must produce 3,2,1 and exactly one GO
    const events = [];
    let guard = 0;
    while (!race.running && guard++ < 600) {
      const ev = race.stepCountdown(dt);
      if (ev) events.push(ev.text);
    }
    ok(race.running, `${trackDef.id}/${mode}: never started`);
    ok(events.filter((e) => e === 'GO').length === 1, `${trackDef.id}/${mode}: GO count ${events.filter((e) => e === 'GO').length}`);
    ok(events.includes('3') && events.includes('1'), `${trackDef.id}/${mode}: countdown numbers ${events.join(',')}`);

    // autopilot
    let steps = 0;
    const maxSteps = 60 * 150;
    let hint = -1;
    while (!race.finished && steps < maxSteps) {
      steps++;
      const p = race.track.project(race.vehicle.pos.x, race.vehicle.pos.z, hint);
      hint = p.index;
      const ahead = race.track.sampleAtDistance(Math.min(race.track.length - 1, p.distance + 28));
      let err = Math.atan2(ahead.x - race.vehicle.pos.x, ahead.z - race.vehicle.pos.z) - race.vehicle.yaw;
      while (err > Math.PI) err -= Math.PI * 2;
      while (err < -Math.PI) err += Math.PI * 2;
      // in drift mode, deliberately provoke slides so the scoring path is exercised
      const driftPhase = mode === 'drift' && steps % 240 < 80;
      const steer = driftPhase
        ? Math.sin(steps * 0.09) * 0.9
        : Math.max(-1, Math.min(1, err * 2.2));
      const input = {
        throttle: race.vehicle.speed < 30 ? 1 : 0.15,
        brake: race.vehicle.speed > 38 ? 0.5 : 0,
        steer,
        handbrake: driftPhase ? 1 : 0,
      };
      race.update(dt, input);
      const hud = race.hudState();
      ok(Number.isFinite(hud.speedKph) && Number.isFinite(hud.timeMs), `${trackDef.id}/${mode}: HUD not finite`);
      if (!Number.isFinite(race.vehicle.pos.x)) { ok(false, `${trackDef.id}/${mode}: NaN position`); break; }
      // HUD must be called with a mounted hud in the real app; here we just check shape
      if (steps % 600 === 0) race.hudState();
    }

    if (mode === 'free') {
      // free drive is endless by design: it wraps to the start instead of ending
      ok(!race.finished, `${trackDef.id}/free: should not finish`);
      ok(Number.isFinite(race.vehicle.pos.x), `${trackDef.id}/free: NaN after wrapping`);
    } else {
      ok(race.finished, `${trackDef.id}/${mode}: never finished in ${(maxSteps / 60).toFixed(0)}s`);
    }

    const data = race.resultsData(trackDef, car);
    ok(typeof data.verdict === 'string' && data.verdict.length > 0, `${trackDef.id}/${mode}: bad verdict`);
    ok(Array.isArray(data.rows) && data.rows.length >= 2, `${trackDef.id}/${mode}: too few result rows`);
    for (const r of data.rows) ok(typeof r.value === 'string' && r.value.length > 0, `${trackDef.id}/${mode}: empty value for ${r.label}`);

    const metric = race.bestMetric();
    ok(Number.isFinite(metric.value) && metric.value >= 0, `${trackDef.id}/${mode}: bad best metric ${metric.value}`);
    if (mode === 'drift') {
      ok(race.driftScore > 0, `${trackDef.id}/drift: handbrake slides scored nothing`);
      ok(race.driftScore < 5e7, `${trackDef.id}/drift: score runaway ${race.driftScore}`);
    }

    console.log(
      `   ${trackDef.id.padEnd(8)} ${mode.padEnd(10)} ${(steps / 60).toFixed(1).padStart(5)}s  ` +
        `top ${race.topSpeed.toFixed(0).padStart(3)} km/h  ` +
        `drift ${Math.round(race.driftScore).toString().padStart(5)}  ` +
        `verdict "${data.verdict}"`
    );

    race.dispose();
  }
}

/* camera cycling must stay in range */
{
  const race = new Race(fakeRenderer, { car, paint: car.paints[0], trackDef: TRACKS[1], mode: 'free', cameraIndex: 0 });
  const seen = new Set();
  for (let i = 0; i < 9; i++) {
    race.cycleCamera();
    ok(race.cameraIndex >= 0 && race.cameraIndex < 4, `camera index out of range: ${race.cameraIndex}`);
    seen.add(race.cameraIndex);
  }
  ok(seen.size === 4, 'camera cycle did not visit all four views');
  for (let i = 0; i < 200; i++) race.update(dt, { throttle: 1, brake: 0, steer: 0.2, handbrake: 0 });
  ok(Number.isFinite(race.camera.position.x), 'camera position NaN');
  race.dispose();
  console.log('   camera rig: all four views cycle cleanly');
}

console.log(failures === 0 ? '\nALL SESSION CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
