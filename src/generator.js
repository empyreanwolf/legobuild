// Random robot / monster generator.
// Grid: x (left→right) and z (front→back) in studs, y in plates (1 brick = 3 plates).
// Every piece must touch the piece below it (sitting on studs) or above it
// (hanging under it), so the model can actually be stacked together in step order.

import { buildInventory } from './parts.js';

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PLANS = {
  robot: ['biped', 'biped', 'tank'],
  monster: ['beast', 'spider', 'blob', 'biped'],
};
PLANS.surprise = [...PLANS.robot, ...PLANS.monster];

const NAMES = {
  pre: ['Mega', 'Turbo', 'Grim', 'Captain', 'Baron', 'Little', 'Rusty', 'Chrome', 'Doctor', 'Atomic', 'Sneaky', 'Big'],
  robot: ['Bolt', 'Servo', 'Piston', 'Volt', 'Circuit', 'Sprocket', 'Rivet', 'Widget'],
  monster: ['Fang', 'Gloom', 'Snarl', 'Grub', 'Chomp', 'Mire', 'Gnash', 'Blort'],
  suf: ['-tron', 'zilla', 'osaur', ' X', ' 3000', ' Mk II', 'bot', 'ling', ''],
};

const PLAN_LABEL = { biped: 'Walker', tank: 'Tank-bot', beast: 'Four-legged beast', spider: 'Crawler', blob: 'Blob monster' };

