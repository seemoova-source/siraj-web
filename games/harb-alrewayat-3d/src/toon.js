import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Cel-shading helpers: toon ramp, rim light injection, inverted-hull outlines
// ---------------------------------------------------------------------------

let GRADIENT = null;

export function gradientMap() {
  if (GRADIENT) return GRADIENT;
  const steps = new Uint8Array([70, 140, 205, 255]);
  const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  GRADIENT = tex;
  return tex;
}

const RIM_VERT_HEAD = 'varying vec3 vRimView;\n';
const RIM_FRAG_HEAD =
  'varying vec3 vRimView;\nuniform vec3 uRimColor;\nuniform float uRimStrength;\n';

function injectRim(shader, color, strength) {
  shader.uniforms.uRimColor = { value: new THREE.Color(color) };
  shader.uniforms.uRimStrength = { value: strength };
  shader.vertexShader = RIM_VERT_HEAD + shader.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>\n\tvRimView = -mvPosition.xyz;'
  );
  shader.fragmentShader = RIM_FRAG_HEAD + shader.fragmentShader.replace(
    '#include <dithering_fragment>',
    `#include <dithering_fragment>
     float rimF = 1.0 - clamp(dot(normalize(vNormal), normalize(vRimView)), 0.0, 1.0);
     gl_FragColor.rgb += uRimColor * pow(rimF, 3.0) * uRimStrength;`
  );
}

/** Convert a PBR material coming out of a glTF into a cel-shaded toon material. */
export function toonify(src, opts = {}) {
  const m = new THREE.MeshToonMaterial({
    color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
    map: src.map || null,
    gradientMap: gradientMap(),
    transparent: src.transparent === true,
    opacity: src.opacity !== undefined ? src.opacity : 1,
    alphaTest: src.alphaTest || 0,
    side: src.side !== undefined ? src.side : THREE.FrontSide,
    vertexColors: src.vertexColors === true,
  });
  if (src.emissive && src.emissive.getHex() !== 0) {
    m.emissive = src.emissive.clone();
    m.emissiveMap = src.emissiveMap || null;
  }
  if (opts.rimColor !== null) {
    m.onBeforeCompile = (sh) =>
      injectRim(sh, opts.rimColor ?? 0x9fd8ff, opts.rimStrength ?? 0.35);
  }
  return m;
}

/** Swap every mesh material in a loaded glTF for a toon material. */
export function toonifyObject(root, opts = {}) {
  const cache = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    let mat = cache.get(src.uuid);
    if (!mat) {
      mat = toonify(src, opts);
      cache.set(src.uuid, mat);
    }
    o.material = mat;
    o.castShadow = true;
    o.receiveShadow = true;
  });
}

const OUTLINE_MAT_CACHE = new Map();

function outlineMaterial(thickness, color) {
  const key = thickness.toFixed(4) + '|' + color;
  if (OUTLINE_MAT_CACHE.has(key)) return OUTLINE_MAT_CACHE.get(key);
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed += normalize(normal) * ${thickness.toFixed(4)};`
    );
  };
  OUTLINE_MAT_CACHE.set(key, mat);
  return mat;
}

/**
 * Inverted-hull outline. Works for both static and skinned meshes: the vertex
 * offset happens before the skinning chunk, so the hull follows the pose.
 */
export function addOutline(root, thickness = 0.012, color = 0x0a0c12) {
  const targets = [];
  root.traverse((o) => {
    if (o.isMesh && !o.userData.isOutline && !o.userData.noOutline) targets.push(o);
  });
  const mat = outlineMaterial(thickness, color);
  for (const o of targets) {
    let hull;
    if (o.isSkinnedMesh) {
      hull = new THREE.SkinnedMesh(o.geometry, mat);
      hull.bind(o.skeleton, o.bindMatrix);
    } else {
      hull = new THREE.Mesh(o.geometry, mat);
    }
    hull.userData.isOutline = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.frustumCulled = o.frustumCulled;
    hull.matrixAutoUpdate = false;
    o.updateMatrix();
    hull.matrix.copy(o.matrix);
    o.parent.add(hull);
  }
  return targets.length;
}

/** Small canvas-texture sprite used for floating damage numbers. */
export function makeTextSprite(text, color = '#fff3c4', size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.font = `bold ${size * 0.62}px "Segoe UI", Tahoma, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = size * 0.09;
  g.strokeStyle = 'rgba(8,10,16,.95)';
  g.strokeText(text, size / 2, size / 2);
  g.fillStyle = color;
  g.fillText(text, size / 2, size / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.75, 0.75, 0.75);
  return sprite;
}
