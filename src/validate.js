// Build checker: does every piece really attach to the model, and do any pieces occupy the same space?
// Units: 1 stud sideways, 0.4 per plate. Quaternions are [x,y,z,w]. A piece's local y axis is its height.
const JOINT = new Set(['ball', 'pinx', 'wheelx', 'rimx', 'tpin', 'taxle', 'tbeam', 'tbent', 'tang', 'tpanel', 'tconn', 'thinge', 'tpipe', 'tgear', 'twheel']);
const I = [0, 0, 0, 1];
const rot = (q, v) => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const frameOf = p => {
  let c, q, hf;
  if (p.world) {
    q = p.quat || I; c = [p.world.x, p.world.y, p.world.z];
    hf = [Math.max(0.2, (p.w || 1) / 2), Math.max(0.1, (p.h || 3) * 0.2), Math.max(0.2, (p.d || 1) / 2)];
  } else {
    q = I; hf = [p.w / 2, p.h * 0.2, p.d / 2]; c = [p.x + hf[0], p.y * 0.4 + hf[1], p.z + hf[2]];
  }
  const ax = [rot(q, [1, 0, 0]), rot(q, [0, 1, 0]), rot(q, [0, 0, 1])];
  return { c, q, hf, ax, joint: JOINT.has(p.shape), studs: !!p.studs, shape: p.shape, grid: !p.world };
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Penetration depth of two oriented boxes (smallest overlap over all separating axes); <= 0 means apart.
function penetration(A, B, shrink = 0.04) {
  const T = sub(B.c, A.c), ha = A.hf.map(v => v - shrink), hb = B.hf.map(v => v - shrink);
  const axes = [...A.ax, ...B.ax];
  for (const a of A.ax) for (const b of B.ax) { const x = cross(a, b); const l = Math.hypot(...x); if (l > 1e-4) axes.push([x[0] / l, x[1] / l, x[2] / l]); }
  let best = Infinity;
  for (const L of axes) {
    const ra = ha[0] * Math.abs(dot(A.ax[0], L)) + ha[1] * Math.abs(dot(A.ax[1], L)) + ha[2] * Math.abs(dot(A.ax[2], L));
    const rb = hb[0] * Math.abs(dot(B.ax[0], L)) + hb[1] * Math.abs(dot(B.ax[1], L)) + hb[2] * Math.abs(dot(B.ax[2], L));
    const pen = ra + rb - Math.abs(dot(T, L));
    if (pen <= 0) return 0;
    if (pen < best) best = pen;
  }
  return best;
}

// Is B sitting on A's studs (B above A, B's underside on A's top, same yaw to a quarter turn, stud lattices lined up)?
function studOn(A, B) {
  if (!A.studs || B.joint || A.joint) return false;
  const up = A.ax[1];
  if (dot(up, B.ax[1]) < 0.97) return false;
  const d = sub(B.c, A.c), along = dot(d, up);
  if (Math.abs(along - (A.hf[1] + B.hf[1])) > 0.15) return false;
  const dx = dot(d, A.ax[0]), dz = dot(d, A.ax[2]);
  // Relative yaw: where does B's local x axis point in A's frame?
  const bx = [dot(B.ax[0], A.ax[0]), dot(B.ax[0], A.ax[2])];
  const ang = Math.atan2(bx[1], bx[0]), q = Math.abs(((ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
  if (Math.min(q, Math.PI / 2 - q) > 0.14) return false;
  const turned = Math.abs(bx[0]) < 0.5;
  const bw = (turned ? B.hf[2] : B.hf[0]) * 2, bd = (turned ? B.hf[0] : B.hf[2]) * 2, aw = A.hf[0] * 2, ad = A.hf[2] * 2;
  const ovx = Math.min(aw / 2, dx + bw / 2) - Math.max(-aw / 2, dx - bw / 2);
  const ovz = Math.min(ad / 2, dz + bd / 2) - Math.max(-ad / 2, dz - bd / 2);
  if (ovx < 0.9 || ovz < 0.9) return false;
  const fr = v => Math.abs(v - Math.round(v));
  return fr(dx + (bw - aw) / 2) < 0.2 && fr(dz + (bd - ad) / 2) < 0.2;
}

// Joint pieces (balls, pins, axles, beams) grip whatever they are pushed into.
function gripped(A, B, tol = 0.35) {
  const near = (P, Q) => {
    for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
      const d = rot(P.q, [sx * P.hf[0], sy * P.hf[1], sz * P.hf[2]]);
      const l = sub([P.c[0] + d[0], P.c[1] + d[1], P.c[2] + d[2]], Q.c);
      if (Math.abs(dot(l, Q.ax[0])) <= Q.hf[0] + tol && Math.abs(dot(l, Q.ax[1])) <= Q.hf[1] + tol && Math.abs(dot(l, Q.ax[2])) <= Q.hf[2] + tol) return true;
    }
    return false;
  };
  return near(A, B) || near(B, A);
}

// Returns { n, main: Set of attached piece indexes, floating: [i], overlaps: [[i, j, depth]], edges }.
export function analyze(pieces, opt = {}) {
  const n = pieces.length, fr = pieces.map(frameOf), par = pieces.map((_, i) => i);
  const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const overlaps = [], rad = fr.map(f => Math.hypot(...f.hf));
  let edges = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const A = fr[a], B = fr[b];
    if (A.grid && B.grid) { par[find(a)] = find(b); continue; }
    if (Math.hypot(...sub(A.c, B.c)) > rad[a] + rad[b] + 0.6) continue;
    let ok = false;
    if (A.joint || B.joint) ok = gripped(A, B);
    else {
      ok = studOn(A, B) || studOn(B, A);
      const pen = penetration(A, B), soft = /slope|round|cone|deco/.test(A.shape + B.shape);
      if (pen > (soft ? 0.45 : 0.25)) overlaps.push([a, b, +pen.toFixed(2)]);
    }
    if (ok) { par[find(a)] = find(b); edges++; }
  }
  const size = new Map(); for (let i = 0; i < n; i++) { const r = find(i); size.set(r, (size.get(r) || 0) + 1); }
  let best = null; for (const [r, m] of size) if (best === null || m > size.get(best)) best = r;
  const main = new Set(), floating = [];
  for (let i = 0; i < n; i++) (find(i) === best ? main.add(i) : floating.push(i));
  return { n, main, floating, overlaps, edges };
}

// ---- Repair: put pieces on a real stud lattice, then drop what cannot be attached ----
const REGULAR = new Set(['box', 'slope', 'round', 'cone', 'deco']);
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

// Pieces that share an orientation (up axis, yaw to a quarter turn) share one stud lattice.
// Upright groups use the world lattice; tilted groups use the first piece of the group as their origin.
export function snapToLattice(pieces) {
  const groups = [];
  const snapped = [];
  pieces.forEach((p, i) => {
    if (!p.world || !REGULAR.has(p.shape)) return;
    const F = frameOf(p);
    let g = groups.find(g => dot(g.F.ax[1], F.ax[1]) > 0.995 && (() => {
      const a = Math.atan2(dot(F.ax[0], g.F.ax[2]), dot(F.ax[0], g.F.ax[0])), q = ((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
      return Math.min(q, Math.PI / 2 - q) < 0.06;
    })());
    if (!g) {
      const upright = F.ax[1][1] > 0.9995, a = Math.atan2(F.ax[0][2], F.ax[0][0]), q = ((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
      const world = upright && Math.min(q, Math.PI / 2 - q) < 0.06;
      g = { F, world, items: [] }; groups.push(g);
      g.U = world ? [1, 0, 0] : F.ax[0]; g.V = world ? [0, 1, 0] : F.ax[1]; g.W = world ? [0, 0, 1] : F.ax[2];
      g.o = world ? [0, 0, 0] : F.c; g.ehy = world ? 0 : F.hf[1]; g.ex = world ? 0 : F.hf[0]; g.ez = world ? 0 : F.hf[2];
      g.ox = world ? 0 : -F.hf[0]; g.oz = world ? 0 : -F.hf[2]; g.ob = world ? 0 : -F.hf[1];
    }
    g.items.push([i, F]);
  });
  for (const g of groups) for (const [i, F] of g.items) {
    const d = sub(F.c, g.o), lx = dot(d, g.U), ly = dot(d, g.V), lz = dot(d, g.W);
    const turned = Math.abs(dot(F.ax[0], g.U)) < 0.5;
    const ew = (turned ? F.hf[2] : F.hf[0]) * 2, ed = (turned ? F.hf[0] : F.hf[2]) * 2, hh = F.hf[1];
    const cx = Math.round(lx - ew / 2 - g.ox) + g.ox + ew / 2, cz = Math.round(lz - ed / 2 - g.oz) + g.oz + ed / 2;
    const cy = Math.round((ly - hh - g.ob) / 0.4) * 0.4 + g.ob + hh;
    let c = g.o; c = add(c, g.U, cx); c = add(c, g.V, cy); c = add(c, g.W, cz);
    const w = pieces[i].world, m = Math.hypot(c[0] - w.x, c[1] - w.y, c[2] - w.z);
    if (m > 1e-6) { pieces[i].world = { x: c[0], y: c[1], z: c[2] }; if (m > 0.02) snapped.push(i); }
  }
  return snapped.length;
}

// Snap, then remove pieces that overlap an earlier piece or that do not attach to the main body.
// Returns the number of pieces removed. Updates b.pieces and b.steps in place.
export function cleanBuild(b) {
  const ps = b.pieces;
  if (!ps.some(p => p.world)) return 0;
  snapToLattice(ps);
  const drop = new Set();
  let r = analyze(ps);
  for (const [a, c] of r.overlaps) drop.add(Math.max(a, c)); // the later piece is the one that should not be there
  const keep = ps.filter((_, i) => !drop.has(i));
  const r2 = drop.size ? analyze(keep) : r;
  const idx = ps.map((_, i) => i).filter(i => !drop.has(i)), gone = new Set(drop);
  r2.floating.forEach(k => gone.add(idx[k]));
  if (!gone.size) return 0;
  const map = new Map(), out = [];
  ps.forEach((p, i) => { if (!gone.has(i)) { map.set(i, out.length); out.push(p); } });
  b.pieces.length = 0; out.forEach(p => b.pieces.push(p));
  for (const st of b.steps) st.pieces = st.pieces.filter(i => map.has(i)).map(i => map.get(i));
  b.steps = b.steps.filter(st => st.pieces.length);
  return gone.size;
}
