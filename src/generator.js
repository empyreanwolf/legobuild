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

// What the user can ask for, and which body plans make it.
export const KINDS = {
  robot: { label: 'Robot', plans: ['biped', 'biped', 'tank'] },
  mech: { label: 'Jointed mech', plans: ['posed'] },
  monster: { label: 'Monster', plans: ['spider', 'blob', 'mbiped'] },
  animal: { label: 'Animal', plans: ['beast', 'longneck'] },
  car: { label: 'Car', plans: ['car'] },
  spaceship: { label: 'Spaceship', plans: ['ship'] },
  house: { label: 'House', plans: ['house'] },
  blaster: { label: 'Blaster', plans: ['blaster'] },
  dinosaur: { label: 'Dinosaur', plans: ['dino'] },
  castle: { label: 'Castle tower', plans: ['castle'] },
  boat: { label: 'Boat', plans: ['boat'] },
  plane: { label: 'Plane', plans: ['plane'] },
};

const NAMES = {
  mech: { pre: ['Strike', 'Zeta', 'Alpha', 'Titan', 'Nova', 'Omega', 'Iron'], core: ['Core', 'Frame', 'Guard', 'Knight', 'Striker', 'Vanguard'], suf: [' MK-II', ' Zero', ' X', ''] },
  robot: { pre: ['Mega', 'Turbo', 'Captain', 'Rusty', 'Chrome', 'Doctor', 'Atomic', 'Little'], core: ['Bolt', 'Servo', 'Piston', 'Volt', 'Circuit', 'Sprocket', 'Rivet', 'Widget'], suf: ['-tron', ' X', ' 3000', ' Mk II', 'bot', ''] },
  monster: { pre: ['Grim', 'Baron', 'Sneaky', 'Big', 'Mega', 'Old'], core: ['Fang', 'Gloom', 'Snarl', 'Grub', 'Chomp', 'Mire', 'Gnash', 'Blort'], suf: ['zilla', 'osaur', 'ling', ' the Terrible', ''] },
  animal: { pre: ['Little', 'Fuzzy', 'Lucky', 'Sir', 'Happy', 'Big'], core: ['Pebble', 'Biscuit', 'Waffles', 'Noodle', 'Pickles', 'Muffin', 'Sprout'], suf: [''] },
  car: { pre: ['Turbo', 'Street', 'Thunder', 'Neon', 'Desert', 'Midnight'], core: ['Racer', 'Cruiser', 'Drifter', 'Roadster', 'Hauler', 'Buggy'], suf: [' GT', ' 500', ' R', ' XL', ''] },
  spaceship: { pre: ['Star', 'Nova', 'Cosmo', 'Astro', 'Galaxy', 'Orbit'], core: ['Falcon', 'Hawk', 'Comet', 'Runner', 'Voyager', 'Dart'], suf: [' X-1', ' 7', ' Mk II', ' Zero', ''] },
  house: { pre: ['Cozy', 'Sunny', 'Maple', 'Hilltop', 'Little', 'Old'], core: ['Cottage', 'Cabin', 'Hideout', 'Lodge', 'House', 'Den'], suf: [''] },
  dinosaur: { pre: ['Tiny', 'King', 'Spiky', 'Grumpy', 'Big'], core: ['Rex', 'Chomper', 'Stomper', 'Raptor', 'Thunderfoot'], suf: ['osaurus', '', ' Jr'] },
  castle: { pre: ['Iron', 'Raven', 'Stone', 'Dragon', 'Silver'], core: ['Keep', 'Tower', 'Watch', 'Spire', 'Fort'], suf: [''] },
  boat: { pre: ['Salty', 'Lucky', 'Sea', 'Captain', 'Blue'], core: ['Gull', 'Tugboat', 'Clipper', 'Mariner', 'Dolphin'], suf: ['', ' II'] },
  plane: { pre: ['Sky', 'Jet', 'Cloud', 'Prop', 'Air'], core: ['Hopper', 'Hawk', 'Cruiser', 'Swift', 'Runner'], suf: [' 1', ' 77', ''] },
  blaster: { pre: ['Mega', 'Laser', 'Photon', 'Proton', 'Turbo', 'Sonic'], core: ['Blaster', 'Zapper', 'Ray', 'Stunner', 'Pulse'], suf: [' 9000', ' X', ' Mk III', ''] },
};

const PLAN_LABEL = { posed: 'Posed mech', mech: 'Jointed mech', biped: 'Walker', mbiped: 'Walking monster', tank: 'Tank-bot', beast: 'Four-legged animal', longneck: 'Long-necked animal', spider: 'Crawler', blob: 'Blob monster', car: 'Car', ship: 'Spaceship', house: 'House', blaster: 'Blaster', dino: 'Dinosaur', castle: 'Castle tower', boat: 'Boat', plane: 'Plane' };

class Builder {
  constructor(inv, rand) {
    this.rand = rand;
    this.types = inv.types.map(t => ({ ...t }));
    this.decos = inv.decos.map(t => ({ ...t }));
    // Technic connectors (pins, axles, axle pins) aren't bricks, but hybrid builds use them for joints.
    this.extras = inv.unused.map(p => ({ num: p.num, ld: p.ld, name: p.name, img: p.img, color: p.color, key: `${p.num}|${p.color.id}`, count: p.qty }));
    this.pal = inv.palette;
    this.occ = new Map();
    this.pieces = [];
    this.steps = [];
    this.cur = null;
    this.usedKey = new Map();
    this.maxPerStep = 4;
    const vol = new Map();
    for (const t of this.types) if (!t.color.trans) vol.set(t.color.id, (vol.get(t.color.id) || 0) + t.L * t.W * t.h * t.count);
    this.topColors = new Set([...vol.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => id));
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
    this.usedKey.set(t.key, (this.usedKey.get(t.key) || 0) + 1);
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
      if (t.color.trans) score += reg.glass ? 2000 : -500;
      if (this.topColors.has(t.color.id)) score += 300; // stick to the model's main colours
      score -= (this.usedKey.get(t.key) || 0) * 3; // rotate through different parts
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
    if (reg.mask) for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) for (let k = z; k < z + d; k++) if (!reg.mask(i, j, k)) return false;
    if (reg.ground && y === 0) return true;
    if (reg.floor && y === reg.y0) return true;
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
    if (reg.face != null) return reg.face;
    const cx = reg.cx ?? (reg.mirror != null ? reg.mirror / 2 : (reg.x0 + reg.x1) / 2), cz = reg.cz ?? (reg.z0 + reg.z1) / 2;
    let alongZ;
    if (t.L !== t.W) alongZ = d === t.L;
    else alongZ = Math.abs(z + d / 2 - cz) >= Math.abs(x + w / 2 - cx);
    if (alongZ) return z + d / 2 <= cz ? 0 : 2; // 0 = low side faces front (-z), 2 = back
    return x + w / 2 >= cx ? 1 : 3;             // 1 = right (+x), 3 = left
  }

  fillLayer(reg, ly, h, top, strict = false) {
    let cands = this.candidates(h, reg, top);
    cands = [...cands];
    if (strict) cands = cands.filter(t => reg.colors.some(c => c && c.id === t.color.id));
    if (!cands.length) return 0;
    let placed = 0, layerColor = null;
    const M = reg.mirror;
    const pref = new Set(reg.colors.map(c => c && c.id));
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
          // Slopes must run the way the region wants (e.g. roof slopes face front/back).
          if (reg.face != null && t.shape === 'slope' && t.L !== t.W && (reg.face % 2 === 0 ? d !== t.L : w !== t.L)) continue;
          if (M != null) {
            const mx = M - x - w;
            if (mx === x) {               // piece sits on the centre line: it is its own mirror
              if (!this.fits(reg, t, x, ly, z, w, d, h)) continue;
              this.addToStep([this.put(t, x, ly, z, w, d, { facing: this.facingFor(t, w, d, x, z, reg), hang: reg.dir === 'down' })]);
              placed++;
            } else {
              if (t.count < 2 || (mx < x + w && mx + w > x)) continue;
              if (mx < reg.x0 - 8 || !this.fits(reg, t, x, ly, z, w, d, h) || !this.fits(reg, t, mx, ly, z, w, d, h)) continue;
              const a = this.put(t, x, ly, z, w, d, { facing: this.facingFor(t, w, d, x, z, reg), hang: reg.dir === 'down' });
              const b = this.put(t, mx, ly, z, w, d, { facing: this.facingFor(t, w, d, mx, z, reg), hang: reg.dir === 'down' });
              this.addToStep([a, b]);
              placed += 2;
            }
          } else {
            if (!this.fits(reg, t, x, ly, z, w, d, h)) continue;
            this.addToStep([this.put(t, x, ly, z, w, d, { facing: this.facingFor(t, w, d, x, z, reg), hang: reg.dir === 'down' })]);
            placed++;
          }
          // Once a region has to use a new colour, keep using it so the part stays one colour.
          if (!reg.colors.some(c => c && c.id === t.color.id) && reg.colors.length < 3) reg.colors.push(t.color);
          // Keep the rest of this layer in the same colour where possible (stripes, not patchwork).
          if (!pref.has(t.color.id) && !layerColor) {
            layerColor = t.color.id;
            const isPref = c => pref.has(c.color.id), isLayer = c => c.color.id === layerColor;
            cands.splice(0, cands.length, ...cands.filter(isPref), ...cands.filter(c => !isPref(c) && isLayer(c)), ...cands.filter(c => !isPref(c) && !isLayer(c)));
          }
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
    if (reg.keepColors) { /* use the colours as given */ } else if (first) reg.colors = [first, ...reg.colors.filter(c => c !== first)];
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

  // ---- Technic joints inside brick builds ----
  extra(re, need = 1, skip = /towball|tow ball|connector|hub|stop|bush|1\/2/i) {
    return this.extras.filter(t => re.test(t.name) && !skip.test(t.name) && t.count >= need).sort((a, b) => b.count - a.count)[0] || null;
  }
  techBrick(need, maxLen) {
    return this.types.filter(t => /^Technic Brick 1 x \d+/i.test(t.name) && t.count >= need && t.W <= maxLen && t.W >= 2)
      .sort((a, b) => a.W - b.W)[0] || null;
  }
  // A Technic brick running front-to-back, so its holes point sideways (along x). Mirrored pair.
  hardpoint(t, x, y, z, M, label) {
    const reg = { mirror: M, x0: x, x1: x + 1, z0: z, z1: z + t.W, y0: y, y1: y + 3 };
    const mx = M - x - 1;
    if (!this.fits(reg, t, x, y, z, 1, t.W, 3) || !this.fits(reg, t, mx, y, z, 1, t.W, 3)) return null;
    this.step(label);
    const a = this.put(t, x, y, z, 1, t.W), b2 = this.put(t, mx, y, z, 1, t.W);
    this.addToStep([a, b2]);
    // Holes sit between the studs, about 1.75 plates up from the bottom of the brick.
    return { holesZ: Array.from({ length: t.W - 1 }, (_, i) => z + i + 1), holeY: (y + 1.75) * 0.4, x, mx };
  }
  putWorld(t, shape, world, ext, extra = {}) {
    if (t.count !== undefined) t.count--;
    const p = { num: t.num, ld: t.ld, name: t.name, img: t.img, color: t.color, key: t.key, shape, world, ext, x: 0, y: 0, z: 0, w: 0, d: 0, h: 0, studs: false, ...extra };
    this.pieces.push(p);
    return this.pieces.length - 1;
  }
  markCells(x0, x1, y0, y1, z0, z1) {
    const idx = this.pieces.length - 1;
    for (let x = x0; x < x1; x++) for (let y = Math.max(0, y0); y < y1; y++) for (let z = z0; z < z1; z++) this.occ.set(this.k(x, y, z), idx);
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
      if (y < 0 || (opts.minY != null && y < opts.minY)) continue;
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
    const ws = this.decos.filter(t => t.deco === 'wheel' && t.count >= 2).sort((a, b) => (/tyre|tire/i.test(b.name) - /tyre|tire/i.test(a.name)) || b.count - a.count);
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
  const lw = Z([1, 1, 2, 2, 3, 3, 3], S), ld = Z([1, 2, 2, 3, 3, 3, 3], S), gap = Z([0, 2, 2, 2, 2, 2, 2], S);
  const legH = Z([3, 6, 9, 12, 15, 18, 21], S), torsoH = Z([3, 6, 9, 12, 15, 18, 21], S), headH = Z([2, 3, 6, 6, 9, 11, 13], S);
  const tx = Z([0, 0, 1, 1, 2, 2, 2], S), aw = Z([1, 1, 1, 2, 2, 2, 2], S), armLen = Z([3, 6, 9, 12, 15, 18, 21], S);
  const W = 2 * lw + gap, M = W, cx = W / 2;
  const limb = [P.secondary, P.joint, P.primary];
  const feetTop = b.fill({ label: 'Build the feet', x0: 0, x1: lw, z0: -1, z1: ld, y0: 0, y1: 3, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: ld / 2 });
  if (feetTop === 0) return false;
  const legTop = b.fill({ label: 'Build the legs', x0: 0, x1: lw, z0: 0, z1: ld, y0: feetTop, y1: feetTop + legH, mirror: M, colors: limb, cx, cz: ld / 2 });
  if (legTop - feetTop < 2) return false;
  const td = ld + (S >= 2 ? 1 : 0);
  const torsoTop = b.fill({ label: 'Build the body', x0: -tx, x1: W + tx, z0: 0, z1: td, y0: legTop, y1: legTop + torsoH, mirror: M, colors: [P.primary, P.secondary], cx, cz: td / 2 });
  if (torsoTop - legTop < 2) return false;
  // Pinned arms if the pile has Technic bricks, beams and pins: they can swing like real Technic joints.
  const armTb = b.techBrick(2, td), armBeam = b.types.filter(t => t.shape === 'beam' && t.h === 2 && t.W === 1 && t.count >= 2 && t.L >= 3).sort((a, c) => Math.abs(a.L * 2.5 - armLen) - Math.abs(c.L * 2.5 - armLen))[0];
  const armPin = b.extra(/^Technic Pin/i, 2);
  let pinned = null;
  if (armTb && armBeam && armPin) pinned = b.hardpoint(armTb, -tx, torsoTop, 0, M, 'Add Technic bricks for the shoulders');
  if (pinned) {
    b.fill({ label: 'Finish the shoulders', x0: -tx, x1: W + tx, z0: 0, z1: td, y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, colors: [P.primary, P.secondary], cx });
    const len = Math.max(2, Math.min(armBeam.L, Math.floor(pinned.holeY + 0.4)));
    const hz = pinned.holesZ[0], hy = pinned.holeY;
    b.step('Pin on the arms');
    const ids = [];
    for (const side of [-1, 1]) {
      const x = side < 0 ? -tx : W + tx;
      ids.push(b.putWorld(armPin, 'pinx', { x, y: hy, z: hz }, { x: 0.8, y: 0.3, z: 0.3 }));
      ids.push(b.putWorld(armBeam, 'tbeam', { x: x + side * 0.5, y: hy - (len - 1) / 2, z: hz }, { x: 0.5, y: len / 2, z: 0.5 }, { tech: true, orient: 'v', L: len, rotY: Math.PI / 2 }));
      b.markCells(side < 0 ? x - 1 : x, side < 0 ? x : x + 1, Math.floor((hy - len + 0.5) / 0.4), Math.ceil((hy + 0.5) / 0.4), hz - 1, hz + 1);
    }
    b.addToStep(ids.slice(0, 2)); b.addToStep(ids.slice(2));
  } else {
  // Shoulders reach out past the body so the arms can hang underneath.
  b.fill({ label: 'Add the shoulders', x0: -tx - aw, x1: -tx + Math.min(2, lw + 1), z0: 0, z1: Math.min(td, 2), y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, overhang: true, colors: [P.secondary, P.joint], cx });
  b.fill({ label: 'Finish the shoulders', x0: -tx, x1: W + tx, z0: 0, z1: td, y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, colors: [P.primary, P.secondary], cx });
  b.fill({ label: 'Hang the arms', x0: -tx - aw, x1: -tx, z0: 0, z1: Math.min(td, 2), y0: Math.max(1, torsoTop - armLen), y1: torsoTop, dir: 'down', mirror: M, colors: limb, cx });
  }
  let shoulderTop = torsoTop;
  for (let x = -tx; x < W + tx; x++) shoulderTop = Math.max(shoulderTop, b.topAt(x, 0));
  const [hx, hw] = centred(W, Z([1, 2, 4, 4, 6, 7, 8], S));
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: 0, z1: Math.min(td, 3), y0: shoulderTop, y1: shoulderTop + headH, mirror: M, caps: true, colors: [P.primary, P.secondary], cx, cz: 1 });
  b.eyes(hx, hx + hw, 0, headTop, M);
  b.decorate(monster ? ['spike', 'antenna'] : ['antenna', 'dish', 'gem'], { x0: hx, x1: hx + hw, z0: 0, z1: 3 }, 2, monster ? 'Add the horns' : 'Add the antennas', { mirror: M });
  b.decorate(monster ? ['spike', 'fin'] : ['fin', 'gem', 'rotor'], { x0: -tx - aw, x1: W + tx + aw, z0: 0, z1: td }, 2, 'Add the details', { mirror: M });
  return true;
}

