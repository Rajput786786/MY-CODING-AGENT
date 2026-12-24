/**
 * Parametric car builder.
 *
 * One silhouette generator drives all 12 vehicles. The body is built from a real
 * side-profile polygon (with wheel arches cut into the outline), extruded across
 * the car's width, then tapered in both plan and cross-section so it does not
 * read as a slab. A separate greenhouse mesh supplies the glass.
 *
 * Everything is procedural — no external model or texture files — which keeps
 * the download tiny, the licence story clean, and load times instant on mobile.
 */

import * as THREE from 'three';
import { resolvedShape } from '../data/cars.js';

const GRUV = 28; // wheel smoothing segments

/* ---------------------------------- materials --------------------------------- */

function paintMaterial(hex) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    metalness: 0.55,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.4,
  });
}

function glassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x0b1017,
    metalness: 0.0,
    roughness: 0.06,
    transparent: true,
    opacity: 0.78,
    envMapIntensity: 2.2,
    depthWrite: false,
  });
}

function carbonMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x14171c, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.1 });
}

function rubberMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x0a0b0d, metalness: 0.0, roughness: 0.94 });
}

function metalMaterial(hex = 0xcdd3da) {
  return new THREE.MeshStandardMaterial({ color: hex, metalness: 1.0, roughness: 0.16, envMapIntensity: 1.8 });
}

function emissiveMaterial(hex, intensity = 2.4) {
  return new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: new THREE.Color(hex),
    emissiveIntensity: intensity,
    metalness: 0.2,
    roughness: 0.35,
    toneMapped: true,
  });
}

function interiorMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x0d0f13, metalness: 0.2, roughness: 0.75 });
}

/* ---------------------------------- geometry ---------------------------------- */

/**
 * Build the side profile of the body as a closed 2D polygon in (z, y).
 * Wheel arches are cut into the lower edge so wheels sit *in* the body.
 */
function sideProfilePoints(car, s) {
  const { length: L, wheelRadius: wr, wheelbase: wb } = car.dims;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clr = clamp(s.clearance, 0.06, 0.24);
  const H = car.dims.height;
  const y = (f) => clr + f * (H - clr);
  const z = (f) => f * L;
  const zRear = -L / 2;
  const zFront = L / 2;

  const pts = [];
  // ---- top edge: rear face up, then along the shoulder to the nose
  pts.push([zRear, clr]);
  pts.push([zRear, y(s.tailH)]);
  pts.push([zRear + 0.06 * L, y(s.deckH)]);
  pts.push([z(s.cabinRear), y(s.beltH)]);
  pts.push([z(s.cabinFront), y(s.beltH)]);
  pts.push([z(0.235), y(s.hoodH)]);
  pts.push([z(0.445), y(s.noseH)]);
  pts.push([zFront, y(s.noseH * 0.74)]);
  pts.push([zFront, clr]);

  // ---- bottom edge: front -> rear, with a semicircular arch over each wheel
  const Ra = wr * (s.archRadius || 1.16);
  const dy = Math.max(0.001, wr - clr);
  const dz = Math.sqrt(Math.max(0.0001, Ra * Ra - dy * dy));
  const x0 = Math.asin(clamp(dy / Ra, -1, 1)); // angle where arch meets ground line

  const arch = (zw) => {
    const a0 = -x0;
    const a1 = Math.PI + x0;
    const N = 16;
    const out = [];
    for (let i = 0; i <= N; i++) {
      const a = a0 + ((a1 - a0) * i) / N;
      out.push([zw + Ra * Math.cos(a), wr + Ra * Math.sin(a)]);
    }
    return out;
  };

  const zWF = wb / 2;
  const zWR = -wb / 2;

  pts.push([zWF + dz, clr]);
  for (const p of arch(zWF)) pts.push(p);
  pts.push([zWR + dz, clr]);
  for (const p of arch(zWR)) pts.push(p);

  return { pts, clr, y, z, zRear, zFront };
}

function extrudeProfile(pts, width, bevel) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 3,
    curveSegments: 10,
    steps: 1,
  });

  // shape (x=z, y=y) extruded along +Z  ->  we want shape-x => car z, shape-z => car x
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
  return geo;
}

