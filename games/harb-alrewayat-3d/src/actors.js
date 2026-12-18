import * as THREE from 'three';
import { heightAt } from './world.js';

// ---------------------------------------------------------------------------
// Animation actor + hero + enemy AI
// ---------------------------------------------------------------------------

export class Actor {
  constructor(root, clips) {
    this.root = root;
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const c of clips) {
      const a = this.mixer.clipAction(c);
      this.actions[c.name] = a;
    }
    this.current = null;
    this.currentName = '';
  }

  has(name) {
    return !!this.actions[name];
  }

  duration(name, timeScale = 1) {
    const a = this.actions[name];
    return a ? a.getClip().duration / timeScale : 0;
  }

  play(name, opts = {}) {
    const { fade = 0.22, once = false, clamp = false, timeScale = 1 } = opts;
    const a = this.actions[name];
    if (!a) return null;
    if (this.current === a && !once) {
      a.timeScale = timeScale;
      return a;
    }
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = clamp;
    a.timeScale = timeScale;
    a.enabled = true;
    a.setEffectiveWeight(1);
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    else a.fadeIn(fade);
    a.play();
    this.current = a;
    this.currentName = name;
    return a;
  }

  update(dt) {
    this.mixer.update(dt);
    if (this.afterUpdate) this.afterUpdate();
  }
}


// ---------------------------------------------------------------------------
// Procedural overlays (the rig ships only Idle/Walk/Run, so the sword swing and
// the airborne tuck are authored here, applied on top of the mixer pose)
// ---------------------------------------------------------------------------
const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const Q = new THREE.Quaternion();

function swingCurve(t) {
  if (t < 0.34) return -(t / 0.34); // wind up
  if (t < 0.58) return -1 + 2.7 * ((t - 0.34) / 0.24); // slash
  return 1.7 * Math.max(0, 1 - (t - 0.58) / 0.42); // recover
}

function applySwing(bones, t) {
  const a = swingCurve(t);
  if (bones.arm) {
    Q.setFromAxisAngle(AZ, -a * 1.15);
    bones.arm.quaternion.multiply(Q);
    Q.setFromAxisAngle(AX, -a * 0.5);
    bones.arm.quaternion.multiply(Q);
  }
  if (bones.foreArm) {
    Q.setFromAxisAngle(AX, -a * 0.75);
    bones.foreArm.quaternion.multiply(Q);
  }
  if (bones.spine) {
    Q.setFromAxisAngle(AY, a * 0.3);
    bones.spine.quaternion.multiply(Q);
  }
  if (bones.hand) {
    Q.setFromAxisAngle(AZ, a * 0.35);
    bones.hand.quaternion.multiply(Q);
  }
}

function applyTuck(bones, k) {
  if (bones.legL) {
    Q.setFromAxisAngle(AX, -k * 0.75);
    bones.legL.quaternion.multiply(Q);
  }
  if (bones.legR) {
    Q.setFromAxisAngle(AX, -k * 0.55);
    bones.legR.quaternion.multiply(Q);
  }
  if (bones.calfL) {
    Q.setFromAxisAngle(AX, k * 0.9);
    bones.calfL.quaternion.multiply(Q);
  }
  if (bones.calfR) {
    Q.setFromAxisAngle(AX, k * 0.7);
    bones.calfR.quaternion.multiply(Q);
  }
}

export function findBones(root) {
  const b = {};
  root.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name;
    if (/RightArm$/.test(n)) b.arm = o;
    else if (/RightForeArm$/.test(n)) b.foreArm = o;
    else if (/RightHand$/.test(n)) b.hand = o;
    else if (/Spine2$/.test(n)) b.spine = o;
    else if (/LeftUpLeg$/.test(n)) b.legL = o;
    else if (/RightUpLeg$/.test(n)) b.legR = o;
    else if (/LeftLeg$/.test(n)) b.calfL = o;
    else if (/RightLeg$/.test(n)) b.calfR = o;
  });
  return b;
}