class Builder {
  constructor(inv, rand) {
    this.rand = rand;
    this.types = inv.types.map(t => ({ ...t }));
    this.decos = inv.decos.map(t => ({ ...t }));
    this.pal = inv.palette;
    this.occ = new Map();
    this.pieces = [];
    this.steps = [];
    this.cur = null;
    this.maxPerStep = 4;
  }
  k(x, y, z) { return `${x},${y},${z}`; }
  at(x, y, z) { const i = this.occ.get(this.k(x, y, z)); return i === undefined ? null : this.pieces[i]; }
  free(x, y, z, w, d, h) {
    if (y < 0) return false;
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) for (let k = z; k < z + d; k++)
      if (this.occ.has(this.k(i, j, k))) return false;
    return true;
  }
  connected(x, y, z, w, d, h, studs, ground) {
    if (ground && y === 0) return true;
    for (let i = x; i < x + w; i++) for (let k = z; k < z + d; k++) {
      const below = this.at(i, y - 1, k);
      if (below && below.studs) return true;
      const above = this.at(i, y + h, k);
      if (studs && above && above.shape !== 'beam' && above.shape !== 'deco') return true;
    }
    return false;
  }
  step(label) { this.cur = { label, pieces: [] }; this.steps.push(this.cur); }
  addToStep(idxs) {
    if (!this.cur) this.step('Build');
    if (this.cur.pieces.length && this.cur.pieces.length + idxs.length > this.maxPerStep) {
      const label = this.cur.label;
      this.step(label);
    }
    this.cur.pieces.push(...idxs);
  }
  put(t, x, y, z, w, d, extra = {}) {
    t.count--;
    const p = {
      num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key,
      shape: t.shape || 'deco', deco: t.deco || null, studs: !!t.studs,
      x, y, z, w, d, h: t.h || 3, L: t.L, W: t.W, ...extra,
    };
    const idx = this.pieces.length;
    this.pieces.push(p);
    for (let i = x; i < x + w; i++) for (let j = y; j < y + p.h; j++) for (let k = z; k < z + d; k++)
      this.occ.set(this.k(i, j, k), idx);
    return idx;
  }

  candidates(h, reg, top) {
    const colors = reg.colors.map(c => c && c.id);
    const maxW = reg.x1 - reg.x0, maxD = reg.z1 - reg.z0;
    const out = [];
    for (const t of this.types) {
      if (t.count < 1 || t.h !== h) continue;
      if (!((t.L <= maxW && t.W <= maxD) || (t.W <= maxW && t.L <= maxD))) continue;
      const flatTop = t.studs && (t.shape === 'box' || t.shape === 'round');
      // Slopes, tiles and beams have no studs on top, so only use them where nothing gets built on top.
      if (!flatTop && !(top && (reg.caps || reg.anyTop))) continue;
      const ci = colors.indexOf(t.color.id);
      let score = (ci === -1 ? 0 : (colors.length - ci) * 1000) + t.L * t.W * 10 + this.rand() * 8;
      if (t.color.trans) score -= 500;
      if (!flatTop && top && reg.caps) score += 40;
      if (t.shape === 'beam' && !reg.beams) score -= 300;
      if (t.shape === 'round' && !reg.caps) score -= 15;
      out.push([score, t]);
    }
    out.sort((a, b) => b[0] - a[0]);
    return out.slice(0, 90).map(a => a[1]);
  }

  // Can a piece go here? Free space, attached to something, and mostly resting on (or hanging from) it.
  fits(reg, t, x, y, z, w, d, h) {
    if (!this.free(x, y, z, w, d, h)) return false;
    if (reg.ground && y === 0) return true;
    let held = 0;
    for (let i = x; i < x + w; i++) for (let k = z; k < z + d; k++) {
      const below = this.at(i, y - 1, k);
      const above = this.at(i, y + h, k);
      if (below && below.studs) held++;
      else if (t.studs && above && above.shape !== 'beam' && above.shape !== 'deco') held++;
    }
    if (!held) return false;
    if (reg.overhang) return true;
    return held / (w * d) >= 0.5;
  }

  facingFor(t, w, d, x, z, reg) {
    if (!(t.shape === 'slope' || t.shape === 'invslope')) return 0;
    const cx = reg.cx ?? (reg.mirror != null ? reg.mirror / 2 : (reg.x0 + reg.x1) / 2), cz = reg.cz ?? (reg.z0 + reg.z1) / 2;
    let alongZ;
    if (t.L !== t.W) alongZ = d === t.L;
    else alongZ = Math.abs(z + d / 2 - cz) >= Math.abs(x + w / 2 - cx);
    if (alongZ) return z + d / 2 <= cz ? 0 : 2; // 0 = low side faces front (-z), 2 = back
    return x + w / 2 >= cx ? 1 : 3;             // 1 = right (+x), 3 = left
  }

  fillLayer(reg, ly, h, top, strict = false) {
    let cands = this.candidates(h, reg, top);
    if (strict) cands = cands.filter(t => reg.colors.some(c => c && c.id === t.color.id));
    if (!cands.length) return 0;
    let placed = 0;
    const M = reg.mirror;
    const xs = []; for (let x = reg.x0; x < reg.x1; x++) xs.push(x);
    if (M != null) xs.sort((a, b) => Math.abs(a + 0.5 - M / 2) - Math.abs(b + 0.5 - M / 2)); // centre first
    const zs = []; for (let z = reg.z0; z < reg.z1; z++) zs.push(z);
    for (const z of zs) for (const x of xs) {
      if (this.occ.has(this.k(x, ly, z))) continue;
      for (const t of cands) {
        if (t.count < 1) continue;
        const rots = t.L === t.W ? [[t.L, t.W]] : (this.rand() < 0.5 ? [[t.L, t.W], [t.W, t.L]] : [[t.W, t.L], [t.L, t.W]]);
        let done = false;
        for (const [w, d] of rots) {
          if (x + w > reg.x1 || z + d > reg.z1) continue;
          if (M != null) {
            const mx = M - x - w;
            if (mx === x) {               // piece sits on the centre line: it is its own mirror
              if (!this.fits(reg, t, x, ly, z, w, d, h)) continue;
              this.addToStep([this.put(t, x, ly, z, w, d, { facing: this.facingFor(t, w, d, x, z, reg) })]);
              placed++;
            } else {
              if (t.count < 2 || (mx < x + w && mx + w > x)) continue;
              if (mx < reg.x0 - 8 || !this.fits(reg, t, x, ly, z, w, d, h) || !this.fits(reg, t, mx, ly, z, w, d, h)) continue;
              const a = this.put(t, x, ly, z, w, d, { facing: this.facingFor(t, w, d, x, z, reg) });
              const b = this.put(t, mx, ly, z, w, d, { facing: this.facingFor(t, w, d, mx, z, reg) });
              this.addToStep([a, b]);
              placed += 2;
            }
          } else {
            if (!this.fits(reg, t, x, ly, z, w, d, h)) continue;
            this.addToStep([this.put(t, x, ly, z, w, d, { facing: this.facingFor(t, w, d, x, z, reg) })]);
            placed++;
          }
          // Once a region has to use a new colour, keep using it so the part stays one colour.
          if (!reg.colors.some(c => c && c.id === t.color.id) && reg.colors.length < 3) reg.colors.push(t.color);
          done = true;
          break;
        }
        if (done) break;
      }
    }
    return placed;
  }

  // Fill a box region layer by layer. Returns the y reached (top for 'up', bottom for 'down').
  fill(reg) {
    reg = { dir: 'up', ...reg, colors: [...(reg.colors || [this.pal.primary])] };
    // Pick a main colour this part actually has enough bricks for, so it isn't a patchwork.
    const need = (reg.x1 - reg.x0) * (reg.z1 - reg.z0) * Math.min(reg.y1 - reg.y0, (reg.maxLayers || 99) * 3) * (reg.mirror != null && reg.x1 <= reg.mirror / 2 ? 2 : 1) * 0.7;
    const vol = new Map();
    for (const t of this.types) {
      if (t.color.trans || !t.studs || t.shape !== 'box' || t.count < 1) continue;
      vol.set(t.color.id, (vol.get(t.color.id) || 0) + t.L * t.W * t.h * t.count);
    }
    const first = reg.colors.find(c => c && (vol.get(c.id) || 0) >= need);
    if (first) reg.colors = [first, ...reg.colors.filter(c => c !== first)];
    else {
      const byId = new Map(this.types.map(t => [t.color.id, t.color]));
      const best = [...vol.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => byId.get(id));
      reg.colors = [...best, ...reg.colors.filter(c => c && !best.includes(c))];
    }
    reg.colors = reg.colors.slice(0, 3);
    this.step(reg.label);
    let y = reg.dir === 'up' ? reg.y0 : reg.y1;
    let layers = 0, total = 0;
    const maxLayers = reg.maxLayers || 99;
    while (layers < maxLayers) {
      const room = reg.dir === 'up' ? reg.y1 - y : y - reg.y0;
      if (room <= 0) break;
      let hs = room < 3 ? [1, 2] : (this.rand() < 0.25 ? [1, 3, 2] : [3, 1, 2]);
      hs = hs.filter(h => h <= room);
      let used = 0;
      for (const h of hs) {
        const ly = reg.dir === 'up' ? y : y - h;
        const top = reg.dir === 'up' && (room - h < 1 || layers + 1 >= maxLayers);
        const n = this.fillLayer(reg, ly, h, top || reg.anyTop);
        if (!n) continue;
        total += n;
        used = h;
        // Plug holes in a tall layer with stacked plates, so there are no gaps.
        if (h > 1 && reg.dir === 'up') for (let j = 0; j < h; j++) total += this.fillLayer(reg, ly + j, 1, top && j === h - 1, true);
        break;
      }
      if (!used) break;
      y += reg.dir === 'up' ? used : -used;
      layers++;
    }
    if (!this.cur.pieces.length) this.steps.pop();
    reg.placed = total;
    return y;
  }

  topAt(x, z) { // highest occupied y+1 in column
    let best = -1;
    for (const p of this.pieces) if (x >= p.x && x < p.x + p.w && z >= p.z && z < p.z + p.d) best = Math.max(best, p.y + p.h);
    return best;
  }

  // Small flat 1x1 pieces in pairs for eyes, on the front row of the head.
  eyes(x0, x1, z, y, mirror) {
    const pref = [this.pal.accent?.id];
    const cands = this.types.filter(t => t.count >= 2 && t.L === 1 && t.W === 1 && t.h <= 3)
      .map(t => [(pref.includes(t.color.id) ? 100 : 0) + (t.shape === 'round' ? 30 : 0) + (t.tile ? 10 : 0) + (t.color.trans ? 40 : 0) + this.rand(), t])
      .sort((a, b) => b[0] - a[0]).map(a => a[1]);
    const deco = this.decos.find(t => t.deco === 'eye' && t.count >= 2);
    for (let x = x0; x < x1; x++) {
      const mx = mirror - x - 1;
      if (mx <= x) break;
      const below = this.at(x, y - 1, z), belowM = this.at(mx, y - 1, z);
      if (!below || !below.studs || !belowM || !belowM.studs) continue;
      if (!this.free(x, y, z, 1, 1, 1) || !this.free(mx, y, z, 1, 1, 1)) continue;
      const t = deco || cands[0];
      if (!t) return false;
      this.step('Add the eyes');
      const a = this.put(t, x, y, z, 1, 1, { h: deco ? 1 : t.h, eye: true });
      const b = this.put(t, mx, y, z, 1, 1, { h: deco ? 1 : t.h, eye: true });
      this.addToStep([a, b]);
      return true;
    }
    return false;
  }

  // Put decorative parts (horns, antennas, spikes, wheels…) on free top studs of an area.
  decorate(kinds, area, max, label, opts = {}) {
    const ds = this.decos.filter(t => t.count > 0 && kinds.includes(t.deco));
    if (!ds.length) return 0;
    ds.sort((a, b) => kinds.indexOf(a.deco) - kinds.indexOf(b.deco) + (this.rand() - 0.5));
    const spots = [];
    for (let x = area.x0; x < area.x1; x++) for (let z = area.z0; z < area.z1; z++) {
      const y = this.topAt(x, z);
      if (y < 0) continue;
      const below = this.at(x, y - 1, z);
      if (below && below.studs && this.free(x, y, z, 1, 1, 3)) spots.push([x, y, z]);
    }
    if (!spots.length) return 0;
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    let n = 0;
    this.step(label);
    const m = opts.mirror;
    for (const [x, y, z] of spots) {
      if (n >= max) break;
      const t = ds.find(t => t.count >= (m != null ? 2 : 1));
      if (!t) break;
      if (!this.free(x, y, z, 1, 1, 3)) continue;
      if (m != null) {
        const mx = m - x - 1;
        if (mx === x || !this.free(mx, y, z, 1, 1, 3) || this.topAt(mx, z) !== y) continue;
        const a = this.put(t, x, y, z, 1, 1, { h: 3 });
        const b = this.put(t, mx, y, z, 1, 1, { h: 3 });
        this.addToStep([a, b]); n += 2;
      } else {
        this.addToStep([this.put(t, x, y, z, 1, 1, { h: 3 })]); n++;
      }
    }
    if (!this.cur.pieces.length) this.steps.pop();
    return n;
  }

  wheels(base) {
    const ws = this.decos.filter(t => t.deco === 'wheel' && t.count >= 2).sort((a, b) => b.count - a.count);
    if (!ws.length) return 0;
    this.step('Fit the wheels');
    let n = 0;
    const rows = [base.z0, base.z1 - 1];
    if (base.z1 - base.z0 >= 6) rows.splice(1, 0, Math.floor((base.z0 + base.z1) / 2));
    for (const z of rows) {
      const t = ws.find(t => t.count >= 2);
      if (!t) break;
      const a = this.put(t, base.x0 - 1, 0, z, 1, 1, { h: 3, side: -1 });
      const b = this.put(t, base.x1, 0, z, 1, 1, { h: 3, side: 1 });
      this.addToStep([a, b]); n += 2;
    }
    return n;
  }
}