// Jointed mech: a slim skeleton of cylinders and ball joints (thin limbs, small chest, wide shoulders, long legs)
// with armour clipped on. Roles: frame = joints and rods, body = chest, shell = armour, accent = trim.
function mech(b, S) {
  const P = b.pal, M = 7;
  const frame = P.joint, shell = P.secondary, body = P.primary, acc = P.accent || P.primary;
  const pick = (shape, L, W, h, ...cols) => {
    const c = b.types.filter(t => t.count > 0 && t.h === h && !t.tile && t.shape === shape && ((t.L === L && t.W === W) || (t.L === W && t.W === L)));
    for (const col of cols) { const f = c.find(t => t.color.id === col.id && t.count >= 2); if (f) return f; }
    return c.find(t => t.count >= 2) || null;
  };
  const ball = { num: 'ball', ld: 'ball', name: 'Technic Ball Joint', img: '', color: frame, key: 'ball|' + frame.id, shape: 'ball', studs: false, h: 2, L: 1, W: 1, count: 9999 };
  let T;
  const get = (id, ...a) => { const t = pick(...a); if (!t) throw new Error('mech:' + id); return t; };
  try {
    T = {
      foot: get('foot', 'box', 3, 2, 1, frame), toe: get('toe', 'slope', 2, 1, 3, acc, shell),
      rod: get('rod', 'round', 1, 1, 3, frame), ring: get('ring', 'round', 1, 1, 1, shell, frame), thigh: get('thigh', 'round', 1, 1, 3, shell),
      link: get('link', 'box', 2, 1, 1, frame), hipA: get('hipA', 'box', 3, 2, 1, shell), hipC: get('hipC', 'box', 1, 1, 1, shell),
      thr: get('thr', 'round', 2, 2, 3, frame), shinA: get('shinA', 'round', 2, 2, 3, shell, frame), thighA: get('thighA', 'round', 2, 2, 3, body, shell), pelvis: get('pelvis', 'box', 3, 1, 3, shell),
      chest: get('chest', 'box', 2, 2, 3, body), chestC: get('chestC', 'box', 1, 2, 3, body), vent: get('vent', 'box', 3, 1, 1, acc),
      yoke: get('yoke', 'box', 3, 2, 1, shell), yokeC: get('yc', 'box', 3, 2, 1, frame), plate: get('plate', 'slope', 2, 2, 3, shell),
      head: get('head', 'box', 2, 1, 3, frame), helmet: get('helmet', 'box', 3, 2, 1, shell), shield: get('shield', 'box', 2, 2, 3, acc),
    };
  } catch (e) { return false; }
  const blade = b.types.find(t => t.count >= 1 && t.shape === 'round' && t.L === 1 && t.W === 1 && t.h === 3 && t.color.trans) || T.rod;
  const seg = Z([1, 1, 1, 1, 1, 2, 2], S), chestLayers = Z([1, 1, 2, 2, 2, 3, 3], S);
  const mx = (x, w) => M - x - w;
  const both = (t, x, y, z, w, d, ids, ex = {}, exR = ex) => { ids.push(b.put(t, x, y, z, w, d, ex)); if (mx(x, w) !== x) ids.push(b.put(t, mx(x, w), y, z, w, d, exR)); };
  const run = (label, fn) => { b.step(label); const ids = []; fn(ids); if (ids.length) b.addToStep(ids); };

  // Legs: the shin sits one stud behind the thigh, so the knees bend forward like a crouch.
  run('Build the feet', ids => { both(T.foot, 0, 0, 0, 3, 2, ids); });
  run('Add the angled toe caps', ids => { both(T.toe, 0, 1, 0, 1, 2, ids, { facing: 0 }); both(T.toe, 2, 1, 0, 1, 2, ids, { facing: 0 }); });
  let y = 1;
  run('Snap on the ankle joints', ids => { both(ball, 1, y, 1, 1, 1, ids); y += 2; });
  run('Build the shins', ids => { for (let i = 0; i < seg; i++) { both(T.shinA, 0, y, 1, 2, 2, ids); y += 3; if (i < seg - 1) { both(T.ring, 1, y, 1, 1, 1, ids); y += 1; } } });
  run('Add the knee links', ids => { both(T.link, 1, y, 0, 1, 2, ids); y += 1; });
  run('Snap on the knee joints', ids => { both(ball, 1, y, 0, 1, 1, ids); y += 2; });
  run('Build the thighs', ids => { for (let i = 0; i < seg; i++) { both(T.thighA, 0, y, 0, 2, 2, ids); y += 3; if (i < seg - 1) { both(T.ring, 1, y, 0, 1, 1, ids); y += 1; } } });
  run('Snap on the hip joints', ids => { both(ball, 1, y, 0, 1, 1, ids); y += 2; });
  run('Build the hips', ids => { both(T.hipA, 0, y, 0, 3, 2, ids); ids.push(b.put(T.hipC, 3, y, 0, 1, 1)); y += 1; });
  const hipTop = y;
  run('Add the hip thrusters', ids => both(T.thr, 0, hipTop, 0, 2, 2, ids));
  run('Build the pelvis', ids => { ids.push(b.put(T.pelvis, 2, y, 0, 3, 1)); y += 3; });
  run('Build the ball-joint spine', ids => { ids.push(b.put(ball, 3, y, 0, 1, 1)); y += 2; ids.push(b.put(T.rod, 3, y, 0, 1, 1)); y += 3; ids.push(b.put(ball, 3, y, 0, 1, 1)); y += 2; });
  run('Build the chest', ids => { for (let i = 0; i < chestLayers; i++) { both(T.chest, 1, y, 0, 2, 2, ids); ids.push(b.put(T.chestC, 3, y, 0, 1, 2)); y += 3; } ids.push(b.put(T.vent, 2, y, 0, 3, 1)); y += 1; });
  const yokeY = y;
  run('Add the shoulder plates', ids => { both(T.yoke, -1, y, 0, 3, 2, ids); ids.push(b.put(T.yokeC, 2, y, 0, 3, 2)); y += 1; });
  run('Add the angled shoulder armour', ids => { ids.push(b.put(T.plate, -1, y, 0, 2, 2, { facing: 3 })); ids.push(b.put(T.plate, 6, y, 0, 2, 2, { facing: 1 })); });
  // Arms: upper arm hangs straight, then the elbow links forward and the forearm hangs one stud in front.
  let ay = yokeY - 3;
  run('Hang the upper arms', ids => { const n = Math.max(1, seg); for (let i = 0; i < n; i++) { both(T.rod, -1, ay, 0, 1, 1, ids); ay -= 3; } ay += 3; });
  run('Snap on the elbow links', ids => { both(T.link, -1, ay - 1, -1, 1, 2, ids); ay -= 1; });
  run('Add the forearm shield and the sword hand', ids => {
    ids.push(b.put(T.shield, -2, ay - 3, -1, 2, 2));
    ids.push(b.put(T.rod, 7, ay - 3, -1, 1, 1));
    ids.push(b.put(blade, 7, ay - 6, -1, 1, 1));
  });
  run('Snap on the neck joint', ids => ids.push(b.put(ball, 3, y, 0, 1, 1)));
  const headY = y + 2;
  run('Build the head', ids => { ids.push(b.put(T.head, 3, headY, 0, 1, 2)); ids.push(b.put(T.helmet, 2, headY + 3, 0, 3, 2)); });
  b.eyes(2, 5, 0, headY + 4, M);
  b.decorate(['fin', 'antenna', 'spike'], { x0: 2, x1: 5, z0: 0, z1: 2 }, 2, 'Add the head fins', { mirror: M });
  b.decorate(['gem'], { x0: -2, x1: 0, z0: -1, z1: 1 }, 1, 'Add the shield gem');
  b.decorate(['pipe', 'antenna'], { x0: -1, x1: 8, z0: 0, z1: 2 }, 2, 'Add the backpack cannons', { mirror: M });
  return b.pieces.length >= 12;
}

