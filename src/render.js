import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ldrawId, loadRaw, fitPart } from './ldraw.js';

const PH = 0.4;          // plate height in stud units
const GAP = 0.03;        // tiny gap so bricks read as separate
const STUD_R = 0.3, STUD_H = 0.18;

const studGeo = new THREE.CylinderGeometry(STUD_R, STUD_R, STUD_H, 16);

function studsOn(w, d, topY, rows) {
  const gs = [];
  for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) {
    if (rows && !rows(i, k)) continue;
    const g = studGeo.clone();
    g.translate(i - w / 2 + 0.5, topY + STUD_H / 2, k - d / 2 + 0.5);
    gs.push(g);
  }
  return gs;
}

function slopeBody(w, d, H) {
  const s = new THREE.Shape();
  const low = Math.min(0.12, H * 0.3);
  s.moveTo(0, 0); s.lineTo(d, 0); s.lineTo(d, H);
  if (d >= 2) s.lineTo(d - 1, H);
  s.lineTo(0, low); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.rotateY(-Math.PI / 2);
  g.translate(w, 0, 0);
  g.translate(-w / 2, -H / 2, -d / 2);
  return g;
}

// Technic beam: rounded ends, a hole at every stud, lying in the x/y plane with holes along z.
function technicBeam(len) {
  const r = 0.48, s = new THREE.Shape();
  s.moveTo(0, -r); s.lineTo(len - 1, -r);
  s.absarc(len - 1, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(0, r);
  s.absarc(0, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  for (let i = 0; i < len; i++) { const h = new THREE.Path(); h.absarc(i, 0, 0.24, 0, Math.PI * 2, true); s.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false, curveSegments: 10 });
  g.translate(-(len - 1) / 2, 0, -0.45);
  return g;
}

// Beam starting at the origin hole and running `len` holes along +x (rotate afterwards).
function beamFrom(len) { const g = technicBeam(len); g.translate((len - 1) / 2, 0, 0); return g; }
function mergeClean(gs) { return mergeGeometries(gs.map(g => { g = g.toNonIndexed(); g.deleteAttribute('uv'); return g; })); }
function technicL(ax, ay, dx, dy) {
  const a = beamFrom(ax); if (dx < 0) a.rotateZ(Math.PI);
  const b = beamFrom(ay); b.rotateZ(dy > 0 ? Math.PI / 2 : -Math.PI / 2);
  return mergeClean([a, b]);
}
// Straight arm runs left from the end hole; the bent arm angles up at 53.5 degrees.
function technicBent(sLen, tLen) {
  const a = beamFrom(sLen); a.rotateZ(Math.PI);
  const b = beamFrom(tLen); b.rotateZ((53.5 * Math.PI) / 180);
  return mergeClean([a, b]);
}
// Angled axle-pin connector: hub in this layer, pin toward the beam (sgn), axle tilted up off the outward direction.
function technicAngled(angle, sgn) {
  const hub = new THREE.CylinderGeometry(0.34, 0.34, 0.9, 16).rotateX(Math.PI / 2);
  const pin = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 14).rotateX(Math.PI / 2).translate(0, 0, sgn * 0.8);
  const dev = ((180 - angle) * Math.PI) / 180, L = 1.7;
  const dir = new THREE.Vector3(0, Math.sin(dev), -sgn * Math.cos(dev)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const arms = [new THREE.BoxGeometry(0.42, 0.14, L), new THREE.BoxGeometry(0.14, 0.42, L)].map(g => { g = g.toNonIndexed(); g.translate(0, 0, L / 2 + 0.2); g.applyQuaternion(q); return g; });
  return mergeClean([hub, pin, ...arms]);
}
// Armour plate hugging the outside face of a beam layer (sgn = direction toward the beams), with pegs.
function technicPanel(w, h, sgn) {
  const r = 0.14, W = w - 0.1, Hh = h - 0.1, sh = new THREE.Shape();
  const x0 = -W / 2, y0 = -Hh / 2;
  sh.moveTo(x0 + r, y0); sh.lineTo(x0 + W - r, y0); sh.quadraticCurveTo(x0 + W, y0, x0 + W, y0 + r);
  sh.lineTo(x0 + W, y0 + Hh - r); sh.quadraticCurveTo(x0 + W, y0 + Hh, x0 + W - r, y0 + Hh);
  sh.lineTo(x0 + r, y0 + Hh); sh.quadraticCurveTo(x0, y0 + Hh, x0, y0 + Hh - r);
  sh.lineTo(x0, y0 + r); sh.quadraticCurveTo(x0, y0, x0 + r, y0);
  const slab = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 4 });
  slab.translate(0, 0, -0.11 + sgn * -0.0);
  const gs = [slab];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) gs.push(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 12).rotateX(Math.PI / 2).translate(-w / 2 + 0.5 + i, -h / 2 + 0.5 + j, sgn * 0.45));
  return mergeClean(gs);
}
function technicConn(sgn) {
  const hub = new THREE.CylinderGeometry(0.34, 0.34, 0.5, 16).rotateX(Math.PI / 2);
  const bar = new THREE.CylinderGeometry(0.2, 0.2, 1.3, 12).rotateZ(Math.PI / 2);
  const pin = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 12).rotateX(Math.PI / 2).translate(0, 0, sgn * 0.7);
  return mergeClean([hub, bar, pin]);
}
function technicHinge(sgn) {
  const base = new THREE.BoxGeometry(0.9, 0.5, 0.5).translate(0, 0.2, 0);
  const barrel = new THREE.CylinderGeometry(0.2, 0.2, 0.9, 14).rotateZ(Math.PI / 2).translate(0, 0.62, -sgn * 0.1);
  const flap = new THREE.BoxGeometry(0.9, 0.14, 1.1).translate(0, 0, -sgn * 0.55).rotateX(sgn * 0.6).translate(0, 0.7, -sgn * 0.1);
  const pin = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 12).rotateX(Math.PI / 2).translate(0, 0, sgn * 0.7);
  return mergeClean([base, barrel, flap, pin]);
}
function technicPipe() {
  const a = new THREE.CylinderGeometry(0.22, 0.22, 1.4, 14).translate(0, 0.9, 0);
  const b = new THREE.CylinderGeometry(0.34, 0.3, 0.3, 14).translate(0, 1.65, 0);
  const c = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 12).rotateX(Math.PI / 2).translate(0, 0, 0);
  return mergeClean([a, b, c]);
}
// Gear: teeth around the pitch circle (radius = teeth / 16 studs), with an axle hole.
function technicGear(teeth) {
  const r = teeth / 16, ro = r + 0.07, ri = Math.max(0.2, r - 0.09), s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2, step = (Math.PI * 2) / teeth;
    const pts = [[ri, a0], [ro, a0 + step * 0.25], [ro, a0 + step * 0.5], [ri, a0 + step * 0.75]];
    pts.forEach(([rr, a], j) => (i === 0 && j === 0 ? s.moveTo : s.lineTo).call(s, rr * Math.cos(a), rr * Math.sin(a)));
  }
  const hole = new THREE.Path();
  const q = 0.08, w = 0.22;
  [[-q, -w], [q, -w], [q, -q], [w, -q], [w, q], [q, q], [q, w], [-q, w], [-q, q], [-w, q], [-w, -q], [-q, -q]].forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, y)));
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -0.21);
  return g;
}