// ---------- Body plans ----------
// Each returns true if the main structure worked.

// Width that keeps a centred part symmetric with the body (same odd/even as W).
function centred(W, want) { let hw = Math.max(1, Math.min(W, want)); if ((W - hw) % 2) hw--; if (hw < 2) hw += 2; return [(W - hw) / 2, hw]; }

function biped(b, S, monster) {
  const P = b.pal;
  const lw = [1, 2, 2, 3][S], ld = [2, 2, 3, 3][S], gap = [1, 2, 2, 2][S];
  const legH = [6, 9, 12, 15][S], torsoH = [6, 9, 12, 15][S], headH = [3, 6, 6, 9][S];
  const tx = [0, 1, 1, 2][S], aw = [1, 1, 2, 2][S], armLen = [6, 9, 12, 15][S];
  const W = 2 * lw + gap, M = W, cx = W / 2;
  const limb = [P.secondary, P.joint, P.primary];
  const feetTop = b.fill({ label: 'Build the feet', x0: 0, x1: lw, z0: -1, z1: ld, y0: 0, y1: 3, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: ld / 2 });
  if (feetTop === 0) return false;
  const legTop = b.fill({ label: 'Build the legs', x0: 0, x1: lw, z0: 0, z1: ld, y0: feetTop, y1: feetTop + legH, mirror: M, colors: limb, cx, cz: ld / 2 });
  if (legTop - feetTop < 2) return false;
  const td = ld + (S >= 2 ? 1 : 0);
  const torsoTop = b.fill({ label: 'Build the body', x0: -tx, x1: W + tx, z0: 0, z1: td, y0: legTop, y1: legTop + torsoH, mirror: M, colors: [P.primary, P.secondary], cx, cz: td / 2 });
  if (torsoTop - legTop < 2) return false;
  // Shoulders reach out past the body so the arms can hang underneath.
  b.fill({ label: 'Add the shoulders', x0: -tx - aw, x1: -tx + Math.min(2, lw + 1), z0: 0, z1: Math.min(td, 2), y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, overhang: true, colors: [P.secondary, P.joint], cx });
  b.fill({ label: 'Finish the shoulders', x0: -tx, x1: W + tx, z0: 0, z1: td, y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, colors: [P.primary, P.secondary], cx });
  let shoulderTop = torsoTop;
  for (let x = -tx; x < W + tx; x++) shoulderTop = Math.max(shoulderTop, b.topAt(x, 0));
  b.fill({ label: 'Hang the arms', x0: -tx - aw, x1: -tx, z0: 0, z1: Math.min(td, 2), y0: Math.max(1, torsoTop - armLen), y1: torsoTop, dir: 'down', mirror: M, colors: limb, cx });
  const [hx, hw] = centred(W, [2, 4, 4, 6][S]);
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: 0, z1: Math.min(td, 3), y0: shoulderTop, y1: shoulderTop + headH, mirror: M, caps: true, colors: [P.primary, P.secondary], cx, cz: 1 });
  b.eyes(hx, hx + hw, 0, headTop, M);
  b.decorate(monster ? ['spike', 'antenna'] : ['antenna', 'dish', 'gem'], { x0: hx, x1: hx + hw, z0: 0, z1: 3 }, 2, monster ? 'Add the horns' : 'Add the antennas', { mirror: M });
  b.decorate(monster ? ['spike', 'fin'] : ['fin', 'gem', 'rotor'], { x0: -tx - aw, x1: W + tx + aw, z0: 0, z1: td }, 2, 'Add the details', { mirror: M });
  return true;
}

