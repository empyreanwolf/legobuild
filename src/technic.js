// Technic style: models made of criss-crossed layers of beams joined by pins.
// Each layer lies in the x/y plane (x across, y up, in studs = hole spacing). Layers stack along z.
// Even layers have beams running across, odd layers have beams running up, and every beam is pinned
// to the layer behind it where their holes line up.

import { buildInventory } from './parts.js';
import { makeRng } from './generator.js';

// Each character is one hole position. Depth codes:
//   '#' = through the whole model, 'c' = middle layers only (thinner parts: heads, arms, tails),
//   'o' = outside layers only (left and right legs on side views), 'O' = wheel, '.' = empty.
// Row 0 is the top. Front views are symmetric.
const TEMPLATES = {
  robot: { label: 'Robot', view: 'front', rows: [
    '...ccccc...',
    '...c.c.c...',
    '...ccccc...',
    '....ccc....',
    '.#########.',
    'c#########c',
    'c.#######.c',
    'c.#######.c',
    'c.#######.c',
    '...cc.cc...',
    '...cc.cc...',
    '...cc.cc...',
    '..ccc.ccc..',
  ] },
  monster: { label: 'Monster', view: 'front', rows: [
    '.c.......c.',
    '.cc.....cc.',
    '.#########.',
    '###.###.###',
    '###########',
    '###.....###',
    '.#########.',
    '.#########.',
    '.cc.....cc.',
    'ccc.....ccc',
  ] },
  animal: { label: 'Animal', view: 'side', rows: [
    'cc..........',
    'ccc.........',
    'cccc.......c',
    '.##########.',
    '..#########.',
    '..oo....oo..',
    '..oo....oo..',
    '.ooo...ooo..',
  ] },
  dinosaur: { label: 'Dinosaur', view: 'side', rows: [
    'cccc............',
    'ccccc...........',
    '.ccc............',
    '..###......c....',
    '..############..',
    '...#######cccccc',
    '....oo####......',
    '.....oo...oo....',
    '.....oo...oo....',
    '....ooo..ooo....',
  ] },
  car: { label: 'Car', view: 'side', rows: [
    '.....cccccc.....',
    '....cc....cc....',
    '################',
    '################',
    '..O........O....',
  ] },
  spaceship: { label: 'Spaceship', view: 'side', rows: [
    '........ccc.....',
    '......cccccc..oo',
    '..cc##########oo',
    '################',
    '...oo######oo...',
    '....c..c..c.....',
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
  const mk = p => ({ num: p.num, ld: p.ld, name: p.name, img: p.img, color: p.color, key: `${p.num}|${p.color.id}`, count: p.qty });
  // L-shaped beams: "Technic Beam 2 x 4 L-Shape Thick" -> arms of 2 and 4 holes sharing the corner hole.
  const lbeams = parts.filter(p => /^Technic Beam \d+ x \d+ L-Shape Thick/i.test(p.name))
    .map(p => { const m = p.name.match(/Beam (\d+) x (\d+)/i); return { ...mk(p), A: +m[1], B: +m[2] }; });
  // Bent beams: "Technic Beam 1 x 9 Bent (6 - 4) Thick" -> straight arm 6, bent arm 4 at 53.5 degrees.
  const bents = parts.filter(p => /^Technic Beam 1 x \d+ Bent \(\d+ - \d+\)/i.test(p.name))
    .map(p => { const m = p.name.match(/Bent \((\d+) - (\d+)\)/i); return { ...mk(p), s: +m[1], t: +m[2] }; });
  // Gears that mesh on a whole number of studs apart (pitch radius = teeth / 16 studs).
  const gears = parts.filter(p => /^Technic Gear \d+ Tooth/i.test(p.name) && !/Tooth Bevel|Worm|Rack|Differential/i.test(p.name))
    .map(p => ({ ...mk(p), teeth: +p.name.match(/Gear (\d+) Tooth/i)[1] }));
  const axles = parts.filter(p => /^Technic Axle \d+( Notched)?$/i.test(p.name))
    .map(p => ({ num: p.num, ld: p.ld, name: p.name, img: p.img, color: p.color, key: `${p.num}|${p.color.id}`, count: p.qty, len: +p.name.match(/Axle (\d+)/i)[1] }));
  // Angled connectors: "Technic Axle and Pin Connector Angled #4 - 135°" -> pin on one end, axle angled off it.
  const angled = parts.filter(p => /Connector Angled/i.test(p.name))
    .map(p => { const m = p.name.match(/([\d.]+)°/); return { ...mk(p), angle: m ? +m[1] : 90 }; });
  const fam = re => parts.filter(p => re.test(p.name)).map(mk);
  const connectors = fam(/pin connector|axle connector|technic bush|driving ring|towball|steering/i).filter(t => !/angled/i.test(t.name));
  const hinges = fam(/^hinge|arm mechanical/i);
  const pipes = fam(/hose|nozzle|engine (cylinder|piston)|^tap\b|binocular/i);
  const panels = parts.filter(p => /panel|fairing/i.test(p.name) && !/^panel \d.*(sticker)/i.test(p.name)).map(p => {
    const m = p.name.match(/(\d+) x (\d+)/); let w = m ? +m[1] : 3, h = m ? +m[2] : 2;
    if (!m && /curved/i.test(p.name)) { w = 2; h = 3; }
    if (w < h) [w, h] = [h, w];
    return { ...mk(p), pw: Math.min(4, w), ph: Math.max(1, Math.min(3, h)) };
  });
  return {
    inv, beams, pins, wheels, axles, lbeams, bents, gears, angled, connectors, hinges, pipes, panels,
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
  const autoS = st.beamCount < 25 ? 0 : st.beamCount < 60 ? 1 : st.beamCount < 150 ? 2 : st.beamCount < 300 ? 3 : st.beamCount < 500 ? 4 : st.beamCount < 800 ? 5 : 6;
  let S = size === 'auto' ? autoS : Math.max(0, Math.min(6, +size));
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
  const k = [0.7, 1, 1.35, 1.7, 2.1, 2.45, 2.8][S];
  const layers = [3, 3, 4, 5, 6, 7, 8][S];
  const mask = scaleMask(T.rows, k);
  const beams = st.beams.map(t => ({ ...t }));
  // Use L-beams sparingly: biggest first, and only on bigger models.
  const lbs = S >= 1 ? st.lbeams.map(t => ({ ...t })).sort((a, b) => b.A + b.B - a.A - a.B) : [];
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
  const overlap = (x, y, nz, orient, len) => {
    const cells = [];
    for (let i = 0; i < len; i++) {
      const cx = orient === 'h' ? x + i : x, cy = orient === 'h' ? y : y + i;
      if (occ.has(key(cx, cy, nz))) cells.push([cx, cy]);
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
  // Which layers each depth code fills. Middle layers are the core; the outside layers carry legs.
  const mid = Math.floor((layers - 1) / 2);
  const coreLo = Math.max(1, Math.floor(layers / 4)), coreHi = Math.min(layers - 2, Math.ceil((3 * layers) / 4) - 1);
  const inLayer = (ch, z) => ch === '#' || (ch === 'c' && z >= coreLo && z <= coreHi) || (ch === 'o' && (z === 0 || z === layers - 1));
  const cell = (x, y, z) => inLayer(mask.at(x, y), z);
  // Build from the middle out: middle layer first, then towards the front, then towards the back.
  const order = [mid];
  for (let z = mid - 1; z >= 0; z--) order.push(z);
  for (let z = mid + 1; z < layers; z++) order.push(z);
  for (const z of order) {
    const nz = z === mid ? null : (z < mid ? z + 1 : z - 1); // the layer this one is pinned to
    const ring = Math.abs(z - mid);
    const orient = ring % 2 === 0 ? 'h' : 'v';
    const pref = colorRank[(z === 0 || z === layers - 1) ? 0 : 1] ?? colorRank[0];
    const layerBeams = []; // [beamIdx, pinPieces]
    const front = T.view === 'front';
    // L-shaped beams wrap the outside corners of this layer first, for rounder, stronger corners.
    const cornerTypes = st.lbeams.length ? lbs : [];
    if (cornerTypes.length) {
      const C = (x, y) => cell(x, H - 1 - y, z); // y-up
      const corners = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!C(x, y)) continue;
        for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
          if (!C(x - dx, y) && !C(x, y - dy)) corners.push([x, y, dx, dy]); // nothing outside in either direction
        }
      }
      const tryL = (t, x, y, dx, dy, ax, ay) => {
        const cells = [];
        for (let i = 0; i < ax; i++) cells.push([x + dx * i, y]);
        for (let j = 1; j < ay; j++) cells.push([x, y + dy * j]);
        if (!cells.every(([cx, cy]) => C(cx, cy) && !occ.has(key(cx, cy, z)))) return null;
        const touch = nz === null ? cells.slice(0, 1) : cells.filter(([cx, cy]) => occ.has(key(cx, cy, nz)));
        return touch.length ? { cells, touch } : null;
      };
      const placeL = (t, x, y, dx, dy, ax, ay, found) => {
        t.count--;
        const p = { tech: true, shape: 'tL', num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x, y, z, w: 1, h: 1, d: 1, dx, dy, ax, ay, studs: false };
        pieces.push(p);
        const idx = pieces.length - 1;
        for (const [cx, cy] of found.cells) occ.set(key(cx, cy, z), idx);
        layerBeams.push([idx, nz !== null ? pinsFor(found.touch) : []]);
      };
      for (const [x, y, dx, dy] of corners) {
        if (front && x > W / 2 - 0.5) continue; // right half is mirrored from the left
        for (const t of cornerTypes) {
          const need = front ? 2 : 1;
          if (t.count < need) continue;
          let done = false;
          for (const [ax, ay] of [[t.A, t.B], [t.B, t.A]]) {
            const f = tryL(t, x, y, dx, dy, ax, ay);
            if (!f) continue;
            if (front) {
              const mx = W - 1 - x;
              if (mx === x) continue;
              const g = tryL(t, mx, y, -dx, dy, ax, ay);
              if (!g || f.cells.some(([a, b]) => g.cells.some(([c, d]) => a === c && b === d))) continue;
              placeL(t, x, y, dx, dy, ax, ay, f); placeL(t, mx, y, -dx, dy, ax, ay, g);
            } else placeL(t, x, y, dx, dy, ax, ay, f);
            done = true; break;
          }
          if (done) break;
        }
      }
    }
    // Runs of filled cells along rows (across) or columns (up).
    const runs = [];
    if (orient === 'h') {
      for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (!cell(x, y, z)) { x++; continue; } let e = x; while (cell(e, y, z)) e++; runs.push({ a: x, n: e - x, y }); x = e; } }
    } else {
      for (let x = 0; x < W; x++) { let y = 0; while (y < H) { if (!cell(x, y, z)) { y++; continue; } let e = y; while (cell(x, e, z)) e++; runs.push({ a: y, n: e - y, x }); y = e; } }
    }
    for (const r of runs) {
      const pos = i => orient === 'h' ? [r.a + i, H - 1 - r.y] : [r.x, H - 1 - (r.a + i)];
      // Convert row-from-top to y-up: for vertical runs the beam starts at the lowest cell.
      const tryPlace = (off, len, need = 1) => {
        let x, y;
        if (orient === 'h') { [x, y] = pos(off); }
        else { [x] = pos(off); y = H - 1 - (r.a + off + len - 1); }
        if (!free(x, y, z, orient, len)) return null;
        const cells = nz === null ? [[x, y]] : overlap(x, y, nz, orient, len);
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
              layerBeams.push([ia, nz !== null ? pinsFor(a.cells) : []], [ib, nz !== null ? pinsFor(b.cells) : []]);
              left += L; right -= L; done = true; break;
            }
          }
          if (!done) break;
        }
        const m = right - left;
        if (m > 0) for (const L of lengths(1).filter(L => L <= m && (m - L) % 2 === 0)) {
          const c = tryPlace(left + (m - L) / 2, L);
          if (c) { const i = place(c.t, c.x, c.y, z, orient, L); layerBeams.push([i, nz !== null ? pinsFor(c.cells) : []]); break; }
        }
      } else {
        let i = 0;
        while (i < r.n) {
          let placedLen = 0;
          for (const L of lengths(1).filter(L => L <= r.n - i)) {
            if (r.n - i - L === 1 && !lengths(1).includes(1) && L > 1 && lengths(1).some(l => l < L && r.n - i - l !== 1)) continue; // avoid leaving a 1-hole gap
            // Vertical beams are filled from the bottom up, so legs share a beam with the body above them.
            const c = tryPlace(orient === 'v' ? r.n - i - L : i, L);
            if (c) { const idx = place(c.t, c.x, c.y, z, orient, L); layerBeams.push([idx, nz !== null ? pinsFor(c.cells) : []]); placedLen = L; break; }
          }
          i += placedLen || 1;
        }
      }
    }
    if (!layerBeams.length) continue;
    // Steps: first push the pins into the layer behind, then add this layer's beams.
    const layerPins = layerBeams.flatMap(([, ps]) => ps);
    if (layerPins.length) {
      // Pins sit on the boundary between this layer and the one it is pinned to.
      const idxs = layerPins.map(p => { p.z = Math.max(z, nz); pieces.push(p); return pieces.length - 1; });
      for (let i = 0; i < idxs.length; i += 12) steps.push({ label: z < mid ? 'Push in pins on the front' : 'Push in pins on the back', pieces: idxs.slice(i, i + 12) });
    }
    const bIdx = layerBeams.map(([i]) => i);
    const side = nz === null ? 'Lay the middle layer of beams' : `${z < mid ? 'Front' : 'Back'} layer ${ring}: beams going ${orient === 'h' ? 'across' : 'up'}`;
    for (let i = 0; i < bIdx.length; i += 4) steps.push({ label: side, pieces: bIdx.slice(i, i + 4) });
  }

  // Wheels on both sides for cars.
  if (kind === 'car') {
    const ws = st.wheels.map(t => ({ ...t })).sort((a, b) => /tyre|tire/i.test(b.name) - /tyre|tire/i.test(a.name) || b.count - a.count);
    const spots = [];
    T.rows.forEach((row, ry) => [...row].forEach((ch, rx) => {
      if (ch === 'O') spots.push([Math.min(W - 1, Math.round((rx + 0.5) * k - 0.5)), H - 1 - Math.min(H - 1, Math.round((ry + 0.5) * k - 0.5))]);
    }));
    const idxs = [];
    // One axle runs right through the car for each pair of wheels (or an axle pin each side if no long axle).
    const axles = st.axles.map(a => ({ ...a }));
    for (const [x, y] of spots) {
      const ax = axles.filter(a => a.len >= layers + 2 && a.count > 0).sort((a, b) => a.len - b.len)[0];
      if (!ax) continue;
      ax.count--;
      pieces.push({ tech: true, shape: 'taxle', num: ax.num, ld: ax.ld, name: ax.name, img: ax.img, color: ax.color, key: ax.key, x, y, z: -1, w: 1, h: 1, d: 0, L: layers + 2, studs: false });
      idxs.push(pieces.length - 1);
    }
    if (idxs.length) steps.push({ label: 'Slide in the axles', pieces: idxs.splice(0) });
    for (const [x, y] of spots) for (const z of [-1, layers]) {
      const t = ws.find(w => w.count > 0);
      if (!t) break;
      t.count--;
      pieces.push({ tech: true, shape: 'twheel', num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x, y, z, w: 1, h: 1, d: 1, studs: false });
      idxs.push(pieces.length - 1);
    }
    if (idxs.length) steps.push({ label: 'Fit the wheels', pieces: idxs });

    // Gear train: a crank handle above the back wheels turns them through two meshing gears.
    const rear = spots.slice().sort((a, b) => b[0] - a[0])[0];
    const gs = st.gears.map(g => ({ ...g }));
    let pair = null;
    for (let d = 1; d <= 4 && !pair; d++) {
      for (const a of gs) for (const b of gs) {
        if (pair || (a.teeth + b.teeth) !== 16 * d) continue;
        if (a === b ? a.count < 2 : (a.count < 1 || b.count < 1)) continue;
        if (!rear || !['#', 'c'].includes(mask.at(rear[0], H - 1 - (rear[1] + d)))) continue;
        pair = { a, b, d };
      }
    }
    const handle = st.beams.find(b => b.L >= 2 && b.L <= 3 && b.count > 0) ? beams.find(b => b.L >= 2 && b.L <= 3 && b.count > 0) : null;
    if (rear && pair && handle) {
      const [rx, ry] = rear, cy = ry + pair.d;
      const ratio = -(pair.b.teeth / pair.a.teeth); // wheel turns this many times per crank turn (opposite way)
      // Spin the back wheels and their axle with the wheel gear.
      for (const p of pieces) if ((p.shape === 'twheel' || p.shape === 'taxle') && p.x === rx && p.y === ry) p.spin = ratio;
      const gIdx = [];
      const addGear = (g, x, y, spin) => {
        g.count--;
        pieces.push({ tech: true, shape: 'tgear', num: g.num, ld: g.ld, name: g.name, img: g.img, color: g.color, key: g.key, x, y, z: -1, w: 1, h: 1, d: 1, teeth: g.teeth, spin, phase: g.teeth % 2 ? 0 : Math.PI / g.teeth, studs: false });
        gIdx.push(pieces.length - 1);
      };
      // Gears sit just outside the front layer, so the front back-wheel moves out one stud.
      for (const p of pieces) if (p.shape === 'twheel' && p.x === rx && p.y === ry && p.z === -1) p.z = -2;
      for (const p of pieces) if (p.shape === 'taxle' && p.x === rx && p.y === ry) { p.z = -2; p.L += 1; }
      addGear(pair.a, rx, ry, ratio);
      addGear(pair.b, rx, cy, 1);
      steps.push({ label: 'Add the gears', pieces: gIdx });
      const crankAxle = axles.filter(a => a.len >= layers + 2 && a.count > 0).sort((a, b) => a.len - b.len)[0];
      const cIdx = [];
      if (crankAxle) {
        crankAxle.count--;
        pieces.push({ tech: true, shape: 'taxle', num: crankAxle.num, ld: crankAxle.ld, name: crankAxle.name, img: crankAxle.img, color: crankAxle.color, key: crankAxle.key, x: rx, y: cy, z: -2, w: 1, h: 1, d: 0, L: layers + 2, spin: 1, studs: false });
        cIdx.push(pieces.length - 1);
      }
      handle.count--;
      pieces.push({ tech: true, shape: 'tbeam', orient: 'h', num: handle.num, ld: handle.ld, name: handle.name, img: handle.img, color: handle.color, key: handle.key, x: rx, y: cy, z: -2, w: handle.L, h: 1, d: 1, L: handle.L, spin: 1, pivot: [rx + 0.5, cy + 0.5], studs: false });
      cIdx.push(pieces.length - 1);
      const grip = pins.find(p => p.count > 0);
      if (grip) {
        grip.count--;
        pieces.push({ tech: true, shape: 'tpin', num: grip.num, ld: grip.ld, name: grip.name, img: grip.img, color: grip.color, key: grip.key, x: rx + handle.L - 1, y: cy, z: -2, w: 1, h: 1, d: 0, spin: 1, pivot: [rx + 0.5, cy + 0.5], studs: false });
        cIdx.push(pieces.length - 1);
      }
      steps.push({ label: 'Fit the crank handle', pieces: cIdx });
    }
  }

  // Bent beams angle up off the back end (tails, fins) on the layers just outside the core.
  if (['dinosaur', 'animal', 'spaceship'].includes(kind) && st.bents.length && layers >= 3) {
    const bents = st.bents.map(t => ({ ...t })).sort((a, b) => b.count - a.count);
    let ex = -1, ey = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask.at(x, y) !== '.' && mask.at(x, y) !== 'O' && (x > ex || (x === ex && H - 1 - y > ey))) { ex = x; ey = H - 1 - y; }
    const t = bents.find(b => b.count >= 2);
    const zs = [coreLo - 1, coreHi + 1].filter(z => z >= 0 && z < layers);
    if (t && zs.length === 2) {
      const idxs = [], pinIdx = [];
      for (const z of zs) {
        const nz = z < mid ? z + 1 : z - 1;
        const cells = []; for (let i = 0; i < t.s; i++) cells.push([ex - i, ey]);
        if (!cells.every(([cx, cy]) => cx >= 0 && !occ.has(key(cx, cy, z)))) continue;
        const touch = cells.filter(([cx, cy]) => occ.has(key(cx, cy, nz)));
        if (touch.length < 2) continue;
        const pp = pinsFor(touch);
        if (pp.length < 2) continue;
        t.count--;
        pieces.push({ tech: true, shape: 'tbent', num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x: ex, y: ey, z, w: 1, h: 1, d: 1, s: t.s, t: t.t, studs: false });
        idxs.push(pieces.length - 1);
        for (const [cx, cy] of cells) occ.set(key(cx, cy, z), pieces.length - 1);
        for (const p of pp) { p.z = Math.max(z, nz); pieces.push(p); pinIdx.push(pieces.length - 1); }
      }
      if (idxs.length) {
        steps.push({ label: 'Push in pins for the bent beams', pieces: pinIdx });
        steps.push({ label: kind === 'spaceship' ? 'Add the angled fins' : 'Add the angled tail', pieces: idxs });
      }
    }
  }

  // Detail parts: armour panels on the outer faces, then angled connectors, hinges and pipes on the top edge,
  // and pin connectors as bolts on the sides. All go on in left/right pairs.
  const outerZ = [0, layers - 1];
  if (layers >= 3 && S >= 1) {
    const panels = st.panels.map(t => ({ ...t })).sort((a, b) => b.count - a.count);
    const used = new Set();
    const idxs = [];
    for (const t of panels) {
      if (t.count < 2 || idxs.length >= (S >= 3 ? 4 : 2)) continue;
      let found = null;
      for (let h = Math.min(t.ph, 3); h >= 2 && !found; h--) for (let w = Math.min(t.pw, 3); w >= 1 && !found; w--) {
        for (let y = H - 1 - h; y >= 0 && !found; y--) for (let x = 0; x + w <= W && !found; x++) {
          let good = true;
          for (const z of outerZ) for (let i = 0; i < w && good; i++) for (let j = 0; j < h; j++) { const k2 = key(x + i, y + j, z); if (!occ.has(k2) || used.has(k2)) { good = false; break; } }
          if (good) found = { x, y, w, h };
        }
      }
      if (!found) continue;
      t.count -= 2;
      for (const z of outerZ) {
        for (let i = 0; i < found.w; i++) for (let j = 0; j < found.h; j++) used.add(key(found.x + i, found.y + j, z));
        pieces.push({ tech: true, shape: 'tpanel', num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x: found.x, y: found.y, z: z === 0 ? -1 : layers, w: found.w, h: found.h, d: 1, sgn: z === 0 ? 1 : -1, studs: false });
        idxs.push(pieces.length - 1);
      }
    }
    if (idxs.length) steps.push({ label: 'Clip on the armour panels', pieces: idxs });

    // Pin connectors as bolts on the outside, on free spots of the outer layers.
    const conn = st.connectors.map(t => ({ ...t })).sort((a, b) => b.count - a.count);
    const bolts = [];
    for (let n = 0; n < (S >= 3 ? 2 : 1); n++) {
      const t = conn.find(c => c.count >= 2); if (!t) break;
      let spot = null;
      for (let y = H - 1; y >= 0 && !spot; y--) for (let x = W - 1; x >= 0 && !spot; x--) {
        if (outerZ.every(z => occ.has(key(x, y, z)) && !used.has(key(x, y, z)))) spot = [x, y];
      }
      if (!spot) break;
      t.count -= 2;
      for (const z of outerZ) {
        used.add(key(spot[0], spot[1], z));
        pieces.push({ tech: true, shape: 'tconn', num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x: spot[0], y: spot[1], z: z === 0 ? -1 : layers, w: 1, h: 1, d: 1, sgn: z === 0 ? 1 : -1, studs: false });
        bolts.push(pieces.length - 1);
      }
    }
    if (bolts.length) steps.push({ label: 'Snap in the pin connectors', pieces: bolts });
  }

  // Angled connectors, hinges and pipes: pin end in a top-edge beam hole on the layers just outside the core.
  if (layers >= 3 && S >= 1) {
    const zs = [coreLo - 1, coreHi + 1].filter(z => z >= 0 && z < layers);
    if (zs.length === 2) {
      const tops = [];
      for (let cx = 0; cx < W; cx++) for (let cy = H - 1; cy >= 0; cy--) {
        if (occ.has(key(cx, cy, zs[0] < mid ? zs[0] + 1 : zs[0] - 1))) { tops.push([cx, cy]); break; }
      }
      tops.sort((a, b) => b[1] - a[1] || Math.abs(a[0] - W / 2) - Math.abs(b[0] - W / 2));
      const fams = [
        { stock: st.angled, shape: 'tang', label: 'Click in the angled connectors', pairs: S >= 3 ? 3 : 2 },
        { stock: st.hinges, shape: 'thinge', label: 'Clip on the hinges', pairs: S >= 3 ? 2 : 1 },
        { stock: st.pipes, shape: 'tpipe', label: 'Add the pipes', pairs: S >= 3 ? 2 : 1 },
      ];
      for (const fam of fams) {
        const stock = fam.stock.map(t => ({ ...t })), idxs = [];
        let pairs = fam.pairs;
        for (const [cx, cy] of tops) {
          if (pairs <= 0) break;
          const ok = zs.every(z => {
            const nz = z < mid ? z + 1 : z - 1;
            return occ.has(key(cx, cy, nz)) && !occ.has(key(cx, cy, z)) && !occ.has(key(cx, cy + 1, nz)) &&
              !pieces.some(q => q.shape === 'tpin' && q.x === cx && q.y === cy && q.z === Math.max(z, nz));
          });
          const t = stock.slice().sort((a, b) => b.count - a.count).find(a => a.count >= 2);
          if (!ok || !t) continue;
          t.count -= 2; pairs--;
          for (const z of zs) {
            const nz = z < mid ? z + 1 : z - 1;
            pieces.push({ tech: true, shape: fam.shape, num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, x: cx, y: cy, z, w: 1, h: 1, d: 1, angle: t.angle, sgn: nz > z ? 1 : -1, studs: false });
            occ.set(key(cx, cy, z), pieces.length - 1); idxs.push(pieces.length - 1);
          }
        }
        if (idxs.length) steps.push({ label: fam.label, pieces: idxs });
      }
    }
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