const MODEL_YAW = 0; // Mixamo rigs face +Z

/** Height in world units, measured from the bones (skinned bounds are unreliable). */
function measureHeight(root) {
  root.updateMatrixWorld(true);
  let minY = Infinity;
  let maxY = -Infinity;
  const p = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isBone) return;
    p.setFromMatrixPosition(o.matrixWorld);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });
  return maxY - minY || 1;
}

export class Hero {
  constructor(gltf) {
    this.root = new THREE.Group();
    this.model = gltf.scene;
    // this rig's front is -Z, so it needs a half turn to match the yaw convention
    this.model.rotation.y = MODEL_YAW + Math.PI;
    this.root.add(this.model);
    const rawH = measureHeight(this.model);
    console.log('[hero] raw bone height', rawH.toFixed(3));
    this.model.scale.setScalar(1.82 / rawH);

    this.actor = new Actor(this.model, gltf.animations);
    this.bones = findBones(this.model);

    this.pos = new THREE.Vector3(0, 0, 6.5);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI;
    this.vy = 0;
    this.airborne = false;
    this.groundY = 0;
    this.speed = 0;
    this.maxHp = 100;
    this.hp = 100;
    this.dead = false;
    this.attacking = false;
    this.attackT = 0;
    this.attackDur = 0;
    this.hitDone = false;
    this.hurtT = 0;
    this.invuln = 0;
    this.landLock = 0;
    this.parryT = 0;
    this.parryCd = 0;

    this.actor.play('idle', { fade: 0 });
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  jump() {
    if (this.airborne || this.dead) return false;
    this.vy = 6.2;
    this.airborne = true;
    this.actor.play('jump', { fade: 0.08, once: true, clamp: true, timeScale: 1.2 });
    this.jumpT = 0;
    return true;
  }

  spin() {
    if (this.dead || this.airborne) return false;
    if (this.attacking && this.attackT < this.attackDur * 0.5) return false;
    // the Mixamo spin clip rolls the whole body horizontal, so the turn is
    // authored here: feet planted, torso upright, the sword sweeps 360 around.
    const clip = this.actor.has('attack') ? 'attack' : 'idle';
    this.spinMode = true;
    this.attacking = true;
    this.attackT = 0;
    this.hitDone = false;
    this.attackDur = Math.max(0.95, this.actor.duration(clip, 1.2));
    this.actor.play(clip, { fade: 0.06, once: true, clamp: true, timeScale: 1.2 });
    return true;
  }

  parry() {
    if (this.dead || this.airborne) return false;
    if (this.parryCd > 0 || this.parryT > 0) return false;
    this.parryT = 0.42;
    this.parryCd = 0.95;
    return true;
  }

  attack() {
    if (this.dead || this.airborne) return false;
    this.spinMode = false;
    this.ultimateMode = false;
    if (this.attacking && this.attackT < this.attackDur * 0.4) return false;
    const clip = this.actor.has('attack2') && !this.useAlt ? 'attack' : 'attack2';
    this.useAlt = !this.useAlt;
    const ts = 1.75;
    this.attacking = true;
    this.attackT = 0;
    this.hitDone = false;
    this.attackDur = this.actor.duration(clip, ts);
    this.actor.play(clip, { fade: 0.06, once: true, clamp: true, timeScale: ts });
    return true;
  }

  takeDamage(dmg) {
    if (this.dead || this.invuln > 0) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.invuln = 0.5;
    this.hurtT = 0.3;
    if (this.hp <= 0) {
      this.dead = true;
      this.deathT = 0;
      this.actor.play('idle', { fade: 0.1 });
    }
    return true;
  }

  revive() {
    this.dead = false;
    this.hp = this.maxHp;
    this.pos.set(0, 0, 6.5);
    this.invuln = 1.5;
    this.actor.play('idle', { fade: 0.2 });
  }

  update(dt, input, camYaw, hooks = {}) {
    this.actor.update(dt);
    this.parryCd = Math.max(0, this.parryCd - dt);
    if (this.parryT > 0) {
      this.parryT = Math.max(0, this.parryT - dt);
      const k = Math.min(1, this.parryT / 0.3);
      const b = this.bones;
      if (b.arm) {
        Q.setFromAxisAngle(AZ, -1.25 * k);
        b.arm.quaternion.multiply(Q);
        Q.setFromAxisAngle(AX, -0.55 * k);
        b.arm.quaternion.multiply(Q);
      }
      if (b.foreArm) {
        Q.setFromAxisAngle(AX, -1.35 * k);
        b.foreArm.quaternion.multiply(Q);
      }
      if (b.spine) {
        Q.setFromAxisAngle(AY, 0.3 * k);
        b.spine.quaternion.multiply(Q);
      }
    }


    if (this.dead) {
      this.deathT = (this.deathT || 0) + dt;
      const t = this.deathT;
      const k = t > 0.16 ? Math.min(1, (t - 0.16) / 0.55) : 0;
      const ease = k * k * (3 - 2 * k);
      this.model.rotation.x = -ease * Math.PI * 0.5;
      this.pos.y = heightAt(this.pos.x, this.pos.z);
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
      this.root.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      let minY = Infinity;
      this.model.traverse((o) => {
        if (!o.isBone) return;
        p.setFromMatrixPosition(o.matrixWorld);
        if (p.y < minY) minY = p.y;
      });
      if (isFinite(minY)) this.root.position.y += this.pos.y - minY;
      return;
    }

    this.invuln = Math.max(0, this.invuln - dt);
    if (this.hurtT > 0) this.hurtT = Math.max(0, this.hurtT - dt);

    const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    const wish = new THREE.Vector3().addScaledVector(fwd, input.z).addScaledVector(right, input.x);
    const wishLen = wish.length();
    if (wishLen > 1) wish.divideScalar(wishLen);

    let targetSpeed = (input.run ? 5.2 : 2.4) * Math.min(1, wishLen);
    if (this.attacking) targetSpeed *= 0.12;
    if (this.hurtT > 0) targetSpeed *= 0.25;

    this.vel.lerp(wish.clone().multiplyScalar(targetSpeed), 1 - Math.exp(-12 * dt));
    this.speed = this.vel.length();
    this.pos.addScaledVector(this.vel, dt);

    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 80) {
      this.pos.x *= 80 / r;
      this.pos.z *= 80 / r;
    }

    if (this.speed > 0.15) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      let d = want - this.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * Math.min(1, 14 * dt);
    }