function tank(b, S) {
  const P = b.pal;
  const bw = Z([2, 4, 6, 8, 10, 12, 14], S), bl = Z([2, 4, 6, 8, 10, 12, 14], S), M = bw, cx = bw / 2;
  const baseTop = b.fill({ label: 'Build the base', x0: 0, x1: bw, z0: 0, z1: bl, y0: 0, y1: Z([2, 3, 4, 6, 6, 7, 8], S), ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: bl / 2 });
  if (baseTop === 0) return false;
  b.wheels({ x0: 0, x1: bw, z0: 0, z1: bl });
  const torsoTop = b.fill({ label: 'Build the body', x0: 1, x1: bw - 1, z0: 1, z1: bl - 1, y0: baseTop, y1: baseTop + Z([2, 3, 6, 9, 12, 14, 16], S), mirror: M, colors: [P.primary, P.secondary], cx, cz: bl / 2 });
  if (torsoTop - baseTop < 1) return false;
  b.fill({ label: 'Add the arm cannons', x0: 0, x1: 2, z0: -2, z1: 3, y0: torsoTop, y1: torsoTop + 3, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.joint], cx, cz: 0 });
  const [hx, hw] = centred(bw, bw - 4);
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: 1, z1: 1 + Math.min(3, bl - 2), y0: torsoTop, y1: torsoTop + Z([2, 3, 3, 6, 6, 7, 8], S), mirror: M, caps: true, colors: [P.primary, P.secondary], cx, cz: 1 });
  b.eyes(hx, hx + hw, 1, headTop, M);
  b.decorate(['antenna', 'dish', 'rotor', 'gem'], { x0: hx, x1: hx + hw, z0: 1, z1: bl }, 2, 'Add the antennas', { mirror: M });
  b.decorate(['pad'], { x0: 0, x1: bw, z0: 0, z1: bl }, Z([2, 4, 6, 8, 10, 12, 14], S), 'Add the track pads', { mirror: M });
  b.decorate(['pipe', 'panel'], { x0: 1, x1: bw - 1, z0: 1, z1: bl - 1 }, 2, 'Add the cannon pipes', { mirror: M });
  return true;
}

function beast(b, S) {
  const P = b.pal;
  const bw = Z([1, 2, 4, 4, 6, 7, 8], S), bl = Z([2, 4, 6, 8, 10, 12, 14], S), lw = Z([1, 1, 1, 2, 2, 2, 2], S), ld = Z([1, 1, 2, 2, 2, 2, 2], S);
  const legH = Z([2, 3, 6, 9, 12, 14, 16], S), bodyH = Z([2, 3, 6, 6, 9, 11, 13], S), M = bw, cx = bw / 2;
  const limb = [P.secondary, P.joint, P.primary];
  const fl = b.fill({ label: 'Build the front legs', x0: 0, x1: lw, z0: 0, z1: ld, y0: 0, y1: legH, ground: true, mirror: M, colors: limb, cx });
  const bl2 = b.fill({ label: 'Build the back legs', x0: 0, x1: lw, z0: bl - ld, z1: bl, y0: 0, y1: legH, ground: true, mirror: M, colors: limb, cx });
  if (fl < 2 || bl2 < 2) return false;
  const top0 = Math.min(fl, bl2);
  const bodyTop = b.fill({ label: 'Build the body', x0: 0, x1: bw, z0: 0, z1: bl, y0: top0, y1: top0 + bodyH, mirror: M, overhang: true, colors: [P.primary, P.secondary], cx, cz: bl / 2 });
  if (bodyTop - top0 < 2) return false;
  const [hx, hw] = centred(bw, Z([1, 2, 2, 4, 4, 5, 6], S));
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: -2, z1: 2, y0: bodyTop, y1: bodyTop + Z([2, 3, 3, 6, 6, 7, 8], S), mirror: M, overhang: true, caps: true, colors: [P.primary, P.secondary], cx, cz: 0 });
  b.eyes(hx, hx + hw, -2, headTop, M);
  const [tx0, tw] = centred(bw, 2);
  b.fill({ label: 'Add the tail', x0: tx0, x1: tx0 + tw, z0: bl - 2, z1: bl + Z([1, 2, 3, 4, 5, 6, 7], S), y0: bodyTop, y1: bodyTop + 3, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.primary], cz: bl });
  b.decorate(['spike', 'fin'], { x0: 0, x1: bw, z0: 2, z1: bl }, 4, 'Add spikes on the back', { mirror: M });
  b.decorate(['spike', 'antenna'], { x0: hx, x1: hx + hw, z0: -2, z1: 2 }, 2, 'Add the horns', { mirror: M });
  return true;
}

function spider(b, S) {
  const P = b.pal;
  const cw = Z([1, 2, 2, 4, 4, 5, 6], S), cd = Z([1, 2, 4, 4, 6, 7, 8], S), L = Z([2, 3, 3, 6, 6, 7, 8], S), legLen = Z([1, 2, 3, 4, 5, 6, 7], S), M = cw, cx = cw / 2;
  const coreTop = b.fill({ label: 'Build the core', x0: 0, x1: cw, z0: 0, z1: cd, y0: 0, y1: L, ground: true, mirror: M, colors: [P.joint, P.secondary], cx });
  if (coreTop < 2) return false;
  const rows = cd >= 4 ? [0, Math.floor(cd / 2), cd - 1] : [0, cd - 1];
  for (const r of rows) {
    b.fill({ label: 'Add a pair of legs', x0: -legLen, x1: 1, z0: r, z1: r + 1, y0: coreTop, y1: coreTop + 3, maxLayers: 1, mirror: M, overhang: true, beams: true, colors: [P.joint, P.secondary], cx });
    b.fill({ label: 'Add the feet', x0: -legLen, x1: -legLen + 1, z0: r, z1: r + 1, y0: 0, y1: coreTop, dir: 'down', mirror: M, colors: [P.joint, P.secondary], cx });
  }
  let legTop = coreTop;
  for (let x = 0; x < cw; x++) for (let z = 0; z < cd; z++) legTop = Math.max(legTop, b.topAt(x, z));
  const bodyTop = b.fill({ label: 'Build the body', x0: -1, x1: cw + 1, z0: -1, z1: cd + 1, y0: legTop, y1: legTop + Z([2, 3, 6, 6, 9, 11, 13], S), mirror: M, overhang: true, caps: true, colors: [P.primary, P.secondary], cx, cz: cd / 2 });
  if (bodyTop - legTop < 1) return false;
  const headTop = b.fill({ label: 'Build the head', x0: 0, x1: cw, z0: -3, z1: 1, y0: bodyTop, y1: bodyTop + 3, mirror: M, overhang: true, caps: true, colors: [P.secondary, P.primary], cx, cz: -2 });
  b.eyes(0, cw, -3, headTop, M);
  b.decorate(['spike', 'antenna', 'fin'], { x0: -1, x1: cw + 1, z0: 0, z1: cd + 1 }, 4, 'Add the spikes', { mirror: M });
  return true;
}

function blob(b, S) {
  const P = b.pal;
  const W = Z([2, 3, 4, 6, 8, 10, 12], S), D = Z([1, 2, 3, 4, 5, 6, 7], S), M = W, cx = W / 2;
  const ft = b.fill({ label: 'Build the feet', x0: 0, x1: 1, z0: 0, z1: Z([1, 1, 2, 2, 3, 3, 3], S), y0: 0, y1: 3, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx });
  if (ft === 0) return false;
  const bodyTop = b.fill({ label: 'Build the big body', x0: -1, x1: W + 1, z0: -1, z1: D, y0: ft, y1: ft + Z([3, 6, 9, 12, 15, 18, 21], S), mirror: M, overhang: true, colors: [P.primary], cx, cz: D / 2 });
  if (bodyTop - ft < 3) return false;
  const topTop = b.fill({ label: 'Build the head bump', x0: 0, x1: W, z0: 0, z1: D, y0: bodyTop, y1: bodyTop + Z([2, 3, 3, 6, 6, 7, 8], S), mirror: M, caps: true, colors: [P.primary, P.secondary], cx, cz: 0 });
  b.fill({ label: 'Add little arms', x0: -2, x1: 0, z0: 0, z1: 1, y0: bodyTop - 3, y1: bodyTop, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.joint], cx });
  b.eyes(0, W, 0, topTop, M);
  b.decorate(['spike', 'antenna'], { x0: 0, x1: W, z0: 0, z1: D }, 2, 'Add the horns', { mirror: M });
  return true;
}

function glass(b) {
  const vol = new Map();
  for (const t of b.types) if (t.color.trans && t.count) vol.set(t.color.id, (vol.get(t.color.id) || 0) + t.L * t.W * t.h * t.count);
  const byId = new Map(b.types.map(t => [t.color.id, t.color]));
  return [...vol.entries()].sort((a, c) => c[1] - a[1]).map(([id]) => byId.get(id));
}

