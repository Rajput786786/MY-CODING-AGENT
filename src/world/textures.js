/**
 * Procedural textures. Everything is drawn into a <canvas> at runtime, so the
 * build ships with zero binary texture assets and the whole game still works
 * offline on a cold cache.
 */

import * as THREE from 'three';

function canvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function finish(c, { repeat = [1, 1], aniso = 4, colorSpace = THREE.SRGBColorSpace } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
}

/** Fine aggregate noise on dark bitumen. Tileable because it is pure noise. */
export function makeAsphaltTexture(repeat = [3, 40]) {
  const c = canvas(256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2b2d31';
  ctx.fillRect(0, 0, 256, 256);

  const img = ctx.getImageData(0, 0, 256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 46;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 1.05));
  }
  ctx.putImageData(img, 0, 0);

  // a few lighter stones
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(140,144,150,${0.03 + Math.random() * 0.06})`;
    const r = 0.5 + Math.random() * 1.6;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const t = finish(c, { repeat });
  return t;
}

export function makeGravelTexture(repeat = [6, 60]) {
  const c = canvas(128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6d6252';
  ctx.fillRect(0, 0, 128, 128);
  const img = ctx.getImageData(0, 0, 128, 128);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 60;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n * 0.9;
  }
  ctx.putImageData(img, 0, 0);
  return finish(c, { repeat });
}

export function makeGroundTexture(base, repeat = [40, 40]) {
  const c = canvas(256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  const img = ctx.getImageData(0, 0, 256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 34;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  return finish(c, { repeat });
}

/** Soft vertical gradient used as the sky dome map. */
export function makeSkyTexture(top, mid, bottom) {
  const c = canvas(64);
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}

/**
 * Studio environment for paint reflections: a dark room with a handful of
 * emissive soft-boxes. Cheap to generate, and the single biggest visual win for
 * car paint because clearcoat needs something to reflect.
 */
export function makeStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();

  const room = new THREE.Mesh(
    new THREE.BoxGeometry(30, 16, 30),
    new THREE.MeshBasicMaterial({ color: 0x0a0b0f, side: THREE.BackSide })
  );
  envScene.add(room);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: 0x15171d })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -8;
  envScene.add(floor);

  const box = (w, h, color, intensity, pos, rot) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    envScene.add(m);
  };

  // key softbox above, plus strips around — reads as a photo studio
  box(16, 6, 0xffffff, 2.6, [0, 7.4, 0], [Math.PI / 2, 0, 0]);
  box(12, 3, 0xdfe9ff, 1.7, [0, 3, -14], [0, 0, 0]);
  box(12, 3, 0xffe6d5, 1.25, [0, 2, 14], [0, Math.PI, 0]);
  box(5, 8, 0xa8d8ff, 1.1, [-14, 1.5, 2], [0, Math.PI / 2, 0]);
  box(5, 8, 0xffd0d0, 0.9, [14, 1.5, 2], [0, -Math.PI / 2, 0]);
  box(18, 1.4, 0xff3b4a, 0.7, [0, -2.4, -13], [0, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader?.();
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();

  room.geometry.dispose();
  floor.geometry.dispose();

  return rt.texture;
}
