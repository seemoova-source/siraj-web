import * as THREE from 'three';
import { gradientMap } from './toon.js';

// ---------------------------------------------------------------------------
// «شارع السراج» — desert town at sunset
// ---------------------------------------------------------------------------

export const WORLD_SIZE = 220;

const smoothstep = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function heightAt(x, z) {
  const dune =
    Math.sin(x * 0.052 + 0.4) * Math.cos(z * 0.043 - 0.2) * 2.1 +
    Math.sin((x * 0.14 + z * 0.11) + 1.1) * 0.55 +
    Math.sin(z * 0.24 - x * 0.09) * 0.22;
  const dist = Math.hypot(x * 0.55, z * 0.28);
  const flat = smoothstep(dist, 9, 30);
  const rim = smoothstep(Math.hypot(x, z), 70, 110) * 9;
  return dune * flat + rim;
}

export const ROAD = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-2, 0, 70),
  new THREE.Vector3(1, 0, 46),
  new THREE.Vector3(-1.5, 0, 26),
  new THREE.Vector3(0.5, 0, 6),
  new THREE.Vector3(2.5, 0, -14),
  new THREE.Vector3(0.5, 0, -34),
  new THREE.Vector3(-2, 0, -66),
]);

const ROAD_SAMPLES = 150;
const roadPts = [];
for (let i = 0; i <= ROAD_SAMPLES; i++) roadPts.push(ROAD.getPoint(i / ROAD_SAMPLES));