    this.groundY = heightAt(this.pos.x, this.pos.z);
    if (this.airborne) {
      this.vy -= 18 * dt;
      this.pos.y += this.vy * dt;
      this.jumpT += dt;
      if (this.jumpT > 0.9 && this.vy < 0 && this.actor.has('fall')) this.actor.play('fall', { fade: 0.12 });
      if (this.pos.y <= this.groundY) {
        this.pos.y = this.groundY;
        this.vy = 0;
        this.airborne = false;
        this.landLock = 0.28;
        hooks.onLand?.();
      }
    } else {
      this.pos.y = this.groundY;
    }

    if (this.attacking) {
      this.attackT += dt;
      if (!this.hitDone && this.attackT >= this.attackDur * 0.32) {
        this.hitDone = true;
        hooks.onHit?.(this);
      }
      if (this.attackT >= this.attackDur * 0.97) this.attacking = false;
    }

    if (!this.airborne && !this.attacking) {
      if (this.landLock > 0) this.landLock -= dt;
      else if (this.speed > 3.2) this.actor.play('run', { fade: 0.16, timeScale: 1.1 });
      else if (this.speed > 0.25) this.actor.play('walk', { fade: 0.18, timeScale: 1.15 });
      else this.actor.play('idle', { fade: 0.25 });
    }

    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    if (this.spinMode && this.attacking) {
      const k = Math.max(0, Math.min(1, this.attackT / (this.attackDur * 0.88)));
      const ease = k * k * (3 - 2 * k);
      this.root.rotation.y = this.yaw + ease * Math.PI * 2;
      this.model.rotation.x = Math.sin(Math.PI * k) * 0.26;
    } else if (this.model.rotation.x !== 0) {
      this.model.rotation.x = 0;
    }
  }
}

