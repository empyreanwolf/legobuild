// Technic style: models made of criss-crossed layers of beams joined by pins.
// Each layer lies in the x/y plane (x across, y up, in studs = hole spacing). Layers stack along z.
// Even layers have beams running across, odd layers have beams running up, and every beam is pinned
// to the layer behind it where their holes line up.

import { buildInventory } from './parts.js';
import { makeRng } from './generator.js';

// '#' = beam, '.' = empty, 'O' = wheel. Row 0 is the top. Front views are symmetric.
const TEMPLATES = {
  robot: { label: 'Robot', view: 'front', rows: [
    '...#####...',
    '...#.#.#...',
    '...#####...',
    '....###....',
    '.#########.',
    '###########',
    '#.#######.#',
    '#.#######.#',
    '#.#######.#',
    '...##.##...',
    '...##.##...',
    '...##.##...',
    '..###.###..',
  ] },
  monster: { label: 'Monster', view: 'front', rows: [
    '.#.......#.',
    '.##.....##.',
    '.#########.',
    '###.###.###',
    '###########',
    '###.....###',
    '.#########.',
    '.#########.',
    '.##.....##.',
    '###.....###',
  ] },
  animal: { label: 'Animal', view: 'side', rows: [
    '##..........',
    '###.........',
    '####.......#',
    '.##########.',
    '..#########.',
    '..##....##..',
    '..##....##..',
    '.###...###..',
  ] },
  dinosaur: { label: 'Dinosaur', view: 'side', rows: [
    '####............',
    '#####...........',
    '.###............',
    '..###......#....',
    '..############..',
    '...#############',
    '....#########...',
    '.....##...##....',
    '.....##...##....',
    '....###..###....',
  ] },
  car: { label: 'Car', view: 'side', rows: [
    '.....######.....',
    '....##....##....',
    '################',
    '################',
    '..O........O....',
  ] },
  spaceship: { label: 'Spaceship', view: 'side', rows: [
    '........###.....',
    '......######..##',
    '..##############',
    '################',
    '...##########...',
    '....#..#..#.....',
  ] },
};
export const TECHNIC_KINDS = Object.keys(TEMPLATES);

const NAMES = {
  pre: ['Gear', 'Torque', 'Piston', 'Axle', 'Crank', 'Hydro', 'Turbo'],
  core: { robot: ['Bot', 'Mech', 'Titan'], monster: ['Beast', 'Brute', 'Gnasher'], animal: ['Hound', 'Stag', 'Pup'], dinosaur: ['Rex', 'Raptor', 'Stomper'], car: ['Racer', 'Buggy', 'Crawler'], spaceship: ['Glider', 'Cruiser', 'Lancer'] },
};

const PIN_RE = /^Technic (Axle )?Pin\b/i;
const PIN_SKIP = /towball|tow ball|connector|hub|1\/2|half|stop bush|with .*hole/i;

function scaleMask(rows, k) {
  const h0 = rows.length, w0 = rows[0].length;
  const w = Math.max(3, Math.round(w0 * k)), h = Math.max(3, Math.round(h0 * k));
  const cell = (x, y) => rows[Math.min(h0 - 1, Math.floor(y / k))][Math.min(w0 - 1, Math.floor(x / k))];
  return { w, h, at: (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? cell(x, y) : '.') };
}

export function technicStock(parts) {
  const inv = buildInventory(parts);
  const beams = inv.types.filter(t => t.shape === 'beam' && t.h === 2 && t.W === 1);
  const pins = parts.filter(p => PIN_RE.test(p.name) && !PIN_SKIP.test(p.name))
    .map(p => ({ num: p.num, ld: p.ld, name: p.name, img: p.img, color: p.color, key: `${p.num}|${p.color.id}`, count: p.qty }));
  const wheels = inv.decos.filter(d => d.deco === 'wheel');
  return {
    inv, beams, pins, wheels,
    beamCount: beams.reduce((n, t) => n + t.count, 0),
    pinCount: pins.reduce((n, t) => n + t.count, 0),
    wheelCount: Math.max(wheels.filter(d => /tyre|tire/i.test(d.name)).reduce((n, d) => n + d.count, 0), 0) || wheels.reduce((n, d) => n + d.count, 0),
  };
}

export function analyzeTechnic(parts) {
  const st = technicStock(parts);
  const lvl = (v, a, b, c) => (v >= c ? 3 : v >= b ? 2 : v >= a ? 1 : 0);
  const base = Math.min(lvl(st.beamCount, 12, 35, 80), lvl(st.pinCount, 15, 40, 100));
  const why = `${st.beamCount} beams and ${st.pinCount} pins`;
  return Object.entries(TEMPLATES).map(([kind, t]) => ({
    kind, label: t.label,
    score: kind === 'car' && st.wheelCount < 4 ? 0 : base,
    why: kind === 'car' && st.wheelCount < 4 ? 'Needs 4 wheels' : why,
  })).sort((a, b) => b.score - a.score);
}