/** Narrow the body towards the roof (tumblehome) and towards nose/tail (planform). */
function taperGeometry(geo, { length: L, tumblehome = 0.16, noseTaper = 0.2, tailTaper = 0.14, flatTop = false }) {
  const pos = geo.attributes.position;
  geo.computeBoundingBox();
  const yMin = geo.boundingBox.min.y;
  const yMax = geo.boundingBox.max.y;
  const span = Math.max(0.001, yMax - yMin);

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y - yMin) / span;
    const u = (z + L / 2) / L;

    const nose = Math.max(0, (u - 0.55) / 0.45);
    const tail = Math.max(0, (0.45 - u) / 0.45);
    const plan = 1 - noseTaper * Math.pow(nose, 1.9) - tailTaper * Math.pow(tail, 1.9);
    const side = flatTop ? 1 : 1 - tumblehome * Math.pow(t, 1.7);

    pos.setX(i, pos.getX(i) * plan * side);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/* ----------------------------------- wheels ----------------------------------- */

function buildWheel(radius, width, rimHex, accentHex) {
  const g = new THREE.Group();

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, GRUV, 1, false);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, rubberMaterial());
  tire.castShadow = true;
  tire.receiveShadow = true;
  g.add(tire);

  const rimR = radius * 0.66;
  const rimGeo = new THREE.CylinderGeometry(rimR, rimR, width * 1.015, 22, 1, false);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, metalMaterial(rimHex));
  rim.castShadow = false;
  g.add(rim);

  // spokes
  const spokeMat = metalMaterial(rimHex);
  const spokeCount = 7;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width * 1.02, rimR * 1.72, radius * 0.075), spokeMat);
    spoke.rotation.x = a;
    g.add(spoke);
  }

  // brake disc + caliper
  const discGeo = new THREE.CylinderGeometry(rimR * 0.82, rimR * 0.82, width * 0.12, 20);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, metalMaterial(0x3a3f46));
  g.add(disc);

  const caliper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.2, rimR * 0.62, rimR * 0.42), emissiveMaterial(accentHex, 0.35));
  caliper.position.set(0, rimR * 0.42, -rimR * 0.5);
  g.add(caliper);

  // hub cap
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.2, width * 1.06, 14);
  hubGeo.rotateZ(Math.PI / 2);
  g.add(new THREE.Mesh(hubGeo, metalMaterial(0x9aa0a8)));

  return g;
}

/* ------------------------------------ car ------------------------------------- */

/**
 * @returns {{ group: THREE.Group, wheels: Array, setPaint: (hex:string)=>void, hologram: THREE.Group }}
 */
