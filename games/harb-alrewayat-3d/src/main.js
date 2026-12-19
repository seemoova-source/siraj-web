import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

import { toonifyObject, toonify, addOutline, gradientMap, makeTextSprite } from './toon.js';
import { buildWorld, makeLights, heightAt } from './world.js';
import { Hero, Enemy, Actor } from './actors.js';
import { Effects } from './fx.js';
import { initAudio, resumeAudio, sfx } from './audio.js';
import * as AudioKit from './audio.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');
window.__CAPTURE = CAPTURE;
const AUTO_DEMO = params.has('demo') || (CAPTURE && !params.has('probe'));

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: CAPTURE,
});
// phones run this on a much weaker GPU than a laptop: rendering at a 2x pixel
// ratio there costs 4x the fill rate for very little visible gain, so touch
// devices are capped lower than desktops
const TOUCH = (navigator.maxTouchPoints || 0) > 0;
const PIXEL_CAP = TOUCH ? 1.5 : 2;
renderer.setPixelRatio(CAPTURE ? 1 : Math.min(window.devicePixelRatio, PIXEL_CAP));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe8a878, 60, 240);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 4, 18);

// low sunset sun
const sunDir = new THREE.Vector3(-0.62, 0.30, 0.42);
const lights = makeLights(scene, sunDir);
const fx = new Effects(scene, camera);
window.__audioKit = AudioKit;
const wakeAudio = () => { initAudio(); resumeAudio(); };
window.addEventListener('pointerdown', wakeAudio, { once: false });
window.addEventListener('keydown', wakeAudio, { once: false });

const manager = new THREE.LoadingManager();
const loader = new GLTFLoader(manager);
const lbar = document.querySelector('#lbar i');
manager.onProgress = (_u, l, t) => {
  if (lbar) lbar.style.width = Math.round((l / t) * 100) + '%';
};

const MODEL_DIR = './assets/models/';
const ENV_DIR = './assets/env/';
const ENV_FILES = {
  barrel: 'prop_barrel.gltf',
  crateA: 'prop_crate_A_big.gltf',
  crateB: 'prop_crate_B_big.gltf',
  flagRed: 'prop_flag_red.gltf',
  weaponrack: 'prop_weaponrack.gltf',
  tent: 'prop_tent.gltf',
  cloudBig: 'nature_cloud_big.gltf',
  cloudSmall: 'nature_cloud_small.gltf',
};

let hero = null;
const enemies = [];
const deadSeen = new Set();
const npcs = [];
let world = null;

// ---------------------------------------------------------------------------
// Gear the Mixamo rig with the hero's cloak, hood and sword
// ---------------------------------------------------------------------------
function makeSword(scale = 1) {
  const g = new THREE.Group();
  const steel = new THREE.MeshToonMaterial({ color: 0xbcc8d6, gradientMap: gradientMap() });
  const gold = new THREE.MeshToonMaterial({ color: 0xd8a83c, gradientMap: gradientMap() });
  const grip = new THREE.MeshToonMaterial({ color: 0x33200f, gradientMap: gradientMap() });

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 0.014), steel);
  blade.position.y = 0.58;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.17, 4), steel);
  tip.position.y = 1.09;
  tip.rotation.y = Math.PI / 4;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.05), gold);
  guard.position.y = 0.14;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 6), grip);
  handle.position.y = 0.03;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.033, 8, 6), gold);
  pommel.position.y = -0.08;
  g.add(blade, tip, guard, handle, pommel);
  g.scale.setScalar(scale);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

function makeSpear() {
  const g = new THREE.Group();
  const shaft = new THREE.MeshToonMaterial({ color: 0x6b4a2c, gradientMap: gradientMap() });
  const steel = new THREE.MeshToonMaterial({ color: 0xc2cedb, gradientMap: gradientMap() });
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 2.1, 6), shaft);
  wood.position.y = 1.0;
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 4), steel);
  blade.position.y = 2.2;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 6), steel);
  collar.position.y = 1.98;
  g.add(wood, blade, collar);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

function makeAxe() {
  const g = new THREE.Group();
  const shaft = new THREE.MeshToonMaterial({ color: 0x5e3f24, gradientMap: gradientMap() });
  const steel = new THREE.MeshToonMaterial({ color: 0xb9c4d0, gradientMap: gradientMap() });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.25, 6), shaft);
  handle.position.y = 0.55;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.07), steel);
  head.position.set(0.13, 1.16, 0);
  const wedge = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 4), steel);
  wedge.rotation.z = -Math.PI / 2;
  wedge.position.set(0.34, 1.16, 0);
  g.add(handle, head, wedge);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

function makeDagger(scale = 1) {
  const g = new THREE.Group();
  const steel = new THREE.MeshToonMaterial({ color: 0xc6d2de, gradientMap: gradientMap() });
  const gold = new THREE.MeshToonMaterial({ color: 0xd8a83c, gradientMap: gradientMap() });
  const grip = new THREE.MeshToonMaterial({ color: 0x33200f, gradientMap: gradientMap() });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.013), steel);
  blade.position.y = 0.33;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 4), steel);
  tip.position.y = 0.62;
  tip.rotation.y = Math.PI / 4;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.04), gold);
  guard.position.y = 0.09;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), grip);
  handle.position.y = 0.0;
  g.add(blade, tip, guard, handle);
  g.scale.setScalar(scale);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

const WEAPONS = [
  { id: 'sword', name: 'سيف', reach: 4.5, dmg: [62, 78], fx: 0xd6f2ff, build: () => makeSword(1) },
  { id: 'spear', name: 'رمح', reach: 5.6, dmg: [52, 66], fx: 0xbfe8ff, build: () => makeSpear() },
  { id: 'axe', name: 'فأس', reach: 4.2, dmg: [76, 96], fx: 0xffd9a0, build: () => makeAxe() },
  { id: 'daggers', name: 'خنجرين', reach: 3.4, dmg: [44, 58], fx: 0xfff0c0, build: () => makeDagger(1) },
  { id: 'bow', name: 'قوس', reach: 7.4, dmg: [40, 54], fx: 0xc8ffd8, upright: true, build: () => makeBow() },
  { id: 'staff', name: 'عصا', reach: 5.0, dmg: [58, 74], fx: 0xd7b3ff, upright: true, build: () => makeStaff() },
];
let weaponIx = 0;

// ---- weapon upgrades & shard merging --------------------------------------
const weaponUp = [1, 1, 1, 1, 1, 1];
const UP_MAX = 3;
const MERGE_COST = 3;
let shardCount = 0;
const shards = [];

function makeShard(pos) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.205, 0),
    new THREE.MeshToonMaterial({ color: 0x9fe8ff, emissive: 0x2f7fa8, gradientMap: gradientMap() })
  );
  core.castShadow = true;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.295, 0.025, 6, 22),
    new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.8 })
  );
  halo.rotation.x = Math.PI / 2;
  g.add(core, halo);
  g.position.set(pos.x, 0.55, pos.z);
  scene.add(g);
  shards.push({ g, t: Math.random() * 6.28, base: 0.55 });
  return g;
}

function dropShard(pos) {
  if (shards.length > 14) return;
  makeShard(pos);
}

function updateShards(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    s.t += dt;
    s.g.rotation.y += dt * 2.4;
    s.g.position.y = s.base + Math.sin(s.t * 2.4) * 0.09;
    if (!hero || hero.dead) continue;
    const d = Math.hypot(s.g.position.x - hero.pos.x, s.g.position.z - hero.pos.z);
    if (d > 1.75) continue;
    scene.remove(s.g);
    shards.splice(i, 1);
    shardCount += 1;
    fx.number(hero.pos.clone().add(new THREE.Vector3(0, -0.15, 0)), 'شظية +' + toAr(1), '#9fe8ff', 0.5);
    fx.sparks(hero.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), '#bfeaff');
    refreshWeaponLabel();
  }
}

function applyWeaponGlow() {
  if (!hero || !hero.weaponObjs) return;
  const k = weaponUp[weaponIx] - 1;
  for (const w of hero.weaponObjs) {
    w.traverse((o) => {
      if (!o.isMesh || !o.material || !o.material.emissive) return;
      if (!o.userData.baseEmissive) {
        o.userData.baseEmissive = o.material.emissive.getHex();
        o.userData.baseEmissiveInt = o.material.emissiveIntensity;
      }
      o.material.emissive.setHex(k > 0 ? 0x2f7fa8 : o.userData.baseEmissive);
      o.material.emissiveIntensity = k > 0 ? 0.35 * k : o.userData.baseEmissiveInt;
    });
  }
}

function weaponDamageRange(spec) {
  const k = 1 + 0.22 * (weaponUp[weaponIx] - 1);
  return [Math.round(spec.dmg[0] * k), Math.round(spec.dmg[1] * k)];
}

function refreshWeaponLabel() {
  const lvl = document.getElementById('hero-lvl');
  if (lvl && hero) {
    const up = weaponUp[weaponIx];
    lvl.innerHTML = 'المستوى ' + toAr(hero.level) + ' · <span id="weapon-name">' +
      WEAPONS[weaponIx].name + (up > 1 ? ' +' + toAr(up) : '') + '</span>';
  }
  const sc = document.getElementById('shard-count');
  if (sc) sc.textContent = toAr(shardCount) + '/' + toAr(MERGE_COST);
  const row = document.getElementById('shard-row');
  if (row) row.classList.toggle('ready', shardCount >= MERGE_COST && weaponUp[weaponIx] < UP_MAX);
}

function mergeToast(text, warn) {
  const el = document.getElementById('merge-toast');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('warn', !!warn);
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 1700);
}

function mergeShards() {
  if (!hero) return false;
  if (weaponUp[weaponIx] >= UP_MAX) {
    mergeToast('أقصى ترقية للسلاح', true);
    return false;
  }
  if (shardCount < MERGE_COST) {
    mergeToast('محتاج ' + toAr(MERGE_COST) + ' شظايا', true);
    return false;
  }
  shardCount -= MERGE_COST;
  weaponUp[weaponIx] += 1;
  applyWeaponGlow();
  fx.ring(hero.pos.clone(), 0xffd27a, 3.2);
  fx.sparks(hero.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ffe6a8');
  mergeToast(WEAPONS[weaponIx].name + ' +' + toAr(weaponUp[weaponIx]) + ' · ترقية');
  refreshWeaponLabel();
  saveGame();
  return true;
}

function makeFaceWrap(color = 0x22202a) {
  const mat = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap() });
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.16, 12, 1, true), mat);
  wrap.rotation.x = 0.12;
  wrap.position.set(0, 0.045, 0.035);
  return wrap;
}

// ---- animated cloth cape ---------------------------------------------------
// The cape is a subdivided sheet whose vertices are pushed backwards and waved
// every frame, so it reads as cloth instead of a rigid plank.
const CLOAK_PARTS = [];
const THETA0 = Math.PI - Math.PI * 0.3;
const THETA_LEN = Math.PI * 0.6;

function registerCloth(mesh, vConst) {
  const pos = mesh.geometry.attributes.position;
  const base = new Float32Array(pos.array.length);
  base.set(pos.array);
  let yMin = Infinity;
  let yMax = -Infinity;
  let maxAbsX = 0.0001;
  for (let i = 0; i < base.length; i += 3) {
    yMin = Math.min(yMin, base[i + 1]);
    yMax = Math.max(yMax, base[i + 1]);
    maxAbsX = Math.max(maxAbsX, Math.abs(base[i]));
  }
  CLOAK_PARTS.push({
    mesh, base, yMin, yMax, maxAbsX, vConst,
    phase: Math.random() * 6.28, last: new THREE.Vector3(), speed: 0, init: false,
  });
}