const cache = new Map();
// Returns { body, full } geometries centred on the piece's footprint.
function pieceGeometry(p) {
  const key = [p.shape, p.deco, p.w, p.d, p.h, p.studs, p.facing, p.eye, p.orient, p.L, p.rotY, p.R, p.ax, p.ay, p.dx, p.dy, p.s, p.t, p.teeth, p.angle, p.sgn, p.deco2].join('|');
  if (cache.has(key)) return cache.get(key);
  const H = p.h * PH - GAP;
  let body, extra = [];
  const w = p.w - GAP * 2, d = p.d - GAP * 2;
  if (p.shape === 'tL') {
    body = technicL(p.ax, p.ay, p.dx, p.dy);
  } else if (p.shape === 'tbent') {
    body = technicBent(p.s, p.t);
  } else if (p.shape === 'tang') {
    body = technicAngled(p.angle, p.sgn);
  } else if (p.shape === 'ball') {
    body = new THREE.SphereGeometry(0.56, 20, 14);
  } else if (p.shape === 'tpanel') {
    body = technicPanel(p.w, p.h, p.sgn);
  } else if (p.shape === 'tconn') {
    body = technicConn(p.sgn);
  } else if (p.shape === 'thinge') {
    body = technicHinge(p.sgn);
  } else if (p.shape === 'tpipe') {
    body = technicPipe();
  } else if (p.shape === 'tgear') {
    body = technicGear(p.teeth);
  } else if (p.shape === 'tbeam') {
    body = technicBeam(p.L);
    if (p.orient === 'v') body.rotateZ(Math.PI / 2);
    if (p.rotY) body.rotateY(p.rotY);
  } else if (p.shape === 'pinx') {
    body = new THREE.CylinderGeometry(0.22, 0.22, 1.5, 14).rotateZ(Math.PI / 2);
  } else if (p.shape === 'wheelx') {
    body = new THREE.CylinderGeometry(p.R, p.R, 0.9, 32).rotateZ(Math.PI / 2);
  } else if (p.shape === 'rimx') {
    body = new THREE.CylinderGeometry(p.R * 0.62, p.R * 0.62, 0.96, 24).rotateZ(Math.PI / 2);
  } else if (p.shape === 'taxle') {
    // A Technic axle has a + shaped cross-section.
    const a1 = new THREE.BoxGeometry(0.42, 0.14, p.L).toNonIndexed(), a2 = new THREE.BoxGeometry(0.14, 0.42, p.L).toNonIndexed();
    [a1, a2].forEach(g => g.deleteAttribute('uv'));
    body = mergeGeometries([a1, a2]);
  } else if (p.shape === 'tpin') {
    body = new THREE.CylinderGeometry(0.22, 0.22, 1.5, 14).rotateX(Math.PI / 2);
  } else if (p.shape === 'twheel') {
    body = new THREE.CylinderGeometry(1.25, 1.25, 0.9, 30).rotateX(Math.PI / 2);
  } else if (p.shape === 'deco') {
    body = decoGeometry(p);
  } else if (p.shape === 'round') {
    body = new THREE.CylinderGeometry(w / 2, w / 2, H, 28);
    if (p.studs) extra = studsOn(p.w, p.d, H / 2);
  } else if (p.shape === 'cone') {
    body = new THREE.CylinderGeometry(0.2, w / 2, H, 24);
    extra = [new THREE.CylinderGeometry(0.2, 0.2, STUD_H, 12).translate(0, H / 2 + STUD_H / 2, 0)];
  } else if (p.shape === 'slope') {
    const side = p.facing === 1 || p.facing === 3;
    const lw = side ? p.d : p.w, ld = side ? p.w : p.d;
    body = slopeBody(lw - GAP * 2, ld - GAP * 2, H);
    if (ld >= 2) extra = studsOn(lw, ld, H / 2, (i, k) => k === ld - 1);
    const rot = { 0: 0, 2: Math.PI, 1: -Math.PI / 2, 3: Math.PI / 2 }[p.facing || 0];
    if (rot) { body.rotateY(rot); extra.forEach(g => g.rotateY(rot)); }
  } else {
    body = new THREE.BoxGeometry(w, H, d);
    if (p.studs) extra = studsOn(p.w, p.d, H / 2);
  }
  body = body.toNonIndexed ? body.toNonIndexed() : body;
  const parts = [body, ...extra.map(g => g.toNonIndexed())];
  parts.forEach(g => { g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); });
  const full = parts.length > 1 ? mergeGeometries(parts) : body;
  const edges = new THREE.EdgesGeometry(body, 28);
  const out = { full, edges };
  cache.set(key, out);
  return out;
}