export function buildCar(car, paintHex) {
  const s = resolvedShape(car);
  const { length: L, width: W, height: H, wheelRadius: wr, wheelWidth: ww, wheelbase: wb } = car.dims;

  const group = new THREE.Group();
  group.name = `car_${car.id}`;

  const paint = paintMaterial(paintHex || car.paints[0]);
  const glass = glassMaterial();
  const carbon = carbonMaterial();
  const accentMat = emissiveMaterial(car.accent || '#ffffff', 1.5);

  // ---------- body ----------
  const { pts, clr, y, z } = sideProfilePoints(car, s);
  const bodyGeo = extrudeProfile(pts, W, 0.055);
  taperGeometry(bodyGeo, {
    length: L,
    tumblehome: s.tumblehome,
    noseTaper: s.noseTaper,
    tailTaper: s.tailTaper,
  });
  const body = new THREE.Mesh(bodyGeo, paint);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // ---------- greenhouse ----------
  const beltY = y(s.beltH);
  const roofY = y(s.roofH);
  const cF = z(s.cabinFront);
  const cR = z(s.cabinRear);
  const cabinSpan = Math.max(0.6, cF - cR);
  const wsTop = cF - s.windshieldRake * cabinSpan;
  const rwTop = cR + s.rearRake * cabinSpan;
  const cabinW = W * 0.9;

  const cabPts = [
    [cF, beltY],
    [wsTop, roofY],
    [rwTop, roofY],
    [cR, beltY],
  ];
  const cabinGeo = extrudeProfile(cabPts, cabinW, 0.035);
  taperGeometry(cabinGeo, {
    length: L,
    tumblehome: 0.26,
    noseTaper: s.noseTaper * 0.85,
    tailTaper: s.tailTaper * 0.85,
  });
  const cabin = new THREE.Mesh(cabinGeo, glass);
  cabin.renderOrder = 2;
  group.add(cabin);

  // roof panel (body coloured) + roof rails
  const roofLen = Math.abs(wsTop - rwTop);
  const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.86, 0.045, roofLen * 0.95), paint);
  roofPanel.position.set(0, roofY - 0.005, (wsTop + rwTop) / 2);
  roofPanel.castShadow = true;
  group.add(roofPanel);

  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, roofLen * 1.02), carbon);
    rail.position.set(sx * cabinW * 0.44, roofY - 0.03, (wsTop + rwTop) / 2);
    group.add(rail);
  }

  // ---------- aero & trim ----------
  const skirtZ = L * 0.3;
  for (const sx of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, skirtZ * 1.5), carbon);
    skirt.position.set(sx * (W * 0.47), clr + 0.075, 0);
    skirt.castShadow = true;
    group.add(skirt);
  }

  // front splitter
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.035, 0.42), carbon);
  splitter.position.set(0, clr + 0.012, L / 2 - 0.18);
  splitter.castShadow = true;
  group.add(splitter);

  // rear diffuser
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 0.14, 0.4), carbon);
  diffuser.position.set(0, clr + 0.08, -L / 2 + 0.16);
  group.add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.4), carbon);
    fin.position.set(i * W * 0.15, clr + 0.1, -L / 2 + 0.16);
    group.add(fin);
  }

  // grille / front intake
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, H * 0.1, 0.05), carbon);
  grille.position.set(0, clr + H * 0.13, L / 2 - 0.03);
  group.add(grille);

  // ---------- lights ----------
  const noseY = y(s.noseH);
  const headY = noseY - H * 0.035;
  const headW = W * 0.19;
  for (const sx of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(headW, H * 0.045, 0.06), emissiveMaterial(0xf6f2e6, 2.6));
    head.position.set(sx * W * 0.3, headY, L / 2 - 0.035);
    head.rotation.y = sx * -0.1;
    group.add(head);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(headW * 0.9, 0.014, 0.05), emissiveMaterial(0xdfe9ff, 3.0));
    drl.position.set(sx * W * 0.3, headY + H * 0.032, L / 2 - 0.03);
    group.add(drl);
  }

  // full-width tail bar
  const tailY = y(s.deckH) - H * 0.055;
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.74, H * 0.035, 0.05), emissiveMaterial(0xff1a24, 2.8));
  tailBar.position.set(0, tailY, -L / 2 + 0.02);
  group.add(tailBar);
  for (const sx of [-1, 1]) {
    const tailSide = new THREE.Mesh(new THREE.BoxGeometry(W * 0.1, H * 0.055, 0.05), emissiveMaterial(0xff1a24, 2.2));
    tailSide.position.set(sx * W * 0.4, tailY + 0.01, -L / 2 + 0.02);
    group.add(tailSide);
  }

  // number plate / LR mark
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.5, metalness: 0.1 }));
  plate.position.set(0, clr + H * 0.1, -L / 2 + 0.01);
  group.add(plate);

  // mirrors
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.025), carbon);
    stalk.position.set(sx * (W * 0.46), beltY + 0.02, cF - 0.02);
    group.add(stalk);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.11), paint);
    mirror.position.set(sx * (W * 0.52), beltY + 0.03, cF - 0.03);
    group.add(mirror);
  }

  // exhausts
  const exCount = car.exhaust || 2;
  for (let i = 0; i < exCount; i++) {
    const exGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12);
    exGeo.rotateX(Math.PI / 2);
    const ex = new THREE.Mesh(exGeo, metalMaterial(0x8d939b));
    const spread = exCount === 1 ? 0 : (i - (exCount - 1) / 2) * (W * 0.13);
    ex.position.set(spread, clr + 0.13, -L / 2 - 0.015);
    group.add(ex);
  }

  // ---------- wing ----------
  const wingZ = -L / 2 + 0.24;
  const deckY = y(s.deckH);
  if (car.wing === 'gt' || car.wing === 'swan') {
    const swan = car.wing === 'swan';
    for (const sx of [-1, 1]) {
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, swan ? 0.1 : 0.08), carbon);
      up.position.set(sx * W * 0.34, deckY + 0.16, wingZ + (swan ? 0.04 : 0));
      up.rotation.x = swan ? -0.32 : -0.12;
      up.castShadow = true;
      group.add(up);
    }
    const plane = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.035, 0.34), carbon);
    plane.position.set(0, deckY + 0.33, wingZ + 0.06);
    plane.rotation.x = 0.14;
    plane.castShadow = true;
    group.add(plane);
  } else if (car.wing === 'lip' || car.wing === 'duck') {
    const lipH = car.wing === 'lip' ? 0.05 : 0.12;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, lipH, 0.16), carbon);
    lip.position.set(0, deckY + lipH * 0.5, -L / 2 + 0.16);
    lip.rotation.x = car.wing === 'duck' ? 0.22 : 0.05;
    lip.castShadow = true;
    group.add(lip);
  }

  // ---------- cockpit (visible from the inside camera) ----------
  const interior = new THREE.Group();
  const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.1, 0.34), interiorMaterial());
  dash.position.set(0, beltY + 0.08, cF - 0.22);
  interior.add(dash);

  const wheelGeo = new THREE.TorusGeometry(0.15, 0.022, 8, 20);
  const sw = new THREE.Mesh(wheelGeo, interiorMaterial());
  sw.position.set(-W * 0.18, beltY + 0.2, cF - 0.42);
  sw.rotation.x = -0.35;
  interior.add(sw);

  for (const sx of [-1, 1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.5), interiorMaterial());
    seat.position.set(sx * W * 0.18, beltY - 0.06, cR + cabinSpan * 0.35);
    interior.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.1), interiorMaterial());
    back.position.set(sx * W * 0.18, beltY + 0.16, cR + cabinSpan * 0.12);
    back.rotation.x = 0.18;
    interior.add(back);
  }
  group.add(interior);

  // ---------- wheels ----------
  const wheels = [];
  const rimHex = 0x1a1d22;
  const positions = [
    { x: -W / 2 + ww * 0.5 + 0.015, z: wb / 2, front: true },
    { x: W / 2 - ww * 0.5 - 0.015, z: wb / 2, front: true },
    { x: -W / 2 + ww * 0.5 + 0.015, z: -wb / 2, front: false },
    { x: W / 2 - ww * 0.5 - 0.015, z: -wb / 2, front: false },
  ];
  for (const p of positions) {
    const steer = new THREE.Group();
    steer.position.set(p.x, wr, p.z);
    const spin = new THREE.Group();
    const wheel = buildWheel(wr, ww, rimHex, car.accent || '#c8102e');
    spin.add(wheel);
    steer.add(spin);
    group.add(steer);
    wheels.push({ steer, spin, front: p.front, radius: wr });
  }

  // ---------- API ----------
  const setPaint = (hex) => {
    paint.color.set(hex);
    // roof panel + mirrors share the same material instance, so they follow for free
  };

  group.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = true;
      if (o.material && o.material.isMeshStandardMaterial && o.material.emissiveIntensity > 1) {
        o.castShadow = false;
      }
    }
  });

  return { group, wheels, setPaint, materials: { paint, glass, carbon } };
}