const cloakTmp = new THREE.Vector3();
function updateCloth(t, dt) {
  for (const r of CLOAK_PARTS) {
    r.mesh.getWorldPosition(cloakTmp);
    if (r.init && dt > 0) {
      const sp = cloakTmp.distanceTo(r.last) / dt;
      r.speed += (Math.min(4, sp) - r.speed) * Math.min(1, dt * 6);
    } else {
      r.init = true;
    }
    r.last.copy(cloakTmp);
    const pos = r.mesh.geometry.attributes.position;
    const arr = pos.array;
    const span = (r.yMax - r.yMin) || 1;
    const flow = Math.min(1.25, r.speed * 0.34);
    const push = 0.045 + flow * 0.20;
    const sway = 0.028 + flow * 0.055;
    for (let i = 0; i < arr.length; i += 3) {
      const bx = r.base[i];
      const by = r.base[i + 1];
      const bz = r.base[i + 2];
      const v = r.vConst !== undefined ? r.vConst : (r.yMax - by) / span;
      const k = v * v;
      const edge = Math.min(1, Math.abs(bx) / r.maxAbsX);
      const centre = 1 - 0.45 * edge * edge;
      const wave = Math.sin(t * 3.0 + r.phase + v * 3.6);
      const wave2 = Math.cos(t * 2.4 + r.phase * 1.7 + v * 3.0);
      const rad = Math.hypot(bx, bz) || 0.0001;
      const u = Math.min(1, Math.max(0, (Math.atan2(bx, bz) - THETA0) / THETA_LEN));
      const fold = Math.sin(u * Math.PI * 6.0 + 0.55 + r.phase * 0.15) * 0.022 * (0.45 + 0.55 * v);
      const rr = (rad + fold) / rad;
      arr[i] = bx * rr + wave * sway * k * 0.9;
      arr[i + 1] = by + (0.03 + flow * 0.12) * k;
      arr[i + 2] = bz * rr - push * k * centre + wave2 * sway * k * 0.7;
    }
    pos.needsUpdate = true;
    r.mesh.geometry.computeVertexNormals();
  }
}

function makeCloak(navy = 0x1b2450, trim = 0xd8a83c) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshToonMaterial({
    color: navy,
    gradientMap: gradientMap(),
    side: THREE.DoubleSide,
  });
  const cape = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.285, 0.84, 18, 10, true, THETA0, THETA_LEN),
    cloth
  );
  cape.position.set(0, -0.47, -0.02);
  cape.castShadow = true;
  cape.frustumCulled = false;
  g.add(cape);
  registerCloth(cape);

  const trimMat = new THREE.MeshToonMaterial({ color: trim, gradientMap: gradientMap(), side: THREE.DoubleSide });
  const hem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.29, 0.295, 0.05, 18, 1, true, THETA0, THETA_LEN),
    trimMat
  );
  hem.position.set(0, -0.87, -0.02);
  hem.frustumCulled = false;
  g.add(hem);
  registerCloth(hem, 1);

  // shoulder mantle
  const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.22, 14, 1, true), cloth);
  mantle.position.set(0, 0.0, 0);
  mantle.castShadow = true;
  g.add(mantle);
  return g;
}

function makeHood(navy = 0x1b2450) {
  const mat = new THREE.MeshToonMaterial({ color: navy, gradientMap: gradientMap(), side: THREE.DoubleSide });
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat);
  hood.rotation.x = -0.35;
  hood.position.set(0, 0.02, -0.04);
  hood.castShadow = true;
  return hood;
}

function findBone(root, name) {
  let found = null;
  root.traverse((o) => {
    if (!found && o.isBone && o.name === name) found = o;
  });
  return found;
}

/**
 * Copy a Mixamo clip onto the soldier rig.
 * The Mixamo source rig and the KayKit rig share bone names but not bind
 * orientations, so raw quaternion tracks tip the body over (the hips carry a
 * large roll). Each track is re-based onto the target rest pose:
 *   q_target(t) = restTarget * inverse(restSource) * q_source(t)
 */
function mixamoClip(gltf, name, target) {
  const names = new Set();
  const targetBones = new Map();
  target.traverse((o) => {
    names.add(o.name);
    if (o.isBone) targetBones.set(o.name, o);
  });
  const srcBones = new Map();
  gltf.scene.traverse((o) => {
    if (o.isBone) srcBones.set(o.name, o);
  });
  const src = gltf.animations[0];
  if (!src) return null;
  const tracks = [];
  const qTmp = new THREE.Quaternion();
  for (const tr of src.tracks) {
    const dot = tr.name.lastIndexOf('.');
    const nodeName = tr.name.slice(0, dot);
    const prop = tr.name.slice(dot + 1);
    if (prop !== 'quaternion') continue;
    if (!names.has(nodeName)) continue;
    // The hips/root tracks carry the Mixamo rig's own lean and root roll; on the
    // KayKit rig they tip the whole body over. Drop them so the torso and legs
    // keep the character upright, and let the spine/arms carry the swing.
    if (/Hips$|Root$|^mixamorigHips|^mixamorigRoot/i.test(nodeName)) continue;
    const srcBone = srcBones.get(nodeName);
    const tgtBone = targetBones.get(nodeName);
    let vals = tr.values;
    if (srcBone && tgtBone) {
      const corr = tgtBone.quaternion.clone().multiply(srcBone.quaternion.clone().invert());
      if (Math.abs(corr.w) < 0.99999) {
        const out = new Float32Array(vals.length);
        for (let i = 0; i < vals.length; i += 4) {
          qTmp.set(vals[i], vals[i + 1], vals[i + 2], vals[i + 3]);
          qTmp.premultiply(corr);
          out[i] = qTmp.x;
          out[i + 1] = qTmp.y;
          out[i + 2] = qTmp.z;
          out[i + 3] = qTmp.w;
        }
        vals = out;
      }
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(nodeName + '.quaternion', Array.from(tr.times), Array.from(vals)));
  }
  return new THREE.AnimationClip(name, src.duration, tracks);
}

/** The rig ships Idle / Walk / Run; everything else is procedural. */
function soldierClips(clips) {
  const keep = { Idle: 'idle', Walk: 'walk', Run: 'run' };
  const out = [];
  for (const c of clips) {
    if (!keep[c.name]) continue;
    const cl = c.clone();
    cl.name = keep[c.name];
    out.push(cl);
  }
  return out;
}

/** Put Mixamo-compatible clips (CC0 Vuena pack) onto the Mixamo soldier rig. */
function retarget(clips, target) {
  const names = new Set();
  target.traverse((o) => names.add(o.name));
  const out = [];
  for (const c of clips) {
    const tracks = [];
    for (const tr of c.tracks) {
      const dot = tr.name.lastIndexOf('.');
      const nodeName = tr.name.slice(0, dot);
      const prop = tr.name.slice(dot + 1);
      if (!names.has(nodeName)) continue;
      // Only rotations transfer cleanly between two rigs with different unit
      // scales: the position tracks of one rig collapse the other's skeleton.
      if (prop !== 'quaternion') continue;
      tracks.push(tr);
    }
    if (tracks.length > 4) {
      const clip = new THREE.AnimationClip(c.name.toLowerCase(), c.duration, tracks);
      out.push(clip);
    }
  }
  return out;
}

function dressHero(root, opts = {}) {
  const found = { spine: false, head: false, hand: false };
  const cloak = makeCloak(opts.navy, opts.trim);
  const spine = findBone(root, 'mixamorigSpine2') || findBone(root, 'mixamorigSpine1');
  if (spine) {
    found.spine = true;
    cloak.position.set(0, 0.12, -0.02);
    spine.add(cloak);
  }
  const hood = makeHood(opts.navy);
  hood.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  if (opts.noHood) hood.visible = false;
  const head = findBone(root, 'mixamorigHead');
  if (head) {
    found.head = true;
    hood.position.set(0, 0.14, -0.03);
    head.add(hood);
  }
  const weapon =
    opts.weapon === 'spear' ? makeSpear() : opts.weapon === 'axe' ? makeAxe() : makeSword(opts.swordScale || 1);
  const hand = findBone(root, 'mixamorigRightHand');
  if (hand) {
    found.hand = true;
    weapon.rotation.set(Math.PI * 0.08, 0, 0);
    weapon.position.set(0, 0.02, 0);
    hand.add(weapon);
  }
  if (opts.faceWrap) {
    const wrap = makeFaceWrap(opts.faceWrapColor || 0x22202a);
    if (head) head.add(wrap);
  }
  // The Mixamo rig is authored in centimetres under a 0.01-scaled armature, so
  // anything parented to a bone has to be counter-scaled.
  for (const [bone, obj] of [[spine, cloak], [head, hood], [hand, weapon], [head, opts.faceWrap ? head.children[head.children.length - 1] : null]]) {
    if (!bone || !obj) continue;
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    if (ws.x > 0.0001) obj.scale.multiplyScalar(0.92 / ws.x);
  }
  console.log('[dress]', JSON.stringify(found));
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
}

function makeBow() {
  const g = new THREE.Group();
  const wood = new THREE.MeshToonMaterial({ color: 0xa85f24, gradientMap: gradientMap() });
  const gold = new THREE.MeshToonMaterial({ color: 0xe8bd4c, gradientMap: gradientMap() });
  const string = new THREE.MeshBasicMaterial({ color: 0xfff4d8 });
  // the hand grips the middle of the bow (the apex of the arc), the string sits
  // on the far side of the chord: centre the arc one radius out from the hand
  const limb = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.042, 6, 22, Math.PI * 0.85), wood);
  limb.rotation.z = Math.PI * 0.575;
  limb.position.set(0.55, 0.34, 0);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8), gold);
  grip.position.set(0.02, 0.34, 0);
  const stringMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1.07, 4), string);
  stringMesh.position.set(0.42, 0.34, 0);
  const nockTop = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), gold);
  nockTop.position.set(0.55, 0.875, 0);
  const nockBot = nockTop.clone(); nockBot.position.y = -0.195;
  g.add(limb, grip, stringMesh, nockTop, nockBot);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeStaff() {
  const g = new THREE.Group();
  const wood = new THREE.MeshToonMaterial({ color: 0x5a3a1e, gradientMap: gradientMap() });
  const gold = new THREE.MeshToonMaterial({ color: 0xd8a83c, gradientMap: gradientMap() });
  const gem = new THREE.MeshToonMaterial({ color: 0xd7b3ff, gradientMap: gradientMap(), emissive: 0x7b3fbf, emissiveIntensity: 0.85 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.5, 7), wood);
  shaft.position.y = 0.62;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8), gold);
  collar.position.y = 1.36;
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), gem);
  head.position.y = 1.5;
  head.scale.set(1, 1.35, 1);
  g.add(shaft, collar, head);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function attachWeapon(root, weapon) {
  const hand = findBone(root, 'mixamorigRightHand');
  if (!hand) return;
  weapon.rotation.set(Math.PI * 0.08, 0, 0);
  weapon.position.set(0, 0.02, 0);
  hand.add(weapon);
  const ws = new THREE.Vector3();
  hand.getWorldScale(ws);
  if (ws.x > 0.0001) weapon.scale.multiplyScalar(0.92 / ws.x);
}