function decoGeometry(p) {
  const H = p.h * PH;
  switch (p.eye ? 'eye' : p.deco) {
    case 'wheel': { const g = new THREE.CylinderGeometry(0.95, 0.95, 0.8, 28); g.rotateZ(Math.PI / 2); g.translate(0, 0.95 - H / 2, 0); return g; }
    case 'spike': { const g = new THREE.ConeGeometry(0.38, 1.05, 14); g.translate(0, 0.525 - H / 2, 0); return g; }
    case 'antenna': {
      const a = new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8).translate(0, 0.55 - H / 2, 0).toNonIndexed();
      const b = new THREE.SphereGeometry(0.16, 12, 8).translate(0, 1.15 - H / 2, 0).toNonIndexed();
      [a, b].forEach(g => g.deleteAttribute('uv'));
      return mergeGeometries([a, b]);
    }
    case 'fin': { const g = new THREE.BoxGeometry(0.16, 0.95, 0.9); g.translate(0, 0.475 - H / 2, 0); return g; }
    case 'rotor': {
      const a = new THREE.BoxGeometry(1.8, 0.08, 0.25).translate(0, 0.2 - H / 2, 0).toNonIndexed();
      const b = new THREE.BoxGeometry(0.25, 0.08, 1.8).translate(0, 0.2 - H / 2, 0).toNonIndexed();
      [a, b].forEach(g => g.deleteAttribute('uv'));
      return mergeGeometries([a, b]);
    }
    case 'hinge': {
      const base = new THREE.BoxGeometry(0.9, 0.3, 0.6).translate(0, 0.15 - H / 2, -0.1).toNonIndexed();
      const barrel = new THREE.CylinderGeometry(0.17, 0.17, 0.9, 14).rotateZ(Math.PI / 2).translate(0, 0.38 - H / 2, 0.22).toNonIndexed();
      const flap = new THREE.BoxGeometry(0.9, 0.12, 0.7).translate(0, 0.06, 0.35).rotateX(-0.9).translate(0, 0.4 - H / 2, 0.22).toNonIndexed();
      [base, barrel, flap].forEach(g => g.deleteAttribute('uv'));
      return mergeGeometries([base, barrel, flap]);
    }
    case 'conn': {
      const a = new THREE.CylinderGeometry(0.3, 0.3, 0.5, 16).translate(0, 0.25 - H / 2, 0).toNonIndexed();
      const b = new THREE.CylinderGeometry(0.2, 0.2, 0.9, 12).rotateZ(Math.PI / 2).translate(0, 0.5 - H / 2, 0).toNonIndexed();
      [a, b].forEach(g => g.deleteAttribute('uv'));
      return mergeGeometries([a, b]);
    }
    case 'pipe': {
      const a = new THREE.CylinderGeometry(0.2, 0.2, 1.3, 14).translate(0, 0.65 - H / 2, 0).toNonIndexed();
      const b = new THREE.CylinderGeometry(0.3, 0.3, 0.25, 14).translate(0, 1.4 - H / 2, 0).toNonIndexed();
      [a, b].forEach(g => g.deleteAttribute('uv'));
      return mergeGeometries([a, b]);
    }
    case 'gear': {
      const g = technicGear(8); g.rotateX(-Math.PI / 2); g.translate(0, 0.25 - H / 2, 0); return g;
    }
    case 'pad': { const g = new THREE.BoxGeometry(0.95, 0.3, 0.95); g.translate(0, 0.15 - H / 2, 0); return g; }
    case 'panel': {
      const g = new THREE.BoxGeometry(0.9, 0.12, 0.9).translate(0, 0.06, 0).rotateX(-0.55).translate(0, 0.45 - H / 2, 0); return g;
    }
    case 'limb': { const g = new THREE.CapsuleGeometry(0.2, 0.7, 4, 10); g.translate(0, 0.55 - H / 2, 0); return g; }
    case 'dish': { const g = new THREE.CylinderGeometry(0.75, 0.3, 0.2, 24); g.translate(0, 0.1 - H / 2, 0); return g; }
    case 'eye': { const g = new THREE.SphereGeometry(0.42, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(0, -H / 2, 0); return g; }
    default: { const g = new THREE.OctahedronGeometry(0.38); g.translate(0, 0.38 - H / 2, 0); return g; }
  }
}