export class Enemy {
  constructor(gltf, spawn, opts = {}) {
    this.root = new THREE.Group();
    this.model = gltf.scene;
    this.model.rotation.y = MODEL_YAW;
    this.root.add(this.model);
    const rawH = measureHeight(this.model);
    console.log('[hero] raw bone height', rawH.toFixed(3));
    this.model.scale.setScalar(1.82 / rawH);

    this.actor = new Actor(this.model, gltf.animations);
    this.bones = findBones(this.model);
    this.spawn = spawn.clone();
    this.pos = spawn.clone();
    this.yaw = Math.PI;
    this.maxHp = opts.hp || 115;
    this.hp = this.maxHp;
    this.dead = false;
    this.state = 'idle';
    this.attackCd = 0;
    this.attackT = 0;
    this.hitT = 0;
    this.deadT = 0;
    this.name = opts.name || 'حارس الظل';
    this.damage = opts.damage || 8;
    this.speed = opts.speed === undefined ? 2.1 : opts.speed;
    this.ranged = opts.ranged === true;
    if (opts.scale) this.root.scale.setScalar(opts.scale);
    this.aggroOnHit = opts.aggroOnHit === true;
    this.aggroed = !this.aggroOnHit;
    this.model.rotation.x = 0;
    this.actor.play('idle', { fade: 0 });
    this.root.position.copy(this.pos);
    // floating health bar above the head: two camera-facing sprites, the fill
    // grows from the left edge so the drop is readable at a glance
    const bar = new THREE.Group();
    const bgMat = new THREE.SpriteMaterial({ color: 0x1a1420, transparent: true, opacity: 0.8, depthTest: false });
    const bg = new THREE.Sprite(bgMat);
    bg.scale.set(0.94, 0.15, 1);
    const fillMat = new THREE.SpriteMaterial({ color: 0x6ee06a, transparent: true, depthTest: false });
    const fill = new THREE.Sprite(fillMat);
    fill.center.set(0, 0.5);
    fill.position.set(-0.44, 0, 0.002);
    fill.scale.set(0.88, 0.095, 1);
    bar.add(bg, fill);
    bar.position.y = 2.2;
    bar.renderOrder = 999;
    this.root.add(bar);
    this.hpBar = bar;
    this.hpFill = fill;
  }

  takeDamage(dmg, dir) {
    if (this.dead) return false;
    this.aggroed = true;
    this.hp = Math.max(0, this.hp - dmg);
    if (dir) this.pos.addScaledVector(dir, 0.22);
    if (this.hp <= 0) {
      this.dead = true;
      this.deadT = 0;
      this.state = 'dead';
      // the Mixamo death clip only carries bone rotations, so it swings the
      // hips to horizontal while the body stays at hip height (it floats).
      // the fall is authored here instead: pivot on the feet, stay on the ground.
      this.actor.play('idle', { fade: 0.12 });
      return true;
    }
    this.hitT = 0.3;
    return true;
  }

