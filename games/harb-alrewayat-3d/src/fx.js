import * as THREE from 'three';
import { makeTextSprite } from './toon.js';

// ---------------------------------------------------------------------------
// Combat VFX: sword arc, sparks, floating numbers, camera shake
// ---------------------------------------------------------------------------

const ARC_GEO = (() => {
  const g = new THREE.RingGeometry(0.55, 2.35, 28, 1, -0.35, 2.35);
  g.rotateX(-Math.PI / 2);
  return g;
})();

const SPARK_GEO = new THREE.BufferGeometry();
{
  const n = 26;
  const p = new Float32Array(n * 3);
  SPARK_GEO.setAttribute('position', new THREE.BufferAttribute(p, 3));
}

export class Effects {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.items = [];
    this.shakeAmp = 0;
    this.shakeT = 0;
    this.hitstop = 0;
    this.flashEl = document.getElementById('flash');

    this.sparkMat = new THREE.PointsMaterial({
      color: 0xffe6a8,
      size: 0.16,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
  }

  slash(pos, yaw, color = 0xd6f2ff) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const m = new THREE.Mesh(ARC_GEO, mat);
    m.position.copy(pos);
    m.position.y += 1.0;
    m.rotation.y = yaw - Math.PI / 2;
    m.rotation.z = -0.25;
    this.scene.add(m);
    this.items.push({ obj: m, life: 0, ttl: 0.3, kind: 'slash', mat });
  }