function tank(b, S) {
  const P = b.pal;
  const bw = [4, 6, 8, 10][S], bl = [4, 6, 8, 10][S], M = bw, cx = bw / 2;
  const baseTop = b.fill({ label: 'Build the base', x0: 0, x1: bw, z0: 0, z1: bl, y0: 0, y1: [3, 4, 6, 6][S], ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: bl / 2 });
  if (baseTop === 0) return false;
  b.wheels({ x0: 0, x1: bw, z0: 0, z1: bl });
  const torsoTop = b.fill({ label: 'Build the body', x0: 1, x1: bw - 1, z0: 1, z1: bl - 1, y0: baseTop, y1: baseTop + [3, 6, 9, 12][S], mirror: M, colors: [P.primary, P.secondary], cx, cz: bl / 2 });
  if (torsoTop - baseTop < 1) return false;
  b.fill({ label: 'Add the arm cannons', x0: 0, x1: 2, z0: -2, z1: 3, y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.joint], cx, cz: 0 });
  const [hx, hw] = centred(bw, bw - 4);
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: 1, z1: 1 + Math.min(3, bl - 2), y0: torsoTop, y1: torsoTop + [3, 3, 6, 6][S], mirror: M, caps: true, colors: [P.primary, P.secondary], cx, cz: 1 });
  b.eyes(hx, hx + hw, 1, headTop, M);
  b.decorate(['antenna', 'dish', 'rotor', 'gem'], { x0: hx, x1: hx + hw, z0: 1, z1: bl }, 2, 'Add the antennas', { mirror: M });
  return true;
}