function car(b, S) {
  const P = b.pal;
  const L = Z([5, 6, 8, 10, 12, 14, 16], S), W = Z([2, 4, 4, 6, 6, 7, 8], S), M = W, cx = W / 2;
  const hood = Z([1, 2, 2, 3, 3, 3, 3], S), trunk = Z([1, 1, 2, 2, 3, 3, 3], S);
  const chassis = b.fill({ label: 'Build the chassis', x0: 0, x1: W, z0: 0, z1: L, y0: 2, y1: 3, maxLayers: 1, floor: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: L / 2 });
  if (chassis <= 2) return false;
  // Real axles: Technic bricks in the body, axle pins through their holes, wheels on the pins.
  const rows = [1, L - 3];
  const tb = b.techBrick(4, 2), apin = b.extra(/^Technic Axle Pin/i, 4) || b.extra(/^Technic Pin/i, 4);
  const tyres = b.decos.filter(d => d.deco === 'wheel' && d.count >= 4).sort((x, y) => /tyre|tire/i.test(y.name) - /tyre|tire/i.test(x.name));
  let axleHoles = null;
  if (tb && apin && tyres.length && L >= 5) {
    const hp = rows.map(r => b.hardpoint(tb, 0, 3, r, M, 'Add Technic bricks for the axles'));
    if (hp.every(Boolean)) axleHoles = hp;
  }
  if (!axleHoles && !b.wheels({ x0: 0, x1: W, z0: 1, z1: L - 1 })) return false;
  const lower = b.fill({ label: 'Build the lower body', x0: 0, x1: W, z0: 0, z1: L, y0: 3, y1: 6, maxLayers: 1, mirror: M, colors: [P.primary, P.secondary], cx, cz: L / 2 });
  if (lower <= 3) return false;
  if (axleHoles) {
    const tyre = tyres[0], rim = b.decos.find(d => d.deco === 'wheel' && d !== tyre && !/tyre|tire/i.test(d.name) && d.count >= 4 && /tyre|tire/i.test(tyre.name));
    const R = axleHoles[0].holeY;
    b.step('Push in the axle pins');
    const pinIdx = [];
    for (const h of axleHoles) for (const side of [-1, 1]) {
      const x = side < 0 ? 0 : W;
      pinIdx.push(b.putWorld(apin, 'pinx', { x: x + side * 0.4, y: h.holeY, z: h.holesZ[0] }, { x: 0.8, y: 0.3, z: 0.3 }));
    }
    b.addToStep(pinIdx.slice(0, 2)); b.addToStep(pinIdx.slice(2));
    b.step('Fit the wheels');
    for (const h of axleHoles) for (const side of [-1, 1]) {
      const cx = side < 0 ? -0.55 : W + 0.55;
      const ids = [b.putWorld(tyre, 'wheelx', { x: cx, y: R, z: h.holesZ[0] }, { x: 0.5, y: R, z: R }, { R })];
      if (rim) ids.push(b.putWorld(rim, 'rimx', { x: cx, y: R, z: h.holesZ[0] }, { x: 0.5, y: R * 0.62, z: R * 0.62 }, { R }));
      b.markCells(side < 0 ? -1 : W, side < 0 ? 0 : W + 1, 0, Math.ceil(2 * R / 0.4), h.holesZ[0] - 1, h.holesZ[0] + 1);
      b.addToStep(ids);
    }
  }
  b.eyes(0, W, 0, lower, M); // headlights
  b.fill({ label: 'Shape the bonnet', x0: 0, x1: W, z0: 0, z1: hood, y0: lower, y1: lower + 3, maxLayers: 1, mirror: M, caps: true, face: 0, colors: [P.primary, P.secondary], cx });
  const g = glass(b);
  b.fill({ label: 'Add the windscreen', x0: 0, x1: W, z0: hood, z1: hood + 1, y0: lower, y1: lower + 3, maxLayers: 1, mirror: M, glass: true, keepColors: true, colors: g.length ? g : [P.secondary], cx });
  const cab = b.fill({ label: 'Build the cabin', x0: 0, x1: W, z0: hood + 1, z1: L - trunk, y0: lower, y1: lower + Z([2, 3, 3, 6, 6, 7, 8], S), mirror: M, colors: [P.primary, P.secondary], cx });
  b.fill({ label: 'Build the boot', x0: 0, x1: W, z0: L - trunk, z1: L, y0: lower, y1: lower + 1, maxLayers: 1, mirror: M, anyTop: true, colors: [P.primary, P.secondary], cx });
  let top = lower;
  for (let z = hood; z < L - trunk; z++) top = Math.max(top, b.topAt(0, z));
  b.fill({ label: 'Put on the roof', x0: 0, x1: W, z0: hood, z1: L - trunk, y0: top, y1: top + 1, maxLayers: 1, mirror: M, overhang: true, anyTop: true, colors: [P.primary, P.secondary], cx });
  b.decorate(['fin', 'antenna'], { x0: 0, x1: W, z0: L - trunk, z1: L }, 2, 'Add the spoiler', { mirror: M });
  b.decorate(['panel', 'pipe'], { x0: 0, x1: W, z0: 0, z1: hood }, 2, 'Add the bonnet panels', { mirror: M });
  return cab > lower;
}

function ship(b, S) {
  const P = b.pal;
  const L = Z([6, 8, 10, 12, 16, 18, 20], S), fw = Z([1, 2, 2, 4, 4, 5, 6], S), span = Z([2, 3, 4, 6, 7, 8, 9], S), M = fw, cx = fw / 2;
  const wz0 = Math.floor(L / 3);
  const inHull = (x, z) => x >= 0 && x < fw;
  const inWing = (x, z) => z >= wz0 && (x < 0 ? -x : x - fw + 1) <= (z - wz0) * 1.5 + 1 && x >= -span && x < fw + span;
  // Hull and wings are one flat layer, built first on the table.
  const hull = b.fill({ label: 'Lay the hull and wings', x0: -span, x1: fw + span, z0: 0, z1: L, y0: 3, y1: 4, maxLayers: 1, floor: true, mirror: M,
    mask: (x, y, z) => inHull(x, z) || inWing(x, z), colors: [P.secondary, P.primary], cx, cz: L / 2 });
  if (hull <= 3) return false;
  b.fill({ label: 'Strengthen the wings', x0: -span, x1: fw + span, z0: wz0, z1: L, y0: 4, y1: 5, maxLayers: 1, overhang: true, mirror: M,
    mask: (x, y, z) => inWing(x, z) && (x < 1 || x >= fw - 1), colors: [P.secondary, P.primary], cx, cz: L / 2 });
  const body = b.fill({ label: 'Build the body', x0: 0, x1: fw, z0: 0, z1: L, y0: 4, y1: Z([5, 7, 7, 10, 10, 11, 12], S), mirror: M, colors: [P.primary, P.secondary], cx, cz: L / 2 });
  if (body <= 4) return false;
  b.fill({ label: 'Add the landing legs', x0: 0, x1: 1, z0: 1, z1: 2, y0: 0, y1: 3, dir: 'down', mirror: M, colors: [P.joint], cx });
  b.fill({ label: 'Add the landing legs', x0: 0, x1: 1, z0: L - 2, z1: L - 1, y0: 0, y1: 3, dir: 'down', mirror: M, colors: [P.joint], cx });
  const g = glass(b);
  b.fill({ label: 'Add the cockpit', x0: 0, x1: fw, z0: 1, z1: 3, y0: body, y1: body + 3, maxLayers: 1, mirror: M, glass: true, keepColors: true, caps: true, face: 0, colors: g.length ? g : [P.secondary], cx });
  b.fill({ label: 'Shape the nose', x0: 0, x1: fw, z0: 0, z1: 1, y0: body, y1: body + 3, maxLayers: 1, caps: true, face: 0, mirror: M, colors: [P.primary, P.secondary], cx });
  b.fill({ label: 'Add the engines', x0: 0, x1: fw, z0: L - 2, z1: L, y0: body, y1: body + 3, maxLayers: 1, mirror: M, anyTop: true, colors: [P.joint, P.secondary], cx });
  b.decorate(['fin', 'antenna', 'spike'], { x0: -span, x1: fw + span, z0: wz0, z1: L }, 2, 'Add fins to the wings', { mirror: M });
  return true;
}

function house(b, S) {
  const P = b.pal;
  const W = Z([4, 6, 8, 10, 12, 14, 16], S), D = Z([4, 6, 6, 8, 10, 12, 14], S), wallH = Z([6, 6, 9, 12, 15, 17, 19], S), M = W, cx = W / 2;
  const floor = b.fill({ label: 'Lay the floor', x0: 0, x1: W, z0: 0, z1: D, y0: 0, y1: 1, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: D / 2 });
  if (floor < 1) return false;
  const doorX0 = W / 2 - 1, doorX1 = W / 2 + 1, wy0 = 4, wy1 = 7;
  const mask = (x, y, z) => {
    const edge = x === 0 || x === W - 1 || z === 0 || z === D - 1;
    if (!edge) return false;
    if (z === 0 && x >= doorX0 && x < doorX1 && y < 7) return false;                       // door
    if ((x === 0 || x === W - 1) && z >= D / 2 - 1 && z < D / 2 + 1 && y >= wy0 && y < wy1) return false; // side windows
    if (z === D - 1 && (x === 1 || x === W - 2) && y >= wy0 && y < wy1 && W >= 8) return false;          // back windows
    return true;
  };
  const wallTop = b.fill({ label: 'Build the walls', x0: 0, x1: W, z0: 0, z1: D, y0: 1, y1: 1 + wallH, mirror: M, mask, colors: [P.primary, P.secondary], cx, cz: D / 2 });
  if (wallTop - 1 < 6) return false;
  // Gable roof: slopes facing front and back, stepping in one stud per layer.
  const slopeCols = new Map();
  for (const t of b.types) if (t.shape === 'slope' && !t.color.trans) slopeCols.set(t.color.id, (slopeCols.get(t.color.id) || 0) + t.count);
  const byId = new Map(b.types.map(t => [t.color.id, t.color]));
  const roofCol = [...slopeCols.entries()].sort((a, c) => c[1] - a[1]).map(([id]) => byId.get(id));
  b.fill({ label: 'Lay the ceiling', x0: 0, x1: W, z0: 0, z1: D, y0: wallTop, y1: wallTop + 1, maxLayers: 1, overhang: true, mirror: M, colors: [P.secondary, P.joint], cx });
  let y = wallTop + 1;
  for (let i = 0; D + 2 - 2 * i >= 2 && i < 8; i++) {
    const f = -1 + i, bz = D + 1 - i;
    const roofC = { mirror: M, overhang: true, caps: true, maxLayers: 1, keepColors: true, colors: [...roofCol.slice(0, 2), P.secondary], cx };
    const a = b.fill({ ...roofC, label: 'Build the roof', x0: -1, x1: W + 1, z0: f, z1: Math.min(f + 2, bz), y0: y, y1: y + 3, face: 0 });
    let c = y;
    if (bz - 2 >= f + 2) c = b.fill({ ...roofC, label: 'Build the roof', x0: -1, x1: W + 1, z0: bz - 2, z1: bz, y0: y, y1: y + 3, face: 2 });
    if (bz - 2 > f + 2) b.fill({ label: 'Build the roof', x0: -1, x1: W + 1, z0: f + 2, z1: bz - 2, y0: y, y1: y + 3, maxLayers: 1, overhang: true, mirror: M, colors: [P.secondary, ...roofCol.slice(0, 1)], cx });
    if (a === y && c === y) break;
    y = Math.max(a, c);
  }
  b.decorate(['antenna', 'dish', 'gem'], { x0: 0, x1: W, z0: 0, z1: D }, 1, 'Add the chimney');
  return true;
}