function setHeroWeapon(ix) {
  if (!hero) return;
  weaponIx = ((ix % WEAPONS.length) + WEAPONS.length) % WEAPONS.length;
  const spec = WEAPONS[weaponIx];
  const hand = findBone(hero.root, 'mixamorigRightHand');
  const off = findBone(hero.root, 'mixamorigLeftHand');
  for (const b of [hand, off]) {
    if (!b) continue;
    for (const c of b.children.slice()) if (c.isGroup) b.remove(c);
  }
  hero.weaponObjs = [];
  if (hand) {
    const w = spec.build();
    w.rotation.set(Math.PI * 0.08, 0, 0);
    w.position.set(0, 0.02, 0);
    hand.add(w);
    if (spec.upright) {
      // a long flat weapon (bow) reads as a hook when it inherits the rest
      // pose's wrist tilt, so counter-rotate it to stand upright in the body frame
      hero.root.updateMatrixWorld(true);
      const hq = new THREE.Quaternion();
      hand.getWorldQuaternion(hq);
      // explicit world basis: bow up = world up, bow out = hero's right, so the
      // arc always reads as a vertical bow from the follow camera
      const yw = hero.yaw || 0;
      const ax = new THREE.Vector3(Math.cos(yw), 0, -Math.sin(yw)).normalize();
      const ay = new THREE.Vector3(0, 1, 0);
      const az = new THREE.Vector3().crossVectors(ax, ay).normalize();
      const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, ay, az));
      w.quaternion.copy(hq.invert().multiply(want));
    }
    const ws = new THREE.Vector3();
    hand.getWorldScale(ws);
    if (ws.x > 0.0001) w.scale.multiplyScalar(0.92 / ws.x);
    w.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    saveGame();
    hero.weaponObjs.push(w);
  }
  if (spec.id === 'daggers' && off) {
    const w2 = spec.build();
    w2.rotation.set(Math.PI * 0.08, 0, 0);
    w2.position.set(0, 0.02, 0);
    off.add(w2);
    const ws2 = new THREE.Vector3();
    off.getWorldScale(ws2);
    if (ws2.x > 0.0001) w2.scale.multiplyScalar(0.92 / ws2.x);
    w2.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    hero.weaponObjs.push(w2);
  }
  applyWeaponGlow();
  refreshWeaponLabel();
}

function addBruteGear(root) {
  const head = findBone(root, 'mixamorigHead');
  const spine = findBone(root, 'mixamorigSpine2');
  const mk = (geo, color) => new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color, gradientMap: gradientMap() }));
  const ws = new THREE.Vector3();
  if (head) {
    const crest = mk(new THREE.BoxGeometry(0.06, 0.22, 0.3), 0x8a2f22);
    crest.position.set(0, 0.16, -0.02);
    head.add(crest);
    head.getWorldScale(ws);
    if (ws.x > 0.0001) crest.scale.multiplyScalar(0.92 / ws.x);
  }
  if (spine) {
    for (const side of [-1, 1]) {
      const pad = mk(new THREE.SphereGeometry(0.11, 10, 8), 0x3a2a24);
      pad.position.set(side * 0.2, 0.08, 0);
      pad.scale.set(1.2, 0.7, 1.1);
      spine.add(pad);
    }
    spine.getWorldScale(ws);
    if (ws.x > 0.0001) {
      for (const c of spine.children.slice(-2)) c.scale.multiplyScalar(0.92 / ws.x);
    }
  }
}

function tint(root, color) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (!m) return;
    const c = m.clone();
    c.color = new THREE.Color(color);
    o.material = c;
  });
}

// ---------------------------------------------------------------------------
// Camera rig
// ---------------------------------------------------------------------------
const cam = { yaw: 0, pitch: 0.13, dist: 5.1, target: new THREE.Vector3(0, 1.4, 20) };
const faceLight = new THREE.PointLight(0xffe6c4, 0.85, 6.5, 2);
faceLight.position.set(0, 0.25, -0.35);
camera.add(faceLight);
scene.add(camera);
let camInit = false;
const camRay = new THREE.Raycaster();
let camColliders = [];

function buildCamColliders() {
  camColliders = [];
  scene.traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position?.count > 300) camColliders.push(o);
  });
}

function updateCamera(dt) {
  const focus = hero ? hero.pos.clone().add(new THREE.Vector3(0, 1.3, 0)) : new THREE.Vector3(0, 1.4, 0);
  const k = camInit && !cam.snap ? 1 - Math.exp(-9 * dt) : 1;
  cam.target.lerp(focus, k);
  const cp = Math.cos(cam.pitch);
  const off = new THREE.Vector3(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp)
    .multiplyScalar(cam.dist);
  const want = cam.target.clone().add(off).add(fx.shakeOffset);
  if (cam.free) {
    camera.position.lerp(want, camInit && !cam.snap ? 1 - Math.exp(-14 * dt) : 1);
    camera.lookAt(cam.target.clone().add(new THREE.Vector3(0, 0.1, 0)));
    camInit = true;
    return;
  }
  if (!AUTO_DEMO && !cam.free && hero) {
    const now = performance.now();
    let nearFoe = false;
    for (const e of enemies) {
      if (!e.dead && e.pos.distanceTo(hero.pos) < 4.6) { nearFoe = true; break; }
    }
    if (now - (cam.userTouched || 0) > 1400) {
      const combat = nearFoe || hero.attacking;
      let target = null;
      if (combat) target = hero.yaw + 1.2;
      else if (hero.speed > 1.2) target = hero.yaw + Math.PI - 0.25;
      else target = hero.yaw + 0.7;
      if (target !== null) {
        let d = target - cam.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        cam.yaw += d * Math.min(1, dt * 1.6);
      }
    }
  }
  // keep the camera inside the street corridor so it never flies through a stall
  const hx = hero ? hero.pos.x : 0;
  const lateral = Math.max(-4.2, Math.min(4.2, want.x - hx));
  want.x = hx + lateral;
  const ground = heightAt(want.x, want.z) + 1.2;
  if (want.y < ground) want.y = ground;
  if (camColliders.length) {
    const dir = want.clone().sub(cam.target);
    const d = dir.length();
    camRay.set(cam.target, dir.clone().normalize());
    camRay.far = d;
    const hit = camRay.intersectObjects(camColliders, false)[0];
    if (hit) {
      const nd = Math.max(2.0, Math.min(d, hit.distance - 1.0));
      want.copy(cam.target).addScaledVector(dir.normalize(), nd);
    }
  }
  camera.position.lerp(want, camInit && !cam.snap ? 1 - Math.exp(-14 * dt) : 1);
  camera.lookAt(cam.target.clone().add(new THREE.Vector3(0, 0.1, 0)));
  camInit = true;
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const input = { x: 0, z: 0, run: false };
const keys = new Set();

function axis() {
  let x = 0;
  let z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  return { x, z };
}

window.addEventListener('keydown', (e) => {
  if (['Space', 'KeyJ', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
    e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Space') doJump();
  if (e.code === 'KeyJ') doAttack();
  if (e.code === 'KeyQ') castFire();
  if (e.code === 'KeyE') castBolt();
  const spellKeys = { Digit1: 'ice', Digit2: 'wind', Digit3: 'light', Digit4: 'shadow', Digit5: 'blood', Digit6: 'sound' };
  if (spellKeys[e.code]) castSpell(spellKeys[e.code]);
  if (e.code === 'KeyR') doUltimate();
  if (e.code === 'KeyX') setHeroWeapon(weaponIx + 1);
  if (e.code === 'KeyK') doParry();
  if (e.code === 'KeyM') mergeShards();
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.run = true;
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.run = false;
});

let dragging = false;
let lastX = 0;
let lastY = 0;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  cam.userTouched = performance.now();
  cam.yaw -= (e.clientX - lastX) * 0.005;
  cam.pitch = Math.max(-0.1, Math.min(0.95, cam.pitch + (e.clientY - lastY) * 0.004));
  lastX = e.clientX;
  lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => (dragging = false));
canvas.addEventListener('pointercancel', () => (dragging = false));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.userTouched = performance.now();
  cam.dist = Math.max(3.6, Math.min(16, cam.dist + e.deltaY * 0.006));
}, { passive: false });

const joy = document.getElementById('joy');
const knob = document.getElementById('joy-knob');
let joyId = null;
let joyVec = { x: 0, y: 0 };
if (joy) {
  const setKnob = (dx, dy) => (knob.style.transform = `translate(${dx}px, ${dy}px)`);
  joy.addEventListener('pointerdown', (e) => {
    joyId = e.pointerId;
    joy.setPointerCapture(e.pointerId);
  });
  joy.addEventListener('pointermove', (e) => {
    if (joyId !== e.pointerId) return;
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2 - 20;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    setKnob(dx, dy);
    joyVec = { x: dx / max, y: -dy / max };
  });
  const end = () => {
    joyId = null;
    joyVec = { x: 0, y: 0 };
    setKnob(0, 0);
  };
  joy.addEventListener('pointerup', end);
  joy.addEventListener('pointercancel', end);
}

const btnAttack = document.getElementById('btn-attack');
const btnJump = document.getElementById('btn-jump');
btnAttack?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  btnAttack.classList.add('press');
  doAttack();
});
btnAttack?.addEventListener('pointerup', () => btnAttack.classList.remove('press'));
btnJump?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  btnJump.classList.add('press');
  doJump();
});
btnJump?.addEventListener('pointerup', () => btnJump.classList.remove('press'));

for (const [id, fn] of [
  ['btn-fire', () => castFire()], ['btn-bolt', () => castBolt()], ['btn-spin', () => doSpin()], ['btn-ultimate', () => doUltimate()],
  ['btn-ice', () => castSpell('ice')], ['btn-wind', () => castSpell('wind')],
  ['btn-light', () => castSpell('light')], ['btn-shadow', () => castSpell('shadow')],
  ['btn-parry', () => doParry()],
  ['btn-weapon', () => setHeroWeapon(weaponIx + 1)],
]) {
  const el = document.getElementById(id);
  el?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.classList.add('press');
    fn();
  });
  el?.addEventListener('pointerup', () => el.classList.remove('press'));
}

function doParry() {
  if (hero && hero.parry()) fx.ring(hero.pos.clone(), 0xbfe8ff, 1.6);
}

function doJump() {
  if (hero && !hero.dead) hero.jump();
}
const cooldown = { fire: 0, bolt: 0, spin: 0 };

function castFire() {
  if (!hero || hero.dead || cooldown.fire > 0) return;
  cooldown.fire = 2.4;
  const from = hero.pos.clone().add(new THREE.Vector3(0, 1.35, 0)).addScaledVector(hero.forward, 0.6);
  fx.fireball(from, hero.forward, 4.6, (pos) => {
    fx.ring(pos, 0xff8a3a, 4.2);
    fx.sparks(pos, '#ffb04a');
    fx.sparks(pos, '#ff6a2a');
    fx.flash(0.22);
    fx.shake(0.2);
    for (const e of enemies) {
      if (e.dead) continue;
      if (e.pos.distanceTo(pos) < 3.8) {
        const dmg = 44 + Math.floor(Math.random() * 10);
        e.takeDamage(dmg, e.pos.clone().sub(pos).setY(0).normalize());
        fx.number(e.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '-' + dmg, '#ffb04a');
      }
    }
  });
}

function areaHit(center, radius, base, color, knock = 0.4) {
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.pos.distanceTo(center) < radius) {
      const dmg = base + Math.floor(Math.random() * 10);
      e.takeDamage(dmg, e.pos.clone().sub(center).setY(0).normalize().multiplyScalar(knock));
      fx.number(e.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '-' + dmg, color);
    }
  }
}