/* --------------------------------- hologram ---------------------------------- */

/**
 * Hologram variant of the SAME geometry: emissive edges + translucent shell +
 * scan band. Built by cloning the finished car so it can never drift out of
 * sync with the selected vehicle.
 */
export function buildHologram(car, paintHex) {
  const built = buildCar(car, paintHex);
  const src = built.group;
  // The car was never rendered, so its world matrices are still stale. Without
  // this the hologram edges all pile up at the origin.
  src.updateMatrixWorld(true);
  const holo = new THREE.Group();
  holo.name = `holo_${car.id}`;

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x35e0f5,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0x0e6f82,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  src.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material === built.materials.glass) return; // glass adds noise to the wireframe
    const shell = new THREE.Mesh(o.geometry, shellMat);
    shell.applyMatrix4(o.matrixWorld);
    holo.add(shell);

    if (o.geometry.attributes.position.count < 2600) {
      const edges = new THREE.EdgesGeometry(o.geometry, 26);
      const line = new THREE.LineSegments(edges, edgeMat);
      line.applyMatrix4(o.matrixWorld);
      holo.add(line);
    }
  });

  // scan band
  const scan = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshBasicMaterial({
      color: 0x5ef2ff,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scan.rotation.x = -Math.PI / 2;
  scan.position.y = 0.6;
  holo.add(scan);

  return { group: holo, scan, dispose: () => disposeTree(holo) };
}

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
    else if (m) m.dispose();
  });
}

export { paintMaterial, glassMaterial, carbonMaterial, rubberMaterial, metalMaterial, emissiveMaterial };