export function roadDistance(x, z) {
  let best = Infinity;
  for (let i = 0; i < roadPts.length; i += 2) {
    const p = roadPts[i];
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < best) best = d;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Surface textures — near-white detail maps multiplied by the vertex colours,
// so one texture serves every wall/beam/cloth and the palette stays varied.
// ---------------------------------------------------------------------------
function makeCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function finish(c, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function plasterTexture() {
  const [c, g] = makeCanvas(256);
  g.fillStyle = '#f3ece2';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    const a = 0.03 + Math.random() * 0.07;
    g.fillStyle = Math.random() > 0.5 ? `rgba(120,96,70,${a})` : `rgba(255,255,250,${a})`;
    g.beginPath();
    g.ellipse(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 22, 3 + Math.random() * 14, Math.random() * 3, 0, 6.3);
    g.fill();
  }
  // hairline cracks
  g.strokeStyle = 'rgba(110,86,60,.22)';
  for (let i = 0; i < 14; i++) {
    g.lineWidth = 0.6 + Math.random();
    g.beginPath();
    let x = Math.random() * 256;
    let y = Math.random() * 256;
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 40;
      y += (Math.random() - 0.5) * 40;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // plaster trowel bands
  for (let y = 0; y < 256; y += 32) {
    g.fillStyle = 'rgba(255,255,255,.05)';
    g.fillRect(0, y, 256, 14);
  }
  return finish(c, 2);
}

function woodTexture() {
  const [c, g] = makeCanvas(256);
  g.fillStyle = '#efe4d6';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * 256;
    g.strokeStyle = `rgba(96,64,36,${0.05 + Math.random() * 0.16})`;
    g.lineWidth = 0.6 + Math.random() * 2.4;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= 256; y += 32) {
      g.lineTo(x + Math.sin((y + i) * 0.05) * 4 + (Math.random() - 0.5) * 3, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = 'rgba(80,52,28,.18)';
    g.beginPath();
    g.ellipse(Math.random() * 256, Math.random() * 256, 5, 9, 0, 0, 6.3);
    g.fill();
  }
  return finish(c, 1);
}

function clothTexture() {
  const [c, g] = makeCanvas(128);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 32) {
    g.fillStyle = 'rgba(120,110,100,.20)';
    g.fillRect(x, 0, 16, 128);
  }
  for (let y = 0; y < 128; y += 4) {
    g.fillStyle = 'rgba(255,255,255,.10)';
    g.fillRect(0, y, 128, 1);
  }
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(140,120,100,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  return finish(c, 2);
}

function clayTexture() {
  const [c, g] = makeCanvas(128);
  g.fillStyle = '#f0e6dc';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(120,70,40,${Math.random() * 0.12})`;
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 4, 0, 6.3);
    g.fill();
  }
  for (let y = 0; y < 128; y += 16) {
    g.fillStyle = 'rgba(150,100,60,.10)';
    g.fillRect(0, y, 128, 3);
  }
  return finish(c, 1);
}

function sandTexture() {
  const [c, g] = makeCanvas(256);
  g.fillStyle = '#f6ead4';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const a = 0.05 + Math.random() * 0.1;
    g.fillStyle = Math.random() > 0.5 ? `rgba(255,250,235,${a})` : `rgba(150,112,66,${a})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = `rgba(190,160,110,${0.06 + Math.random() * 0.06})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(0, Math.random() * 256);
    g.bezierCurveTo(80, Math.random() * 256, 170, Math.random() * 256, 256, Math.random() * 256);
    g.stroke();
  }
  return finish(c, 18);
}

function pavingTexture() {
  const [c, g] = makeCanvas(512);
  g.fillStyle = '#b9a184';
  g.fillRect(0, 0, 512, 512);
  const rows = 8;
  const h = 512 / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -h * 0.5;
    while (x < 512) {
      const w = h * (1.1 + Math.random() * 0.8);
      const shade = 196 + Math.random() * 45;
      g.fillStyle = `rgb(${shade},${(shade * 0.93) | 0},${(shade * 0.82) | 0})`;
      g.fillRect(x + 2, r * h + 2, w - 4, h - 4);
      g.strokeStyle = 'rgba(90,72,50,.55)';
      g.lineWidth = 2.5;
      g.strokeRect(x + 2, r * h + 2, w - 4, h - 4);
      // per-stone speckle
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(120,96,66,${Math.random() * 0.12})`;
        g.fillRect(x + 4 + Math.random() * (w - 8), r * h + 4 + Math.random() * (h - 8), 2, 2);
      }
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------------------
// Merged-geometry builder, one draw call per surface family
// ---------------------------------------------------------------------------
class Builder {
  constructor() {
    this.groups = {};
  }

  add(geo, color, matrix, group = 'plaster') {
    if (matrix) geo.applyMatrix4(matrix);
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!geo.attributes.uv) {
      const uv = new Float32Array(n * 2);
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    if (!geo.index) {
      const idx = [];
      for (let i = 0; i < n; i++) idx.push(i);
      geo.setIndex(idx);
    }
    (this.groups[group] = this.groups[group] || []).push(geo);
  }

  box(w, h, d, x, y, z, color, ry = 0, rx = 0, rz = 0, group = 'plaster') {
    const g = new THREE.BoxGeometry(w, h, d);
    // per-face UV scale so texel density stays constant on every wall
    const uv = g.attributes.uv;
    const dims = [
      [d, h], [d, h], [w, d], [w, d], [w, h], [w, h],
    ];
    for (let f = 0; f < 6; f++) {
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        uv.setXY(i, uv.getX(i) * (dims[f][0] / 2.2), uv.getY(i) * (dims[f][1] / 2.2));
      }
    }
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    this.add(g, color, m, group);
  }

  cyl(rTop, rBot, h, seg, x, y, z, color, rx = 0, rz = 0, group = 'wood') {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    this.add(g, color, m, group);
  }

  build(materials) {
    const out = new THREE.Group();
    for (const key of Object.keys(this.groups)) {
      const merged = mergeAll(this.groups[key]);
      const mesh = new THREE.Mesh(merged, materials[key] || materials.plaster);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      out.add(mesh);
    }
    return out;
  }
}

function mergeAll(list) {
  const pos = [];
  const nor = [];
  const col = [];
  const uv = [];
  const idx = [];
  let base = 0;
  for (const g of list) {
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const c = g.attributes.color.array;
    const u = g.attributes.uv.array;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (let i = 0; i < n.length; i++) nor.push(n[i]);
    for (let i = 0; i < c.length; i++) col.push(c[i]);
    for (let i = 0; i < u.length; i++) uv.push(u[i]);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx.push(gi[i] + base);
    base += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

// ---------------------------------------------------------------------------
// Ground + street
// ---------------------------------------------------------------------------
function makeGround() {
  const seg = 130;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sandA = new THREE.Color(0xe0bd88);
  const sandB = new THREE.Color(0xcaa468);
  const sandC = new THREE.Color(0xf0d9ab);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
    const n = Math.sin(x * 0.13 + z * 0.09) * 0.5 + Math.sin(x * 0.05 - z * 0.16) * 0.5;
    const k = Math.max(0, Math.min(1, n * 0.5 + 0.5));
    tmp.copy(sandA).lerp(sandB, k);
    if (k > 0.7) tmp.lerp(sandC, (k - 0.7) * 2);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshToonMaterial({
    vertexColors: true,
    map: sandTexture(),
    gradientMap: gradientMap(),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function makeStreet() {
  const width = 7.5;
  const verts = [];
  const uvs = [];
  const idx = [];
  let len = 0;
  for (let i = 0; i <= ROAD_SAMPLES; i++) {
    const t = i / ROAD_SAMPLES;
    const p = ROAD.getPoint(t);
    const tan = ROAD.getTangent(t);
    const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    if (i > 0) len += p.distanceTo(ROAD.getPoint((i - 1) / ROAD_SAMPLES));
    for (const s of [-1, 1]) {
      const x = p.x + side.x * width * 0.5 * s;
      const z = p.z + side.z * width * 0.5 * s;
      verts.push(x, heightAt(x, z) + 0.06, z);
      uvs.push(s < 0 ? 0 : 1, len / 7);
    }
    if (i < ROAD_SAMPLES) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshToonMaterial({
    map: pavingTexture(),
    gradientMap: gradientMap(),
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Sky + lights
// ---------------------------------------------------------------------------
function makeSky(sunDir) {
  const geo = new THREE.SphereGeometry(460, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x241c46) },
      mid: { value: new THREE.Color(0xa8446a) },
      horizon: { value: new THREE.Color(0xffb066) },
      sunDir: { value: sunDir.clone().normalize() },
      sunColor: { value: new THREE.Color(0xffd28a) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 top, mid, horizon, sunColor, sunDir;
      void main(){
        float h = clamp(vDir.y, -0.25, 1.0);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.30, h));
        c = mix(c, top, smoothstep(0.22, 0.85, h));
        float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        float disc = smoothstep(0.9986, 0.9995, d);
        float glow = pow(d, 18.0);
        float halo = pow(d, 3.0);
        c += sunColor * (disc * 3.0 + glow * 0.9 + halo * 0.22);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  return sky;
}

export function makeLights(scene, sunDir) {
  const hemi = new THREE.HemisphereLight(0xffb98a, 0x6b4a30, 1.0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffb070, 3.0);
  sun.position.copy(sunDir.clone().normalize().multiplyScalar(70));
  sun.castShadow = true;
  const res = window.__CAPTURE ? 512 : window.innerWidth < 820 ? 1024 : 2048;
  sun.shadow.mapSize.set(res, res);
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 26;
  sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9a86e0, 0.65);
  fill.position.set(26, 14, -34);
  scene.add(fill);

  return { sun, hemi, fill };
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
function palm(b, x, z, h, lean) {
  const y0 = heightAt(x, z);
  const segs = 7;
  let px = x;
  let pz = z;
  const dx = Math.cos(lean) * 0.16;
  const dz = Math.sin(lean) * 0.16;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const r0 = 0.3 * (1 - t * 0.55);
    const r1 = 0.3 * (1 - (t + 1 / segs) * 0.55);
    const segH = h / segs;
    b.cyl(r1, r0, segH, 7, px + dx * 0.5, y0 + segH * (i + 0.5), pz + dz * 0.5, 0x9c7550, 0, 0, 'wood');
    px += dx;
    pz += dz;
  }
  const topY = y0 + h;
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + lean;
    const len = 2.5 + Math.random() * 1.1;
    const droop = 0.75 + Math.random() * 0.5;
    const g = new THREE.BufferGeometry();
    const pts = [];
    const uvs = [];
    const idx = [];
    const N = 6;
    for (let s = 0; s <= N; s++) {
      const t = s / N;
      const w = 0.42 * (1 - t) + 0.03;
      const lx = Math.cos(a) * len * t;
      const lz = Math.sin(a) * len * t;
      const ly = Math.sin(t * 1.5) * 0.35 - droop * t * t * len * 0.42;
      const nx = -Math.sin(a) * w;
      const nz = Math.cos(a) * w;
      pts.push(px + lx + nx, topY + ly, pz + lz + nz);
      pts.push(px + lx - nx, topY + ly, pz + lz - nz);
      uvs.push(0, t * 2, 1, t * 2);
      if (s < N) {
        const k = s * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.add(g, i % 2 ? 0x3d7530 : 0x4d8a3a, null, 'leaf');
  }
  for (let i = 0; i < 5; i++) {
    const a = Math.random() * 6.28;
    b.cyl(0.09, 0.09, 0.16, 5, px + Math.cos(a) * 0.35, topY - 0.25, pz + Math.sin(a) * 0.35, 0xc9762f, 0, 0, 'clay');
  }
}

function jar(b, x, y, z, s = 1) {
  const pts = [];
  const prof = [
    [0.0, 0.0], [0.26, 0.02], [0.34, 0.2], [0.32, 0.42],
    [0.2, 0.58], [0.14, 0.66], [0.17, 0.72], [0.0, 0.72],
  ];
  for (const [r, h] of prof) pts.push(new THREE.Vector2(r * s, h * s));
  const g = new THREE.LatheGeometry(pts, 12);
  const m = new THREE.Matrix4().makeTranslation(x, y, z);
  b.add(g, 0xb06a3c, m, 'clay');
}

function house(b, cx, cz, w, d, h, ry, palette) {
  const y = heightAt(cx, cz);
  const rot = new THREE.Matrix4().makeRotationY(ry);
  const at = (lx, ly, lz) => {
    const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(rot);
    return [cx + v.x, y + ly, cz + v.z];
  };
  const addBox = (bw, bh, bd, lx, ly, lz, color, group = 'plaster') => {
    const [x2, y2, z2] = at(lx, ly, lz);
    b.box(bw, bh, bd, x2, y2, z2, color, ry, 0, 0, group);
  };

  addBox(w, h, d, 0, h / 2, 0, palette.wall);
  addBox(w + 0.06, 0.5, d + 0.06, 0, 0.25, 0, palette.base);
  const t = 0.3;
  addBox(w, 0.55, t, 0, h + 0.27, d / 2 - t / 2, palette.wall);
  addBox(w, 0.55, t, 0, h + 0.27, -d / 2 + t / 2, palette.wall);
  addBox(t, 0.55, d, w / 2 - t / 2, h + 0.27, 0, palette.wall);
  addBox(t, 0.55, d, -w / 2 + t / 2, h + 0.27, 0, palette.wall);
  addBox(w - 0.1, 0.14, d - 0.1, 0, h + 0.02, 0, palette.roof);
  for (let i = 0; i < 3; i++) {
    addBox(0.16, 0.16, 0.55, -w / 2 + 0.9 + i * (w - 1.8) / 2, h - 0.35, d / 2 + 0.22, 0x6b4a2c, 'wood');
  }
  addBox(1.2, 2.1, 0.16, 0, 1.05, d / 2 + 0.05, 0x53331c, 'wood');
  addBox(1.45, 0.18, 0.32, 0, 2.18, d / 2 + 0.09, 0x6b4a2c, 'wood');
  addBox(0.06, 0.5, 0.06, 0.42, 1.05, d / 2 + 0.16, 0xd8a83c, 'wood');
  const winColor = palette.window;
  addBox(0.8, 0.85, 0.12, -w / 2 + 1.6, h - 1.15, d / 2 + 0.04, winColor, 'glow');
  addBox(0.8, 0.85, 0.12, w / 2 - 1.6, h - 1.15, d / 2 + 0.04, winColor, 'glow');
  // wooden window shutters
  addBox(0.16, 0.95, 0.1, -w / 2 + 1.1, h - 1.15, d / 2 + 0.07, 0x6b4a2c, 'wood');
  addBox(0.16, 0.95, 0.1, w / 2 - 1.1, h - 1.15, d / 2 + 0.07, 0x6b4a2c, 'wood');
  // striped awning
  const stripes = 5;
  for (let i = 0; i < stripes; i++) {
    addBox(2.6 / stripes, 0.08, 1.5, -1.3 + (i + 0.5) * (2.6 / stripes), 2.5, d / 2 + 0.78, i % 2 ? palette.awning : 0xe8d7b0, 'cloth');
  }
  addBox(2.6, 0.1, 0.1, 0, 2.44, d / 2 + 1.5, palette.awningDark, 'wood');
  jar(b, ...at(w / 2 - 1.2, h + 0.12, -d / 2 + 1.2), 1.1);
  jar(b, ...at(w / 2 - 1.9, h + 0.12, -d / 2 + 1.5), 0.8);
}

function stall(b, cx, cz, ry) {
  const y = heightAt(cx, cz);
  const rot = new THREE.Matrix4().makeRotationY(ry);
  const at = (lx, lz) => {
    const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(rot);
    return [cx + v.x, cz + v.z];
  };
  const w = 3.2;
  const d = 2.2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, z] = at(sx * w * 0.45, sz * d * 0.45);
      b.cyl(0.07, 0.08, 3.0, 6, x, y + 1.5, z, 0x6b4a2c, 0, 0, 'wood');
    }
  }
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    const [x, z] = at(-w * 0.45 + (i + 0.5) * (w * 0.9 / stripes), 0);
    b.box(w * 0.9 / stripes, 0.08, d * 0.95, x, y + 3.05, z, i % 2 ? 0xb8442f : 0xe8d7b0, ry, 0, 0, 'cloth');
  }
  const [cxp, czp] = at(0, d * 0.1);
  b.box(w * 0.9, 0.85, d * 0.45, cxp, y + 0.42, czp, 0x8a6238, ry, 0, 0, 'wood');
  for (let i = 0; i < 4; i++) {
    const [jx, jz] = at(-1.1 + i * 0.75, d * 0.12);
    jar(b, jx, y + 0.86, jz, 0.55 + (i % 2) * 0.15);
  }
}

function lantern(b, x, y, z) {
  b.cyl(0.02, 0.02, 0.35, 4, x, y + 0.18, z, 0x3a2a1c, 0, 0, 'wood');
  b.box(0.24, 0.32, 0.24, x, y - 0.02, z, 0xffc066, 0, 0, 0, 'glow');
  b.box(0.3, 0.06, 0.3, x, y + 0.15, z, 0x2f2318, 0, 0, 0, 'wood');
  b.box(0.3, 0.06, 0.3, x, y - 0.2, z, 0x2f2318, 0, 0, 0, 'wood');
}

function clothesline(b, x1, z1, x2, z2, y) {
  const mid = [(x1 + x2) / 2, (z1 + z2) / 2];
  const len = Math.hypot(x2 - x1, z2 - z1);
  const ang = Math.atan2(x2 - x1, z2 - z1);
  b.box(0.05, 0.05, len, mid[0], y, mid[1], 0x5a4a3a, ang, 0, 0, 'wood');
  const n = 3;
  const cols = [0xc85a4a, 0xe8d7b0, 0x4a6f9a];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    b.box(0.7, 0.85, 0.03, px, y - 0.45, pz, cols[i % 3], ang, 0, 0, 'cloth');
  }
}

function makeTown() {
  const b = new Builder();
  const palettes = [
    { wall: 0xd0a97c, base: 0xab835a, roof: 0xb98f63, awning: 0xb8442f, awningDark: 0x8a2f22, window: 0xffb45c },
    { wall: 0xdcb98c, base: 0xb08a60, roof: 0xc49d72, awning: 0x2f6f8f, awningDark: 0x1f4f6a, window: 0xffc879 },
    { wall: 0xc79a6e, base: 0x9a7450, roof: 0xa87f58, awning: 0xc98a2f, awningDark: 0x8a5a1c, window: 0xffa94a },
  ];

  let idx = 0;
  const houseAnchors = [];
  for (let z = 30; z > -58; z -= 11.5) {
    for (const side of [-1, 1]) {
      const t = Math.max(0, Math.min(1, (70 - z) / 136));
      const p = ROAD.getPoint(t);
      const tan = ROAD.getTangent(t);
      const nrm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const off = 10.5 + Math.random() * 2.5;
      const x = p.x + nrm.x * off * side;
      const zz = p.z + nrm.z * off * side;
      const w = 6.5 + Math.random() * 2.5;
      const d = 6 + Math.random() * 2;
      const h = 3.4 + Math.random() * 1.8;
      const ry = Math.atan2(-nrm.x * side, -nrm.z * side);
      house(b, x, zz, w, d, h, ry, palettes[idx++ % palettes.length]);
      houseAnchors.push({ x, z: zz, h, side });
    }
  }

  for (const [t, side] of [[0.44, -1], [0.48, 1], [0.6, -1], [0.36, 1]]) {
    const p = ROAD.getPoint(t);
    const tan = ROAD.getTangent(t);
    const nrm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const x = p.x + nrm.x * 6.4 * side;
    const z = p.z + nrm.z * 6.4 * side;
    stall(b, x, z, Math.atan2(-nrm.x * side, -nrm.z * side) + Math.PI / 2);
  }

  const palmSpots = [
    [-8, 20, 7.5], [9, 12, 8.2], [-9.5, 2, 6.8], [10, -8, 7.9],
    [-10, -18, 8.6], [9.5, -26, 7.2], [-8.5, -36, 8.0], [11, 30, 7.6],
    [-13, 36, 8.4], [14, -40, 7.8], [-15, -8, 8.8], [16, 4, 7.4],
  ];
  for (const [x, z, h] of palmSpots) palm(b, x, z, h, Math.random() * 6.28);

  for (let i = 0; i < 26; i++) {
    const t = Math.random();
    const p = ROAD.getPoint(t);
    const tan = ROAD.getTangent(t);
    const nrm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const side = Math.random() > 0.5 ? 1 : -1;
    const x = p.x + nrm.x * (5.2 + Math.random() * 1.2) * side;
    const z = p.z + nrm.z * (5.2 + Math.random() * 1.2) * side;
    if (Math.random() > 0.45) jar(b, x, heightAt(x, z), z, 0.9 + Math.random() * 0.5);
    else b.box(0.9, 0.75, 0.9, x, heightAt(x, z) + 0.37, z, 0x8a6238, Math.random() * 3, 0, 0, 'wood');
  }

  for (const t of [0.3, 0.42, 0.54, 0.66]) {
    const p = ROAD.getPoint(t);
    const tan = ROAD.getTangent(t);
    const nrm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    for (const side of [-1, 1]) {
      const x = p.x + nrm.x * 5.4 * side;
      const z = p.z + nrm.z * 5.4 * side;
      lantern(b, x, heightAt(x, z) + 2.9, z);
    }
  }

  // clotheslines between facing houses
  for (let i = 0; i < houseAnchors.length; i += 4) {
    const a = houseAnchors[i];
    const bAnchor = houseAnchors[i + 1];
    if (!a || !bAnchor) continue;
    if (Math.abs(a.z - bAnchor.z) > 2) continue;
    clothesline(b, a.x + (a.x < 0 ? 3 : -3), a.z, bAnchor.x + (bAnchor.x < 0 ? 3 : -3), bAnchor.z, heightAt(a.x, a.z) + 3.4);
  }

  // ---- market square around the crossing -------------------------------
  const plaza = { x: 0, z: -2 };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const r = 11.5;
    const x = plaza.x + Math.cos(a) * r;
    const z = plaza.z + Math.sin(a) * r;
    if (roadDistance(x, z) < 4.2) continue;
    stall(b, x, z, a + Math.PI / 2);
  }
  // well in the middle of the square
  const wx = plaza.x + 3.6;
  const wz = plaza.z + 11;
  const wy = heightAt(wx, wz);
  b.cyl(1.15, 1.25, 0.9, 14, wx, wy + 0.45, wz, 0xa88a68);
  b.cyl(1.02, 1.02, 0.12, 14, wx, wy + 0.86, wz, 0x3f5f72, 0, 0, 'clay');
  b.cyl(0.14, 0.16, 1.5, 8, wx, wy + 1.6, wz, 0x6b4a2c, 0, 0, 'wood');
  b.box(2.6, 0.12, 0.16, wx, wy + 2.35, wz, 0x6b4a2c, 0, 0, 0, 'wood');
  // hanging lanterns over the square
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = plaza.x + Math.cos(a) * 7.5;
    const z = plaza.z + Math.sin(a) * 7.5;
    lantern(b, x, heightAt(x, z) + 3.1, z);
  }
  // extra palms around the square
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.6;
    const x = plaza.x + Math.cos(a) * 15;
    const z = plaza.z + Math.sin(a) * 15;
    if (roadDistance(x, z) < 4.8) continue;
    palm(b, x, z, 7.2 + (i % 3) * 0.8, a);
  }

  for (const t of [0.03, 0.97]) {
    const p = ROAD.getPoint(t);
    b.box(18, 5.5, 1.6, p.x, heightAt(p.x, p.z) + 2.7, p.z, 0xb58e63);
  }

  const mats = {
    plaster: new THREE.MeshToonMaterial({ vertexColors: true, map: plasterTexture(), gradientMap: gradientMap() }),
    wood: new THREE.MeshToonMaterial({ vertexColors: true, map: woodTexture(), gradientMap: gradientMap() }),
    cloth: new THREE.MeshToonMaterial({ vertexColors: true, map: clothTexture(), gradientMap: gradientMap(), side: THREE.DoubleSide }),
    clay: new THREE.MeshToonMaterial({ vertexColors: true, map: clayTexture(), gradientMap: gradientMap() }),
    leaf: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  return b.build(mats);
}

function makeDistantRocks() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xa8714f, flatShading: true });
  const matFar = new THREE.MeshLambertMaterial({ color: 0xc99a78, flatShading: true });
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
    const r = 120 + rnd() * 55;
    const h = 20 + rnd() * 26;
    const rad = 18 + rnd() * 14;
    const geo = new THREE.ConeGeometry(rad, h, 5, 2);
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const k = 1 - Math.abs(y / (h * 0.5));
      pos.setX(v, pos.getX(v) * (0.7 + rnd() * 0.6) + (rnd() - 0.5) * rad * 0.4 * k);
      pos.setZ(v, pos.getZ(v) * (0.7 + rnd() * 0.6) + (rnd() - 0.5) * rad * 0.4 * k);
      pos.setY(v, y + (rnd() - 0.5) * h * 0.1);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, r > 145 ? matFar : mat);
    m.position.set(Math.cos(a) * r, h * 0.5 - 10, Math.sin(a) * r);
    m.rotation.y = rnd() * 6.28;
    g.add(m);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Life: smoke, birds, flickering lamps