const SPELLS = {
  ice() {
    const at = hero.pos.clone().addScaledVector(hero.forward, 3.4);
    fx.spikes(at, 0xbfeaff);
    fx.ring(at, 0x8fd8ff, 3.4);
    fx.flash(0.16); fx.shake(0.12);
    areaHit(at, 3.6, 40, '#bfeaff', 0.2);
  },
  wind() {
    const at = hero.pos.clone().addScaledVector(hero.forward, 2.8);
    fx.vortex(at, 0xd8f0d0);
    fx.ring(at, 0xcfeacf, 4.4);
    fx.shake(0.1);
    areaHit(at, 4.2, 34, '#d8f0d0', 1.6);
  },
  light() {
    const at = hero.pos.clone().addScaledVector(hero.forward, 5.2);
    const top = at.clone().add(new THREE.Vector3(0, 9, 0));
    fx.beam(top, at.clone().add(new THREE.Vector3(0, 0.4, 0)), 0xfff2c0);
    fx.ring(at, 0xfff2c0, 3.6);
    fx.flash(0.4);
    areaHit(at, 3.4, 52, '#fff2c0', 0.3);
  },
  shadow() {
    const at = hero.pos.clone().addScaledVector(hero.forward, 3.0);
    fx.mist(at, 0x6a3a8a);
    fx.ring(at, 0x8a4ad0, 3.8);
    fx.shake(0.14);
    areaHit(at, 3.8, 46, '#c9a6ff', 0.5);
  },
  blood() {
    const at = hero.pos.clone().addScaledVector(hero.forward, 2.6);
    fx.mist(at, 0xa01f2a);
    fx.sparks(at, '#c0202c');
    fx.ring(at, 0xb0242c, 3.2);
    areaHit(at, 3.2, 58, '#ff8a8a', 0.3);
    if (hero) {
      hero.hp = Math.min(hero.maxHp, hero.hp + 8);
      fx.number(hero.pos.clone().add(new THREE.Vector3(0, 0.2, 0)), '+٨', '#8affa0');
    }
  },
  sound() {
    const at = hero.pos.clone().addScaledVector(hero.forward, 2.2);
    for (let i = 0; i < 3; i++) setTimeout(() => fx.ring(at, 0xe8e0ff, 3 + i * 2), i * 90);
    fx.flash(0.18); fx.shake(0.26);
    areaHit(at, 4.6, 30, '#e8e0ff', 1.1);
  },
};

function castSpell(name) {
  document.title = 'CALL ' + name + ' hero=' + !!hero + ' dead=' + (hero && hero.dead);
  if (!hero || hero.dead) return;
  if (cooldown[name] > 0) return;
  cooldown[name] = 3.2;
  try { SPELLS[name](); document.title += ' OK'; } catch (e) { document.title += ' ERR ' + e.message; }
}

function castBolt() {
  if (!hero || hero.dead || cooldown.bolt > 0) return;
  let target = null;
  let bd = Infinity;
  for (const e of enemies) {
    if (e.dead) continue;
    const d = e.pos.distanceTo(hero.pos);
    if (d < 16 && d < bd) {
      bd = d;
      target = e;
    }
  }
  if (!target) return;
  cooldown.bolt = 4;
  const top = target.pos.clone().add(new THREE.Vector3(0, 14, 0));
  fx.bolt(top, target.pos.clone().add(new THREE.Vector3(0, 1.1, 0)));
  fx.flash(0.3);
  fx.shake(0.24);
  fx.ring(target.pos.clone(), 0x9fd8ff, 3.2);
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.pos.distanceTo(target.pos) < 3.0) {
      const dmg = 58 + Math.floor(Math.random() * 12);
      e.takeDamage(dmg, new THREE.Vector3());
      fx.number(e.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '-' + dmg, '#bfe8ff');
      fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#bfe8ff');
    }
  }
}

function doUltimate() {
  if (!hero || hero.dead) return;
  if (!hero.actor.has('ultimate')) return;
  if (hero.attacking && hero.attackT < hero.attackDur * 0.6) return;
  hero.spinMode = false;
  hero.ultimateMode = true;
  hero.attacking = true;
  hero.attackT = 0;
  hero.hitDone = false;
  hero.attackDur = hero.actor.duration('ultimate', 1.25);
  hero.actor.play('ultimate', { fade: 0.08, once: true, clamp: true, timeScale: 1.25 });
}

function doSpin() {
  if (!hero || hero.dead) return;
  if (hero.spin()) fx.ring(hero.pos.clone(), 0xffd27a, 3.6);
}

function doAttack() {
  if (hero && !hero.dead) hero.attack();
}

function heroHit() {
  if (!hero) return;
  const spinning = hero.spinMode;
  const ultimate = hero.ultimateMode;
  const spec0 = WEAPONS[weaponIx];
  if (!spinning && !ultimate && (spec0.id === 'bow' || spec0.id === 'staff')) {
    spawnProjectile(spec0.id === 'bow' ? 'arrow' : 'orb');
    return;
  }
  fx.slash(hero.pos.clone(), hero.yaw, spinning ? 0xffd27a : ultimate ? 0xfff0c0 : WEAPONS[weaponIx].fx);
  if (spinning) fx.ring(hero.pos.clone(), 0xffd27a, 4.2);
  if (ultimate) {
    fx.ring(hero.pos.clone(), 0xfff0c0, 9);
    fx.ring(hero.pos.clone(), 0xffb04a, 6.5);
    fx.sparks(hero.pos.clone().add(new THREE.Vector3(0, 0.6, 0)), '#fff0c0');
    fx.flash(0.45);
    fx.shake(0.4);
  }
  const spec = spec0;
  const reach = ultimate ? 8 : spinning ? 4.2 : spec.reach;
  let landed = false;
  for (const e of enemies) {
    if (e.dead) continue;
    const to = new THREE.Vector3().subVectors(e.pos, hero.pos);
    to.y = 0;
    const d = to.length();
    if (d > reach) continue;
    const dir = to.clone().normalize();
    if (!spinning && !ultimate && dir.dot(hero.forward) < -0.2) continue;
    const wr = weaponDamageRange(spec);
    let dmg = ultimate ? 85 : spinning ? 52 : wr[0] + Math.floor(Math.random() * (wr[1] - wr[0] + 1));
    // close-quarters blow: a hand weapon landing inside 3.2 m hits 45% harder,
    // shoves the enemy back and staggers it
    const closeBlow = !ultimate && !spinning && d < 3.2;
    if (closeBlow) dmg = Math.round(dmg * 1.45);
    e.takeDamage(dmg, dir);
    if (closeBlow) {
      e.pos.addScaledVector(dir, 0.55);
      e.hitT = Math.max(e.hitT || 0, 0.35);
      fx.ring(e.pos.clone(), 0xffd9a0, 1.8);
      fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), '#fff0c0');
    }
    fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), '#ffd9a0');
    fx.number(e.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '-' + dmg, closeBlow ? '#ffe0a0' : '#ffd0a0');
    landed = true;
  }
  if (landed) {
    sfx('hit', 0.9);
    fx.shake(0.19);
    fx.stop(0.07);
    fx.flash(0.12);
  }
}

// a red ring under an enemy the instant it commits to a swing, so the player
// can read the attack and parry or step out of it
function enemyWindup(e) {
  fx.ring(e.pos.clone(), e.ranged ? 0xffa04a : 0xff5a4a, 1.7);
  if (e.ranged) fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), '#ffa04a');
}

function enemyHit(e) {
  if (!hero || hero.dead) return;
  if (hero.parryT > 0) {
    fx.sparks(hero.pos.clone().add(new THREE.Vector3(0, 1.25, 0)), '#bfe8ff');
    fx.ring(hero.pos.clone(), 0xbfe8ff, 2.2);
    fx.number(hero.pos.clone().add(new THREE.Vector3(0, 1.95, 0)), 'صدّ', '#bfe8ff');
    fx.shake(0.05);
    const push = new THREE.Vector3().subVectors(e.pos, hero.pos).setY(0).normalize();
    e.pos.addScaledVector(push, 0.9);
    e.attackCd = 1.5;
    e.hitT = 0.45;
    return;
  }
  if (hero.takeDamage(e.damage, e.pos)) {
    fx.sparks(hero.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), '#ff8f6b');
    fx.shake(0.1);
    fx.flash(0.15);
  }
}

// ---------------------------------------------------------------------------
// Progress save: level, weapon upgrades, shards and the wave survive a reload
// ---------------------------------------------------------------------------
const SAVE_KEY = 'harb.save.v1';

function saveGame() {
  if (!hero) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      level: hero.level,
      xp: hero.xp,
      xpMax: hero.xpMax,
      maxHp: hero.maxHp,
      weaponIx,
      weaponUp: weaponUp.slice(),
      shards: shardCount,
      wave,
      kills: cycle.kills,
    }));
  } catch (e) { /* private mode or a full quota: the game still runs */ }
}

function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Enemy health bars: constant screen size, hidden when far or behind cover
// ---------------------------------------------------------------------------
const barRay = new THREE.Raycaster();
let barT = 0;

function updateEnemyBars(dt) {
  barT -= dt;
  const checkOcclusion = barT <= 0;
  if (checkOcclusion) barT = 0.15;
  const sorted = enemies.filter((e) => e.hpBar && !e.dead).sort((a, b) => a.pos.distanceTo(camera.position) - b.pos.distanceTo(camera.position));
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.hpBar) continue;
    if (e.dead) { e.hpBar.visible = false; continue; }
    const d = e.pos.distanceTo(camera.position);
    if (d > 24) { e.hpBar.visible = false; e.barBlocked = false; continue; }
    // world size proportional to distance => constant size on screen
    e.hpBar.scale.setScalar(d * 0.062);
    if (checkOcclusion && sorted.indexOf(e) < 5) {
      const from = camera.position.clone();
      const to = e.pos.clone().add(new THREE.Vector3(0, 2.2, 0));
      const dir = to.clone().sub(from);
      const len = dir.length();
      dir.normalize();
      barRay.set(from, dir);
      barRay.far = len - 0.5;
      barRay.camera = camera; // sprites need it, and the bars are sprites
      const hits = barRay.intersectObjects(scene.children, true);
      let blocked = false;
      for (const h of hits) {
        if (h.distance > len - 0.5) break;
        if (h.object.isSprite) continue;
        let o = h.object;
        let own = false;
        while (o) { if (o === e.root) { own = true; break; } o = o.parent; }
        if (!own) { blocked = true; break; }
      }
      e.barBlocked = blocked;
    }
    e.hpBar.visible = !e.barBlocked;
  }
}

// ---------------------------------------------------------------------------
// Projectiles: the bow fires an arrow, the staff hurls an orb
// ---------------------------------------------------------------------------
const projectiles = [];

function makeArrowMesh() {
  const g = new THREE.Group();
  const wood = new THREE.MeshToonMaterial({ color: 0x8a5a2a, gradientMap: gradientMap() });
  const gold = new THREE.MeshToonMaterial({ color: 0xe8bd4c, gradientMap: gradientMap() });
  const feather = new THREE.MeshToonMaterial({ color: 0xfff4d8, gradientMap: gradientMap() });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 6), wood);
  shaft.rotation.x = Math.PI / 2;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 6), gold);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.56;
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 4), feather);
  fin.rotation.x = -Math.PI / 2;
  fin.position.z = -0.46;
  // a faint streak behind the shaft so the eye can follow it on a phone screen
  const trail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.005, 2.6, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xdcffe4, transparent: true, opacity: 0.34, depthWrite: false })
  );
  trail.rotation.x = -Math.PI / 2;
  trail.position.z = -1.5;
  g.add(shaft, tip, fin, trail);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeOrbMesh() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.17, 1),
    new THREE.MeshToonMaterial({ color: 0xe0c0ff, gradientMap: gradientMap(), emissive: 0x8a4fd0, emissiveIntensity: 1.4 })
  );
  const halo = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.27, 0),
    new THREE.MeshBasicMaterial({ color: 0xb98cff, transparent: true, opacity: 0.32 })
  );
  const trail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.02, 2.0, 7, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xc9a2ff, transparent: true, opacity: 0.28, depthWrite: false })
  );
  trail.rotation.x = -Math.PI / 2;
  trail.position.z = -1.15;
  g.add(core, halo, trail);
  return g;
}