function blaster(b, S) {
  const P = b.pal;
  const L = Z([4, 6, 8, 10, 12, 14, 16], S), W = Z([2, 2, 2, 4, 4, 6, 6], S), M = W, cx = W / 2, gripH = Z([3, 6, 9, 9, 12, 14, 16], S);
  const gz = L - 3;
  const [gx, gw] = centred(W, 2);
  const grip = b.fill({ label: 'Build the handle', x0: gx, x1: gx + gw, z0: gz, z1: gz + 1, y0: 0, y1: gripH, ground: true, mirror: M, colors: [P.joint, P.secondary], cx });
  if (grip < 3) return false;
  const body = b.fill({ label: 'Build the body', x0: 0, x1: W, z0: 0, z1: L, y0: grip, y1: grip + Z([3, 3, 6, 6, 9, 9, 12], S), overhang: true, mirror: M, colors: [P.primary, P.secondary], cx, cz: L / 2 });
  if (body - grip < 2) return false;
  b.fill({ label: 'Add the barrel', x0: 0, x1: W, z0: -Z([1, 2, 3, 4, 5, 6, 7], S), z1: 2, y0: body, y1: body + 1, maxLayers: 1, overhang: true, anyTop: true, beams: true, mirror: M, colors: [P.joint, P.secondary], cx });
  const g = glass(b);
  b.fill({ label: 'Add the scope', x0: 0, x1: W, z0: 2, z1: 4, y0: body, y1: body + 3, maxLayers: 1, mirror: M, glass: true, keepColors: true, caps: true, face: 0, colors: g.length ? g : [P.secondary], cx });
  b.fill({ label: 'Add the stock', x0: 0, x1: W, z0: L - 1, z1: L + 2, y0: grip, y1: grip + 3, maxLayers: 1, overhang: true, anyTop: true, mirror: M, colors: [P.secondary, P.joint], cx });
  b.decorate(['antenna', 'fin', 'gem'], { x0: 0, x1: W, z0: 3, z1: L }, 1, 'Add the details');
  return true;
}

function longneck(b, S) {
  const P = b.pal;
  const bw = Z([1, 2, 2, 4, 4, 5, 6], S), bl = Z([2, 4, 6, 6, 8, 10, 12], S), legH = Z([2, 3, 6, 9, 12, 14, 16], S), M = bw, cx = bw / 2;
  const limb = [P.secondary, P.joint, P.primary];
  const fl = b.fill({ label: 'Build the front legs', x0: 0, x1: 1, z0: 0, z1: 1, y0: 0, y1: legH, ground: true, mirror: M, colors: limb, cx });
  const bl2 = b.fill({ label: 'Build the back legs', x0: 0, x1: 1, z0: bl - 1, z1: bl, y0: 0, y1: legH, ground: true, mirror: M, colors: limb, cx });
  if (fl < 2 || bl2 < 2) return false;
  const top0 = Math.min(fl, bl2);
  const bodyTop = b.fill({ label: 'Build the body', x0: 0, x1: bw, z0: 0, z1: bl, y0: top0, y1: top0 + Z([2, 3, 6, 6, 9, 11, 13], S), overhang: true, mirror: M, colors: [P.primary, P.secondary], cx, cz: bl / 2 });
  if (bodyTop - top0 < 2) return false;
  const [nx, nw] = centred(bw, 2);
  const neckTop = b.fill({ label: 'Build the neck', x0: nx, x1: nx + nw, z0: 0, z1: 1, y0: bodyTop, y1: bodyTop + Z([3, 6, 9, 12, 15, 18, 21], S), mirror: M, colors: [P.primary, P.secondary], cx });
  const headTop = b.fill({ label: 'Build the head', x0: nx, x1: nx + nw, z0: -2, z1: 1, y0: neckTop, y1: neckTop + 3, maxLayers: 1, overhang: true, caps: true, face: 0, mirror: M, colors: [P.primary, P.secondary], cx });
  b.eyes(nx, nx + nw, -1, headTop, M);
  b.decorate(['spike', 'antenna', 'fin'], { x0: nx, x1: nx + nw, z0: -2, z1: 1 }, 2, 'Add the ears', { mirror: M });
  const [tx0, tw] = centred(bw, 2);
  b.fill({ label: 'Add the tail', x0: tx0, x1: tx0 + tw, z0: bl - 1, z1: bl + 2, y0: bodyTop, y1: bodyTop + 1, maxLayers: 1, mirror: M, overhang: true, beams: true, anyTop: true, colors: [P.secondary, P.primary], cz: bl });
  return true;
}

function dino(b, S) {
  const P = b.pal;
  const lw = Z([1, 1, 2, 2, 2, 2, 2], S), ld = Z([1, 2, 2, 3, 3, 3, 3], S), gap = Z([1, 1, 1, 2, 2, 2, 2], S), legH = Z([3, 6, 9, 12, 15, 18, 21], S);
  const W = 2 * lw + gap, M = W, cx = W / 2;
  const front = -Z([1, 2, 3, 3, 4, 5, 6], S), back = ld + Z([1, 2, 3, 4, 5, 6, 7], S);
  const limb = [P.secondary, P.joint, P.primary];
  const feet = b.fill({ label: 'Build the feet', x0: 0, x1: lw, z0: -1, z1: ld, y0: 0, y1: 3, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx });
  if (!feet) return false;
  const legTop = b.fill({ label: 'Build the legs', x0: 0, x1: lw, z0: 0, z1: ld, y0: feet, y1: feet + legH, mirror: M, colors: limb, cx });
  if (legTop - feet < 3) return false;
  const bodyTop = b.fill({ label: 'Build the body', x0: 0, x1: W, z0: front, z1: back, y0: legTop, y1: legTop + Z([3, 6, 6, 9, 9, 11, 13], S), overhang: true, mirror: M, colors: [P.primary, P.secondary], cx, cz: (front + back) / 2 });
  if (bodyTop - legTop < 3) return false;
  const [tx, tw] = centred(W, 2);
  b.fill({ label: 'Add the tail', x0: tx, x1: tx + tw, z0: back - 2, z1: back + Z([2, 3, 4, 5, 6, 7, 8], S), y0: bodyTop - 3, y1: bodyTop, maxLayers: 1, overhang: true, mirror: M, colors: [P.primary, P.secondary], cz: back });
  const [hx, hw] = centred(W, W >= 4 ? 4 : 2);
  const headTop = b.fill({ label: 'Build the head', x0: hx, x1: hx + hw, z0: front - 2, z1: front + 2, y0: bodyTop, y1: bodyTop + Z([2, 3, 6, 6, 6, 7, 8], S), overhang: true, caps: true, face: 0, mirror: M, colors: [P.primary, P.secondary], cx, cz: front });
  b.eyes(hx, hx + hw, front - 1, headTop, M);
  b.fill({ label: 'Add the little arms', x0: 0, x1: 1, z0: front, z1: front + 1, y0: legTop - 3, y1: legTop, dir: 'down', mirror: M, colors: limb, cx });
  b.decorate(['spike', 'fin'], { x0: 0, x1: W, z0: front + 2, z1: back }, 4, 'Add spikes on the back', { mirror: M });
  return true;
}

function castle(b, S) {
  const P = b.pal;
  const W = Z([4, 4, 4, 6, 6, 6, 6], S), wallH = Z([9, 12, 18, 24, 30, 35, 40], S), M = W, cx = W / 2;
  const greys = [...new Map(b.types.filter(t => /gr[ae]y|white|tan|stone/i.test(t.color.name) && !t.color.trans).map(t => [t.color.id, t.color])).values()];
  const cols = [...greys, P.primary, P.secondary];
  const floor = b.fill({ label: 'Lay the foundation', x0: 0, x1: W, z0: 0, z1: W, y0: 0, y1: 1, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, ...cols], cx, cz: W / 2 });
  if (floor < 1) return false;
  const mid = W / 2;
  const mask = (x, y, z) => {
    if (!(x === 0 || x === W - 1 || z === 0 || z === W - 1)) return false;
    if (z === 0 && x >= mid - 1 && x < mid + 1 && y < 7) return false;                   // gate
    const slit = y >= 7 && y < 10 || y >= 16 && y < 19;
    if (slit && ((x === 0 || x === W - 1) && z >= mid - 1 && z < mid + 1 || z === W - 1 && x >= mid - 1 && x < mid + 1)) return false; // arrow slits
    return true;
  };
  const top = b.fill({ label: 'Build the tower walls', x0: 0, x1: W, z0: 0, z1: W, y0: 1, y1: 1 + wallH, mirror: M, mask, colors: cols, cx, cz: W / 2 });
  if (top - 1 < 6) return false;
  b.fill({ label: 'Add the battlements', x0: 0, x1: W, z0: 0, z1: W, y0: top, y1: top + 3, maxLayers: 1, mirror: M,
    mask: (x, y, z) => (x === 0 || x === W - 1 || z === 0 || z === W - 1) && (x + z) % 2 === 0, colors: cols, cx });
  b.decorate(['antenna', 'fin', 'gem'], { x0: 0, x1: W, z0: 0, z1: W }, 1, 'Raise the flag', { minY: top });
  return true;
}

function boat(b, S) {
  const P = b.pal;
  const L = Z([4, 6, 8, 10, 12, 14, 16], S), W = Z([2, 2, 4, 4, 6, 7, 8], S), M = W, cx = W / 2;
  const bow = (x, y, z) => { const m = Math.max(0, 2 - z); return x >= m && x < W - m; };
  const [kx, kw] = centred(W, Math.max(2, W - 2));
  const keel = b.fill({ label: 'Build the keel', x0: kx, x1: kx + kw, z0: 1, z1: L - 1, y0: 0, y1: 3, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: L / 2 });
  if (!keel) return false;
  const hull = b.fill({ label: 'Build the hull', x0: 0, x1: W, z0: 0, z1: L, y0: keel, y1: keel + Z([3, 3, 6, 6, 9, 11, 13], S), overhang: true, mirror: M, mask: bow, colors: [P.primary, P.secondary], cx, cz: L / 2 });
  if (hull - keel < 3) return false;
  const deck = b.fill({ label: 'Lay the deck', x0: 0, x1: W, z0: 0, z1: L, y0: hull, y1: hull + 1, maxLayers: 1, overhang: true, mirror: M, mask: bow, colors: [P.secondary, P.joint], cx });
  const g = glass(b);
  const cz0 = L - Z([2, 3, 3, 4, 5, 6, 7], S);
  b.fill({ label: 'Add the cabin windows', x0: 0, x1: W, z0: cz0, z1: cz0 + 1, y0: deck, y1: deck + 3, maxLayers: 1, mirror: M, glass: true, keepColors: true, colors: g.length ? g : [P.secondary], cx });
  const cab = b.fill({ label: 'Build the cabin', x0: 0, x1: W, z0: cz0 + 1, z1: L, y0: deck, y1: deck + Z([2, 3, 6, 6, 6, 7, 8], S), mirror: M, colors: [P.secondary, P.primary], cx });
  b.fill({ label: 'Put on the cabin roof', x0: 0, x1: W, z0: cz0, z1: L, y0: cab, y1: cab + 1, maxLayers: 1, overhang: true, anyTop: true, mirror: M, colors: [P.primary, P.secondary], cx });
  const [mx, mw] = centred(W, W >= 4 ? 2 : 2);
  b.fill({ label: 'Raise the mast', x0: mx, x1: mx + mw, z0: 2, z1: 3, y0: deck, y1: deck + Z([6, 9, 12, 15, 18, 21, 24], S), mirror: M, colors: [P.joint, P.secondary], cx });
  b.decorate(['antenna', 'fin', 'gem'], { x0: mx, x1: mx + mw, z0: 2, z1: 3 }, 1, 'Add the flag');
  return true;
}