// ---------------------------------------------------------------------------
function smokePuffTexture() {
  const [c, g] = makeCanvas(64);
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,240,225,.85)');
  grd.addColorStop(0.5, 'rgba(210,190,175,.35)');
  grd.addColorStop(1, 'rgba(200,180,165,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSmoke(scene, spots) {
  const tex = smokePuffTexture();
  const puffs = [];
  for (const s of spots) {
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 });
      const sp = new THREE.Sprite(mat);
      sp.position.set(s.x, s.y, s.z);
      scene.add(sp);
      puffs.push({ sp, t: i / 7, base: s });
    }
  }
  return {
    update(dt) {
      for (const p of puffs) {
        p.t += dt * 0.12;
        if (p.t > 1) p.t -= 1;
        const k = p.t;
        p.sp.position.set(
          p.base.x + Math.sin(k * 5 + p.base.z) * 0.7 * k,
          p.base.y + k * 6.5,
          p.base.z + Math.cos(k * 4 + p.base.x) * 0.7 * k
        );
        const s = 0.7 + k * 3.2;
        p.sp.scale.set(s, s, s);
        p.sp.material.opacity = Math.sin(Math.min(1, k * 3.2) * Math.PI * 0.5) * (1 - k) * 0.5;
      }
    },
  };
}