function spawnProjectile(kind) {
  if (!hero || hero.dead) return;
  const spec = WEAPONS[weaponIx];
  const isArrow = kind === 'arrow';
  const mesh = isArrow ? makeArrowMesh() : makeOrbMesh();
  const dir = hero.forward.clone().setY(0).normalize();
  const from = hero.pos.clone().add(new THREE.Vector3(0, 1.15, 0)).addScaledVector(dir, 0.6);
  mesh.position.copy(from);
  mesh.rotation.y = Math.atan2(dir.x, dir.z);
  scene.add(mesh);
  projectiles.push({
    kind,
    mesh,
    dir,
    pos: from,
    speed: isArrow ? 34 : 15,
    life: isArrow ? 1.1 : 1.6,
    dmg: isArrow
      ? spec.dmg[0] + Math.floor(Math.random() * (spec.dmg[1] - spec.dmg[0] + 1))
      : 58 + Math.floor(Math.random() * 16),
  });
  fx.sparks(from, isArrow ? '#c8ffd8' : '#d7b3ff');
  sfx(isArrow ? 'arrow' : 'explode', isArrow ? 0.9 : 0.5);
}

function enemyThrow(e) {
  if (!hero || hero.dead) return;
  const from = e.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
  const to = hero.pos.clone().add(new THREE.Vector3(0, 1.05, 0));
  const dir = to.clone().sub(from).normalize();
  const mesh = makeOrbMesh();
  mesh.scale.setScalar(0.7);
  mesh.position.copy(from);
  scene.add(mesh);
  projectiles.push({
    kind: 'bolt',
    owner: 'enemy',
    mesh,
    dir,
    pos: from,
    speed: 13,
    life: 2.0,
    dmg: e.damage || 6,
  });
  fx.sparks(from, '#b98cff');
  sfx('arrow', 0.45);
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    // a fast arrow covers more than a metre per frame, so step the move in
    // small slices or it tunnels straight through the enemy it should hit
    const dist = p.speed * dt;
    const sub = Math.max(1, Math.ceil(dist / 0.3));
    let hit = null;
    if (p.owner === 'enemy') {
      for (let s = 0; s < sub && !hit; s++) {
        p.pos.addScaledVector(p.dir, dist / sub);
        if (hero && !hero.dead) {
          const chest = hero.pos.clone().add(new THREE.Vector3(0, 1.05, 0));
          if (chest.distanceTo(p.pos) < 0.9) hit = 'hero';
        }
      }
      p.mesh.position.copy(p.pos);
      if (!hit && p.life > 0) continue;
      if (hit) {
        hero.takeDamage(p.dmg, p.pos.clone());
        fx.sparks(p.pos.clone(), '#b98cff');
        fx.number(hero.pos.clone().add(new THREE.Vector3(0, 1.9, 0)), '-' + p.dmg, '#d7b3ff');
        fx.shake(0.08);
        sfx('hit', 0.5);
      }
      scene.remove(p.mesh);
      p.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      projectiles.splice(i, 1);
      continue;
    }
    for (let s = 0; s < sub && !hit; s++) {
      p.pos.addScaledVector(p.dir, dist / sub);
      for (const e of enemies) {
        if (e.dead) continue;
        const chest = e.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
        if (chest.distanceTo(p.pos) < (p.kind === 'arrow' ? 0.95 : 1.25)) {
          hit = e;
          break;
        }
      }
    }
    p.mesh.position.copy(p.pos);
    if (p.kind === 'orb') {
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 7;
    }
    if (!hit && p.life > 0) continue;
    const at = p.pos.clone();
    if (hit && p.kind === 'arrow') {
      hit.takeDamage(p.dmg, p.dir.clone());
      fx.number(hit.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '-' + p.dmg, '#d8ffd8');
      fx.sparks(at, '#d8ffd8');
      sfx('hit', 0.8);
      fx.shake(0.06);
    } else if (hit) {
      fx.ring(at, 0xd7b3ff, 3.4);
      fx.flash(0.22);
      sfx('explode', 1);
      sfx('hit', 0.6);
      fx.shake(0.16);
      for (const e of enemies) {
        if (e.dead) continue;
        if (e.pos.distanceTo(at) < 2.6) {
          const d = 52 + Math.floor(Math.random() * 18);
          e.takeDamage(d, e.pos.clone().sub(at).setY(0).normalize());
          fx.number(e.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '-' + d, '#d7b3ff');
          fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#d7b3ff');
        }
      }
    } else {
      fx.sparks(at, p.kind === 'arrow' ? '#c8ffd8' : '#d7b3ff');
    }
    scene.remove(p.mesh);
    p.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    projectiles.splice(i, 1);
  }
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toAr = (n) => String(Math.round(n)).replace(/[0-9]/g, (d) => AR[+d]);
const hpFill = document.getElementById('hp-fill');
const hpLabel = document.getElementById('hp-label');
const xpFill = document.getElementById('xp-fill');
const enemyBar = document.getElementById('enemy-bar');
const enemyFill = document.getElementById('enemy-fill');
const enemyName = enemyBar?.querySelector('.nm');
const tmpV = new THREE.Vector3();

const parryBtn = document.getElementById('btn-parry');
const fireBtn = document.getElementById('btn-fire');
const fireCdText = fireBtn ? fireBtn.querySelector('.cdtext') : null;

function updateHUD() {
  if (!hero) return;
  if (parryBtn) {
    const cd = hero.parryCd || 0;
    if (cd > 0) {
      parryBtn.classList.add('cooling');
      parryBtn.style.setProperty('--cd', Math.min(1, cd / 0.95).toFixed(3));
    } else {
      parryBtn.classList.remove('cooling');
    }
  }
  if (fireBtn) {
    if (cooldown.fire > 0) {
      fireBtn.classList.add('cooling');
      fireBtn.style.setProperty('--cd', (cooldown.fire / 2.4).toFixed(3));
      if (fireCdText) fireCdText.textContent = toAr(Math.ceil(cooldown.fire));
    } else {
      fireBtn.classList.remove('cooling');
    }
  }
  hpFill.style.transform = `scaleX(${Math.max(0, hero.hp / hero.maxHp)})`;
  hpLabel.textContent = `${toAr(hero.hp)} / ${toAr(hero.maxHp)}`;
  xpFill.style.transform = `scaleX(${Math.min(1, hero.xp / hero.xpMax)})`;
  let best = null;
  let bestD = Infinity;
  for (const e of enemies) {
    if (e.dead) continue;
    const d = e.pos.distanceTo(hero.pos);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  if (best && bestD < 18) {
    tmpV.copy(best.pos).add(new THREE.Vector3(0, 2.35, 0)).project(camera);
    enemyBar.style.opacity = '1';
    enemyBar.style.left = (tmpV.x * 0.5 + 0.5) * window.innerWidth + 'px';
    enemyBar.style.top = (-tmpV.y * 0.5 + 0.5) * window.innerHeight + 'px';
    enemyFill.style.transform = `scaleX(${Math.max(0, best.hp / best.maxHp)})`;
    if (enemyName) enemyName.textContent = best.name;
  } else {
    enemyBar.style.opacity = '0';
  }
}

// ---------------------------------------------------------------------------
// Demo timeline
// ---------------------------------------------------------------------------
const demo = {
  t: 0,
  once: new Set(),
  update(dt) {
    const t = (this.t += dt);
    const fire = (key, at) => {
      if (t >= at && !this.once.has(key)) {
        this.once.add(key);
        return true;
      }
      return false;
    };
    input.x = 0;
    input.z = 0;
    input.run = false;

    if (hero && t >= 2.5) {
      let best = null;
      let bd = Infinity;
      for (const e of enemies) {
        if (e.dead) continue;
        const d = e.pos.distanceTo(hero.pos);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best && bd < 9) {
        const want = Math.atan2(best.pos.x - hero.pos.x, best.pos.z - hero.pos.z);
        let d = want - hero.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        hero.yaw += d * Math.min(1, dt * 7);
      }
    }

    cam.free = false;
    cam.snap = t < 3.4;
    let foeAng = Math.PI;
    if (hero) {
      let best = null, bd = Infinity;
      for (const e of enemies) {
        if (e.dead) continue;
        const d = e.pos.distanceTo(hero.pos);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) foeAng = Math.atan2(best.pos.x - hero.pos.x, best.pos.z - hero.pos.z);
    }
    const sideSign = (hero ? hero.pos.x : 0) < 0 ? -1 : 1;
    const SIDE = 0.85 * sideSign;
    let yawTarget = foeAng + SIDE;
    if (t < 0.6) {
      cam.pitch = 0.05;
      cam.dist = 3.1;
      yawTarget = Math.PI - 0.36;
    } else if (t < 1.9) {
      cam.pitch = 0.06;
      cam.dist = 3.3;
      yawTarget = Math.PI - 0.34;
      input.z = 1;
    } else if (t < 3.4) {
      cam.pitch = 0.15;
      cam.dist = 6.6;
      yawTarget = 0.18;
      input.z = 1;
      input.run = true;
    } else if (t < 4.4) {
      cam.pitch = 0.12;
      cam.dist = 5.2;
      yawTarget = foeAng + SIDE;
    } else if (t < 5.1) {
      cam.pitch = 0.11;
      cam.dist = 5.1;
      yawTarget = foeAng + SIDE + 0.06;
      if (fire('ice', 4.4)) castSpell('ice');
    } else if (t < 6.0) {
      cam.pitch = 0.12;
      cam.dist = 5.2;
      yawTarget = foeAng + SIDE - 0.1;
      if (fire('wind', 5.25)) castSpell('wind');
    } else if (t < 6.9) {
      cam.pitch = 0.12;
      cam.dist = 5.1;
      yawTarget = foeAng + SIDE + 0.14;
      if (fire('light', 6.1)) castSpell('light');
    } else if (t < 7.8) {
      cam.pitch = 0.11;
      cam.dist = 5.0;
      yawTarget = foeAng + SIDE - 0.06;
      if (fire('shadow', 6.95)) castSpell('shadow');
    } else if (t < 8.6) {
      cam.pitch = 0.11;
      cam.dist = 5.0;
      yawTarget = foeAng + SIDE + 0.04;
      if (fire('hurt', 7.8) && hero) hero.takeDamage(18);
      if (fire('sound', 7.9)) castSpell('sound');
    } else if (t < 9.8) {
      cam.pitch = 0.10;
      cam.dist = 4.9;
      yawTarget = foeAng + SIDE;
      if (fire('blood', 8.65)) castSpell('blood');
    } else {
      cam.free = true;
      cam.yaw = 0.42 + (t - 9.8) * 0.16;
      cam.pitch = 0.52;
      cam.dist = 14.0;
    }
    if (!cam.free) {
      let d = yawTarget - cam.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      cam.yaw += d * Math.min(1, dt * 2.2);
    }
  },
};

// ---------------------------------------------------------------------------
// Skill pages
// ---------------------------------------------------------------------------
const PAGES = ['page-1', 'page-2'];
let skillPage = 0;
try {
  const saved = parseInt(localStorage.getItem('skillPage') || '0', 10);
  if (saved >= 0 && saved < PAGES.length) skillPage = saved;
} catch (e) {}

function applySkillPage() {
  PAGES.forEach((id, i) => {
    const el = document.getElementById(id);
    if (el) el.hidden = i !== skillPage;
  });
  document.querySelectorAll('#page-dots i').forEach((d, i) => d.classList.toggle('on', i === skillPage));
  try { localStorage.setItem('skillPage', String(skillPage)); } catch (e) {}
}

function wireSkillPages() {
  applySkillPage();
  const next = document.getElementById('page-next');
  if (next) next.addEventListener('click', () => {
    skillPage = (skillPage + 1) % PAGES.length;
    applySkillPage();
  });
}

// ---------------------------------------------------------------------------
// Chapters — real chapter names from «وادي السراج», one zone each
// ---------------------------------------------------------------------------
const CHAPTERS = [
  { idx: 'الأول', name: 'بذرة الحكاية', z: 20, r: 9 },
  { idx: 'الثاني', name: 'عهد المؤسسين', z: 9, r: 8 },
  { idx: 'الثالث', name: 'ولادة أركان', z: -2, r: 8 },
  { idx: 'الرابع', name: 'السرداب', z: -16, r: 9 },
  { idx: 'الخامس', name: 'الوثائق', z: -28, r: 9 },
  { idx: 'السادس', name: 'الانقسام', z: -42, r: 10 },
];
let chapterIx = 0;

const cycle = { chapter: 0, kills: 0, need: 4, bossAlive: false, boss: null };
let spawnEnemyRef = null;
const bossRigs = [];
let bossRigIx = 0;
const gifts = [];

function chapterPill() {
  const c = CHAPTERS[cycle.chapter % CHAPTERS.length];
  const round = Math.floor(cycle.chapter / CHAPTERS.length) + 1;
  const extra = round > 1 ? ` · دورة ${toAr(round)}` : '';
  return `الفصل ${c.idx} · <b>${c.name}</b>${extra} · <span id="ch-kills">${toAr(cycle.kills)}/${toAr(cycle.need)}</span>`;
}

function refreshChapterHud() {
  const el = document.getElementById('chapter');
  if (el) el.innerHTML = chapterPill();
}

function spawnBoss() {
  if (!spawnEnemyRef || !hero) return null;
  const fwd = hero.forward.clone().setY(0);
  if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
  fwd.normalize();
  const pos = hero.pos.clone().addScaledVector(fwd, 7.5);
  pos.y = heightAt(pos.x, pos.z);
  const c = CHAPTERS[cycle.chapter % CHAPTERS.length];
  const rig = bossRigs.length ? bossRigs[bossRigIx % bossRigs.length] : null;
  bossRigIx += 1;
  const e = spawnEnemyRef({
    pos,
    rig,
    tint: 0x6a2430,
    cloak: 0x2a0f16,
    trim: 0xd8a83c,
    weapon: 'axe',
    name: 'زعيم الفصل ' + c.idx,
    speed: 1.2,
    brute: true,
    boss: true,
  });
  cycle.bossAlive = true;
  cycle.boss = e;
  mergeToast('ظهر زعيم الفصل ' + c.idx);
  fx.ring(e.pos.clone(), 0xb0242c, 6.0);
  fx.sparks(e.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ffb08a');
  fx.shake(0.3);
  return e;
}

function spawnGift(pos) {
  if (!pos || !isFinite(pos.x) || !isFinite(pos.z)) {
    const fwd = hero ? hero.forward.clone().setY(0) : new THREE.Vector3(0, 0, -1);
    if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
    fwd.normalize();
    pos = (hero ? hero.pos.clone() : new THREE.Vector3()).addScaledVector(fwd, 2.6);
  }
  if (hero) {
    const away = new THREE.Vector3().subVectors(hero.pos, pos).setY(0);
    if (away.lengthSq() > 0.001) {
      away.normalize();
      pos = pos.clone().add(new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(1.25));
      pos.y = heightAt(pos.x, pos.z);
    }
  }
  const g = new THREE.Group();
  const wood = new THREE.MeshToonMaterial({ color: 0x8a5424, gradientMap: gradientMap() });
  const gold = new THREE.MeshToonMaterial({ color: 0xf5c94f, gradientMap: gradientMap() });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.4), wood);
  body.position.y = 0.17;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.44), wood);
  lid.position.y = 0.41;
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.055, 0.45), gold);
  band.position.y = 0.335;
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.37, 0.42), gold);
  strap.position.y = 0.185;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.055, 0),
    new THREE.MeshToonMaterial({ color: 0xfff0bf, gradientMap: gradientMap(), emissive: 0xffb020, emissiveIntensity: 0.55 })
  );
  gem.position.y = 0.52;
  gem.scale.set(1, 1.35, 1);
  for (const m of [body, lid, band, strap, gem]) {
    m.castShadow = true;
    g.add(m);
  }
  g.position.set(pos.x, heightAt(pos.x, pos.z) + 0.02, pos.z);
  g.scale.setScalar(1.75);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
  gifts.push({ g, gem, t: Math.random() * 3 });
  fx.ring(pos.clone(), 0xffd27a, 1.5);
  return g;
}

