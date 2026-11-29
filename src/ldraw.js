// Real LEGO part shapes from the LDraw library (loaded on demand, cached by the browser).
import * as THREE from 'three';
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = 'https://raw.githubusercontent.com/gkjohnson/ldraw-parts-library/master/complete/ldraw/';
const LDU = 1 / 20; // 20 LDraw units = 1 stud

let loader = null;
const raw = new Map();      // id -> Promise<{mesh, lines, box} | null>
const fitted = new Map();   // id|w|d|h|facing -> {full, edges} | null

function getLoader() {
  if (!loader) {
    loader = new LDrawLoader();
    loader.setPartsLibraryPath(BASE);
    loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
    loader.smoothNormals = true;
  }
  return loader;
}

function clean(g) {
  g = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function extract(group) {
  group.updateMatrixWorld(true);
  const meshes = [], lines = [];
  const flip = new THREE.Matrix4().makeScale(LDU, -LDU, -LDU); // LDraw is -Y up
  group.traverse(o => {
    if (o.isMesh && o.geometry) meshes.push(clean(o.geometry).applyMatrix4(o.matrixWorld).applyMatrix4(flip));
    else if (o.isLineSegments && !o.isConditionalLine && o.geometry) {
      const g = new THREE.BufferGeometry().setAttribute('position', o.geometry.attributes.position.clone());
      lines.push(g.applyMatrix4(o.matrixWorld).applyMatrix4(flip));
    }
  });
  if (!meshes.length) return null;
  const mesh = mergeGeometries(meshes);
  const lineGeo = lines.length ? mergeGeometries(lines) : new THREE.EdgesGeometry(mesh, 30);
  mesh.computeBoundingBox();
  return { mesh, lines: lineGeo, box: mesh.boundingBox.clone() };
}

export function ldrawId(p) {
  const id = p.ld || p.num;
  return String(id).toLowerCase().replace(/\.dat$/, '');
}

export function loadRaw(id) {
  if (raw.has(id)) return raw.get(id);
  const pr = new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 25000);
    try {
      getLoader().load(`${BASE}parts/${id}.dat`,
        g => { clearTimeout(timer); try { resolve(extract(g)); } catch { resolve(null); } },
        undefined,
        () => { clearTimeout(timer); resolve(null); });
    } catch { clearTimeout(timer); resolve(null); }
  });
  raw.set(id, pr);
  return pr;
}

// Centroid of the highest vertices, i.e. which way the tall side of a slope points.
function highSide(geo) {
  const pos = geo.attributes.position, box = geo.boundingBox;
  const cut = box.max.y - (box.max.y - box.min.y) * 0.3;
  let x = 0, z = 0, n = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) >= cut) { x += pos.getX(i); z += pos.getZ(i); n++; }
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  return n ? new THREE.Vector2(x / n - cx, z / n - cz) : new THREE.Vector2();
}

// Rotate and centre a real part so it fills the piece's footprint. Returns null if it doesn't match.
export function fitPart(id, data, p, PH) {
  const key = [id, p.w, p.d, p.h, p.facing || 0, p.shape].join('|');
  if (fitted.has(key)) return fitted.get(key);
  const b = data.box, bx = b.max.x - b.min.x, bz = b.max.z - b.min.z;
  const slope = p.shape === 'slope';
  const hs = slope ? highSide(data.mesh) : null;
  const want = { 0: [0, 1], 2: [0, -1], 1: [-1, 0], 3: [1, 0] }[p.facing || 0];
  let best = null;
  for (let r = 0; r < 4; r++) {
    const sx = r % 2 ? bz : bx, sz = r % 2 ? bx : bz;
    let score = Math.abs(sx - p.w) + Math.abs(sz - p.d);
    if (slope && hs.length() > 0.05) {
      const t = r * Math.PI / 2;
      const hx = hs.x * Math.cos(t) + hs.y * Math.sin(t), hz = -hs.x * Math.sin(t) + hs.y * Math.cos(t);
      const len = Math.hypot(hx, hz);
      score -= ((hx * want[0] + hz * want[1]) / len) * 2;
    }
    if (!best || score < best.score - 1e-6) best = { r, score, sx, sz };
  }
  const dimErr = Math.abs(best.sx - p.w) + Math.abs(best.sz - p.d) - (slope ? 0 : 0);
  if (p.shape !== 'deco' && dimErr > 1.2) { fitted.set(key, null); return null; }
  const m = new THREE.Matrix4().makeRotationY(best.r * Math.PI / 2);
  const full = data.mesh.clone().applyMatrix4(m);
  const edges = data.lines.clone().applyMatrix4(m);
  full.computeBoundingBox();
  const fb = full.boundingBox;
  const H = p.h * PH;
  const shift = new THREE.Matrix4().makeTranslation(-(fb.min.x + fb.max.x) / 2, -H / 2 - fb.min.y, -(fb.min.z + fb.max.z) / 2);
  full.applyMatrix4(shift); edges.applyMatrix4(shift);
  const out = { full, edges };
  fitted.set(key, out);
  return out;
}
