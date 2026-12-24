/**
 * Builds a drivable circuit from a centreline definition.
 *
 * The road surface, edge lines, centre dashes, shoulders and barriers are all
 * generated from the same spline, so markings can never drift out of alignment
 * and there are no seams to fall through. Decor is instanced for mobile.
 */

import * as THREE from 'three';
import { makeAsphaltTexture, makeGravelTexture, makeGroundTexture, makeSkyTexture } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);

function labelTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0a0b0e';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#e11d2a';
  ctx.fillRect(0, 0, 1024, 10);
  ctx.fillRect(0, 246, 1024, 10);
  ctx.fillStyle = '#f4f6f9';
  ctx.font = '900 120px -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, sub ? 110 : 128);
  if (sub) {
    ctx.fillStyle = '#8d95a3';
    ctx.font = '700 46px -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText(sub, 512, 200);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Track {
  constructor(def) {
    this.def = def;
    this.group = new THREE.Group();
    this.group.name = `track_${def.id}`;
    this.halfWidth = def.width / 2;
    this._disposables = [];

    const pts = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);

    // --- sample the curve evenly-ish by arc length
    const approxLen = this.curve.getLength();
    const count = Math.max(120, Math.min(900, Math.round(approxLen / 4)));
    this.samples = [];
    let running = 0;
    let prev = null;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = this.curve.getPointAt(t);
      const tan = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(UP, tan).normalize().negate();
      if (prev) running += p.distanceTo(prev);
      this.samples.push({ x: p.x, z: p.z, tx: tan.x, tz: tan.z, rx: right.x, rz: right.z, dist: running, t });
      prev = p;
    }
    this.length = running;
    this.startSample = this.samples[1] || this.samples[0];

    this._buildSurface();
    this._buildMarkings();
    this._buildBarriers();
    if (def.decor === 'airport') this._buildAirport();
    else this._buildNature();
    this.addGantry(24, 'LR MOTORSPORT', 'START / FINISH');
  }

  /* --------------------------------- surface -------------------------------- */

  _ribbon(fromLat, toLat, y, uvScale, samples = this.samples) {
    const n = samples.length;
    const pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const idx = [];

    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const ax = s.x + s.rx * fromLat;
      const az = s.z + s.rz * fromLat;
      const bx = s.x + s.rx * toLat;
      const bz = s.z + s.rz * toLat;

      pos[i * 6 + 0] = ax;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = az;
      pos[i * 6 + 3] = bx;
      pos[i * 6 + 4] = y;
      pos[i * 6 + 5] = bz;

      const v = s.dist / uvScale;
      uv[i * 4 + 0] = 0;
      uv[i * 4 + 1] = v;
      uv[i * 4 + 2] = 1;
      uv[i * 4 + 3] = v;

      if (i < n - 1) {
        const a = i * 2;
        idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this._disposables.push(g);
    return g;
  }

  _buildSurface() {
    const w = this.def.width;
    const shoulder = this.def.shoulder || 2;

    // shoulders first (slightly lower) so the road edge reads clearly
    const gravel = makeGravelTexture([3, 80]);
    const shoulderMat = new THREE.MeshStandardMaterial({ map: gravel, roughness: 0.95, metalness: 0 });
    this._disposables.push(shoulderMat, gravel);

    const gL = this._ribbon(-this.halfWidth - shoulder, -this.halfWidth, -0.022, 6);
    const gR = this._ribbon(this.halfWidth, this.halfWidth + shoulder, -0.022, 6);
    const shL = new THREE.Mesh(gL, shoulderMat);
    const shR = new THREE.Mesh(gR, shoulderMat);
    shL.receiveShadow = shR.receiveShadow = true;
    this.group.add(shL, shR);

    const asphalt = makeAsphaltTexture([2, 26]);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphalt,
      color: this.def.surface === 'runway' ? 0xb9bcc2 : 0xffffff,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    this._disposables.push(roadMat, asphalt);

    const road = new THREE.Mesh(this._ribbon(-this.halfWidth, this.halfWidth, 0, 8), roadMat);
    road.receiveShadow = true;
    this.group.add(road);
    this.road = road;
  }

  _buildMarkings() {
    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xf2f4f8,
      roughness: 0.65,
      metalness: 0,
      emissive: 0x1a1c20,
      emissiveIntensity: 0.35,
    });
    this._disposables.push(lineMat);

    const inset = this.halfWidth - 0.55;
    for (const side of [-1, 1]) {
      const g = this._ribbon(side * inset - 0.09, side * inset + 0.09, 0.012, 12);
      const m = new THREE.Mesh(g, lineMat);
      m.receiveShadow = true;
      this.group.add(m);
    }

    // centre dashes as instanced quads
    const dashLen = 3;
    const gap = 6;
    const step = dashLen + gap;
    const count = Math.floor(this.length / step);
    const dashGeo = new THREE.PlaneGeometry(0.16, dashLen);
    dashGeo.rotateX(-Math.PI / 2);
    this._disposables.push(dashGeo);

    const inst = new THREE.InstancedMesh(dashGeo, lineMat, count);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < count; i++) {
      const d = i * step + dashLen / 2;
      const s = this.sampleAtDistance(d);
      if (!s) {
        m4.makeScale(0, 0, 0);
        inst.setMatrixAt(i, m4);
        continue;
      }
      e.set(0, Math.atan2(s.tx, s.tz), 0);
      q.setFromEuler(e);
      v.set(s.x, 0.012, s.z);
      m4.compose(v, q, sc);
      inst.setMatrixAt(i, m4);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    this.group.add(inst);
  }

  _buildBarriers() {
    // Guard posts, instanced, only where the road is narrow enough to need them.
    if (this.def.width > 30) return;
    const postGeo = new THREE.BoxGeometry(0.12, 0.75, 0.12);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xd8dde5, roughness: 0.55, metalness: 0.3 });
    this._disposables.push(postGeo, postMat);

    const spacing = 14;
    const perSide = Math.floor(this.length / spacing);
    const total = perSide * 2;
    const inst = new THREE.InstancedMesh(postGeo, postMat, total);
    const m4 = new THREE.Matrix4();
    const off = this.halfWidth + (this.def.shoulder || 2) + 0.6;
    let k = 0;
    for (let i = 0; i < perSide; i++) {
      const d = i * spacing;
      const s = this.sampleAtDistance(d);
      if (!s) continue;
      for (const side of [-1, 1]) {
        m4.makeTranslation(s.x + s.rx * side * off, 0.37, s.z + s.rz * side * off);
        inst.setMatrixAt(k++, m4);
      }
    }
    inst.count = k;
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = false;
    inst.frustumCulled = false;
    this.group.add(inst);
  }

  /* ---------------------------------- decor --------------------------------- */

  _ground(color, size = 2600, repeat = 60) {
    const tex = makeGroundTexture(color, [repeat, repeat]);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.98, metalness: 0 });
    const g = new THREE.PlaneGeometry(size, size);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.set(0, -0.06, this.length / 2);
    m.receiveShadow = true;
    this._disposables.push(tex, mat, g);
    this.group.add(m);
    return m;
  }

  _buildNature() {
    this._ground('#4a5238');

    // distant mountain range — simple faceted cones read well under fog
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0x5b6472, roughness: 1, flatShading: true });
    this._disposables.push(mtnMat);
    const mtnGeo = new THREE.ConeGeometry(1, 1, 5, 1);
    this._disposables.push(mtnGeo);
    const mtns = new THREE.InstancedMesh(mtnGeo, mtnMat, 26);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const r = 900 + (i % 5) * 130;
      const h = 190 + ((i * 37) % 210);
      v.set(Math.cos(a) * r, h / 2 - 20, this.length / 2 + Math.sin(a) * r);
      sc.set(h * 0.85, h, h * 0.85);
      q.setFromAxisAngle(UP, a);
      m4.compose(v, q, sc);
      mtns.setMatrixAt(i, m4);
    }
    mtns.instanceMatrix.needsUpdate = true;
    mtns.frustumCulled = false;
    this.group.add(mtns);

    // trees: trunk + canopy, instanced
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 2.4, 5);
    trunkGeo.translate(0, 1.2, 0);
    const canopyGeo = new THREE.ConeGeometry(1.55, 5.2, 6);
    canopyGeo.translate(0, 4.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.95 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2f4a30, roughness: 0.92, flatShading: true });
    this._disposables.push(trunkGeo, canopyGeo, trunkMat, canopyMat);

    const COUNT = 340;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, COUNT);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, COUNT);
    let placed = 0;
    let guard = 0;
    while (placed < COUNT && guard < COUNT * 14) {
      guard++;
      const d = Math.random() * this.length;
      const s = this.sampleAtDistance(d);
      if (!s) continue;
      const side = Math.random() < 0.5 ? -1 : 1;
      const off = this.halfWidth + (this.def.shoulder || 2) + 7 + Math.random() * 90;
      const x = s.x + s.rx * side * off;
      const z = s.z + s.rz * side * off;
      const scale = 0.7 + Math.random() * 1.1;
      sc.set(scale, scale * (0.85 + Math.random() * 0.5), scale);
      q.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
      v.set(x, 0, z);
      m4.compose(v, q, sc);
      trunks.setMatrixAt(placed, m4);
      canopies.setMatrixAt(placed, m4);
      placed++;
    }
    trunks.count = canopies.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    trunks.frustumCulled = canopies.frustumCulled = false;
    trunks.castShadow = false;
    canopies.castShadow = false;
    this.group.add(trunks, canopies);

    // roadside rocks
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b6a63, roughness: 1, flatShading: true });
    this._disposables.push(rockGeo, rockMat);
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 120);
    let rp = 0;
    let rg = 0;
    while (rp < 120 && rg < 1600) {
      rg++;
      const d = Math.random() * this.length;
      const s = this.sampleAtDistance(d);
      if (!s) continue;
      const side = Math.random() < 0.5 ? -1 : 1;
      const off = this.halfWidth + (this.def.shoulder || 2) + 1.5 + Math.random() * 18;
      v.set(s.x + s.rx * side * off, 0.1, s.z + s.rz * side * off);
      const k = 0.25 + Math.random() * 0.85;
      sc.set(k, k * 0.65, k);
      q.setFromAxisAngle(UP, Math.random() * Math.PI);
      m4.compose(v, q, sc);
      rocks.setMatrixAt(rp++, m4);
    }
    rocks.count = rp;
    rocks.instanceMatrix.needsUpdate = true;
    rocks.frustumCulled = false;
    this.group.add(rocks);
  }

  _buildAirport() {
    this._ground('#6c6a60');

    const hangarMat = new THREE.MeshStandardMaterial({ color: 0x9ba1aa, roughness: 0.7, metalness: 0.25 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x6d737c, roughness: 0.6, metalness: 0.45 });
    this._disposables.push(hangarMat, roofMat);

    // hangars along one side
    for (let i = 0; i < 5; i++) {
      const z = 220 + i * 78;
      const w = 46;
      const h = 15;
      const d = 42;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hangarMat);
      body.position.set(-this.halfWidth - 70, h / 2, z);
      body.castShadow = true;
      body.receiveShadow = true;
      this.group.add(body);

      const roofGeo = new THREE.CylinderGeometry(w / 2, w / 2, d, 18, 1, false, 0, Math.PI);
      roofGeo.rotateX(Math.PI / 2);
      roofGeo.rotateZ(Math.PI / 2);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.scale.set(1, 0.42, 1);
      roof.position.set(-this.halfWidth - 70, h, z);
      roof.castShadow = true;
      this.group.add(roof);
    }

    // control tower
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xcfd4db, roughness: 0.6, metalness: 0.2 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x2a3b4d, roughness: 0.15, metalness: 0.9 });
    this._disposables.push(towerMat, glassMat);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 34, 12), towerMat);
    shaft.position.set(this.halfWidth + 62, 17, 320);
    shaft.castShadow = true;
    this.group.add(shaft);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 5.2, 7, 12), glassMat);
    cab.position.set(this.halfWidth + 62, 37, 320);
    cab.castShadow = true;
    this.group.add(cab);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.9, 6.9, 0.6, 12), towerMat);
    cap.position.set(this.halfWidth + 62, 41, 320);
    this.group.add(cap);

    // runway threshold bars at both ends
    const barMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.6 });
    this._disposables.push(barMat);
    for (const end of [0.012, 0.988]) {
      const s = this.sampleAtDistance(this.length * end);
      if (!s) continue;
      for (let i = -4; i <= 4; i++) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 26), barMat);
        bar.rotation.x = -Math.PI / 2;
        bar.rotation.z = -Math.atan2(s.tx, s.tz);
        bar.position.set(s.x + s.rx * i * 4.4, 0.014, s.z + s.rz * i * 4.4);
        this.group.add(bar);
      }
    }

    // light poles
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.5, metalness: 0.7 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff0cc, emissiveIntensity: 1.6 });
    this._disposables.push(poleMat, lampMat);
    for (let i = 0; i < 14; i++) {
      const z = 60 + i * 150;
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 18, 6), poleMat);
        pole.position.set(side * (this.halfWidth + 12), 9, z);
        this.group.add(pole);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 1.2), lampMat);
        lamp.position.set(side * (this.halfWidth + 11), 18, z);
        this.group.add(lamp);
      }
    }
  }

  /** Add a start/finish gantry at an arbitrary distance along the track. */
  addGantry(distance = 24, text = 'LR MOTORSPORT', sub = 'START / FINISH') {
    const s = this.sampleAtDistance(distance);
    if (!s) return;
    const yaw = Math.atan2(s.tx, s.tz);
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = yaw;

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.5, metalness: 0.6 });
    const beamMat = new THREE.MeshStandardMaterial({ color: 0xe11d2a, roughness: 0.45, metalness: 0.3 });
    this._disposables.push(pillarMat, beamMat);

    const span = Math.max(this.def.width * 0.62, 9);
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7.6, 0.6), pillarMat);
      p.position.set(side * span, 3.8, 0);
      p.castShadow = true;
      g.add(p);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 0.6, 0.7, 0.7), beamMat);
    beam.position.set(0, 7.6, 0);
    g.add(beam);

    const tex = labelTexture(text, sub);
    this._disposables.push(tex);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(span * 1.7, span * 0.42),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide })
    );
    banner.position.set(0, 6.3, 0);
    g.add(banner);

    this.group.add(g);
    this.gantry = g;
  }

  /* ---------------------------------- queries -------------------------------- */

  sampleAtDistance(d) {
    const s = this.samples;
    if (d <= 0) return s[0];
    if (d >= this.length) return s[s.length - 1];
    // samples are near-uniform in arc length, so a direct index estimate is fast
    let lo = 0;
    let hi = s.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid].dist < d) lo = mid;
      else hi = mid;
    }
    const a = s[lo];
    const b = s[hi];
    const span = Math.max(0.0001, b.dist - a.dist);
    const f = (d - a.dist) / span;
    return {
      x: a.x + (b.x - a.x) * f,
      z: a.z + (b.z - a.z) * f,
      tx: a.tx + (b.tx - a.tx) * f,
      tz: a.tz + (b.tz - a.tz) * f,
      rx: a.rx + (b.rx - a.rx) * f,
      rz: a.rz + (b.rz - a.rz) * f,
      dist: d,
    };
  }

  /**
   * Project a world position onto the track.
   * @returns {{lateral:number, distance:number, index:number, onRoad:boolean, tangent:{x,z}}}
   */
  project(x, z, hint = -1) {
    const s = this.samples;
    let best = -1;
    let bestD = Infinity;

    let from = 0;
    let to = s.length - 1;
    if (hint >= 0) {
      from = Math.max(0, hint - 45);
      to = Math.min(s.length - 1, hint + 45);
    }
    for (let i = from; i <= to; i++) {
      const dx = x - s[i].x;
      const dz = z - s[i].z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // widen the search if we clearly lost the track (e.g. after a big reset)
    if (bestD > 2500 && hint >= 0) return this.project(x, z, -1);

    const sp = s[best];
    const dx = x - sp.x;
    const dz = z - sp.z;
    let lateral = dx * sp.rx + dz * sp.rz;

    // refine with neighbouring segment for smooth distance
    let distance = sp.dist;
    if (best < s.length - 1) {
      const nx = s[best + 1].x - sp.x;
      const nz = s[best + 1].z - sp.z;
      const segLen = Math.hypot(nx, nz) || 1;
      const t = Math.max(0, Math.min(1, (dx * nx + dz * nz) / (segLen * segLen)));
      lateral = dx * sp.rx + dz * sp.rz;
      distance = sp.dist + segLen * t;
    }

    return {
      lateral,
      distance,
      index: best,
      onRoad: Math.abs(lateral) <= this.halfWidth,
      tangent: { x: sp.tx, z: sp.tz },
    };
  }

  getStartPose(lateralOffset = 0) {
    const s = this.sampleAtDistance(10);
    return {
      x: s.x + s.rx * lateralOffset,
      z: s.z + s.rz * lateralOffset,
      yaw: Math.atan2(s.tx, s.tz),
    };
  }

  dispose() {
    for (const d of this._disposables) {
      if (d && d.dispose) d.dispose();
    }
    this.group.traverse((o) => {
      if (o.isMesh || o.isInstancedMesh || o.isLineSegments) {
        o.geometry?.dispose?.();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose?.());
        else m?.dispose?.();
      }
    });
    this._disposables = [];
  }
}

/** Sky dome + fog tuned per track so distant geometry always fades cleanly. */
export function buildSky(scene, kind) {
  const cfg =
    kind === 'airport'
      ? { top: '#1c4b8a', mid: '#7fa6cf', bottom: '#d9d2c2', fog: 0xc3c9d4, near: 260, far: 1500 }
      : { top: '#16386b', mid: '#6f9ec4', bottom: '#e4c9a3', fog: 0xbdb9ae, near: 200, far: 1250 };

  const tex = makeSkyTexture(cfg.top, cfg.mid, cfg.bottom);
  scene.background = tex;
  scene.fog = new THREE.Fog(new THREE.Color(cfg.fog), cfg.near, cfg.far);

  const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x6b6350, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2dd, 2.5);
  sun.position.set(-90, 120, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 340;
  const d = 70;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.02;
  // the projection matrix must be rebuilt after changing the ortho frustum,
  // otherwise the shadow camera silently keeps its default +-5 bounds
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);
  scene.add(sun.target);

  return { sun, hemi, cfg };
}