function updateGifts(dt) {
  for (let i = gifts.length - 1; i >= 0; i--) {
    const it = gifts[i];
    it.t += dt;
    it.g.rotation.y += dt * 0.85;
    if (it.gem) { it.gem.rotation.y -= dt * 2.2; it.gem.position.y = 0.52 + Math.sin(it.t * 2.6) * 0.025; }
    it.g.position.y = heightAt(it.g.position.x, it.g.position.z) + 0.02 + Math.sin(it.t * 2.1) * 0.05;
    if (!hero || hero.dead) continue;
    const d = Math.hypot(it.g.position.x - hero.pos.x, it.g.position.z - hero.pos.z);
    if (!isFinite(d) || d > 1.9) continue;
    scene.remove(it.g);
    gifts.splice(i, 1);
    hero.awardXp(150);
    shardCount += 3;
    hero.hp = hero.maxHp;
    refreshWeaponLabel();
    mergeToast('هدية الفصل: +' + toAr(3) + ' شظايا · خبرة · صحة كاملة');
    fx.ring(hero.pos.clone(), 0xffd27a, 4.2);
    fx.sparks(hero.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), '#ffe6a8');
    cycle.chapter += 1;
    cycle.kills = 0;
    cycle.need = Math.min(8, cycle.need + 1);
    refreshChapterHud();
  }
}

let spawnTimer = 0;
let wave = 1;
let waveKills = 0;

function refreshWaveHud() {
  const el = document.getElementById('wave');
  if (el) el.textContent = 'الموجة ' + toAr(wave);
}

function spawnWaveBatch(n) {
  if (!spawnEnemyRef || !hero) return;
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const r = 9 + Math.random() * 4;
    const pos = new THREE.Vector3(hero.pos.x + Math.cos(ang) * r, 0, hero.pos.z + Math.sin(ang) * r);
    pos.y = heightAt(pos.x, pos.z);
    const k = GRUNT_KINDS[Math.floor(Math.random() * GRUNT_KINDS.length)];
    spawnEnemyRef({ pos, ...k, speed: k.speed || 1.4, aggroOnHit: true });
  }
}
// three kinds: a swordsman, a thrower that keeps its distance, and a slow
// heavy brute with a big health pool
const GRUNT_KINDS = [
  { tint: 0x6a4a3a, cloak: 0x2a1a14, trim: 0x8a6a2f, weapon: 'sword', name: 'حارس الظل',
    hp: 105, damage: 7, speed: 1.4 },
  { tint: 0x2a4a6a, cloak: 0x14202e, trim: 0x4a8ab0, weapon: 'sword', name: 'رامي الظل',
    hp: 80, damage: 6, speed: 1.7, ranged: true },
  { tint: 0x3a2a1a, cloak: 0x1a120a, trim: 0x8a2f22, weapon: 'axe', name: 'العملاق',
    hp: 260, damage: 14, speed: 0.85, brute: true, scale: 1.3 },
];

/**
 * Keep the street populated and tidy: the chapter loop needs grunts to kill
 * for the counter, so refill up to four whenever the player clears them, and
 * drop long-dead bodies out of the scene so the array does not grow forever.
 */
function maintainEnemies(dt) {
  if (!hero || !spawnEnemyRef) return;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.dead && !e.isBoss && e.deadT > 7) {
      scene.remove(e.root);
      deadSeen.delete(e);
      enemies.splice(i, 1);
    }
  }
  spawnTimer -= dt;
  if (spawnTimer > 0) return;
  spawnTimer = 2.6;
  const alive = enemies.filter((e) => !e.dead && !e.isBoss).length;
  if (alive >= 4) return;
  const ang = Math.random() * Math.PI * 2;
  const r = 8 + Math.random() * 4;
  const pos = new THREE.Vector3(hero.pos.x + Math.cos(ang) * r, 0, hero.pos.z + Math.sin(ang) * r);
  pos.y = heightAt(pos.x, pos.z);
  const k = GRUNT_KINDS[Math.floor(Math.random() * GRUNT_KINDS.length)];
  spawnEnemyRef({ pos, ...k, speed: k.speed || 1.4, aggroOnHit: true });
}

function onEnemyDeath(e) {
  dropShard(e.pos.clone());
  if (hero) hero.awardXp(e.isBoss ? 220 : 45);
  if (e.isBoss) {
    cycle.bossAlive = false;
    cycle.boss = null;
    spawnGift(e.pos.clone());
    mergeToast('زعيم الفصل وقع — خد الهدية');
  } else {
    cycle.kills += 1;
    refreshChapterHud();
    waveKills += 1;
    if (waveKills >= 3 + wave) {
      waveKills = 0;
      wave += 1;
      refreshWaveHud();
      mergeToast('الموجة ' + toAr(wave));
      fx.ring(hero.pos.clone(), 0xffd27a, 4.2);
      spawnWaveBatch(2 + wave);
      saveGame();
    }
    if (!cycle.bossAlive && cycle.kills >= cycle.need) spawnBoss();
  }
}

function chapterLabel(i) {
  const c = CHAPTERS[i];
  return `الفصل ${c.idx} · <b>${c.name}</b>`;
}

function plaqueTexture(text) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 160;
  const g = cv.getContext('2d');
  g.fillStyle = '#3a2416'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#c9a24a'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#f0d9a8';
  g.font = 'bold 62px "Amiri", "Noto Naskh Arabic", serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.direction = 'rtl';
  g.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildChapterPlaques() {
  const woodMat = new THREE.MeshToonMaterial({ color: 0x4a3320, gradientMap: gradientMap() });
  for (const c of CHAPTERS) {
    const g = new THREE.Group();
    const y = heightAt(9.2, c.z);
    for (const dz of [-1.05, 1.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.9, 8), woodMat);
      post.position.set(0, 1.45, dz);
      post.castShadow = true;
      g.add(post);
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.75),
      new THREE.MeshBasicMaterial({ map: plaqueTexture(c.name), side: THREE.DoubleSide })
    );
    sign.position.set(0, 2.55, 0);
    sign.rotation.y = -Math.PI / 2;
    g.add(sign);
    g.position.set(9.2, y, c.z);
    scene.add(g);
  }
}