function plane(b, S) {
  const P = b.pal;
  const L = Z([6, 8, 10, 12, 14, 16, 18], S), fw = Z([1, 2, 2, 2, 4, 5, 6], S), span = Z([2, 3, 4, 5, 6, 7, 8], S), M = fw, cx = fw / 2;
  const wz = Math.floor(L / 3), wd = Z([1, 2, 2, 3, 3, 3, 3], S);
  const inWing = (x, z) => z >= wz && z < wz + wd;
  const fus = b.fill({ label: 'Lay the fuselage and wings', x0: -span, x1: fw + span, z0: 0, z1: L, y0: 3, y1: 4, maxLayers: 1, floor: true, mirror: M,
    mask: (x, y, z) => (x >= 0 && x < fw) || inWing(x, z), colors: [P.secondary, P.primary], cx, cz: L / 2 });
  if (fus <= 3) return false;
  const wings = b.fill({ label: 'Strengthen the wings', x0: -span, x1: fw + span, z0: wz, z1: wz + wd, y0: 4, y1: 5, maxLayers: 1, overhang: true, mirror: M, colors: [P.secondary, P.primary], cx });
  const body = b.fill({ label: 'Build the body', x0: 0, x1: fw, z0: 0, z1: L, y0: 4, y1: Z([5, 7, 7, 10, 10, 11, 12], S), mirror: M, colors: [P.primary, P.secondary], cx, cz: L / 2 });
  if (body <= 4 || wings <= 4) return false;
  b.fill({ label: 'Add the landing gear', x0: 0, x1: 1, z0: 1, z1: 2, y0: 0, y1: 3, dir: 'down', mirror: M, colors: [P.joint], cx });
  b.fill({ label: 'Add the landing gear', x0: 0, x1: 1, z0: L - 3, z1: L - 2, y0: 0, y1: 3, dir: 'down', mirror: M, colors: [P.joint], cx });
  const g = glass(b);
  b.fill({ label: 'Add the cockpit', x0: 0, x1: fw, z0: 1, z1: 3, y0: body, y1: body + 3, maxLayers: 1, mirror: M, glass: true, keepColors: true, caps: true, face: 0, colors: g.length ? g : [P.secondary], cx });
  const stab = b.fill({ label: 'Add the tail wings', x0: -2, x1: fw + 2, z0: L - 2, z1: L, y0: body, y1: body + 1, maxLayers: 1, overhang: true, mirror: M, colors: [P.secondary, P.primary], cx });
  const [fx, fwid] = centred(fw, 2);
  b.fill({ label: 'Add the tail fin', x0: fx, x1: fx + fwid, z0: L - 2, z1: L, y0: stab, y1: stab + Z([3, 6, 6, 9, 9, 11, 13], S), mirror: M, caps: true, face: 0, colors: [P.secondary, P.primary], cx });
  b.decorate(['rotor', 'antenna'], { x0: 0, x1: fw, z0: 0, z1: 1 }, 1, 'Add the propeller');
  b.decorate(['panel', 'hinge'], { x0: -2, x1: fw + 2, z0: 2, z1: L - 2 }, 4, 'Add the wing flaps', { mirror: M });
  return true;
}

// ---- Posed mech: a real skeleton (leg IK, twisted torso, angled arms) with armour on every bone ----
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
const rotX = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
// Quaternion whose local Y points along `y` and whose local +Z leans toward `back`.
function frameQuat(y, back) {
  const Y = V.norm(y);
  let Z = V.sub(back, V.mul(Y, V.dot(back, Y)));
  if (V.len(Z) < 1e-3) Z = V.sub([0, 0, 1], V.mul(Y, Y[2]));
  if (V.len(Z) < 1e-3) Z = V.sub([1, 0, 0], V.mul(Y, Y[0]));
  Z = V.norm(Z);
  const X = V.cross(Y, Z);
  const m00 = X[0], m01 = Y[0], m02 = Z[0], m10 = X[1], m11 = Y[1], m12 = Z[1], m20 = X[2], m21 = Y[2], m22 = Z[2];
  const tr = m00 + m11 + m22;
  let x, y2, z, w;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y2 = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y2 = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y2 = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y2 = (m12 + m21) / s; z = 0.25 * s; }
  return [x, y2, z, w];
}
function ik(H, A, l1, l2, pole) {
  const d = V.sub(A, H);
  const dl = Math.min(Math.max(V.len(d), Math.abs(l1 - l2) + 0.05), l1 + l2 - 0.05);
  const dir = V.norm(d);
  const a = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = V.norm(V.sub(pole, V.mul(dir, V.dot(pole, dir))));
  return V.add(V.add(H, V.mul(dir, a)), V.mul(perp, h));
}

let ZSEED = 0;
// Each build nudges the size of its parts up or down one step, so two builds at the same size differ in proportion.
function Z(a, S) {
  if (S < 1 || !ZSEED) return a[S];
  let h = ZSEED;
  for (const v of a) h = Math.imul(h ^ (v * 7919 + 13), 0x45d9f3b) >>> 0;
  h ^= h >>> 15;
  const r = (h % 10) / 10;
  const j = r < 0.25 ? -1 : r > 0.75 ? 1 : 0;
  return a[Math.max(0, Math.min(a.length - 1, S + j))];
}