function beast(b, S) {
  const P = b.pal;
  const bw = [2, 4, 4, 6][S], bl = [4, 6, 8, 10][S], lw = [1, 1, 2, 2][S], ld = [1, 2, 2, 2][S];
  const legH = [3, 6, 9, 12][S], bodyH = [3, 6, 6, 9][S], M = bw, cx = bw / 2;
  const limb = [P.secondary, P.joint, P.primary];
  const fl = b.fill({ label: 'Build the front legs', x0: 0, x1: lw, z0: 0, z1: ld, y0: 0, y1: legH, ground: true, mirror: M, colors: limb, cx });
  const bl2 = b.fill({ label: 'Build the back legs', x0: 0, x1: lw, z0: bl - ld, z1: bl, y0: 0, y1: legH, ground: true, mirror: M, colors: limb, cx });
  if (fl < 2 || bl2 < 2) return false;
  const top0 = Math.min(fl, bl2);
  const bodyTop = b.fill({ label: 'Build the body', x0: 0, x1: bw, z0: 0, z1: bl, y0: top0, y1: top0 + bodyH, mirror: M, overhang: true, colors: [P.primary, P.secondary], cx, cz: bl / 2 });
  if (bodyTop - top0 < 2) return false;
  const [hx, hw] = centred(bw, [2, 2, 4, 4][S]);
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: -2, z1: 2, y0: bodyTop, y1: bodyTop + [3, 3, 6, 6][S], mirror: M, overhang: true, caps: true, colors: [P.primary, P.secondary], cx, cz: 0 });
  b.eyes(hx, hx + hw, -2, headTop, M);
  const [tx0, tw] = centred(bw, 2);
  b.fill({ label: 'Add the tail', x0: tx0, x1: tx0 + tw, z0: bl - 2, z1: bl + [2, 3, 4, 5][S], y0: bodyTop, y1: bodyTop + 3, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.primary], cz: bl });
  b.decorate(['spike', 'fin'], { x0: 0, x1: bw, z0: 2, z1: bl }, 4, 'Add spikes on the back', { mirror: M });
  b.decorate(['spike', 'antenna'], { x0: hx, x1: hx + hw, z0: -2, z1: 2 }, 2, 'Add the horns', { mirror: M });
  return true;
}