export function generateTechnic(parts, { seed = 1, mode = 'surprise', size = 'auto' } = {}) {
  const st = technicStock(parts);
  const rand = makeRng(Math.imul(seed ^ 0x2545f491, 0x9e3779b1) ^ 0x85ebca6b);
  let kind = mode;
  if (!TEMPLATES[kind]) {
    const ok = analyzeTechnic(parts).filter(o => o.score >= 2);
    kind = (ok.length ? ok : [{ kind: 'robot' }])[Math.floor(rand() * (ok.length || 1))].kind;
  }
  const autoS = st.beamCount < 25 ? 0 : st.beamCount < 60 ? 1 : st.beamCount < 150 ? 2 : st.beamCount < 300 ? 3 : 4;
  let S = size === 'auto' ? autoS : Math.max(0, Math.min(4, +size));
  let out = null;
  for (; S >= 0; S--) {
    out = buildTechnic(st, kind, S, seed);
    if (out.ok) break;
  }
  return out;
}

function buildTechnic(st, kind, S, seed) {
  const rand = makeRng(seed * 17 + S);
  const T = TEMPLATES[kind];
  const k = [0.7, 1, 1.35, 1.7, 2.1][S];
  const layers = [2, 2, 3, 3, 4][S];
  const mask = scaleMask(T.rows, k);
  const beams = st.beams.map(t => ({ ...t }));
  const pins = st.pins.map(t => ({ ...t })).sort((a, b) => b.count - a.count);
  const pieces = [], steps = [];
  const occ = new Map(); // "x,y,z" -> piece index
  const key = (x, y, z) => `${x},${y},${z}`;

  // Two-tone: outer layers in the main beam colour, inner layers in the second colour.
  const vol = new Map();
  for (const t of beams) vol.set(t.color.id, (vol.get(t.color.id) || 0) + t.L * t.count);
  const colorRank = [...vol.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);

  const pickBeam = (len, need, prefColor) => {
    const c = beams.filter(t => t.L === len && t.count >= need);
    if (!c.length) return null;
    c.sort((a, b) => (b.color.id === prefColor) - (a.color.id === prefColor) || colorRank.indexOf(a.color.id) - colorRank.indexOf(b.color.id));
    return c[0];
  };
  const lengths = need => [...new Set(beams.filter(t => t.count >= need).map(t => t.L))].sort((a, b) => b - a);

  const place = (t, x, y, z, orient, len) => {
    t.count--;
    const w = orient === 'h' ? len : 1, h = orient === 'h' ? 1 : len;
    const p = { tech: true, shape: 'tbeam', orient, num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x, y, z, w, h, d: 1, L: len, studs: false };
    const idx = pieces.length;
    pieces.push(p);
    for (let i = 0; i < len; i++) occ.set(orient === 'h' ? key(x + i, y, z) : key(x, y + i, z), idx);
    return idx;
  };
  const overlap = (x, y, z, orient, len) => {
    const cells = [];
    for (let i = 0; i < len; i++) {
      const cx = orient === 'h' ? x + i : x, cy = orient === 'h' ? y : y + i;
      if (occ.has(key(cx, cy, z - 1))) cells.push([cx, cy]);
    }
    return cells;
  };
  const free = (x, y, z, orient, len) => {
    for (let i = 0; i < len; i++) if (occ.has(orient === 'h' ? key(x + i, y, z) : key(x, y + i, z))) return false;
    return true;
  };

  let pinsUsed = 0, missingPins = 0;
  const pinsFor = (cells) => {
    // Two pins per beam (at the ends of the overlap) hold it firmly; one if it only touches once.
    const pick = cells.length > 1 ? [cells[0], cells[cells.length - 1]] : cells;
    const out = [];
    for (const [cx, cy] of pick) {
      const pt = pins.find(p => p.count > 0);
      if (!pt) { missingPins++; continue; }
      pt.count--; pinsUsed++;
      out.push({ tech: true, shape: 'tpin', num: pt.num, ld: pt.ld, name: pt.name, img: pt.img, color: pt.color, key: pt.key, x: cx, y: cy, z: 0, w: 1, h: 1, d: 0, studs: false });
    }
    return out;
  };

  const W = mask.w, H = mask.h;
  for (let z = 0; z < layers; z++) {
    const orient = z % 2 === 0 ? 'h' : 'v';
    const pref = colorRank[(z === 0 || z === layers - 1) ? 0 : 1] ?? colorRank[0];
    const layerBeams = []; // [beamIdx, pinPieces]
    // Runs of filled cells along rows (across) or columns (up).
    const runs = [];
    if (orient === 'h') {
      for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (mask.at(x, y) !== '#') { x++; continue; } let e = x; while (mask.at(e, y) === '#') e++; runs.push({ a: x, n: e - x, y }); x = e; } }
    } else {
      for (let x = 0; x < W; x++) { let y = 0; while (y < H) { if (mask.at(x, y) !== '#') { y++; continue; } let e = y; while (mask.at(x, e) === '#') e++; runs.push({ a: y, n: e - y, x }); y = e; } }
    }
    for (const r of runs) {
      const pos = i => orient === 'h' ? [r.a + i, H - 1 - r.y] : [r.x, H - 1 - (r.a + i)];
      // Convert row-from-top to y-up: for vertical runs the beam starts at the lowest cell.
      const tryPlace = (off, len, need = 1) => {
        let x, y;
        if (orient === 'h') { [x, y] = pos(off); }
        else { [x] = pos(off); y = H - 1 - (r.a + off + len - 1); }
        if (!free(x, y, z, orient, len)) return null;
        const cells = z === 0 ? [[x, y]] : overlap(x, y, z, orient, len);
        if (!cells.length) return null;
        const t = pickBeam(len, need, pref);
        if (!t) return null;
        return { t, x, y, cells };
      };
      const symmetric = T.view === 'front' && orient === 'h' && r.a + (r.a + r.n) === W;
      let left = 0, right = r.n;
      if (symmetric) {
        // Matching pairs from both ends inward, so the model stays symmetric.
        while (right - left >= 2) {
          const Ls = lengths(2).filter(L => 2 * L <= right - left);
          let done = false;
          for (const L of Ls) {
            const a = tryPlace(left, L, 2), b = tryPlace(right - L, L, 2);
            if (a && b && a.t === b.t && a.t.count >= 2) {
              const ia = place(a.t, a.x, a.y, z, orient, L); const ib = place(b.t, b.x, b.y, z, orient, L);
              layerBeams.push([ia, z ? pinsFor(a.cells) : []], [ib, z ? pinsFor(b.cells) : []]);
              left += L; right -= L; done = true; break;
            }
          }
          if (!done) break;
        }
        const m = right - left;
        if (m > 0) for (const L of lengths(1).filter(L => L <= m && (m - L) % 2 === 0)) {
          const c = tryPlace(left + (m - L) / 2, L);
          if (c) { const i = place(c.t, c.x, c.y, z, orient, L); layerBeams.push([i, z ? pinsFor(c.cells) : []]); break; }
        }
      } else {
        let i = 0;
        while (i < r.n) {
          let placedLen = 0;
          for (const L of lengths(1).filter(L => L <= r.n - i)) {
            if (r.n - i - L === 1 && !lengths(1).includes(1) && L > 1 && lengths(1).some(l => l < L && r.n - i - l !== 1)) continue; // avoid leaving a 1-hole gap
            const c = tryPlace(i, L);
            if (c) { const idx = place(c.t, c.x, c.y, z, orient, L); layerBeams.push([idx, z ? pinsFor(c.cells) : []]); placedLen = L; break; }
          }
          i += placedLen || 1;
        }
      }
    }
    if (!layerBeams.length) break;
    // Steps: first push the pins into the layer behind, then add this layer's beams.
    const layerPins = layerBeams.flatMap(([, ps]) => ps);
    if (layerPins.length) {
      const idxs = layerPins.map(p => { p.z = z; pieces.push(p); return pieces.length - 1; });
      for (let i = 0; i < idxs.length; i += 12) steps.push({ label: `Push in pins for layer ${z + 1}`, pieces: idxs.slice(i, i + 12) });
    }
    const bIdx = layerBeams.map(([i]) => i);
    for (let i = 0; i < bIdx.length; i += 4) steps.push({ label: z === 0 ? 'Lay the first layer of beams' : `Layer ${z + 1}: beams going ${orient === 'h' ? 'across' : 'up'}`, pieces: bIdx.slice(i, i + 4) });
  }

  // Wheels on both sides for cars.
  if (kind === 'car') {
    const ws = st.wheels.map(t => ({ ...t })).sort((a, b) => /tyre|tire/i.test(b.name) - /tyre|tire/i.test(a.name) || b.count - a.count);
    const spots = [];
    T.rows.forEach((row, ry) => [...row].forEach((ch, rx) => {
      if (ch === 'O') spots.push([Math.min(W - 1, Math.round((rx + 0.5) * k - 0.5)), H - 1 - Math.min(H - 1, Math.round((ry + 0.5) * k - 0.5))]);
    }));
    const idxs = [];
    for (const [x, y] of spots) for (const z of [-1, layers]) {
      const t = ws.find(w => w.count > 0);
      if (!t) break;
      t.count--;
      pieces.push({ tech: true, shape: 'twheel', num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x, y, z, w: 1, h: 1, d: 1, studs: false });
      idxs.push(pieces.length - 1);
    }
    if (idxs.length) steps.push({ label: 'Fit the wheels', pieces: idxs });
  }

  const beamPieces = pieces.filter(p => p.shape === 'tbeam').length;
  const pickName = a => a[Math.floor(rand() * a.length)];
  const total = [...st.beams, ...st.pins].reduce((n, t) => n + t.count, 0);
  return {
    name: `${pickName(NAMES.pre)} ${pickName(NAMES.core[kind])}`,
    kind, kindLabel: T.label, plan: 'technic', planLabel: `Technic ${T.label.toLowerCase()}`, size: S, seed,
    ok: beamPieces >= 8 && missingPins === 0,
    pieces, steps, palette: st.inv.palette, leftover: total - pieces.length,
  };
}