const matCache = new Map();
function materials(color) {
  const key = color.id + (color.trans ? 't' : '');
  if (matCache.has(key)) return matCache.get(key);
  const c = new THREE.Color('#' + color.rgb);
  const hsl = {}; c.getHSL(hsl);
  // Very dark parts (black, dark grey) are drawn as charcoal with light outlines,
  // like real instruction booklets, so their shape stays readable.
  const dark = hsl.l < 0.22;
  if (dark) c.setHSL(hsl.h, hsl.s * 0.15, Math.max(hsl.l, 0.09));
  const mesh = new THREE.MeshStandardMaterial({
    color: c, roughness: dark ? 0.55 : 0.32, metalness: 0.02,
    transparent: !!color.trans, opacity: color.trans ? 0.62 : 1,
  });
  const edge = new THREE.LineBasicMaterial({
    color: dark ? new THREE.Color('#9aa7b4') : new THREE.Color().setHSL(hsl.h, hsl.s * 0.6, Math.max(0.04, hsl.l * 0.38)),
  });
  const out = { mesh, edge };
  matCache.set(key, out);
  return out;
}
const highlightEdge = new THREE.LineBasicMaterial({ color: 0xffb000 });

// Instruction-booklet arrow: tip at the origin, pointing down -Y, body going up.
const arrowMat = new THREE.MeshBasicMaterial({ color: 0xd6262b });
const arrowGeo = (() => {
  const head = new THREE.ConeGeometry(0.32, 0.65, 18).rotateX(Math.PI).translate(0, 0.325, 0).toNonIndexed();
  const shaft = new THREE.CylinderGeometry(0.11, 0.11, 1.3, 12).translate(0, 0.65 + 0.65, 0).toNonIndexed();
  [head, shaft].forEach(g => g.deleteAttribute('uv'));
  return mergeGeometries([head, shaft]);
})();
const UP = new THREE.Vector3(0, 1, 0);