function posedMech(b, S) {
  const P = b.pal;
  const frame = P.joint, shell = P.secondary, body = P.primary, acc = P.accent || P.primary;
  const pick = (shape, L, W, h, ...cols) => {
    const c = b.types.filter(t => t.count > 0 && t.h === h && !t.tile && t.shape === shape && ((t.L === L && t.W === W) || (t.L === W && t.W === L)));
    for (const col of cols) { const f = c.find(t => t.color.id === col.id && t.count >= 2); if (f) return f; }
    return c.find(t => t.count >= 2) || null;
  };
  const ball = { num: 'ball', ld: 'ball', name: 'Technic Ball Joint', img: '', color: frame, key: 'ball|' + frame.id, shape: 'ball', studs: false, h: 2, L: 1, W: 1, count: 9999 };
  const T = {};
  const want = (id, ...a) => { T[id] = pick(...a); return T[id]; };
  want('foot', 'box', 3, 2, 1, frame, shell); want('toe', 'slope', 2, 1, 3, acc, shell); want('rod', 'round', 1, 1, 3, frame, shell);
  want('limb', 'round', 2, 2, 3, shell, body, frame); want('limb2', 'round', 2, 2, 3, body, shell);
  want('block', 'box', 2, 2, 3, body, shell); want('side', 'box', 1, 2, 3, body, shell); want('plate', 'box', 3, 2, 1, shell, frame);
  want('pelvis', 'box', 3, 1, 3, shell, frame); want('slope', 'slope', 2, 2, 3, shell, acc); want('head', 'box', 2, 1, 3, frame, shell);
  want('cap', 'box', 2, 2, 1, shell, acc);
  if (!T.foot || !T.rod || !T.limb || !T.block || !T.plate || !T.pelvis || !T.head || !T.cap) return false;
  T.slope = T.slope || T.toe; T.toe = T.toe || T.slope; T.side = T.side || T.block; T.limb2 = T.limb2 || T.limb;
  const blade = b.types.find(t => t.count >= 1 && t.shape === 'round' && t.L === 1 && t.W === 1 && t.h === 3 && t.color.trans) || T.rod;
  const slopes = b.types.filter(t => t.count >= 4 && t.shape === 'slope' && !t.tile && t.h <= 3).sort(() => b.rand() - 0.5);
  const decoOf = kinds => b.decos.filter(t => t.count > 0 && kinds.includes(t.deco)).sort(() => b.rand() - 0.5);
  const R = (a, c) => a + (c - a) * b.rand();
  const sgnRand = () => (b.rand() < 0.5 ? -1 : 1);

  const mk = (t, pos, q, extra = {}) => {
    const shape = t.shape || 'deco';
    const L = t.L || 1, Wd = t.W || 1, h = t.h || 3;
    const r = Math.max(L, Wd, h * 0.4) * 0.8;
    return b.putWorld(t, shape, { x: pos[0], y: pos[1], z: pos[2] }, { x: r, y: r, z: r }, { quat: q, w: L, d: Wd, h, deco: t.deco || null, studs: !!t.studs, L, W: Wd, ...extra });
  };
  const run = (label, fn) => { b.step(label); const ids = []; fn(ids); if (ids.length) b.addToStep(ids); };
  const PH3 = 1.2;
  // Stack pieces of height 1.2 along a bone from a to b (thick limbs).
  const bone = (ids, ta, tb, a, c, back, cols) => {
    const len = V.len(V.sub(c, a)), n = Math.max(1, Math.round(len / PH3)), dir = V.norm(V.sub(c, a)), q = frameQuat(dir, back);
    for (let i = 0; i < n; i++) ids.push(mk(i % 2 ? tb : ta, V.add(a, V.mul(dir, (i + 0.5) * len / n)), q));
    return { dir, q };
  };
  const side = sgnRand();
  const stride = R(1.0, 2.0), wide = R(0.4, 0.9), crouch = R(0.0, 0.5);
  const pitch = R(0.05, 0.3), twist = R(0.2, 0.5) * sgnRand(), headTurn = R(-0.35, 0.35) + twist * 0.4;
  const l1 = 3.1, l2 = 3.1;
  const hipY = 0.85 + 5.3 - crouch * 0.8;
  const P0 = [0, hipY, 0];
  const legs = {};
  for (const s of [-1, 1]) {
    const fwd = s === side;
    const foot = [s * (1.5 + wide), 0.2, fwd ? -stride : stride * 0.55];
    const ankle = [foot[0], 0.85, foot[2] + 0.35];
    const hip = [s * 1.35, hipY, 0];
    const knee = ik(hip, ankle, l1, l2, [s * 0.25, 0.0, -1]);
    legs[s] = { foot, ankle, hip, knee, yaw: s * R(0.05, 0.25) };
  }
  // Torso frame: leans forward a little and twists.
  const up = rotY(rotX([0, 1, 0], -pitch), twist), back = rotY(rotX([0, 0, 1], -pitch), twist), right = V.cross(up, back);
  const waist = V.add(P0, [0, 0.8, 0]);
  const at = (o, k, bk = 0, r = 0) => V.add(V.add(V.add(o, V.mul(up, k)), V.mul(back, bk)), V.mul(right, r));

  run('Build the feet', ids => {
    for (const s of [-1, 1]) {
      const L = legs[s], q = frameQuat([0, 1, 0], rotY([0, 0, 1], L.yaw));
      ids.push(mk(T.foot, [L.foot[0], 0.2, L.foot[2] - 0.05], q));
      const toeDir = rotY([0, 0, -1], L.yaw);
      ids.push(mk(T.toe, V.add([L.foot[0] - s * 0.6, 0.6, L.foot[2]], V.mul(toeDir, 1.15)), frameQuat([0, 1, 0], rotY([0, 0, 1], L.yaw + Math.PI))));
      ids.push(mk(T.toe, V.add([L.foot[0] + s * 0.6, 0.6, L.foot[2]], V.mul(toeDir, 1.15)), frameQuat([0, 1, 0], rotY([0, 0, 1], L.yaw + Math.PI))));
    }
  });
  run('Snap on the ankle joints', ids => { for (const s of [-1, 1]) ids.push(mk(ball, legs[s].ankle, [0, 0, 0, 1])); });
  run('Build the shins', ids => {
    for (const s of [-1, 1]) { const L = legs[s]; bone(ids, T.limb, T.limb2, L.ankle, L.knee, [0, 0, 1]); }
  });
  run('Snap on the knee joints', ids => { for (const s of [-1, 1]) ids.push(mk(ball, legs[s].knee, [0, 0, 0, 1])); });
  run('Build the thighs', ids => {
    for (const s of [-1, 1]) { const L = legs[s]; bone(ids, T.limb2, T.limb, L.knee, L.hip, [0, 0, 1]); }
  });
  run('Snap on the hip joints', ids => { for (const s of [-1, 1]) ids.push(mk(ball, legs[s].hip, [0, 0, 0, 1])); });
  run('Build the pelvis', ids => {
    ids.push(mk(T.plate, V.add(P0, [0, 0.55, 0]), frameQuat([0, 1, 0], rotY([0, 0, 1], twist * 0.3))));
    ids.push(mk(T.pelvis, V.add(P0, [0, 1.2, 0]), frameQuat([0, 1, 0], rotY([0, 0, 1], twist * 0.3))));
  });
  run('Add the knee armour', ids => {
    for (const s of [-1, 1]) {
      const L = legs[s], dir = V.norm(V.sub(L.hip, L.knee));
      ids.push(mk(T.slope, V.add(L.knee, [0, 0.1, -1.15]), frameQuat([0, 0, -1], [0, 1, 0])));
    }
  });
  run('Snap on the waist joint', ids => ids.push(mk(ball, waist, [0, 0, 0, 1])));
  let top = waist;
  run('Build the chest', ids => {
    const layers = S >= 4 ? 3 : 2;
    for (let i = 0; i < layers; i++) {
      const c = at(waist, 1.0 + i * 1.2);
      const q = frameQuat(up, back);
      ids.push(mk(T.block, c, q));
      ids.push(mk(T.side, at(c, 0, 0, 1.5), q)); ids.push(mk(T.side, at(c, 0, 0, -1.5), q));
    }
    top = at(waist, 0.4 + layers * 1.2);
    ids.push(mk(T.plate, at(top, 0.2), frameQuat(up, back)));
    ids.push(mk(T.slope, at(waist, 1.3, -1.25), frameQuat(V.mul(back, -1), up)));
  });
  const shoulders = {};
  for (const s of [-1, 1]) shoulders[s] = at(top, -0.1, 0, s * 2.7);
  run('Snap on the shoulder joints', ids => { for (const s of [-1, 1]) ids.push(mk(ball, shoulders[s], [0, 0, 0, 1])); });
  run('Add the big shoulder armour', ids => {
    for (const s of [-1, 1]) {
      const c = at(top, 0.5, 0, s * 2.7);
      ids.push(mk(T.block, c, frameQuat(up, back)));
      ids.push(mk(T.slope, at(c, 1.1, 0, s * 0.2), frameQuat(up, V.mul(right, s))));
      if (S >= 3) ids.push(mk(T.cap, at(c, 0.1, -1.2, 0), frameQuat(V.mul(back, -1), up)));
    }
  });
  // Arms: pose each arm in the torso frame (pitch forward / roll outward).
  const armDir = (s, roll, pit) => V.norm(V.add(V.add(V.mul(right, s * Math.sin(roll)), V.mul(up, -Math.cos(roll) * Math.cos(pit))), V.mul(back, -Math.cos(roll) * Math.sin(pit))));
  const arms = {};
  // Four stances: gun and shield, twin guns, sword raised, or a double guard.
  const armMode = Math.floor(b.rand() * 4);
  const typeOf = s => (armMode === 1 ? 'gun' : armMode === 2 ? (s === side ? 'blade' : 'shield') : armMode === 3 ? 'shield' : s === -side ? 'gun' : 'shield');
  for (const s of [-1, 1]) {
    const type = typeOf(s), gun = type === 'gun';
    const u = type === 'blade' ? armDir(s, R(0.5, 0.9), R(1.0, 1.4)) : gun ? armDir(s, R(0.25, 0.5), R(0.5, 0.9)) : armDir(s, R(0.3, 0.7), R(-0.2, 0.3));
    const el = V.add(shoulders[s], V.mul(u, 2.6));
    const f = type === 'blade' ? armDir(s, R(0.1, 0.4), R(1.9, 2.4)) : gun ? armDir(s, R(0.0, 0.2), R(1.3, 1.6)) : armDir(s, R(0.1, 0.3), R(0.6, 1.0));
    arms[s] = { elbow: el, wrist: V.add(el, V.mul(f, 2.5)), u, f, gun, type };
  }
  run('Build the upper arms', ids => { for (const s of [-1, 1]) bone(ids, T.limb2, T.limb, shoulders[s], arms[s].elbow, V.mul(back, 1)); });
  run('Snap on the elbow joints', ids => { for (const s of [-1, 1]) ids.push(mk(ball, arms[s].elbow, [0, 0, 0, 1])); });
  run('Build the forearms', ids => { for (const s of [-1, 1]) bone(ids, T.limb, T.limb2, arms[s].elbow, arms[s].wrist, V.mul(back, 1)); });
  run('Add the hands', ids => {
    for (const s of [-1, 1]) {
      const A = arms[s];
      ids.push(mk(ball, A.wrist, [0, 0, 0, 1]));
      ids.push(mk(T.block, V.add(A.wrist, V.mul(A.f, 1.1)), frameQuat(A.f, back)));
      const claws = decoOf(['spike', 'antenna']);
      if (claws.length) for (const o of [-0.55, 0, 0.55]) ids.push(mk(claws[0], V.add(V.add(A.wrist, V.mul(A.f, 2.0)), V.mul(right, o)), frameQuat(A.f, back)));
    }
  });
  run('Add the weapon and the shield', ids => {
    for (const s of [-1, 1]) {
      const A = arms[s];
      if (A.type === 'blade') {
        const c = V.add(A.wrist, V.mul(A.f, 1.1));
        for (let i = 0; i < 3 + (S >> 1); i++) ids.push(mk(i < 1 ? T.rod : blade, V.add(c, V.mul(A.f, 1.5 + i * 1.2)), frameQuat(A.f, back)));
      } else if (A.gun) {
        const c = V.add(A.wrist, V.mul(A.f, 1.1));
        for (let i = 0; i < Math.min(4, 2 + (S >> 1)); i++) ids.push(mk(i < 2 ? T.rod : blade, V.add(c, V.mul(A.f, 1.5 + i * 1.2)), frameQuat(A.f, back)));
      } else {
        const c = V.add(V.add(A.elbow, V.mul(A.f, 1.4)), V.mul(right, s * 1.25));
        ids.push(mk(T.plate, c, frameQuat(V.mul(right, s), A.f)));
        ids.push(mk(T.slope, V.add(c, V.mul(right, s * 0.9)), frameQuat(V.mul(right, s), A.f)));
      }
    }
  });
  run('Snap on the neck joint', ids => ids.push(mk(ball, at(top, 0.55), [0, 0, 0, 1])));
  const headC = at(top, 1.7);
  const hb = rotY(back, headTurn - twist), hq = frameQuat(up, hb);
  run('Build the head', ids => {
    ids.push(mk(T.head, headC, hq));
    ids.push(mk(T.cap, V.add(headC, V.mul(up, 0.95)), hq));
    ids.push(mk(T.slope, V.add(V.add(headC, V.mul(up, 0.25)), V.mul(hb, -0.9)), frameQuat(V.mul(hb, -1), up)));
  });
  run('Add the eyes and horns', ids => {
    const eye = b.decos.find(t => t.deco === 'eye' && t.count >= 2) || b.types.filter(t => t.count >= 2 && t.L === 1 && t.W === 1 && t.h <= 3 && t.color.trans)[0] || b.types.find(t => t.count >= 2 && t.L === 1 && t.W === 1 && t.h <= 1 && !t.tile);
    const hr = V.cross(up, hb);
    if (eye) for (const s of [-1, 1]) ids.push(mk(eye, V.add(V.add(headC, V.mul(up, 0.2)), V.add(V.mul(hb, -0.62), V.mul(hr, s * 0.4))), frameQuat(V.mul(hb, -1), up)));
    const fins = decoOf(['fin', 'antenna', 'spike']);
    if (fins.length) for (const s of [-1, 1]) ids.push(mk(fins[0], V.add(V.add(headC, V.mul(up, 1.4)), V.mul(hr, s * 0.8)), frameQuat(V.add(up, V.mul(hr, s * 0.7)), hb)));
  });
  run('Add the backpack cannons', ids => {
    const cannons = decoOf(['pipe', 'antenna']);
    for (const s of [-1, 1]) {
      const c = at(waist, 2.0, 1.35, s * 0.9), d = V.norm(V.add(V.add(up, V.mul(right, s * 0.35)), V.mul(back, 0.25)));
      ids.push(mk(T.rod, c, frameQuat(d, back)));
      ids.push(mk(cannons.length ? cannons[0] : T.rod, V.add(c, V.mul(d, 1.3)), frameQuat(d, back)));
    }
  });
  if (S >= 2) run('Clip on the armour plates', ids => {
    const n = Z([0, 0, 4, 6, 8, 10, 12], S);
    const bones = [];
    for (const s of [-1, 1]) {
      const L = legs[s];
      bones.push([L.ankle, L.knee, 1.15], [L.knee, L.hip, 1.15], [arms[s].elbow, arms[s].wrist, 1.15], [shoulders[s], arms[s].elbow, 1.15]);
    }
    for (let i = 0; i < n; i++) {
      const [a, c, off] = bones[i % bones.length];
      const dir = V.norm(V.sub(c, a)), mid = V.lerp(a, c, 0.3 + 0.4 * b.rand());
      const out = V.norm(V.cross(dir, [0, 0, 1])); const o = (i & 1 ? 1 : -1);
      const t = slopes.length ? slopes[i % slopes.length] : T.slope;
      ids.push(mk(t, V.add(mid, V.mul(out, o * off)), frameQuat(dir, V.mul(out, o))));
    }
  });
  if (S >= 3) run('Add the finishing details', ids => {
    const ds = decoOf(['hinge', 'conn', 'panel', 'pipe', 'gear', 'antenna', 'fin']);
    const spots = [at(top, 0.3, -1.25, 0.9), at(top, 0.3, -1.25, -0.9), at(waist, 0.8, -1.3, 0.8), at(waist, 0.8, -1.3, -0.8), at(top, 0.9, 1.3, 0.0), legs[1].hip, legs[-1].hip];
    for (let i = 0; i < Math.min(spots.length, S + 1); i++) if (ds.length) ids.push(mk(ds[i % ds.length], V.add(spots[i], [0, 0.0, 0]), frameQuat(up, back)));
  });
  return b.pieces.length >= 20;
}

const PLAN_FN = {
  posed: b => posedMech(b, b.S),
  mech: b => mech(b, b.S), biped: b => biped(b, b.S, false), mbiped: b => biped(b, b.S, true), tank: b => tank(b, b.S),
  beast: b => beast(b, b.S), longneck: b => longneck(b, b.S), spider: b => spider(b, b.S), blob: b => blob(b, b.S),
  car: b => car(b, b.S), ship: b => ship(b, b.S), house: b => house(b, b.S), blaster: b => blaster(b, b.S),
  dino: b => dino(b, b.S), castle: b => castle(b, b.S), boat: b => boat(b, b.S), plane: b => plane(b, b.S),
};

function makeName(rand, kind) {
  const n = NAMES[kind] || NAMES.robot;
  const pick = a => a[Math.floor(rand() * a.length)];
  return `${pick(n.pre)} ${pick(n.core)}${pick(n.suf)}`.trim();
}