function spider(b, S) {
  const P = b.pal;
  const cw = [2, 2, 4, 4][S], cd = [2, 4, 4, 6][S], L = [3, 3, 6, 6][S], legLen = [2, 3, 4, 5][S], M = cw, cx = cw / 2;
  const coreTop = b.fill({ label: 'Build the core', x0: 0, x1: cw, z0: 0, z1: cd, y0: 0, y1: L, ground: true, mirror: M, colors: [P.joint, P.secondary], cx });
  if (coreTop < 2) return false;
  const rows = cd >= 4 ? [0, Math.floor(cd / 2), cd - 1] : [0, cd - 1];
  for (const r of rows) {
    b.fill({ label: 'Add a pair of legs', x0: -legLen, x1: 1, z0: r, z1: r + 1, y0: coreTop, y1: coreTop + 3, maxLayers: 1, mirror: M, overhang: true, beams: true, colors: [P.joint, P.secondary], cx });
    b.fill({ label: 'Add the feet', x0: -legLen, x1: -legLen + 1, z0: r, z1: r + 1, y0: 0, y1: coreTop, dir: 'down', mirror: M, colors: [P.joint, P.secondary], cx });
  }
  let legTop = coreTop;
  for (let x = 0; x < cw; x++) for (let z = 0; z < cd; z++) legTop = Math.max(legTop, b.topAt(x, z));
  const bodyTop = b.fill({ label: 'Build the body', x0: -1, x1: cw + 1, z0: -1, z1: cd + 1, y0: legTop, y1: legTop + [3, 6, 6, 9][S], mirror: M, overhang: true, caps: true, colors: [P.primary, P.secondary], cx, cz: cd / 2 });
  if (bodyTop - legTop < 1) return false;
  const headTop = b.fill({ label: 'Build the head', x0: 0, x1: cw, z0: -3, z1: 1, y0: bodyTop, y1: bodyTop + 3, mirror: M, overhang: true, caps: true, colors: [P.secondary, P.primary], cx, cz: -2 });
  b.eyes(0, cw, -3, headTop, M);
  b.decorate(['spike', 'antenna', 'fin'], { x0: -1, x1: cw + 1, z0: 0, z1: cd + 1 }, 4, 'Add the spikes', { mirror: M });
  return true;
}