const CAM_PATH = [
  [0, 25.06, 3.0],
  [0, 20, 2.0],
  [2.15, 26.81, 3.0],
  [3, 27.5, 3.0],
  [1.25, 26.15, 3.0],
  [-0.2, 18.9, 2.0],
  [0.96, 25.24, 3.0],
  [-0.38, 17.89, 2.0],
  [0.71, 23.92, 3.0],
  [-0.57, 16.87, 2.0],
  [0.53, 22.9, 3.0],
  [-0.76, 15.84, 2.0],
  [0.34, 21.88, 3.0],
  [-0.94, 14.82, 2.0],
  [0.16, 20.85, 3.0],
  [-1.13, 13.8, 2.0],
  [-0.03, 19.83, 3.0],
  [-1.31, 12.77, 2.0],
  [-0.22, 18.81, 3.0],
  [-1.5, 11.75, 2.0],
  [-0.4, 17.78, 3.0],
  [-1.69, 10.73, 2.0],
  [-0.57, 16.86, 3.0],
  [-1.86, 9.78, 2.0],
  [1.11, 14.19, 3.0],
  [1.81, 13.32, 3.0],
  [2.02, 12.36, 3.0],
  [2.78, 17.78, 3.0],
  [3.06, 19.31, 3.0],
  [3.51, 20.11, 3.0],
  [4.43, 19.67, 3.0],
  [5.28, 19.09, 3.0],
  [6.19, 18.35, 3.0],
];
function buildStreetProps() {
  const wood = new THREE.MeshToonMaterial({ color: 0x6b4a2a, gradientMap: gradientMap() });
  const dark = new THREE.MeshToonMaterial({ color: 0x4a3320, gradientMap: gradientMap() });
  const sackM = new THREE.MeshToonMaterial({ color: 0xb99a6a, gradientMap: gradientMap() });
  const vegCols = [0xc0392b, 0xd9a441, 0x5a8a3a, 0x8a5a2a, 0x9b4b8a];
  let seed = +(new URLSearchParams(location.search).get('propSeed') || 1234) >>> 0;
  const rndRaw = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rnd = (a, b) => a + rndRaw() * (b - a);
  const clearOf = (x, z) => {
    // keep a clear band around the demo camera + hero path
    for (const [px, pz, pr] of CAM_PATH) {
      if ((px - x) * (px - x) + (pz - z) * (pz - z) < pr * pr) return false;
    }
    return true;
  };
  const spots = [];
  for (let z = 17; z > -46; z -= 3.6) {
    const side = rndRaw() < 0.5 ? -1 : 1;
    const x = side * rnd(2.2, 5.2);
    const zz = z + rnd(-0.8, 0.8);
    if (!clearOf(x, zz)) continue;
    spots.push([x, zz]);
  }
  window.__propSpots = spots;
  for (const [x, z] of spots) {
    const g = new THREE.Group();
    const y = heightAt(x, z);
    g.position.set(x, y, z);
    g.rotation.y = rnd(0, Math.PI * 2);
    const kind = Math.random();
    if (kind < 0.4) {
      // cart
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.9), wood);
      bed.position.y = 0.62; bed.castShadow = true; g.add(bed);
      for (const dz of [-0.42, 0.42]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 12), dark);
        wheel.position.set(0.45, 0.34, dz); wheel.rotation.y = Math.PI / 2; wheel.castShadow = true; g.add(wheel);
      }
      for (let i = 0; i < 3; i++) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.5), wood);
        crate.position.set(-0.5 + i * 0.5, 0.83, rnd(-0.2, 0.2)); crate.castShadow = true; g.add(crate);
        const veg = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshToonMaterial({ color: vegCols[i % vegCols.length], gradientMap: gradientMap() }));
        veg.position.copy(crate.position); veg.position.y += 0.2; veg.scale.y = 0.8; g.add(veg);
      }
      for (const dx of [-0.55, 0.55]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), wood);
        bar.position.set(dx, 0.9, 0); bar.rotation.z = 0; g.add(bar);
      }
    } else if (kind < 0.75) {
      // stacked crates
      for (let i = 0; i < 3; i++) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.5), i % 2 ? wood : dark);
        crate.position.set(rnd(-0.15, 0.15), 0.17 + i * 0.35, rnd(-0.15, 0.15));
        crate.rotation.y = rnd(-0.2, 0.2);
        crate.castShadow = true; g.add(crate);
      }
    } else {
      // sacks
      for (let i = 0; i < 3; i++) {
        const sack = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), sackM);
        sack.position.set(rnd(-0.35, 0.35), 0.22, rnd(-0.3, 0.3));
        sack.scale.set(1, 0.85, 1); sack.castShadow = true; g.add(sack);
      }
    }
    scene.add(g);
  }
}

function updateChapter() {
  if (!hero) return;
  const hz = hero.root.position.z;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < CHAPTERS.length; i++) {
    const d = Math.abs(hz - CHAPTERS[i].z);
    if (d < CHAPTERS[i].r && d < bestD) { best = i; bestD = d; }
  }
  if (best >= 0 && best !== chapterIx) chapterIx = best;
}

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
let time = 0;
const spellParam = new URLSearchParams(location.search).get('spell');
const spellAt = parseFloat(new URLSearchParams(location.search).get('spellAt') || '1.8');
let spellFired = false;

function tick(dt, draw = true) {
  time += dt;
  if (CAPTURE && spellParam && !spellFired && time > spellAt) {
    spellFired = true;
    castSpell(spellParam);
  }
  if (AUTO_DEMO && hero) demo.update(dt);
  else {
    const a = axis();
    input.x = a.x;
    input.z = a.z;
    if (joyVec.x || joyVec.y) {
      input.x = joyVec.x;
      input.z = joyVec.y;
    }
  }

  let actorDt = dt;
  if (fx.hitstop > 0) {
    fx.hitstop -= dt;
    actorDt = dt * 0.12;
  }

  cam.basisYaw = AUTO_DEMO ? 0.18 : cam.yaw;
  if (hero) hero.update(actorDt, input, cam.basisYaw, { onHit: heroHit });
  for (const e of enemies) e.update(actorDt, hero, { onEnemyHit: enemyHit, onEnemyThrow: enemyThrow, onEnemyWindup: enemyWindup });
  updateShards(dt);
  updateGifts(dt);
  updateProjectiles(dt);
  updateEnemyBars(dt);
  for (const e of enemies) {
    if (e.dead && !deadSeen.has(e)) { deadSeen.add(e); onEnemyDeath(e); }
    else if (!e.dead && deadSeen.has(e)) deadSeen.delete(e);
  }
  maintainEnemies(dt);

  if (hero && hero.dead) {
    hero.deadT = (hero.deadT || 0) + dt;
    if (hero.deadT > 2.4) {
      hero.deadT = 0;
      hero.revive();
    }
  }

  cooldown.fire = Math.max(0, cooldown.fire - dt);
  cooldown.bolt = Math.max(0, cooldown.bolt - dt);
  for (const k of ['ice', 'wind', 'light', 'shadow', 'blood', 'sound']) cooldown[k] = Math.max(0, (cooldown[k] || 0) - dt);
  for (const n of npcs) n.actor.update(dt);
  fx.update(dt);
  world?.update(dt, time);
  updateCloth(time, dt);
  updateChapter();
  updateCamera(dt);
  updateHUD();
  if (draw) renderer.render(scene, camera);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  tick(dt, true);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
const readyPromise = (async () => {
  const envKeys = Object.keys(ENV_FILES);
  const jobs = [
    loader.loadAsync(MODEL_DIR + 'Soldier.glb'),
    loader.loadAsync(MODEL_DIR + 'Xbot.glb'),
    loader.loadAsync(MODEL_DIR + 'anim/One_Hand_Sword_Combo.glb'),
    loader.loadAsync(MODEL_DIR + 'anim/Stable_Sword_Outward_Slash.glb'),
    loader.loadAsync(MODEL_DIR + 'anim/Great_Sword_High_Spin_Attack.glb'),
    loader.loadAsync(MODEL_DIR + 'anim/Great_Sword_Impact.glb'),
    loader.loadAsync(MODEL_DIR + 'anim/Jumping.glb'),
    loader.loadAsync(MODEL_DIR + 'anim/Dying.glb'),
    ...envKeys.map((k) => loader.loadAsync(ENV_DIR + ENV_FILES[k])),
  ];
  const [soldierGltf, xbotGltf, attackGltf, attack2Gltf, spinGltf, ultGltf, jumpGltf, dyingGltf, ...envGltfs] = await Promise.all(jobs);
  const env = {};
  envKeys.forEach((k, i) => (env[k] = envGltfs[i].scene));
  for (const k of envKeys) {
    toonifyObject(env[k], { rimColor: 0xffc48a, rimStrength: 0.12 });
    addOutline(env[k], k.startsWith('cloud') ? 0 : 0.02);
  }

  world = buildWorld(scene, env, sunDir);

  // ---- hero ------------------------------------------------------------
  const heroRoot = soldierGltf.scene;
  toonifyObject(heroRoot, { rimColor: 0xffc78a, rimStrength: 0.4 });
  tint(heroRoot, 0x9aa0b4);
  addOutline(heroRoot, 0.006, 0x120a06);
  dressHero(heroRoot, { navy: 0x1b2450, trim: 0xd8a83c, noHood: true });
  const wp = params.get('weapon');
  if (wp !== null) setTimeout(() => setHeroWeapon(parseInt(wp, 10) || 0), 0);

  const heroClips = soldierClips(soldierGltf.animations);
  const atk = mixamoClip(attackGltf, 'attack', heroRoot);
  const atk2 = mixamoClip(attack2Gltf, 'attack2', heroRoot);
  const spinClip = mixamoClip(spinGltf, 'spin', heroRoot);
  const ultClip = mixamoClip(ultGltf, 'ultimate', heroRoot);
  const jmp = mixamoClip(jumpGltf, 'jump', heroRoot);
  const die = mixamoClip(dyingGltf, 'death', heroRoot);
  for (const c of [atk, atk2, spinClip, ultClip, jmp, die]) if (c) heroClips.push(c);

  hero = new Hero({ scene: heroRoot, animations: heroClips });
  hero.pos.set(0, 0, 20);
  hero.root.position.copy(hero.pos);
  scene.add(hero.root);
  hero.level = 1;
  hero.xp = 0;
  hero.xpMax = 120;
  hero.awardXp = (n) => {
    hero.xp += n;
    while (hero.xp >= hero.xpMax) {
      hero.xp -= hero.xpMax;
      hero.level += 1;
      hero.xpMax = Math.round(hero.xpMax * 1.3);
      hero.maxHp += 8;
      hero.hp = hero.maxHp;
      fx.number(hero.pos.clone().add(new THREE.Vector3(0, 2.25, 0)), 'المستوى ' + toAr(hero.level), '#ffe08a');
      fx.ring(hero.pos.clone(), 0xffe08a, 3.4);
      fx.flash(0.18);
    }
    refreshWeaponLabel();
    saveGame();
  };
  const saved = readSave();
  if (saved) {
    hero.level = saved.level || 1;
    hero.xp = saved.xp || 0;
    hero.xpMax = saved.xpMax || hero.xpMax;
    hero.maxHp = saved.maxHp || hero.maxHp;
    hero.hp = hero.maxHp;
    if (Array.isArray(saved.weaponUp)) {
      for (let i = 0; i < weaponUp.length; i++) {
        if (saved.weaponUp[i]) weaponUp[i] = saved.weaponUp[i];
      }
    }
    shardCount = saved.shards || 0;
    wave = saved.wave || 1;
    if (saved.kills) cycle.kills = saved.kills;
    refreshWaveHud();
    refreshWeaponLabel();
  }
  hero.awardXp(0);

  // ---- enemies: same human rig, different gear --------------------------
  const enemySpecs = [
    { pos: new THREE.Vector3(0, 0, 0), tint: 0x7a4a2c, cloak: 0x3a2314, trim: 0x8a2f22, weapon: 'sword', name: 'حارس الظل', speed: 1.0 },
    { pos: new THREE.Vector3(0.4, 0, -3.5), tint: 0x707a86, weapon: 'spear', name: 'الحارس الحديدي', speed: 1.3, model: 'robot' },
    { pos: new THREE.Vector3(-0.4, 0, -7.5), tint: 0x3a4a34, cloak: 0x16241a, trim: 0xb8442f, weapon: 'axe', name: 'فارس الفأس', speed: 1.6, brute: true },
    { pos: new THREE.Vector3(2.2, 0, -6.5), tint: 0x6a4a3a, cloak: 0x2a1a14, trim: 0x8a6a2f, weapon: 'sword', name: 'حارس الظل', speed: 1.4 },
    { pos: new THREE.Vector3(-2.6, 0, -8.5), tint: 0x44505a, cloak: 0x1a2028, trim: 0x7a8a9a, weapon: 'spear', name: 'رمّاح الظل', speed: 1.4 },
    { pos: new THREE.Vector3(0.2, 0, -10.5), tint: 0x5a3f52, cloak: 0x241a2a, trim: 0x9a4a6a, weapon: 'axe', name: 'فارس الفأس', speed: 1.4 },
  ];
  if (AUTO_DEMO) {
    enemySpecs.push(
      { pos: new THREE.Vector3(1.6, 0, 10.5), tint: 0x6a5a3a, cloak: 0x2a2010, trim: 0xa07a2f, weapon: 'sword', name: 'حارس المدخل', speed: 0 },
      { pos: new THREE.Vector3(-1.8, 0, 8.5), tint: 0x4a5a6a, cloak: 0x1a2230, trim: 0x6a8aa0, weapon: 'spear', name: 'رمّاح المدخل', speed: 0 }
    );
  }
  const spawnEnemy = (spec) => {
    let root;
    if (spec.rig) {
      // rig built at init (see bossRigs below): a rig cloned after the world is
      // running comes up flipped and renders under the street, so chapter bosses
      // are built here, at load time, together with the other enemies.
      root = spec.rig;
      root.visible = true;
    } else if (spec.model === 'robot') {
      root = cloneSkinned(xbotGltf.scene);
      toonifyObject(root, { rimColor: 0x9fd8ff, rimStrength: 0.55 });
      tint(root, spec.tint);
      addOutline(root, 0.008, 0x0a0d12);
      attachWeapon(root, makeSpear());
      root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.frustumCulled = false;
        }
      });
    } else {
      root = cloneSkinned(soldierGltf.scene);
      // the soldier glTF carries a baked 180 deg roll on its root, which hangs
      // the whole body below the origin and upside down. clear it so the rig
      // stands upright on the ground.
      root.rotation.z = 0;
      tint(root, spec.tint);
      addOutline(root, 0.006, 0x120a06);
      dressHero(root, {
        navy: spec.cloak,
        trim: spec.trim,
        weapon: spec.weapon,
        faceWrap: true,
        faceWrapColor: 0x1a1620,
      });
      if (spec.brute) addBruteGear(root);
    }
    const e = new Enemy(
      { scene: root, animations: heroClips },
      spec.pos,
      {
        hp: spec.hp || (spec.boss ? 380 : 105),
        name: spec.name,
        damage: spec.damage || (spec.boss ? 11 : 7),
        speed: spec.speed || 0,
        height: 1.75,
        aggroOnHit: !!spec.aggroOnHit,
        ranged: !!spec.ranged,
        scale: spec.scale,
      }
    );
    if (spec.boss) e.isBoss = true;
    scene.add(e.root);
    enemies.push(e);
    return e;
  };
  spawnEnemyRef = spawnEnemy;
  for (const spec of enemySpecs) spawnEnemy(spec);

  // ---- chapter boss rigs, built now so they render like the enemies above --
  const buildBossRig = () => {
    const root = cloneSkinned(soldierGltf.scene);
    root.rotation.z = 0;
    tint(root, 0x6a2430);
    addOutline(root, 0.006, 0x120a06);
    dressHero(root, {
      navy: 0x2a0f16,
      trim: 0xd8a83c,
      weapon: 'axe',
      faceWrap: true,
      faceWrapColor: 0x1a1620,
    });
    addBruteGear(root);
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    return root;
  };
  for (let i = 0; i < 3; i++) bossRigs.push(buildBossRig());

  // ---- townsfolk around the market -------------------------------------
  const npcSpecs = [
    { p: [-9.5, 3.5], tint: 0x8a6a4a, cloak: 0x4a2f2a },
    { p: [8.5, 1.0], tint: 0x6a6a72, cloak: 0x2a2a33 },
    { p: [-7.0, -6.0], tint: 0x7a5a3a, cloak: 0x3a2a1a },
    { p: [9.5, -7.5], tint: 0x5a6a55, cloak: 0x22302a },
    { p: [-10.5, -12.0], tint: 0x8a7a5a, cloak: 0x3a3020 },
    { p: [6.0, -13.5], tint: 0x6a4a5a, cloak: 0x2a1a24 },
  ];
  for (const spec of npcSpecs) {
    const root = cloneSkinned(soldierGltf.scene);
    tint(root, spec.tint);
    addOutline(root, 0.006, 0x120a06);
    dressHero(root, { navy: spec.cloak, trim: 0x8a7a4a });
    const holder = new THREE.Group();
    holder.add(root);
    holder.position.set(spec.p[0], heightAt(spec.p[0], spec.p[1]), spec.p[1]);
    holder.rotation.y = Math.atan2(-spec.p[0], -spec.p[1]);
    scene.add(holder);
    const actor = new Actor(root, heroClips);
    actor.play('idle', { fade: 0 });
    npcs.push({ holder, actor });
  }

  refreshChapterHud();
  wireSkillPages();
  buildCamColliders();
  buildStreetProps();
  buildChapterPlaques();
  updateCamera(1);
  renderer.render(scene, camera);
  const loaderEl = document.getElementById('loader');
  const startBtn = document.getElementById('start');
  const hintEl = document.getElementById('hint');
  const begin = () => {
    if (loaderEl) {
      loaderEl.style.opacity = '0';
      setTimeout(() => loaderEl.remove(), 600);
    }
    if (hintEl) setTimeout(() => (hintEl.style.opacity = '0'), 1200);
  };
  if (CAPTURE) {
    if (loaderEl) loaderEl.remove();
    if (hintEl) hintEl.style.display = 'none';
  } else {
    if (hintEl) hintEl.style.opacity = '1';
    if (startBtn) {
      startBtn.style.display = 'block';
      startBtn.addEventListener('click', begin);
    } else begin();
  }
  if (!CAPTURE) requestAnimationFrame(frame);
  return true;
})();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

