/**
 * Premium showroom: dark studio, reflective podium, slow turntable, hologram
 * preview. Only one car is ever in the scene, so materials can be expensive and
 * the framerate stays high.
 */

import * as THREE from 'three';
import { buildCar, buildHologram, disposeTree } from '../cars/CarBuilder.js';
import { makeStudioEnvironment, makeSkyTexture } from '../world/textures.js';

/**
 * Place the showroom camera so the whole vehicle is visible, whatever its size.
 * Extracted from setCar so tests can assert the framing for all 12 cars.
 */
export function frameCar(camera, car, target = new THREE.Vector3(0, 0.62, 0)) {
  const len = car.dims.length;
  const dist = 5.0 + len * 0.42;
  camera.position.set(dist * 0.62, 1.62 + len * 0.06, dist * 0.78);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

export class Garage {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
    this.camera.position.set(4.1, 1.85, 5.4);
    this.lookTarget = new THREE.Vector3(0, 0.62, 0);
    this.camera.lookAt(this.lookTarget);

    this.envMap = makeStudioEnvironment(renderer);
    this.scene.environment = this.envMap;
    this.scene.background = makeSkyTexture('#05060a', '#0a0c12', '#12151c');

    this.turntable = new THREE.Group();
    this.scene.add(this.turntable);

    this._buildRoom();

    this.current = null; // { car, group, holo, wheels }
    this.hologramOn = false;
    this.time = 0;
  }

  _buildRoom() {
    // podium
    const podiumGeo = new THREE.CylinderGeometry(3.5, 3.62, 0.16, 64);
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d12,
      metalness: 0.92,
      roughness: 0.16,
      envMapIntensity: 1.5,
    });
    const podium = new THREE.Mesh(podiumGeo, podiumMat);
    podium.position.y = -0.08;
    podium.receiveShadow = true;
    this.scene.add(podium);

    // glowing rim of the podium
    const ringGeo = new THREE.TorusGeometry(3.52, 0.012, 8, 96);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.65 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    this.scene.add(ring);

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.006, 6, 96), ringMat.clone());
    ring2.material.color.set(0xe11d2a);
    ring2.material.opacity = 0.4;
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.002;
    this.scene.add(ring2);

    // studio floor falloff
    const floorGeo = new THREE.CircleGeometry(26, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x07080c,
      metalness: 0.75,
      roughness: 0.34,
      envMapIntensity: 0.6,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.17;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // lights
    this.key = new THREE.SpotLight(0xffffff, 220, 26, 0.62, 0.4, 1.6);
    this.key.position.set(2.4, 8.4, 3.2);
    this.key.target.position.set(0, 0.4, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0009;
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 22;
    this.scene.add(this.key, this.key.target);

    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.8);
    fill.position.set(-6, 4, -3);
    this.scene.add(fill);

    const rimR = new THREE.PointLight(0xff2a3a, 42, 16, 2);
    rimR.position.set(-4.6, 1.5, -3.4);
    this.scene.add(rimR);

    const rimC = new THREE.PointLight(0x2ad4ff, 34, 16, 2);
    rimC.position.set(4.8, 1.5, -3.2);
    this.scene.add(rimC);

    this.scene.add(new THREE.AmbientLight(0x2a3040, 1.2));

    // soft vertical light bars behind the car for depth
    for (const [x, color] of [
      [-6.5, 0x1a2533],
      [-3.2, 0x24303f],
      [3.2, 0x24303f],
      [6.5, 0x1a2533],
    ]) {
      const bar = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 7),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 })
      );
      bar.position.set(x, 3.2, -7.5);
      this.scene.add(bar);
    }
  }

  /* --------------------------------- content -------------------------------- */

  setCar(car, paint) {
    if (this.current) {
      this.turntable.remove(this.current.group);
      disposeTree(this.current.group);
      if (this.current.holoGroup) {
        this.turntable.remove(this.current.holoGroup);
        disposeTree(this.current.holoGroup);
      }
      this.current = null;
    }

    const built = buildCar(car, paint);
    built.group.rotation.y = 0;
    // sit the car so its wheels touch the podium top (y = 0)
    built.group.position.y = 0.001;
    this.turntable.add(built.group);

    this.currentPaint = paint;
    this.current = { car, group: built.group, wheels: built.wheels, setPaint: built.setPaint, holo: null };

    if (this.hologramOn) this._buildHolo(car, paint);

    // frame by length so long cars never crop
    frameCar(this.camera, car, this.lookTarget);
  }

  setPaint(hex) {
    this.currentPaint = hex;
    if (this.current?.setPaint) this.current.setPaint(hex);
    if (this.hologramOn && this.current) {
      this._buildHolo(this.current.car, hex);
    }
  }

  _buildHolo(car, paint) {
    if (!this.current) return;
    if (this.current.holoGroup) {
      this.turntable.remove(this.current.holoGroup);
      disposeTree(this.current.holoGroup);
    }
    const h = buildHologram(car, paint);
    h.group.position.y = 0.001;
    this.turntable.add(h.group);
    this.current.holoGroup = h.group;
    this.current.holo = h;
    this._applyHoloVisibility();
  }

  _applyHoloVisibility() {
    if (!this.current) return;
    if (this.current.group) this.current.group.visible = !this.hologramOn;
    if (this.current.holoGroup) this.current.holoGroup.visible = this.hologramOn;
  }

  setHologram(on) {
    this.hologramOn = on;
    if (on && this.current && !this.current.holoGroup) {
      this._buildHolo(this.current.car, this.currentPaint);
    }
    this._applyHoloVisibility();
  }

  /* ---------------------------------- loop ---------------------------------- */

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    if (this.hologramOn) {
      this.turntable.rotation.y += dt * 0.32;
      const h = this.current?.holo;
      if (h) {
        const y = 0.35 + Math.sin(this.time * 1.5) * 0.55 + 0.55;
        h.scan.position.y = y;
      }
    } else {
      this.turntable.rotation.y += dt * 0.16;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.current) {
      disposeTree(this.current.group);
      if (this.current.holoGroup) disposeTree(this.current.holoGroup);
    }
    if (this.envMap) this.envMap.dispose();
    this.current = null;
  }
}