function blob(b, S) {
  const P = b.pal;
  const W = [3, 4, 6, 8][S], D = [2, 3, 4, 5][S], M = W, cx = W / 2;
  const ft = b.fill({ label: 'Build the feet', x0: 0, x1: 1, z0: 0, z1: [1, 2, 2, 3][S], y0: 0, y1: 3, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx });
  if (ft === 0) return false;
  const bodyTop = b.fill({ label: 'Build the big body', x0: -1, x1: W + 1, z0: -1, z1: D, y0: ft, y1: ft + [6, 9, 12, 15][S], mirror: M, overhang: true, colors: [P.primary], cx, cz: D / 2 });
  if (bodyTop - ft < 3) return false;
  const topTop = b.fill({ label: 'Build the head bump', x0: 0, x1: W, z0: 0, z1: D, y0: bodyTop, y1: bodyTop + [3, 3, 6, 6][S], mirror: M, caps: true, colors: [P.primary, P.secondary], cx, cz: 0 });
  b.fill({ label: 'Add little arms', x0: -2, x1: 0, z0: 0, z1: 1, y0: bodyTop - 3, y1: bodyTop, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.joint], cx });
  b.eyes(0, W, 0, topTop, M);
  b.decorate(['spike', 'antenna'], { x0: 0, x1: W, z0: 0, z1: D }, 2, 'Add the horns', { mirror: M });
  return true;
}

const PLAN_FN = { biped: b => biped(b, b.S, false), tank: b => tank(b, b.S), beast: b => beast(b, b.S), spider: b => spider(b, b.S), blob: b => blob(b, b.S) };

function makeName(rand, kind) {
  const pick = a => a[Math.floor(rand() * a.length)];
  return `${pick(NAMES.pre)} ${pick(NAMES[kind])}${pick(NAMES.suf)}`.replace(/\s+$/, '');
}

export function generate(parts, { seed = 1, mode = 'surprise', size = 'auto' } = {}) {
  const inv = buildInventory(parts);
  const studCount = inv.types.reduce((s, t) => s + t.count, 0);
  const autoS = studCount < 50 ? 0 : studCount < 180 ? 1 : studCount < 450 ? 2 : 3;
  const maxS = size === 'auto' ? autoS : Math.max(0, Math.min(3, +size));
  const rand0 = makeRng(Math.imul(seed ^ 0x5bd1e995, 0x27d4eb2d) ^ 0x9e3779b9);
  const plans = PLANS[mode] || PLANS.surprise;
  const order = [...plans].sort(() => rand0() - 0.5);
  order.unshift(plans[Math.floor(rand0() * plans.length)]);
  let best = null;
  for (const plan of [...new Set(order)]) {
    for (let S = maxS; S >= 0; S--) {
      const b = new Builder(inv, makeRng(seed * 31 + S * 7 + plan.length));
      b.S = S;
      const isMonster = PLANS.monster.includes(plan) && (mode === 'monster' || (mode === 'surprise' && plan !== 'biped' && plan !== 'tank'));
      const ok = plan === 'biped' ? biped(b, S, isMonster) : PLAN_FN[plan](b);
      if (ok && b.pieces.length >= 6) {
        best = { b, plan, S, isMonster };
        break;
      }
      if (!best || b.pieces.length > best.b.pieces.length) best = { b, plan, S, isMonster, weak: true };
    }
    if (best && !best.weak) break;
  }
  const { b, plan, isMonster } = best;
  const kind = isMonster || ['beast', 'spider', 'blob'].includes(plan) ? 'monster' : 'robot';
  // Leftovers
  const usedByKey = new Map();
  for (const p of b.pieces) usedByKey.set(p.key, (usedByKey.get(p.key) || 0) + 1);
  const leftover = parts.reduce((s, p) => s + p.qty, 0) - b.pieces.length;
  return {
    name: makeName(makeRng(seed + 99), kind),
    kind, plan, planLabel: PLAN_LABEL[plan], size: best.S, seed, ok: !best.weak,
    pieces: b.pieces, steps: b.steps.filter(s => s.pieces.length), palette: inv.palette,
    usedByKey, leftover,
  };
}