  update(dt, hero, hooks = {}) {
    this.actor.update(dt);

    const toHero = new THREE.Vector3().subVectors(hero.pos, this.pos);
    toHero.y = 0;
    const dist = toHero.length();

    if (this.hpFill) {
      const k = Math.max(0, this.hp / this.maxHp);
      this.hpFill.scale.x = 0.88 * k;
      this.hpFill.material.color.setHex(k > 0.5 ? 0x6ee06a : k > 0.25 ? 0xffd24a : 0xff5a4a);
      this.hpBar.visible = !this.dead;
    }

    if (this.dead) {
      this.deadT += dt;
      const t = this.deadT;
      const k = t > 0.16 ? Math.min(1, (t - 0.16) / 0.55) : 0;
      const ease = k * k * (3 - 2 * k);
      this.model.rotation.x = -ease * Math.PI * 0.5;
      this.pos.y = heightAt(this.pos.x, this.pos.z);
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
      // the rig pivot is not at the feet, so drop the body onto the ground by
      // measuring the lowest bone instead of trusting the origin.
      this.root.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      let minY = Infinity;
      this.model.traverse((o) => {
        if (!o.isBone) return;
        p.setFromMatrixPosition(o.matrixWorld);
        if (p.y < minY) minY = p.y;
      });
      if (isFinite(minY)) this.root.position.y += this.pos.y - minY;
      return;
    }

    this.attackCd = Math.max(0, this.attackCd - dt);
    if (this.hitT > 0) this.hitT = Math.max(0, this.hitT - dt);

    if (this.state === 'attack') {
      this.attackT += dt;
      if (!this.attackHit && this.attackT > 0.42) {
        this.attackHit = true;
        if (this.ranged) hooks.onEnemyThrow?.(this);
        else if (dist < 2.7) hooks.onEnemyHit?.(this);
      }
      if (this.attackT > 1.0) this.state = 'chase';
    } else if (dist < 15 && !hero.dead && this.aggroed) {
      this.state = 'chase';
      if (this.ranged && this.attackCd <= 0 && dist < 13 && dist > 5) {
        this.state = 'attack';
        this.attackT = 0;
        this.attackHit = false;
        this.attackCd = 2.6;
        this.actor.play('attack', { fade: 0.08, once: true, clamp: true, timeScale: 1.15 });
        hooks.onEnemyWindup?.(this);
      } else if (dist < 2.4 && this.attackCd <= 0) {
        this.state = 'attack';
        this.attackT = 0;
        this.attackHit = false;
        this.attackCd = 2.2;
        this.actor.play('attack', { fade: 0.08, once: true, clamp: true, timeScale: 1.15 });
        hooks.onEnemyWindup?.(this);
      } else if (this.ranged && dist < 6 && this.speed > 0.01) {
        // an archer keeps its distance instead of walking into the sword
        this.pos.addScaledVector(toHero.normalize(), -this.speed * dt);
        this.actor.play('walk', { fade: 0.2, timeScale: 1.2 });
      } else if (dist > 2.2 && this.speed > 0.01) {
        const dir = toHero.normalize();
        this.pos.addScaledVector(dir, this.speed * dt);
        const want = Math.atan2(dir.x, dir.z);
        let d = want - this.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.yaw += d * Math.min(1, 9 * dt);
        this.actor.play('walk', { fade: 0.2, timeScale: 1.2 });
      } else {
        this.actor.play('idle', { fade: 0.25 });
      }
      // always face the hero while engaged
      const want = Math.atan2(toHero.x, toHero.z);
      let d2 = want - this.yaw;
      while (d2 > Math.PI) d2 -= Math.PI * 2;
      while (d2 < -Math.PI) d2 += Math.PI * 2;
      this.yaw += d2 * Math.min(1, 6 * dt);
    } else {
      this.state = 'idle';
      this.actor.play('idle', { fade: 0.3 });
    }

    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    // the soldier rig's origin is not at the feet: without this the whole body
    // renders ~1.5 m into the street. ground it on its lowest bone each frame.
    this.root.updateMatrixWorld(true);
    const gp = new THREE.Vector3();
    let gmin = Infinity;
    this.model.traverse((o) => {
      if (!o.isBone) return;
      gp.setFromMatrixPosition(o.matrixWorld);
      if (gp.y < gmin) gmin = gp.y;
    });
    if (isFinite(gmin)) this.root.position.y += this.pos.y - gmin;
  }
}