// Look at the box and say what it can build well. score: 0 = can't, 1 = tight, 2 = good, 3 = great.
export function analyze(parts) {
  const inv = buildInventory(parts);
  let pieces = 0, vol = 0, slopes = 0, plates = 0, glassN = 0, longPlates = 0;
  for (const t of inv.types) {
    pieces += t.count; vol += t.L * t.W * t.h * t.count;
    if (t.shape === 'slope') slopes += t.count;
    if (t.h === 1 && t.studs) plates += t.count;
    if (t.h === 1 && t.studs && Math.max(t.L, t.W) >= 4) longPlates += t.count;
    if (t.color.trans) glassN += t.count;
  }
  const tyres = inv.decos.filter(d => d.deco === 'wheel' && /tyre|tire/i.test(d.name)).reduce((n, d) => n + d.count, 0);
  const rims = inv.decos.filter(d => d.deco === 'wheel' && !/tyre|tire/i.test(d.name)).reduce((n, d) => n + d.count, 0);
  const wheels = tyres || rims;
  const animalBits = inv.decos.filter(d => /animal|tail|ear|claw|horn|tooth|eye/i.test(d.name)).reduce((n, d) => n + d.count, 0);
  const lvl = (v, a, b2, c) => (v >= c ? 3 : v >= b2 ? 2 : v >= a ? 1 : 0);
  const general = lvl(pieces, 12, 30, 70);
  const out = {
    robot: { score: general, why: `${pieces} usable bricks and plates` },
    monster: { score: general, why: animalBits ? `${animalBits} claws, horns or teeth for decoration` : `${pieces} usable bricks and plates` },
    animal: { score: Math.max(0, Math.min(3, lvl(pieces, 15, 35, 80) + (animalBits ? 1 : 0))), why: animalBits ? `${animalBits} animal parts like eyes, tails or claws` : 'Built from bricks and plates' },
    car: { score: wheels >= 4 ? Math.min(3, lvl(pieces, 15, 30, 60) + (wheels >= 4 ? 0 : -1)) : 0, why: wheels >= 4 ? `${wheels} wheels found` : 'Needs 4 wheels' },
    spaceship: { score: Math.min(lvl(slopes, 2, 6, 16), lvl(plates, 6, 15, 30)), why: `${slopes} slopes and ${plates} plates for the hull and wings` },
    house: { score: lvl(vol, 120, 300, 700), why: slopes >= 8 ? `${slopes} slopes for the roof` : 'Lots of bricks for walls' },
    dinosaur: { score: Math.min(3, lvl(pieces, 20, 45, 90) + (animalBits ? 1 : 0)), why: animalBits ? `${animalBits} claws, teeth or spikes` : `${pieces} usable bricks and plates` },
    castle: { score: lvl(vol, 150, 350, 800), why: 'Lots of bricks for tall walls' },
    boat: { score: Math.min(lvl(plates, 6, 15, 30), lvl(pieces, 15, 35, 70)), why: `${plates} plates for the hull and deck` },
    plane: { score: Math.min(lvl(longPlates, 2, 6, 12), lvl(pieces, 15, 30, 60)), why: longPlates >= 2 ? `${longPlates} long plates for wings` : 'Needs long plates for wings' },
    mech: (() => { try { const b = new Builder(inv, makeRng(3)); b.S = 2; return { score: posedMech(b, 2) ? Math.min(3, Math.max(1, general)) : 0, why: 'Ball-joint frame with armour and a shield' }; } catch { return { score: 0, why: 'Needs more brick sizes' }; } })(),
    blaster: { score: lvl(pieces, 10, 20, 40), why: glassN ? 'Has clear pieces for a scope' : `${pieces} usable bricks and plates` },
  };
  return Object.entries(out).map(([kind, v]) => ({ kind, label: KINDS[kind].label, ...v })).sort((a, c) => c.score - a.score);
}

// Creative detail pass: cover exposed top studs with parts the model hasn't used yet, in mirrored pairs and stacks,
// so bigger sizes use more kinds of parts instead of only more of the same ones.
function greeble(b, S) {
  const budget = Z([0, 0, 6, 12, 20, 30, 40], S);
  if (!budget || !b.pieces.length) return;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of b.pieces) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d); }
  const M = x0 + x1;
  const colors = new Set([...b.topColors]);
  const surf = (x, y, z, w, d) => { // all cells share one top height, with studs under them and free space above
    const h0 = b.topAt(x, z);
    for (let i = x; i < x + w; i++) for (let k = z; k < z + d; k++) {
      if (b.topAt(i, k) !== h0) return null;
      const below = b.at(i, h0 - 1, k);
      if (!below || !below.studs || below.deco || below.shape === 'tile') return null;
    }
    return h0;
  };
  const fresh = () => b.types.filter(t => t.count >= 2 && colors.has(t.color.id) && !t.color.trans && t.L * t.W <= 8 && (t.h === 1 || t.shape === 'slope' || t.h === 3 && t.L * t.W <= 2))
    .map(t => [(b.usedKey.get(t.key) ? 0 : 50) + (t.shape === 'slope' ? 20 : 0) + (t.tile ? 10 : 0) + b.rand() * 30, t]).sort((a, c) => c[0] - a[0]).map(a => a[1]);
  b.step('Add creative surface details');
  let placed = 0, tries = 0;
  const ids = [];
  while (placed < budget && tries++ < 400) {
    const t = fresh()[Math.floor(b.rand() * 6)];
    if (!t) break;
    const flip = b.rand() < 0.5, w = flip ? t.W : t.L, d = flip ? t.L : t.W;
    const x = x0 + Math.floor(b.rand() * Math.max(1, x1 - x0 - w + 1)), z = z0 + Math.floor(b.rand() * Math.max(1, z1 - z0 - d + 1));
    const mxp = M - x - w;
    if (mxp < x && b.rand() < 0.9) continue; // do the left half and mirror it
    const pair = mxp !== x && !(mxp < x + w && mxp + w > x);
    const y1 = surf(x, 0, z, w, d), y2 = pair ? surf(mxp, 0, z, w, d) : null;
    if (y1 == null || (pair && y2 == null) || !b.free(x, y1, z, w, d, t.h) || (pair && !b.free(mxp, y2, z, w, d, t.h))) continue;
    if (t.count < (pair ? 2 : 1)) continue;
    const face = t.shape === 'slope' ? (d === t.L ? (z + d / 2 <= (z0 + z1) / 2 ? 0 : 2) : (x + w / 2 >= M / 2 ? 1 : 3)) : 0;
    const faceM = t.shape === 'slope' ? (face === 1 ? 3 : face === 3 ? 1 : face) : 0;
    ids.push(b.put(t, x, y1, z, w, d, { facing: face }));
    if (pair) ids.push(b.put(t, mxp, y2, z, w, d, { facing: faceM }));
    placed += pair ? 2 : 1;
  }
  if (ids.length) b.addToStep(ids); else b.steps.pop();
}

// Final detail pass: panels, hinges, pipes, joints, gears and track pads on top of the finished model.
function finish(b, S) {
  if (!b.pieces.length) return;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of b.pieces) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d); }
  greeble(b, S);
  const area = { x0, x1, z0, z1 };
  const n = Z([1, 2, 4, 6, 8, 10, 12], S);
  b.decorate(['hinge', 'panel'], area, n, 'Add the hinged flaps and panels', { mirror: x0 + x1 });
  b.decorate(['pipe', 'conn', 'gear', 'pad'], area, n, 'Add the pipes and joints', { mirror: x0 + x1 });
  b.decorate(['hinge', 'panel', 'pipe', 'conn', 'gear', 'pad'], area, 1, 'Add one last detail');
}

export function generate(parts, { seed = 1, mode = 'surprise', size = 'auto' } = {}) {
  const inv = buildInventory(parts);
  // Different seeds hand the main colours different jobs, so one pile gives different-looking builds.
  if (!parts.some(p => p.role)) {
    const pr = makeRng(seed ^ 0x2545f491), pl = inv.palette, ks = ['primary', 'secondary', 'accent'].filter(k => pl[k]);
    const cols = ks.map(k => pl[k]);
    for (let i = cols.length - 1; i > 0; i--) { const j = Math.floor(pr() * (i + 1)); [cols[i], cols[j]] = [cols[j], cols[i]]; }
    ks.forEach((k, i) => { pl[k] = cols[i]; });
  }
  const studCount = inv.types.reduce((s, t) => s + t.count, 0);
  const autoS = studCount < 20 ? 0 : studCount < 50 ? 1 : studCount < 180 ? 2 : studCount < 450 ? 3 : studCount < 900 ? 4 : studCount < 1800 ? 5 : 6;
  const maxS = size === 'auto' ? autoS : Math.max(0, Math.min(6, +size));
  const rand0 = makeRng(Math.imul(seed ^ 0x5bd1e995, 0x27d4eb2d) ^ 0x9e3779b9);
  // "Surprise me" picks among the things this box builds well.
  let kind = mode;
  if (!KINDS[kind]) {
    const opts = analyze(parts).filter(o => o.score >= 2);
    // Small kinds make poor surprises when the pile is rich.
    const rich = opts.filter(o => !(studCount >= 200 && (o.kind === 'blaster' || o.kind === 'boat')));
    const pool = rich.length ? rich : opts.length ? opts : [{ kind: 'robot' }];
    kind = pool[Math.floor(rand0() * pool.length)].kind;
  }
  // A rich pile asked for a robot builds the jointed, S-Core-style mech instead of a plain walker.
  if (kind === 'robot' && studCount >= 150 && maxS >= 2 && analyze(parts).some(o => o.kind === 'mech' && o.score >= 2)) kind = 'mech';
  const attempt = k => {
    const plans = KINDS[k].plans;
    let champ = null;
    // Retry with fresh seeds when a build comes out too small for its size: a rich pile should never give a stub.
    for (let tryN = 0; tryN < 6; tryN++) {
      const order = [plans[Math.floor(rand0() * plans.length)], ...[...plans].sort(() => rand0() - 0.5)];
      let best = null;
      for (const plan of [...new Set(order)]) {
        for (let S = maxS; S >= 0; S--) {
          ZSEED = plan === "dino" ? 0 : (seed * 2654435761 + tryN * 40503) >>> 0 || 1;
          const b = new Builder(inv, makeRng(seed * 31 + S * 7 + plan.length + tryN * 977));
          b.S = S;
          const ok = PLAN_FN[plan](b);
          if (ok && plan !== 'posed') finish(b, S);
          if (ok && b.pieces.length >= (S === 0 ? 5 : 8)) { best = { b, plan, S }; break; }
          if (!best || b.pieces.length > best.b.pieces.length) best = { b, plan, S, weak: true };
        }
        if (best && !best.weak) break;
      }
      if (!champ || best.b.pieces.length > champ.b.pieces.length) champ = best;
      const want = [8, 18, 34, 56, 85, 115, 145][champ.S];
      if (!champ.weak && champ.b.pieces.length >= want) break;
    }
    return champ;
  };
  let best = attempt(kind);
  // "Surprise me" that landed on a weak build tries the other good matches.
  if (best.weak && !KINDS[mode]) {
    for (const o of analyze(parts).filter(o => o.score >= 1 && o.kind !== kind)) {
      const t = attempt(o.kind);
      if (!t.weak) { best = t; kind = o.kind; break; }
      if (t.b.pieces.length > best.b.pieces.length) { best = t; kind = o.kind; }
    }
  }
  const { b, plan } = best;
  const leftover = parts.reduce((s, p) => s + p.qty, 0) - b.pieces.length;
  return {
    name: makeName(makeRng(seed + 99), kind),
    kind, kindLabel: KINDS[kind].label, plan, planLabel: PLAN_LABEL[plan], size: best.S, seed, ok: !best.weak,
    pieces: b.pieces, steps: b.steps.filter(s => s.pieces.length), palette: inv.palette, leftover,
  };
}