function makeBirds(scene) {
  const birds = [];
  const mat = new THREE.MeshBasicMaterial({ color: 0x2b1f2e, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.5, 0.06, -0.35, -0.5, 0.06, 0.35], 3));
    g.setIndex([0, 1, 2]);
    const wing = new THREE.Mesh(g, mat);
    const bird = new THREE.Group();
    bird.add(wing);
    const wing2 = wing.clone();
    wing2.scale.x = -1;
    bird.add(wing2);
    const a = Math.random() * 6.28;
    const r = 26 + Math.random() * 26;
    bird.position.set(Math.cos(a) * r, 14 + Math.random() * 10, Math.sin(a) * r);
    bird.scale.setScalar(0.9 + Math.random() * 0.7);
    scene.add(bird);
    birds.push({ bird, wing, wing2, a, r, speed: 0.12 + Math.random() * 0.1, phase: Math.random() * 6.28 });
  }
  return {
    update(dt, time) {
      for (const b of birds) {
        b.a += b.speed * dt;
        b.bird.position.set(Math.cos(b.a) * b.r, b.bird.position.y + Math.sin(time * 0.6 + b.phase) * dt * 0.4, Math.sin(b.a) * b.r);
        b.bird.rotation.y = -b.a + Math.PI / 2;
        const flap = Math.sin(time * 9 + b.phase) * 0.5;
        b.wing.rotation.z = flap;
        b.wing2.rotation.z = -flap;
      }
    },
  };
}