export class Viewer {
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb3c8, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(10, 22, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 80 });
    this.sun = sun;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xffffff, 0.7);
    fill.position.set(-12, 6, -4);
    this.scene.add(fill);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.14 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.model = new THREE.Group();
    this.scene.add(this.model);
    this.arrows = new THREE.Group();
    this.model.add(this.arrows);
    this.objs = [];
    this.anims = [];
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const loop = (t) => { this.tick(t); this.controls.update(); this.renderer.render(this.scene, this.camera); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.el;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  load(build) {
    for (const o of this.objs) this.model.remove(o.group);
    this.objs = [];
    this.anims = [];
    const stepOf = new Map();
    build.steps.forEach((s, i) => s.pieces.forEach(pi => stepOf.set(pi, i)));
    const box = new THREE.Box3();
    build.pieces.forEach((p, i) => {
      if (!stepOf.has(i)) return;
      const geo = pieceGeometry(p);
      const m = materials(p.color);
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(geo.full, m.mesh);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const lines = new THREE.LineSegments(geo.edges, m.edge);
      group.add(mesh, lines);
      if (p.world) {
        group.position.set(p.world.x, p.world.y, p.world.z);
        if (p.quat) group.quaternion.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3]);
        if (p.scale) group.scale.setScalar(p.scale);
      } else if (p.tech) {
        // Technic pieces use studs on every axis; pins sit on the boundary between two layers.
        group.position.set(p.x + p.w / 2, p.y + p.h / 2, p.shape === 'tpin' ? p.z : p.shape === 'taxle' ? p.z + p.L / 2 : p.z + 0.5);
        if (p.phase) group.rotation.z = p.phase;
        if (p.spin) {
          const pv = p.pivot ? new THREE.Vector3(p.pivot[0], p.pivot[1], group.position.z) : group.position.clone();
          group.userData.spin = { rate: p.spin, pivot: pv, offset: group.position.clone().sub(pv), base: group.rotation.z };
        }
      } else {
        let x = p.x + p.w / 2, z = p.z + p.d / 2;
        if (p.side) x += p.side * 0.1;
        group.position.set(x, p.y * PH + (p.h * PH) / 2, z);
      }
      group.userData.baseY = group.position.y;
      group.userData.baseZ = group.position.z;
      this.model.add(group);
      this.objs.push({ group, mesh, lines, edgeMat: m.edge, step: stepOf.get(i), piece: p, block: geo });
      if (p.world) {
        box.expandByPoint(new THREE.Vector3(p.world.x - p.ext.x, p.world.y - p.ext.y, p.world.z - p.ext.z));
        box.expandByPoint(new THREE.Vector3(p.world.x + p.ext.x, p.world.y + p.ext.y, p.world.z + p.ext.z));
      } else if (p.tech) {
        const gp = group.position;
        let x0 = gp.x - p.w / 2, x1 = gp.x + p.w / 2, y0 = gp.y - p.h / 2, y1 = gp.y + p.h / 2;
        if (p.shape === 'twheel') { x0 = gp.x - 1.25; x1 = gp.x + 1.25; y0 = gp.y - 1.25; y1 = gp.y + 1.25; }
        if (p.shape === 'tgear') { const r = p.teeth / 16 + 0.1; x0 = gp.x - r; x1 = gp.x + r; y0 = gp.y - r; y1 = gp.y + r; }
        if (p.shape === 'tL') { x0 = gp.x - 0.5 - (p.dx < 0 ? p.ax - 1 : 0); x1 = gp.x + 0.5 + (p.dx > 0 ? p.ax - 1 : 0); y0 = gp.y - 0.5 - (p.dy < 0 ? p.ay - 1 : 0); y1 = gp.y + 0.5 + (p.dy > 0 ? p.ay - 1 : 0); }
        if (p.shape === 'tbent') { const a = (53.5 * Math.PI) / 180; x0 = gp.x - p.s + 0.5; x1 = gp.x + (p.t - 1) * Math.cos(a) + 0.5; y0 = gp.y - 0.5; y1 = gp.y + (p.t - 1) * Math.sin(a) + 0.5; }
        if (p.shape === 'tang') y1 += 2;
        if (p.shape === 'thinge' || p.shape === 'tpipe') y1 += 1.5;
        if (p.shape === 'tpanel') { x0 = gp.x - p.w / 2; x1 = gp.x + p.w / 2; y0 = gp.y - p.h / 2; y1 = gp.y + p.h / 2; }
        box.expandByPoint(new THREE.Vector3(x0, y0, p.z));
        box.expandByPoint(new THREE.Vector3(x1, y1, p.z + 1));
      } else {
        box.expandByPoint(new THREE.Vector3(p.x, p.y * PH, p.z));
        box.expandByPoint(new THREE.Vector3(p.x + p.w, (p.y + p.h) * PH, p.z + p.d));
      }
    });
    // Centre on the ground
    const c = box.getCenter(new THREE.Vector3());
    this.cx = c.x;
    this.model.position.set(-c.x, -box.min.y, -c.z);
    const size = box.getSize(new THREE.Vector3());
    this.radius = Math.max(size.x, size.y * 1.2, size.z, 4);
    this.center = new THREE.Vector3(0, size.y / 2, 0);
    this.frame();
  }
  // Swap the simple blocks for real LEGO shapes as they load.
  async useRealParts(on, onProgress) {
    this.real = on;
    const token = (this.loadToken = (this.loadToken || 0) + 1);
    if (!on) {
      for (const o of this.objs) { o.mesh.geometry = o.block.full; o.lines.geometry = o.block.edges; }
      return;
    }
    const todo = this.objs.filter(o => !o.piece.tech && o.piece.shape !== 'ball' && (!o.piece.world || o.piece.quat) && !(o.piece.deco === 'wheel' || o.piece.eye && o.piece.shape === 'deco'));
    const ids = [...new Set(todo.map(o => ldrawId(o.piece)))];
    let done = 0;
    onProgress?.(0, ids.length);
    const queue = [...ids];
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        const data = await loadRaw(id);
        if (token !== this.loadToken) return;
        if (data) for (const o of todo) {
          if (ldrawId(o.piece) !== id) continue;
          const g = fitPart(id, data, o.piece, PH);
          if (g) { o.mesh.geometry = g.full; o.lines.geometry = g.edges; }
        }
        onProgress?.(++done, ids.length);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }
  renderNow() { this.controls.update(); this.renderer.render(this.scene, this.camera); }
  // Render each step to an image (used for printing).
  stepImages(n, w = 900, h = 680) {
    const canvas = this.renderer.domElement;
    const prev = { w: canvas.clientWidth, h: canvas.clientHeight, pos: this.camera.position.clone(), target: this.controls.target.clone() };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.frame();
    this.scene.background = new THREE.Color('#e8eff5');
    const shots = [];
    for (let i = 0; i < n; i++) { this.showStep(i, false); this.renderNow(); shots.push(canvas.toDataURL('image/jpeg', 0.85)); }
    this.showAll(); this.renderNow(); const final = canvas.toDataURL('image/jpeg', 0.9);
    this.scene.background = null;
    this.camera.position.copy(prev.pos); this.controls.target.copy(prev.target);
    this.resize();
    return { shots, final };
  }
  frame() {
    const r = this.radius * 2.4;
    this.camera.position.set(r * 0.62, this.center.y + r * 0.55, -r * 0.85); // front is -z
    this.controls.target.copy(this.center);
    this.controls.update();
  }
  placeArrows(n) {
    this.arrows.clear();
    if (!isFinite(n)) return;
    const news = this.objs.filter(o => o.step === n).slice(0, 6);
    for (const o of news) {
      const p = o.piece;
      const hang = !!p.hang;
      // Point at the top of the new piece from above-front (or at its underside if it hangs below something).
      // Technic pieces are pushed on from the front, so their arrows come from the front.
      const dir = p.world ? new THREE.Vector3(Math.sign(p.world.x - (this.cx ?? 0)) || 1, 0.5, -0.5).normalize()
        : p.tech ? new THREE.Vector3(0.3, 0.35, -1).normalize() : new THREE.Vector3(0, hang ? -1 : 1, -0.55).normalize();
      const target = p.world ? new THREE.Vector3(p.world.x, p.world.y, p.world.z)
        : p.tech
        ? new THREE.Vector3(o.group.position.x, o.group.userData.baseY, p.shape === 'tpin' ? p.z - 0.75 : p.z)
        : new THREE.Vector3(p.x + p.w / 2, (hang ? p.y : p.y + p.h) * PH, p.z + p.d / 2);
      const a = new THREE.Mesh(arrowGeo, arrowMat);
      a.quaternion.setFromUnitVectors(UP, dir);
      a.userData = { target, dir };
      a.position.copy(target).addScaledVector(dir, 0.25);
      a.renderOrder = 10;
      this.arrows.add(a);
    }
  }
  showStep(n, animate = true) {
    this.placeArrows(n);
    const now = performance.now();
    for (const o of this.objs) {
      o.group.visible = o.step <= n;
      const isNew = o.step === n;
      o.lines.material = isNew ? highlightEdge : o.edgeMat;
      o.group.position.y = o.group.userData.baseY;
      o.group.position.z = o.group.userData.baseZ ?? o.group.position.z;
      if (isNew && animate && !this.reduceMotion) {
        if (o.piece.tech) o.group.position.z -= 1.6; else o.group.position.y += 1.6;
        this.anims.push({ o, start: now, delay: (o.piece.x + o.piece.z) * 6 });
      }
    }
  }
  showAll() { this.showStep(Infinity, false); this.arrows.clear(); for (const o of this.objs) o.lines.material = o.edgeMat; }
  setSpinning(on) { this.spinning = on; this.spinStart = performance.now(); }
  tick(t) {
    if (this.spinning) {
      const a = ((t - this.spinStart) / 1000) * 1.6;
      for (const o of this.objs) {
        const sp = o.group.userData.spin;
        if (!sp || !o.group.visible) continue;
        const ang = a * sp.rate;
        o.group.rotation.z = sp.base + ang;
        const off = sp.offset.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), ang);
        o.group.position.x = sp.pivot.x + off.x; o.group.position.y = sp.pivot.y + off.y;
      }
    }
    if (!this.reduceMotion) for (const a of this.arrows.children) a.position.copy(a.userData.target).addScaledVector(a.userData.dir, 0.25 + 0.18 * (1 + Math.sin(t / 220)));
    this.anims = this.anims.filter(a => {
      const k = Math.min(1, Math.max(0, (t - a.start - Math.max(0, a.delay)) / 320));
      const e = 1 - Math.pow(1 - k, 3);
      if (a.o.piece.tech) a.o.group.position.z = a.o.group.userData.baseZ - 1.6 * (1 - e);
      else a.o.group.position.y = a.o.group.userData.baseY + 1.6 * (1 - e);
      return k < 1;
    });
  }
  snapshot() { return this.renderer.domElement.toDataURL('image/png'); }
}