window.GAME = {
  ready: readyPromise,
  get hero() {
    return hero;
  },
  get enemies() {
    return enemies;
  },
  cam,
  input,
  __scene: scene,
  __renderer: renderer,
  __bossRigs: bossRigs,
  __spawnEnemy: (spec) => spawnEnemyRef(spec),
  __THREE: THREE,
  __camera: camera,
  step(dt = 1 / 30) {
    tick(dt, true);
  },
  sim(dt = 1 / 30) {
    tick(dt, false);
  },
  render() {
    renderer.render(scene, camera);
  },
  parry() {
    return hero ? hero.parry() : false;
  },
  enemyHit(e) {
    enemyHit(e);
  },
  setWeapon(ix) {
    setHeroWeapon(ix);
  },
  __attack() {
    if (hero && !hero.dead) hero.attack();
  },
  __fire(kind) {
    spawnProjectile(kind || 'arrow');
  },
  __castFire() {
    castFire();
  },
  __wave() {
    return { wave, waveKills };
  },
  __save() {
    saveGame();
  },
  __state() {
    return { level: hero && hero.level, xp: hero && hero.xp, shards: shardCount,
             weaponIx, weaponUp: weaponUp.slice(), wave };
  },
  __killOne() {
    const e = enemies.find((x) => !x.dead);
    if (!e) return false;
    e.hp = 1;
    e.takeDamage(5, new THREE.Vector3(0, 0, 1));
    return true;
  },
  __fxItems() {
    return fx.items.length;
  },
  __projectiles() {
    return projectiles.map((p) => [p.kind, +p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)]);
  },
  mergeShards() {
    return mergeShards();
  },
  shards() {
    return shardCount;
  },
  weaponUp() {
    return weaponUp.slice();
  },
  weaponDmg() {
    return weaponDamageRange(WEAPONS[weaponIx]);
  },
  dropShard(x, z) {
    dropShard(new THREE.Vector3(x || 0, 0, z || 0));
  },
  shardList() {
    return shards.map((s) => [+s.g.position.x.toFixed(2), +s.g.position.y.toFixed(2), +s.g.position.z.toFixed(2)]);
  },
  cycle() {
    return { chapter: cycle.chapter, kills: cycle.kills, need: cycle.need, bossAlive: cycle.bossAlive, gifts: gifts.length };
  },
  spawnBoss() {
    return spawnBoss() ? true : false;
  },
  giftList() {
    return gifts.map((g) => [+g.g.position.x.toFixed(2), +g.g.position.z.toFixed(2)]);
  },
  chapterText() {
    const el = document.getElementById('chapter');
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  },
  setCam(yaw, pitch, dist) {
    cam.yaw = yaw;
    cam.pitch = pitch;
    cam.dist = dist;
  },
  debug() {
    const h = hero;
    const head = new THREE.Vector3();
    h.model.traverse((o) => {
      if (o.isBone && /Head$/.test(o.name)) head.setFromMatrixPosition(o.matrixWorld);
    });
    const box = new THREE.Box3().setFromObject(h.root);
    return {
      cam: camera.position.toArray().map((v) => +v.toFixed(2)),
      heroRoot: h.root.position.toArray().map((v) => +v.toFixed(2)),
      modelScale: +h.model.scale.x.toFixed(3),
      head: head.toArray().map((v) => +v.toFixed(2)),
      boxMin: box.min.toArray().map((v) => +v.toFixed(2)),
      boxMax: box.max.toArray().map((v) => +v.toFixed(2)),
      camDist: +camera.position.distanceTo(h.pos).toFixed(2),
    };
  },
  occ() {
    if (!hero) return [];
    scene.updateMatrixWorld(true);
    const heroObjs = new Set();
    hero.root.traverse((o) => heroObjs.add(o));
    const targets = [];
    scene.traverse((o) => {
      if (o.isMesh && !o.isSkinnedMesh && !heroObjs.has(o)) targets.push(o);
    });
    const box = new THREE.Box3().setFromObject(hero.root);
    const c = box.getCenter(new THREE.Vector3());
    const pts = [
      new THREE.Vector3(c.x, box.max.y - 0.18, c.z),
      new THREE.Vector3(c.x, c.y + 0.15, c.z),
      new THREE.Vector3(c.x, box.min.y + 0.45, c.z),
    ];
    const ray = new THREE.Raycaster();
    const out = [];
    for (const p of pts) {
      const dir = p.clone().sub(camera.position);
      const d = dir.length();
      ray.set(camera.position, dir.clone().normalize());
      ray.far = d;
      const hit = ray.intersectObjects(targets, false)[0];
      out.push({
        d: +d.toFixed(2),
        hd: hit ? +hit.distance.toFixed(2) : null,
        nm: hit ? (hit.object.name || hit.object.parent?.name || 'mesh') : '',
        n: hit ? hit.object.geometry?.attributes?.position?.count || 0 : 0,
        pt: hit ? hit.point.toArray().map((v) => +v.toFixed(2)) : null,
        bb: hit ? (() => { const b = new THREE.Box3().setFromObject(hit.object); return [...b.min.toArray(), ...b.max.toArray()].map((v) => +v.toFixed(2)); })() : null,
      });
    }
    return out;
  },
  state() {
    return {
      hero: hero ? { x: +hero.pos.x.toFixed(2), z: +hero.pos.z.toFixed(2), hp: hero.hp, anim: hero.actor.currentName } : null,
      enemies: enemies.map((e) => ({ x: +e.pos.x.toFixed(2), z: +e.pos.z.toFixed(2), hp: e.hp, dead: e.dead })),
    };
  },
};

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message)));