export function buildWorld(scene, models, sunDir) {
  const group = new THREE.Group();
  group.add(makeGround());
  group.add(makeStreet());
  group.add(makeTown());
  group.add(makeDistantRocks());
  const sky = makeSky(sunDir);
  scene.add(sky);
  scene.add(group);

  const lamps = [];
  for (const t of [0.3, 0.42, 0.54, 0.66]) {
    const p = ROAD.getPoint(t);
    const tan = ROAD.getTangent(t);
    const nrm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    for (const side of [-1, 1]) {
      const x = p.x + nrm.x * 5.4 * side;
      const z = p.z + nrm.z * 5.4 * side;
      const l = new THREE.PointLight(0xffb45c, 5.5, 13, 2);
      l.position.set(x, heightAt(x, z) + 2.7, z);
      group.add(l);
      lamps.push({ l, base: 5.5, phase: Math.random() * 6.28 });
    }
  }

  const smoke = makeSmoke(scene, [
    { x: 12.5, y: heightAt(12.5, 12) + 6.2, z: 12 },
    { x: -13.5, y: heightAt(-13.5, -20) + 6.4, z: -20 },
  ]);
  const birds = makeBirds(scene);

  return {
    group,
    update(dt, time) {
      smoke.update(dt);
      birds.update(dt, time);
      for (const lamp of lamps) {
        lamp.l.intensity = lamp.base * (0.82 + 0.18 * Math.sin(time * 7 + lamp.phase) + 0.06 * Math.sin(time * 23 + lamp.phase * 2));
      }
    },
  };
}