  sparks(pos, color = 0xffe6a8) {
    const mat = this.sparkMat.clone();
    mat.color.set(color);
    const pts = new THREE.Points(SPARK_GEO.clone(), mat);
    pts.position.copy(pos);
    const posAttr = pts.geometry.attributes.position;
    const vels = [];
    for (let i = 0; i < posAttr.count; i++) {
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() * 0.9,
        Math.random() - 0.5
      ).normalize();
      const sp = 2.5 + Math.random() * 4;
      vels.push(dir.multiplyScalar(sp));
      posAttr.setXYZ(i, 0, 0, 0);
    }
    posAttr.needsUpdate = true;
    this.scene.add(pts);
    this.items.push({ obj: pts, life: 0, ttl: 0.55, kind: 'sparks', vels, mat });
  }

  number(pos, text, color = '#fff3c4', scale = 1) {
    const s = makeTextSprite(text, color);
    if (scale !== 1) s.scale.multiplyScalar(scale);
    s.position.copy(pos);
    s.position.y += 2.0;
    this.scene.add(s);
    this.items.push({ obj: s, life: 0, ttl: 0.9, kind: 'text' });
  }

  ring(pos, color = 0xffa64a, maxR = 4.5) {
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.75, 40), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos);
    m.position.y += 0.12;
    this.scene.add(m);
    this.items.push({ obj: m, life: 0, ttl: 0.55, kind: 'ring', mat, maxR });
  }

  spikes(pos, color = 0xbfeaff) {
    const mat = new THREE.MeshToonMaterial({ color, transparent: true, opacity: 0.92, emissive: 0x5fa8d8, emissiveIntensity: 0.45 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
      const r = 0.7 + Math.random() * 2.4;
      const h = 1.1 + Math.random() * 1.5;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26 + Math.random() * 0.12, h, 6), mat.clone());
      cone.position.set(pos.x + Math.cos(a) * r, pos.y + h * 0.4, pos.z + Math.sin(a) * r);
      this.scene.add(cone);
      this.items.push({ obj: cone, life: 0, ttl: 0.9, kind: 'spike', mat: cone.material });
    }
  }

  vortex(pos, color = 0xcff0d0) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1 + i * 0.35, 0.06, 6, 28), mat.clone());
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(pos);
      ring.position.y += 0.25 + i * 0.55;
      this.scene.add(ring);
      this.items.push({ obj: ring, life: 0, ttl: 1.0, kind: 'vortex', mat: ring.material });
    }
    this.sparks(pos.clone().add(new THREE.Vector3(0, 0.5, 0)), color);
  }

  beam(from, to, color = 0xfff2c0) {
    const dir = to.clone().sub(from);
    const len = dir.length();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.34, len, 10, 1, true), mat);
    beam.position.copy(from).addScaledVector(dir, 0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    this.scene.add(beam);
    this.items.push({ obj: beam, life: 0, ttl: 0.5, kind: 'beam', mat });
    this.sparks(to, color);
  }

  mist(pos, color = 0x6a3a8a) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), mat);
    m.position.copy(pos);
    m.position.y += 0.9;
    this.scene.add(m);
    this.items.push({ obj: m, life: 0, ttl: 0.75, kind: 'mist', mat });
    this.sparks(pos, color);
  }

  fireball(start, dir, distance, onArrive) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mat);
    orb.position.copy(start);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    orb.add(halo);
    this.scene.add(orb);
    const light = new THREE.PointLight(0xff8a3a, 17, 16, 2);
    light.position.copy(start);
    this.scene.add(light);
    this.items.push({
      obj: orb, life: 0, ttl: distance / 22, kind: 'orb', mat, light,
      dir: dir.clone().normalize(), speed: 13, onArrive,
    });
  }

  bolt(from, to, color = 0x9fd8ff) {
    const pts = [];
    const seg = 14;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      if (i > 0 && i < seg) {
        p.x += (Math.random() - 0.5) * 0.9;
        p.z += (Math.random() - 0.5) * 0.9;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    const light = new THREE.PointLight(color, 9, 16, 2);
    light.position.copy(to);
    this.scene.add(light);
    this.items.push({ obj: line, life: 0, ttl: 0.3, kind: 'bolt', mat, light });
  }

  shake(amount = 0.16) {
    if (typeof window !== 'undefined' && window.__QUIET_FX) amount *= 0.22;
    this.shakeAmp = Math.max(this.shakeAmp, amount);
    this.shakeT = 0.28;
  }

  stop(seconds = 0.055) {
    this.hitstop = Math.max(this.hitstop, seconds);
  }

  flash(alpha = 0.35) {
    if (typeof window !== 'undefined' && window.__QUIET_FX) alpha *= 0.22;
    if (!this.flashEl) return;
    this.flashEl.style.transition = 'none';
    this.flashEl.style.opacity = String(alpha);
    requestAnimationFrame(() => {
      this.flashEl.style.transition = 'opacity .22s ease-out';
      this.flashEl.style.opacity = '0';
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life += dt;
      const k = it.life / it.ttl;
      if (k >= 1) {
        // the item is retired here, before the per-kind switch below, so a
        // travelling orb has to fire its arrival callback at this point
        if (it.kind === 'orb' && it.onArrive) it.onArrive(it.obj.position.clone());
        this.scene.remove(it.obj);
        if (it.light) this.scene.remove(it.light);
        it.obj.geometry?.dispose?.();
        it.mat?.dispose?.();
        this.items.splice(i, 1);
        continue;
      }
      if (it.kind === 'slash') {
        it.mat.opacity = (1 - k) * 0.95;
        it.obj.scale.setScalar(1 + k * 0.45);
      } else if (it.kind === 'sparks') {
        it.mat.opacity = 1 - k;
        const p = it.obj.geometry.attributes.position;
        for (let j = 0; j < p.count; j++) {
          it.vels[j].y -= 9 * dt;
          p.setXYZ(
            j,
            p.getX(j) + it.vels[j].x * dt,
            p.getY(j) + it.vels[j].y * dt,
            p.getZ(j) + it.vels[j].z * dt
          );
        }
        p.needsUpdate = true;
      } else if (it.kind === 'orb') {
        it.obj.position.addScaledVector(it.dir, it.speed * dt);
        it.light.position.copy(it.obj.position);
        it.mat.opacity = 0.9 + 0.1 * Math.sin(it.life * 40);
      } else if (it.kind === 'ring') {
        const r = 1 + k * it.maxR;
        it.obj.scale.setScalar(r);
        it.mat.opacity = (1 - k) * 0.9;
      } else if (it.kind === 'bolt') {
        it.mat.opacity = 1 - k;
        if (it.light) it.light.intensity = (1 - k) * 9;
      } else if (it.kind === 'mist') {
        const sc = 0.35 + k * 2.1;
        it.obj.scale.setScalar(sc);
        it.mat.opacity = (1 - k) * 0.55;
      } else if (it.kind === 'spike') {
        const g = k < 0.2 ? k / 0.2 : 1;
        it.obj.scale.set(1, g * (1 - Math.max(0, k - 0.6) * 1.6), 1);
        it.mat.opacity = Math.max(0, 0.92 - Math.max(0, k - 0.5) * 1.8);
      } else if (it.kind === 'vortex') {
        it.obj.rotation.z += dt * 7;
        it.obj.scale.setScalar(1 + k * 0.7);
        it.mat.opacity = (1 - k) * 0.55;
      } else if (it.kind === 'beam') {
        it.mat.opacity = (1 - k) * 0.85;
        it.obj.scale.set(1 + k * 0.6, 1, 1 + k * 0.6);
      } else if (it.kind === 'text') {
        it.obj.position.y += dt * 1.35;
        if (it.obj.material) it.obj.material.opacity = 1 - k * k;
        const s = 0.75 * (1 + k * 0.25);
        it.obj.scale.set(s, s, s);
      }
    }

    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      if (this.shakeT === 0) this.shakeAmp = 0;
    }
  }

  get shakeOffset() {
    if (this.shakeT <= 0) return new THREE.Vector3();
    const a = this.shakeAmp * (this.shakeT / 0.28);
    return new THREE.Vector3(
      (Math.random() - 0.5) * a,
      (Math.random() - 0.5) * a,
      (Math.random() - 0.5) * a
    );
  }
}
