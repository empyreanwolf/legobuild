// Random robot / monster generator.
// Grid: x (left→right) and z (front→back) in studs, y in plates (1 brick = 3 plates).
// Every piece must touch the piece below it (sitting on studs) or above it
// (hanging under it), so the model can actually be stacked together in step order.

import { analyze as checkBuild } from './validate.js';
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
  mech: { label: 'Jointed mech', plans: ['posed'], fallback: ['biped', 'tank'] },
  monster: { label: 'Monster', plans: ['pmonster'], fallback: ['spider', 'blob', 'mbiped'] },
  animal: { label: 'Animal', plans: ['panimal'], fallback: ['beast', 'longneck'] },
  car: { label: 'Car', plans: ['bcar'], fallback: ['car'] },
  spaceship: { label: 'Spaceship', plans: ['bship'], fallback: ['ship'] },
  house: { label: 'House', plans: ['bhouse'], fallback: ['house'] },
  blaster: { label: 'Blaster', plans: ['bblaster'], fallback: ['blaster'] },
  insect: { label: 'Insect', plans: ['binsect'], fallback: ['spider'] },
  dinosaur: { label: 'Dinosaur', plans: ['pdino'], fallback: ['dino'] },
  castle: { label: 'Castle', plans: ['bcastle'], fallback: ['castle'] },
  boat: { label: 'Boat', plans: ['bboat'], fallback: ['boat'] },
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
  insect: { pre: ['Buzz', 'Tiny', 'Sir', 'Dotty', 'Zippy', 'Fuzzy', 'Captain'], core: ['Skitter', 'Wing', 'Antenna', 'Crawler', 'Flutter', 'Chomp', 'Buzzer'], suf: ['', ' Jr', ' the Great'] },
  blaster: { pre: ['Mega', 'Laser', 'Photon', 'Proton', 'Turbo', 'Sonic'], core: ['Blaster', 'Zapper', 'Ray', 'Stunner', 'Pulse'], suf: [' 9000', ' X', ' Mk III', ''] },
};

const PLAN_LABEL = { bboat: 'Boat', bcastle: 'Castle', binsect: 'Insect', bblaster: 'Blaster', bcar: 'Car', bship: 'Starfighter', bhouse: 'House', pmonster: 'Monster', pdino: 'Dinosaur', panimal: 'Animal', posed: 'Posed mech', mech: 'Jointed mech', biped: 'Walker', mbiped: 'Walking monster', tank: 'Tank-bot', beast: 'Four-legged animal', longneck: 'Long-necked animal', spider: 'Crawler', blob: 'Blob monster', car: 'Car', ship: 'Spaceship', house: 'House', blaster: 'Blaster', dino: 'Dinosaur', castle: 'Castle tower', boat: 'Boat', plane: 'Plane' };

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
    // Colours that belong to the model's look: its palette first, then neutrals. Anything else is a last resort, so builds are not patchwork.
    const pal = new Set(Object.values(inv.palette || {}).filter(Boolean).map(c => c.id));
    this.famRank = t => (pal.has(t.color.id) || this.topColors.has(t.color.id) ? 0 : /Gray|Grey|Black|White|Tan|Brown|Dark Tan/.test(t.color.name) ? 1 : t.color.trans ? 1 : 2);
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
      else if (this.famRank(t) === 2) score -= 700; // loud off-palette colours only as a last resort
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
  b.fill({ label: 'Hang the arms', x0: -tx - aw, x1: -tx, z0: 0, z1: Math.min(td, 2), y0: Math.max(torsoTop >= 7 ? 4 : 1, torsoTop - armLen), y1: torsoTop, dir: 'down', mirror: M, colors: limb, cx });
  }
  {
    // Hands. If the shoulders could not carry brick arms, build simple arms from stacked rounds as well, so every walker has arms and hands.
    const K = creatureKit(b), UPq = frameQuat([0, 1, 0], [0, 0, 1]);
    // Use whatever small part is left in the pile: try shapes and sizes until one is available.
    const any = (hs, cols, shapes = ['round', 'box']) => { for (const h of hs) for (const sh of shapes) for (const [l, w] of [[1, 1], [1, 2], [2, 1], [2, 2]]) { const t = K.take(sh, l, w, h, cols); if (t) return [t, l, w, h]; } return [null]; };
    // Put one part whose centre sits `drop` below `top`; returns its real height, or 0 if the pile has nothing small left.
    const armsBuilt = !!pinned || b.steps.some(st => st.label === 'Hang the arms');
    const skin = [P.accent, P.joint, P.secondary, P.primary], armCols = [P.secondary, P.joint, P.primary];
    const aBot = Math.max(torsoTop >= 7 ? 4 : 1, torsoTop - armLen), zc = Math.min(td, 2) / 2;
    const sides = [-1, 1].map(sd => armsBuilt
      ? { x: pinned ? (sd < 0 ? -tx : W + tx) + sd * 0.5 : (sd < 0 ? -tx - aw / 2 : W + tx + aw / 2), z: pinned ? pinned.holesZ[0] : zc, y: pinned ? Math.max(0.2, pinned.holeY - Math.max(2, Math.min(armBeam.L, Math.floor(pinned.holeY + 0.4)))) : aBot * 0.4 }
      : { x: sd < 0 ? -tx - 0.5 : W + tx + 0.5, z: zc, y: Math.max(1.6, (torsoTop - Math.max(armLen, 4)) * 0.4), arm: true });
    if (sides.some(sd => sd.y > 1.0)) {
      b.step(armsBuilt ? 'Add the hands' : 'Add the arms and hands');
      const ids = [];
      const ball = (col, x, y, z) => K.put(ids, K.ball(col), [x, y, z], UPq);
      const limbC = armCols.find(Boolean) || P.primary, handC = skin.find(c => c && c.id !== limbC.id) || limbC;
      for (const sd of sides) {
        let y = sd.arm ? torsoTop * 0.4 - 0.5 : sd.y + 0.3; // y = centre of the last joint built on this arm
        if (sd.arm) { // upper arm and forearm: a chain of ball joints from the shoulder down
          const floor = Math.max(2.2, (torsoTop - Math.max(armLen, 4)) * 0.4);
          for (; y > floor + 0.8; y -= 0.85) ball(limbC, sd.x, y, sd.z + 0.5);
        }
        // Hand: a palm joint with a thumb and two fingers.
        ball(handC, sd.x, y - 0.2, sd.z + 0.5);
        ball(handC, sd.x, y - 0.9, sd.z + 0.1); ball(handC, sd.x, y - 0.9, sd.z + 0.9); ball(handC, sd.x, y - 0.5, sd.z - 0.35);
      }
      if (ids.length) b.addToStep(ids); else b.steps.pop();
    }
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
  const P = b.pal, rnd = b.rand, pk = a => a[Math.floor(rnd() * a.length)];
  const storeys = S >= 3 && rnd() < 0.45 ? 2 : 1;
  const W = Z([4, 6, 8, 10, 12, 14, 16], S) + (rnd() < 0.4 ? 2 : 0), D = Z([4, 6, 6, 8, 10, 12, 14], S) + (rnd() < 0.3 ? 2 : 0);
  const floorH = Z([6, 6, 9, 9, 12, 12, 15], S), wallH = floorH * storeys, M = W, cx = W / 2;
  const roof = pk(S >= 2 ? ['gable', 'gable', 'hip', 'flat', 'tall'] : ['gable', 'flat']);
  const winEvery = pk([2, 3, 4]), winTall = pk([3, 3, 6]), porch = S >= 2 && rnd() < 0.55, chimney = roof !== 'flat' && rnd() < 0.6;
  const wallCols = rnd() < 0.5 ? [P.primary, P.secondary] : [P.secondary, P.primary];
  const trim = pk([P.joint, P.accent, P.secondary].filter(Boolean));
  const floor = b.fill({ label: 'Lay the floor', x0: porch ? -1 : 0, x1: porch ? W + 1 : W, z0: porch ? -3 : 0, z1: D, y0: 0, y1: 1, maxLayers: 1, ground: true, mirror: M, colors: [P.joint, P.secondary], cx, cz: D / 2 });
  if (floor < 1) return false;
  const door = W >= 8 && rnd() < 0.4 ? 3 : 2, doorX0 = Math.floor(W / 2 - door / 2), doorX1 = doorX0 + door;
  const winRow = y => { const fy = (y - 1) % floorH; return fy >= 3 && fy < 3 + winTall; };
  const mask = (x, y, z) => {
    const edge = x === 0 || x === W - 1 || z === 0 || z === D - 1;
    if (!edge) return false;
    const corner = (x === 0 || x === W - 1) && (z === 0 || z === D - 1);
    if (corner) return true;
    if (z === 0 && x >= doorX0 && x < doorX1 && y < 8) return false;
    if (y > floorH * storeys - 1) return true;
    if (!winRow(y)) return true;
    const lane = z === 0 || z === D - 1 ? Math.min(x, W - 1 - x) : Math.min(z, D - 1 - z);
    if (z === 0 && x >= doorX0 - 1 && x < doorX1 + 1 && y - 1 < floorH) return true;
    return lane % winEvery !== 0 || lane === 0;
  };
  const wallTop = b.fill({ label: storeys > 1 ? 'Build the ground floor' : 'Build the walls', x0: 0, x1: W, z0: 0, z1: D, y0: 1, y1: 1 + floorH, mirror: M, mask, colors: wallCols, cx, cz: D / 2 });
  if (wallTop - 1 < 5) return false;
  let top = wallTop;
  if (storeys > 1) {
    top = b.fill({ label: 'Add the floor trim', x0: -1, x1: W + 1, z0: -1, z1: D + 1, y0: top, y1: top + 1, maxLayers: 1, overhang: true, mirror: M, colors: [trim, P.joint], cx, mask: (x, y, z) => x < 1 || x >= W - 1 || z < 1 || z >= D - 1 });
    top = b.fill({ label: 'Build the upstairs', x0: 0, x1: W, z0: 0, z1: D, y0: top, y1: top + floorH - 1, mirror: M, mask: (x, y, z) => mask(x, y + 1, z === 0 ? 1 : z) || (z === 0 && !winRow(y + 1) ), colors: wallCols.slice().reverse(), cx, cz: D / 2 });
  }
  if (porch) {
    b.fill({ label: 'Build the porch posts', x0: -1, x1: 0, z0: -3, z1: -2, y0: 1, y1: Math.min(top, 1 + floorH), mirror: M, colors: [trim, P.secondary], cx });
    b.fill({ label: 'Add the porch roof', x0: -1, x1: W + 1, z0: -3, z1: 0, y0: 1 + floorH, y1: 2 + floorH, maxLayers: 1, overhang: true, anyTop: true, mirror: M, colors: [trim, P.joint], cx });
  }
  const slopeCols = new Map();
  for (const t of b.types) if (t.shape === 'slope' && !t.color.trans) slopeCols.set(t.color.id, (slopeCols.get(t.color.id) || 0) + t.count);
  const byId = new Map(b.types.map(t => [t.color.id, t.color]));
  const roofCol = [...slopeCols.entries()].sort((a, c) => c[1] - a[1]).map(([id]) => byId.get(id)).sort(() => rnd() - 0.5);
  b.fill({ label: 'Lay the ceiling', x0: 0, x1: W, z0: 0, z1: D, y0: top, y1: top + 1, maxLayers: 1, overhang: true, mirror: M, colors: [trim, P.secondary], cx });
  let y = top + 1;
  if (roof === 'flat') {
    const edge = (x, yy, z) => !(x === -1 || x === W || z === -1 || z === D) || ((x + z) % 2 && yy > y);
    b.fill({ label: 'Build the roof wall', x0: -1, x1: W + 1, z0: -1, z1: D + 1, y0: y, y1: y + 3, overhang: true, anyTop: true, mirror: M, mask: (x, yy, z) => !(x === -1 || x === W || z === -1 || z === D), colors: [trim, ...wallCols], cx });
    if (W >= 6 && D >= 6) b.fill({ label: 'Build the roof hut', x0: 1, x1: 3, z0: D - 4, z1: D - 1, y0: y, y1: y + 6, mirror: M, colors: wallCols, cx });
    b.decorate(['dish', 'antenna', 'pipe', 'rotor'], { x0: 0, x1: W, z0: 0, z1: D }, 3, 'Add the roof gadgets');
    return true;
  }
  const roofC = { mirror: M, overhang: true, caps: true, maxLayers: 1, keepColors: true, colors: [...roofCol.slice(0, 2), P.secondary], cx };
  const lift = roof === 'tall' ? 2 : 1;
  for (let i = 0; i < 10; i++) {
    const st = Math.floor(i / lift), f = -1 + st, bz = D + 1 - st;
    if (bz - f < 2) break;
    const a = b.fill({ ...roofC, label: 'Build the roof', x0: roof === 'hip' ? -1 + st : -1, x1: roof === 'hip' ? W + 1 - st : W + 1, z0: f, z1: Math.min(f + 2, bz), y0: y, y1: y + 3, face: 0 });
    let c = y;
    if (bz - 2 >= f + 2) c = b.fill({ ...roofC, label: 'Build the roof', x0: roof === 'hip' ? -1 + st : -1, x1: roof === 'hip' ? W + 1 - st : W + 1, z0: bz - 2, z1: bz, y0: y, y1: y + 3, face: 2 });
    if (roof === 'hip' && W + 2 - 2 * st >= 4) {
      b.fill({ ...roofC, label: 'Build the roof', x0: -1 + st, x1: 1 + st, z0: f + 2, z1: bz - 2, y0: y, y1: y + 3, face: 3 });
    } else if (roof !== 'hip' && i === 0) {
      // gable ends stay as wall
    }
    if (bz - 2 > f + 2) b.fill({ label: 'Build the roof', x0: roof === 'hip' ? 1 + st : -1, x1: roof === 'hip' ? W - 1 - st : W + 1, z0: f + 2, z1: bz - 2, y0: y, y1: y + 3, maxLayers: 1, overhang: true, mirror: M, colors: [P.secondary, ...roofCol.slice(0, 1)], cx });
    if (a === y && c === y) break;
    y = Math.max(a, c);
  }
  if (chimney) b.fill({ label: 'Build the chimney', x0: W - 3, x1: W - 1, z0: Math.floor(D / 2), z1: Math.floor(D / 2) + 2, y0: top + 1, y1: y + 6, colors: [P.joint, trim], cz: D / 2 });
  b.decorate(['antenna', 'dish', 'gem'], { x0: 0, x1: W, z0: 0, z1: D }, 1, 'Add the details');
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

let ZSEED = 0, CSEED = 0;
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
  const K = creatureKit(b), { take, takeX, deco, put, run, chain } = K;
  const rnd = b.rand, R = (a, c) => a + (c - a) * rnd(), sg = () => (rnd() < 0.5 ? -1 : 1), pk = a => a[Math.floor(rnd() * a.length)];
  const P = b.pal, I = [0, 0, 0, 1];
  const uniq = arr => [...new Map(arr.filter(Boolean).map(c => [c.id, c])).values()];
  const greys = uniq(b.types.filter(t => /Gray|Grey|Black/.test(t.color.name) && !t.color.trans && t.count >= 4).map(t => t.color));
  // Five mech types, each from a different builder tradition.
  const arch = globalThis.__arch || pk(['frame', 'frame', 'ronin', 'trooper', 'gundam', 'squad', 'astro', 'astro', 'astro']);
  if (arch === 'astro') return astroBot(b, S, globalThis.__astro || pk(['human', 'human', 'human', 'dog', 'spider']));
  const black = b.types.find(t => t.color.name === 'Black' && t.count >= 4)?.color;
  let frame = P.joint || greys[0] || P.secondary, frame2 = greys.find(c => c.id !== frame.id) || frame;
  if (arch === 'ronin' && black) { frame2 = black; }
  const pool = uniq([P.primary, P.secondary, P.accent]).filter(c => c.id !== frame.id && c.id !== frame2.id);
  const light = pool.find(c => /White/.test(c.name));
  let arm1 = arch === 'ronin' && light ? light : pool.length ? pk(pool) : P.primary, arm2 = pool.find(c => c.id !== arm1.id) || frame2;
  if (arch === 'trooper') arm2 = arm1;
  const pop = uniq([P.accent, ...pool]).find(c => c.id !== arm1.id && c.id !== arm2.id) || arm2;
  const eyeT = b.types.find(t => t.count >= 1 && t.color.trans && t.shape === 'round' && t.L === 1 && t.h === 1) || take('round', 1, 1, 1, [pop]);
  if (!take('round', 1, 1, 3, [frame]) || !take('box', 2, 2, 3, [frame]) || !take('round', 2, 2, 1, [frame])) return false;
  const sc = [0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.45][S];
  const Q = frameQuat, ball = K.ball;
  // Thin rod along a bone.
  const rod = (ids, a, c, col = frame) => {
    const len = V.len(V.sub(c, a)); if (len < 0.3) return;
    const d = V.norm(V.sub(c, a)), n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i < n; i++) put(ids, take('round', 1, 1, 3, [col]), V.add(a, V.mul(d, (i + 0.5) * len / n)), Q(d, [0.01, 0, 1]));
  };
  // Ribbed "bellows": round plates stacked along an axis.
  const rings = (ids, c, axis, n, cols = [frame, frame2]) => {
    for (let i = 0; i < n; i++) put(ids, take('round', 2, 2, 1, [cols[i % cols.length]]) || take('round', 1, 1, 1, [cols[0]]), V.add(c, V.mul(axis, (i - (n - 1) / 2) * 0.42)), Q(axis, [0.01, 0, 1]));
  };
  // A slope whose sloped face looks toward `face`, standing up along `up`.
  const plate = (ids, t, pos, up, face) => put(ids, t, pos, Q(up, V.mul(face, -1)));

  // ---- Pose ----
  const side = sg(), stride = R(0.8, 1.9) * sc, wide = R(0.3, 1.2) * sc, crouch = R(0, 0.7) * sc;
  const heavy = arch === 'trooper' || arch === 'squad' || (arch === 'frame' && rnd() < 0.3);
  const legStyle = arch === 'ronin' || arch === 'gundam' || arch === 'trooper' ? 'chunky' : arch === 'squad' ? 'frame' : heavy ? 'chunky' : pk(['frame', 'frame', 'long', 'chunky']);
  const legK = (legStyle === 'long' ? 1.35 : legStyle === 'chunky' ? 0.9 : 1) * (arch === 'trooper' ? 0.75 : arch === 'squad' ? 0.8 : arch === 'gundam' ? 1.25 : 1);
  const l1 = 3.2 * sc * legK, l2 = 3.2 * sc * legK, hipY = 1.0 + (l1 + l2) * 0.9 - crouch, P0 = [0, hipY, 0];
  const legs = {};
  for (const s of [-1, 1]) {
    const fwd = s === side, foot = [s * (1.4 * sc + wide), 0.2, fwd ? -stride : stride * 0.6];
    const ankle = V.add(foot, [0, 1.6, 0.3]), hip = [s * 1.5 * sc, hipY, 0];
    legs[s] = { foot, ankle, hip, knee: ik(hip, ankle, l1, l2, [s * 0.2, 0, -1]) };
  }
  // The spine curve sets the silhouette: hunched, upright or arched back.
  const twist = R(0.1, 0.35) * sg(), pitch = R(-0.05, 0.25), bow = R(-0.3, 0.9) * Math.min(sc, 1.15), spineLen = R(3.2, 4.4) * sc;
  const S0 = V.add(P0, [0, 0.9, 0]);
  const spineDir = rotY(rotX([0, 1, 0], -pitch), twist), back0 = rotY([0, 0, 1], twist);
  const S2 = V.add(S0, V.mul(spineDir, spineLen)), S1 = V.add(V.lerp(S0, S2, 0.5), V.mul(back0, bow));
  const up = V.norm(V.sub(S2, K.bez(S0, S1, S2, 0.85)));
  const back = V.norm(V.sub(back0, V.mul(up, V.dot(back0, up)))), right = V.cross(up, back), fwdC = V.mul(back, -1);
  const at = (o, u, bk = 0, r = 0) => V.add(V.add(V.add(o, V.mul(up, u)), V.mul(back, bk)), V.mul(right, r));
  const Cc = V.add(S2, V.mul(up, 0.6));
  const wsc = sc * R(0.9, 1.15) * (heavy ? 1.15 : 1);
  const blk = b.types.find(t => t.color.name === 'Black' && t.count >= 2) ? b.types.find(t => t.color.name === 'Black').color : frame2;

  const blkT = c => take('box', 1, 1, 1, [c]) || take('round', 1, 1, 1, [c]);
  const hz = [b.types.find(t => t.color.name === 'Yellow') ? b.types.find(t => t.color.name === 'Yellow').color : pop, blk];
  // Frame cube: a 1x1 brick with a stud showing on one side.
  const cube = (ids, pos, u, out, col = frame) => {
    put(ids, take('box', 1, 1, 3, [col]) || take('box', 2, 2, 3, [col]), pos, Q(u, V.norm(V.cross(out, u)).some(v => v) ? V.norm(V.cross(out, u)) : [0, 0, 1]));
    put(ids, take('round', 1, 1, 1, [col]), V.add(pos, V.mul(out, 0.65)), Q(out, u));
  };
  // Hazard panel: alternating stripes of 1x1 plates on a surface.
  const hazard = (ids, c, along, normal, n = 4) => {
    for (let i = 0; i < n; i++) put(ids, blkT(hz[i % 2]), V.add(c, V.mul(along, (i - (n - 1) / 2) * 1.0)), Q(normal, along));
  };
  // Y-shaped shin: two plates side by side with a pin across the top.
  const fork = (ids, a, c, sx, col = frame2) => {
    const d = V.norm(V.sub(c, a)), len = V.len(V.sub(c, a)), n = Math.max(1, Math.round(len / 2));
    for (const o of [-0.6, 0.6]) for (let i = 0; i < n; i++) put(ids, take('box', 2, 1, 1, [col]) || take('box', 1, 1, 1, [col]), V.add(V.add(a, V.mul(d, (i + 0.5) * len / n)), V.mul(sx, o)), Q(sx, d), { w: 1, d: 2 });
    put(ids, take('round', 1, 1, 3, [frame]), V.add(a, V.mul(d, len * 0.85)), Q(sx, d));
    put(ids, take('round', 1, 1, 3, [col]), V.add(a, V.mul(d, len * 0.45)), Q(sx, d));
  };
  run('Build the feet', ids => {
    for (const s of [-1, 1]) {
      const L = legs[s], yaw = s * R(0.05, 0.3), fq = Q([0, 1, 0], rotY([0, 0, 1], yaw)), fw = rotY([0, 0, -1], yaw);
      if (heavy) {
        put(ids, take('box', 3, 2, 1, [frame2]) || take('box', 2, 2, 1, [frame2]), L.foot, fq, { w: 2, d: 3 });
        plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(L.foot, V.add(V.mul(fw, 0.6), [0, 0.8, 0])), [0, 1, 0], fw);
      } else plate(ids, take('slope', 2, 2, 3, [frame2, arm1]), V.add(L.foot, [0, 0.4, 0]), [0, 1, 0], fw);
      put(ids, take('round', 2, 2, 1, [blk, frame2]), V.add(L.foot, [0, heavy ? 0.6 : 1.2, 0.3]), fq);
      const claw = !heavy && rnd() < 0.3 && deco(['spike'], [frame2, arm2]);
      if (claw) for (const o of [-0.7, 0, 0.7]) put(ids, claw, V.add(V.add(L.foot, V.mul(fw, 1.8)), V.add(V.mul(rotY([1, 0, 0], yaw), o), [0, 0.1, 0])), Q(V.norm(V.add(fw, [0, -0.3, 0])), [0, 1, 0]));
      put(ids, ball(frame), L.ankle, I);
    }
  });
  run(legStyle === 'frame' ? 'Build the Y-shaped shins' : 'Build the shins', ids => {
    for (const s of [-1, 1]) {
      const L = legs[s], d = V.norm(V.sub(L.knee, L.ankle)), sideAx = [1, 0, 0], fw = V.norm(V.cross(sideAx, d));
      const m = V.lerp(L.ankle, L.knee, 0.5);
      if (legStyle === 'frame') {
        fork(ids, L.ankle, L.knee, sideAx);
        if (rnd() < 0.5) plate(ids, take('slope', 2, 1, 3, [arm1]) || take('slope', 2, 2, 3, [arm1]), V.add(V.lerp(L.ankle, L.knee, 0.7), V.mul(fw, 0.8)), d, fw);
      } else if (legStyle === 'long') {
        rod(ids, L.ankle, L.knee);
        const len = V.len(V.sub(L.knee, L.ankle)), n = Math.round(len * 0.55 / 0.42);
        rings(ids, V.lerp(L.ankle, L.knee, 0.4), d, n, [frame, frame2, frame, s > 0 ? frame2 : frame]);
        hazard(ids, V.add(V.lerp(L.ankle, L.knee, 0.78), V.mul(fw, 0.9)), d, fw, 3);
      } else {
        rod(ids, L.ankle, L.knee);
        put(ids, take('box', 2, 2, 3, [arm1]), V.add(m, V.mul(fw, 0.9)), Q(d, V.mul(fw, -1)));
        plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(V.add(m, V.mul(fw, 0.9)), V.mul(d, 1.2)), d, fw);
        rings(ids, V.lerp(L.ankle, L.knee, 0.15), d, 2);
        if (rnd() < 0.4) hazard(ids, V.add(V.lerp(L.ankle, L.knee, 0.35), V.mul(fw, 1.95)), d, fw, 2);
      }
    }
  });
  run('Build the knees', ids => {
    for (const s of [-1, 1]) {
      const L = legs[s];
      rings(ids, L.knee, [1, 0, 0], 4, [frame2, frame, arm2, frame]);
      plate(ids, take('slope', 2, 2, 3, [arm2]) || take('slope', 2, 1, 3, [arm2]), V.add(L.knee, [0, 0.4, -1.1]), [0, 1, 0], [0, -0.2, -1]);
    }
  });
  run(legStyle === 'long' ? 'Build the thighs' : 'Build the thigh blocks', ids => {
    for (const s of [-1, 1]) {
      const L = legs[s], d = V.norm(V.sub(L.hip, L.knee)), sx = [s, 0, 0], m = V.lerp(L.knee, L.hip, 0.5);
      rod(ids, L.knee, L.hip);
      if (legStyle === 'long') {
        rings(ids, m, d, 3);
        const t = take('box', 3, 1, 1, [arm1]) || take('box', 2, 1, 1, [arm1]);
        put(ids, t, V.add(m, [s * 1.1, 0, 0]), Q(sx, [0, 0, 1]), { w: t?.L || 3, d: 1 });
      } else {
        put(ids, take('box', 2, 2, 3, [legStyle === 'chunky' ? arm1 : frame]), m, Q(d, [0, 0, 1]));
        put(ids, take('box', 2, 2, 3, [frame2]), V.add(m, V.mul(d, 1.2)), Q(d, [0, 0, 1]));
        cube(ids, V.add(V.add(m, V.mul(d, 0.6)), V.mul(sx, 1.5)), d, sx, legStyle === 'chunky' ? frame : arm2);
        cube(ids, V.add(V.add(m, V.mul(d, 0.6)), [0, 0, -1.5]), d, [0, 0, -1], frame2);
        if (legStyle === 'chunky') plate(ids, take('slope', 2, 2, 3, [arm2]), V.add(m, [0, 0.2, -1.3]), d, [0, 0, -1]);
      }
      put(ids, ball(frame), L.hip, I);
    }
  });
  run('Build the hips', ids => {
    put(ids, take('box', 2, 2, 3, [frame2]), P0, Q([0, 1, 0], back0));
    for (const s of [-1, 1]) put(ids, take('round', 2, 2, 3, [arm2]) || take('round', 2, 2, 3, [frame]), V.add(P0, V.mul(rotY([1, 0, 0], twist * 0.3), s * 1.4 * sc)), Q([s, 0, 0], [0, 0, 1]));
    for (const s of [-1, 1]) plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(P0, [s * 1.0 * sc, -0.6, -1.3]), [0, 1, 0.3], [s * 0.3, -0.4, -1]);
    // Clip plates on top of the hips, with the clip ring showing.
    for (const s of [-1, 1]) {
      const c = V.add(P0, [s * 1.5 * sc, 1.0, 0.2]);
      put(ids, take('box', 1, 1, 1, [frame]), c, Q([0, 1, 0], [0, 0, 1]));
      put(ids, take('round', 1, 1, 1, [frame2]), V.add(c, [0, 0.45, 0.35]), Q([0, 0, 1], [0, 1, 0]));
    }
    cube(ids, V.add(P0, [0, 0, -1.3]), [0, 1, 0], [0, 0, -1], frame);
  });
  run('Build the curved spine', ids => {
    const n = Math.max(6, Math.round(spineLen / 0.45));
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = K.bez(S0, S1, S2, t), d = V.norm(V.sub(K.bez(S0, S1, S2, Math.min(1, t + 0.05)), K.bez(S0, S1, S2, Math.max(0, t - 0.05))));
      const narrow = i % 3 === 1;
      put(ids, narrow ? take('round', 1, 1, 1, [frame]) || take('round', 2, 2, 1, [frame]) : take('round', 2, 2, 1, [i % 2 ? frame : frame2]), p, Q(d, back));
    }
    // The hose that runs behind the spine.
    const hb = V.mul(back0, 1.4 + Math.max(0, bow) * 0.4);
    chain(ids, V.add(S0, V.mul(back0, 0.8)), V.add(S1, hb), V.add(S2, V.mul(back, 1.1)), [greys.find(c => /Black|Dark/.test(c.name)) || frame2], 0);
    if (rnd() < 0.6) plate(ids, take('slope', 1, 2, 3, [pop]) || take('slope', 2, 2, 3, [pop]), V.add(K.bez(S0, S1, S2, 0.55), V.mul(fwdC, 1.0)), up, V.norm(V.add(fwdC, V.mul(up, -0.3))));
  });
  run('Build the chest', ids => {
    put(ids, take('box', 3, 2, 3, [frame2]) || take('box', 2, 2, 3, [frame2]), Cc, Q(up, back), { w: 3, d: 2 });
    put(ids, take('box', 2, 2, 3, [frame]), at(Cc, 1.2), Q(up, back));
    for (const s of [-1, 1]) plate(ids, take('slope', 2, 2, 3, [arm1]), at(Cc, 0.6, -1.5, s * 1.0 * wsc), up, V.norm(V.add(fwdC, V.mul(right, s * 0.6))));
    plate(ids, take('slope', 1, 2, 3, [pop]) || take('slope', 2, 2, 3, [pop]), at(Cc, -0.5, -1.4), up, V.norm(V.add(fwdC, V.mul(up, -0.4))));
    if (heavy) {
      for (const k of [0.2, 1.4]) for (const s of [-1, 1]) put(ids, take('box', 2, 2, 3, [arm1]), at(Cc, k, -0.4, s * 1.0), Q(up, back));
      const vent = take('box', 1, 2, 1, [frame2]) || take('box', 2, 1, 1, [frame2]);
      for (let i = 0; i < 3; i++) put(ids, vent, at(Cc, 0.0 + i * 0.6, -1.5), Q(back, up), { w: 2, d: 1 });
      put(ids, take('box', 4, 2, 1, [arm2]) || take('box', 2, 2, 1, [arm2]), at(Cc, 2.1, -0.4), Q(up, back), { w: 4, d: 2 });
    }
    // Shoulder bar: round plates stacked across, with frame cubes at each end.
    rings(ids, at(Cc, 1.6), right, 5, [frame, frame2, frame, frame2, frame]);
    for (const s of [-1, 1]) put(ids, take('box', 1, 1, 3, [frame]) || take('box', 2, 2, 3, [frame]), at(Cc, 1.6, 0, s * 1.8 * wsc), Q(up, back));
  });
  const sh = {};
  for (const s of [-1, 1]) sh[s] = at(Cc, 1.4, 0, s * 2.6 * wsc);
  const pod = arch === 'trooper' ? 'shield' : arch === 'squad' ? 'block' : arch === 'ronin' ? pk(['block', 'drum']) : arch === 'gundam' ? 'block' : heavy ? pk(['shield', 'block']) : pk(['drum', 'drum', 'block', 'pylon']);
  run('Build the shoulder pods', ids => {
    const hinge = deco(['hinge'], [frame, arm2]);
    for (const s of [-1, 1]) {
      const r = V.mul(right, s), c = V.add(sh[s], V.mul(r, 0.4));
      if (hinge) put(ids, hinge, at(Cc, 1.6, 0, s * 1.7 * wsc), Q(up, back));
      put(ids, ball(frame), sh[s], I);
      if (pod === 'drum') {
        for (let i = 0; i < 2; i++) put(ids, take('round', 2, 2, 3, [i ? frame : arm2]), V.add(c, V.add(V.mul(r, 0.2 + i * 1.2), V.mul(up, 0.9))), Q(r, up));
        put(ids, take('round', 2, 2, 1, [pop]), V.add(c, V.add(V.mul(r, 2.2), V.mul(up, 0.9))), Q(r, up));
        plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(c, V.add(V.mul(r, 0.8), V.mul(up, 2.3))), up, r);
        plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(c, V.add(V.mul(r, 0.8), V.add(V.mul(up, 1.0), V.mul(fwdC, 1.4)))), fwdC, V.mul(up, -1));
      } else if (pod === 'block') {
        put(ids, take('box', 3, 2, 3, [arm1]) || take('box', 2, 2, 3, [arm1]), V.add(c, V.add(V.mul(r, 0.9), V.mul(up, 1.0))), Q(up, back), { w: 2, d: 3 });
        plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(c, V.add(V.mul(r, 1.2), V.mul(up, 2.2))), up, r);
        plate(ids, take('slope', 2, 2, 3, [arm2]), V.add(c, V.add(V.mul(r, 0.9), V.add(V.mul(up, 1.0), V.mul(fwdC, 1.6)))), up, fwdC);
      } else if (pod === 'shield') {
        rings(ids, V.add(c, V.mul(r, 0.4)), r, 3, [frame, frame2, frame]);
        for (const k of [-1.2, 0, 1.2]) plate(ids, take('slope', 2, 2, 3, [arm1]) || take('slope', 2, 3, 3, [arm1]), V.add(c, V.add(V.mul(r, 1.6), V.add(V.mul(up, k), V.mul(back, -k * 0.2)))), V.norm(V.add(up, V.mul(r, 0.3))), r);
      } else {
        put(ids, take('round', 2, 2, 3, [frame]), V.add(c, V.add(V.mul(r, 0.5), V.mul(up, 0.8))), Q(r, up));
        const fin = take('box', 4, 1, 1, [arm1]) || take('box', 3, 1, 1, [arm1]);
        const fu = V.norm(V.add(up, V.mul(r, 0.25)));
        for (const o of [-0.6, 0.6]) put(ids, fin, V.add(c, V.add(V.add(V.mul(r, 1.2), V.mul(fu, 2.6)), V.mul(back, o))), Q(r, fu), { w: 1, d: fin?.L || 4 });
      }
    }
  });
  // Arms and weapon.
  const weapon = { ronin: 'katana', trooper: 'minigun', gundam: 'rifleshield', squad: 'rifle' }[arch] || pk(['lance', 'hammer', 'cannon', 'blade', 'shield', 'twin']);
  const armDir = (s, roll, pit) => V.norm(V.add(V.add(V.mul(right, s * Math.sin(roll)), V.mul(up, -Math.cos(roll) * Math.cos(pit))), V.mul(back, -Math.cos(roll) * Math.sin(pit))));
  const arms = {};
  for (const s of [-1, 1]) {
    const main = s === -side;
    const u = main ? armDir(s, R(0.2, 0.5), R(0.4, 0.9)) : armDir(s, R(0.25, 0.6), R(-0.3, 0.3));
    const el = V.add(sh[s], V.mul(u, 2.8 * sc));
    const f = main ? armDir(s, R(0, 0.25), R(1.2, 1.6)) : armDir(s, R(0.05, 0.3), R(0.5, 1.1));
    arms[s] = { el, wr: V.add(el, V.mul(f, 2.6 * sc)), u, f, main };
  }
  run('Build the upper arms', ids => {
    for (const s of [-1, 1]) { const A = arms[s]; rod(ids, sh[s], A.el); rings(ids, V.lerp(sh[s], A.el, 0.35), A.u, 4, [frame, arm2, frame, frame2]); put(ids, ball(frame), A.el, I); }
  });
  const hazardArms = rnd() < 0.4;
  run('Build the forearms and fists', ids => {
    for (const s of [-1, 1]) {
      const A = arms[s], q = Q(A.f, back);
      put(ids, take('box', 2, 2, 3, [frame2]), V.lerp(A.el, A.wr, 0.25), q);
      put(ids, take('box', 2, 2, 3, [arm1]), V.lerp(A.el, A.wr, 0.65), q);
      plate(ids, take('slope', 2, 2, 3, [arm2]) || take('slope', 2, 1, 3, [arm2]), V.add(V.lerp(A.el, A.wr, 0.5), V.mul(right, s * 1.1)), A.f, V.mul(right, s));
      if (hazardArms) hazard(ids, V.add(V.lerp(A.el, A.wr, 0.65), V.mul(right, s * 1.1)), A.f, V.mul(right, s), 3);
      cube(ids, V.add(V.lerp(A.el, A.wr, 0.25), V.mul(right, s * 1.1)), A.f, V.mul(right, s), frame);
      const fist = V.add(A.wr, V.mul(A.f, 0.7));
      put(ids, take('box', 2, 2, 3, [frame]), fist, q);
      const fr = V.norm(V.cross(A.f, back));
      for (const o of [-0.6, 0, 0.6]) put(ids, take('round', 1, 1, 3, [frame2]), V.add(V.add(fist, V.mul(A.f, 1.1)), V.mul(fr, o)), Q(A.f, back));
    }
  });
  const pack = weapon === 'cannon' || arch === 'squad' || (arch !== 'ronin' && rnd() < 0.55);
  const packC = at(Cc, 0.7, 1.9);
  if (pack) run('Build the backpack', ids => {
    for (let i = 0; i < 2; i++) put(ids, take('box', 4, 2, 3, [frame]) || take('box', 2, 2, 3, [frame]), at(packC, i * 1.2 - 0.6), Q(up, back), { w: 4, d: 2 });
    const tile = take('box', 4, 1, 1, [arm2]) || take('box', 2, 1, 1, [arm2]), tile2 = take('box', 4, 1, 1, [pop]) || tile;
    for (let i = 0; i < 3; i++) put(ids, i % 2 ? tile2 : tile, V.add(at(packC, -0.8 + i * 0.9), V.mul(back, 1.15)), Q(back, up), { w: tile?.L || 4, d: 1 });
    for (const s of [-1, 1]) put(ids, take('round', 2, 2, 1, [frame2]), at(packC, -1.4, 0, s * 1.0), Q(V.mul(up, -1), back));
  });
  run(weapon === 'shield' ? 'Add the shield' : weapon === 'cannon' ? 'Add the shoulder cannon' : 'Add the weapon', ids => {
    const s = -side, A = arms[s], grip = V.add(A.wr, V.mul(A.f, 0.8));
    const ax = V.norm(V.add(V.add(V.mul(up, 0.75), V.mul(fwdC, 0.35)), V.mul(right, -s * 0.35)));
    const rifle = (AA, ss) => {
      const g = V.add(AA.wr, V.mul(AA.f, 0.9)), d = V.norm(V.add(V.mul(fwdC, 0.9), V.mul(AA.f, 0.4))), q2 = Q(V.norm(V.cross(d, right)).some(Math.abs) ? V.norm(V.cross(right, d)) : up, d);
      const gc = black || frame2;
      for (const k of [-0.6, 1.4]) put(ids, take('box', 2, 1, 3, [gc]) || take('box', 2, 2, 3, [gc]), V.add(g, V.mul(d, k)), q2, { w: 1, d: 2 });
      plate(ids, take('slope', 2, 1, 3, [gc]) || take('slope', 2, 2, 3, [gc]), V.add(g, V.mul(d, -2.2)), V.norm(V.cross(right, d)), V.mul(d, -1));
      put(ids, take('box', 2, 1, 3, [pop, gc]) || take('box', 1, 1, 3, [gc]), V.add(V.add(g, V.mul(d, 0.6)), V.mul(V.norm(V.cross(right, d)), -1.2)), q2, { w: 1, d: 2 });
      put(ids, take('box', 2, 1, 1, [frame]), V.add(V.add(g, V.mul(d, 0.4)), V.mul(V.norm(V.cross(right, d)), 0.8)), q2, { w: 1, d: 2 });
      rod(ids, V.add(g, V.mul(d, 2.4)), V.add(g, V.mul(d, 2.4 + 3 * sc)), gc);
    };
    const shieldOn = A2 => {
      const c = V.add(V.lerp(A2.el, A2.wr, 0.5), V.mul(right, side * 1.4));
      const t = take('box', 6, 4, 1, [arm1]) || take('box', 4, 4, 1, [arm1]) || take('box', 4, 2, 1, [arm1]);
      put(ids, t, c, Q(V.mul(right, side), A2.f), { w: t?.W || 4, d: t?.L || 6 });
      plate(ids, take('slope', 2, 2, 3, [pop]), V.add(c, V.mul(right, side * 0.8)), V.mul(right, side), A2.f);
    };
    if (weapon === 'rifle' || weapon === 'rifleshield') { rifle(A, s); if (weapon === 'rifleshield') shieldOn(arms[side]); }
    else if (weapon === 'katana') {
      const kd = V.norm(V.add(V.add(V.mul(fwdC, 0.8), V.mul(up, -0.45)), V.mul(right, -s * 0.5))), kn = V.norm(V.cross(kd, up));
      rod(ids, V.add(grip, V.mul(kd, -1.5)), V.add(grip, V.mul(kd, 0.8)), black || frame2);
      put(ids, take('round', 2, 2, 1, [pop, frame]), V.add(grip, V.mul(kd, 1.0)), Q(kd, up));
      const bt = take('box', 2, 1, 1, [frame]) || take('box', 1, 1, 1, [frame]);
      const n = Math.round(4 * sc + 2);
      for (let i = 0; i < n; i++) { const bend = V.mul(up, 0.04 * i * i * 0.3); put(ids, bt, V.add(V.add(grip, V.mul(kd, 2.2 + i * 1.9)), bend), Q(kn, kd), { w: 1, d: 2 }); }
    } else if (weapon === 'minigun') {
      const d = V.norm(V.add(V.mul(fwdC, 0.8), V.mul(A.f, 0.5))), base = V.add(grip, V.mul(d, 0.4));
      put(ids, take('round', 2, 2, 3, [black || frame2]), base, Q(d, up));
      const pr = V.norm(V.cross(d, up)), pu = V.cross(pr, d);
      for (const [a, c] of [[0, 0.55], [0.48, -0.3], [-0.48, -0.3]]) rod(ids, V.add(V.add(base, V.mul(d, 1)), V.add(V.mul(pr, a), V.mul(pu, c))), V.add(V.add(base, V.mul(d, 1 + 5 * sc)), V.add(V.mul(pr, a), V.mul(pu, c))), black || frame2);
      rings(ids, V.add(base, V.mul(d, 1 + 4 * sc)), d, 2, [frame, frame2]);
      put(ids, take('box', 2, 2, 3, [arm2]), V.add(base, V.mul(pu, -1.6)), Q(d, up));
    } else if (weapon === 'lance' || weapon === 'hammer') {
      rod(ids, V.add(grip, V.mul(ax, -3 * sc)), V.add(grip, V.mul(ax, (weapon === 'lance' ? 8 : 5) * sc)), frame2);
      const end = V.add(grip, V.mul(ax, (weapon === 'lance' ? 8 : 5) * sc));
      rings(ids, V.add(grip, V.mul(ax, 2.2 * sc)), ax, 2, [pop, arm2]);
      if (weapon === 'lance') { const tip = deco(['spike'], [arm2, frame]); put(ids, tip || take('slope', 2, 1, 3, [arm2]), V.add(end, V.mul(ax, 0.8)), Q(ax, back)); }
      else {
        const a1 = V.norm(V.cross(ax, back)), a2 = V.norm(V.cross(ax, a1));
        put(ids, take('box', 2, 2, 3, [frame2]), V.add(end, V.mul(ax, 0.6)), Q(ax, a1));
        for (const d of [a1, V.mul(a1, -1), a2, V.mul(a2, -1), ax]) plate(ids, take('slope', 2, 2, 3, [frame2, frame]), V.add(V.add(end, V.mul(ax, 0.6)), V.mul(d, 1.2)), d, V.norm(V.cross(d, a1)).some(Math.abs) ? d : d);
      }
    } else if (weapon === 'cannon') {
      const cd = V.norm(V.add(V.add(V.mul(up, 0.55), V.mul(fwdC, 0.8)), V.mul(right, s * 0.15))), base = at(packC, 1.2, 0, s * 1.6);
      put(ids, take('box', 2, 2, 3, [arm1]), base, Q(cd, back));
      rod(ids, V.add(base, V.mul(cd, 0.8)), V.add(base, V.mul(cd, 8 * sc)), frame);
      rings(ids, V.add(base, V.mul(cd, 3 * sc)), cd, 2, [pop, frame2]);
      put(ids, take('round', 2, 2, 1, [frame2]), V.add(base, V.mul(cd, 8 * sc + 0.3)), Q(cd, back));
      const hp = at(packC, -0.8, 0.4, s * 1.8), mid = V.add(V.lerp(hp, A.wr, 0.5), [0, -1.5, 0]);
      chain(ids, hp, mid, V.lerp(A.el, A.wr, 0.5), [frame], 0);
    } else if (weapon === 'blade' || weapon === 'twin') {
      const blade = b.types.find(t => t.count >= 3 && t.color.trans && t.shape === 'round' && t.L === 1 && t.h === 3) || take('round', 1, 1, 3, [arm2]);
      for (const ss of weapon === 'twin' ? [-1, 1] : [s]) {
        const AA = arms[ss], g = V.add(AA.wr, V.mul(AA.f, 0.8)), bd = V.norm(V.add(AA.f, V.mul(up, 0.8)));
        rings(ids, V.add(g, V.mul(bd, 0.9)), bd, 2, [pop, frame2]);
        for (let i = 0; i < 4 + (S >> 1); i++) put(ids, blade, V.add(g, V.mul(bd, 1.8 + i * 1.2)), Q(bd, back));
      }
    } else shieldOn(arms[side]);
  });
  const hb = rotY(back, R(-0.4, 0.4)), hr = V.cross(up, hb), neck = at(Cc, 2.4);
  const headType = { ronin: 'binocular', trooper: 'cockpit', gundam: 'vfin', squad: 'hoop' }[arch] || pk(['visor', 'camera', 'knight', 'cyclops']);
  run('Build the head', ids => {
    put(ids, take('round', 1, 1, 3, [frame2]), neck, Q(up, hb));
    const hc = V.add(neck, V.mul(up, 1.1)), hq = Q(up, hb);
    if (headType === 'binocular') {
      put(ids, take('box', 2, 2, 1, [arm1]), V.add(hc, V.mul(up, 0.9)), hq);
      for (const o of [-0.95, 0.95]) put(ids, take('round', 2, 2, 3, [black || frame2]), V.add(V.add(hc, V.mul(hr, o)), V.mul(hb, -0.3)), Q(V.mul(hb, -1), up));
      put(ids, take('slope', 2, 2, 3, [arm1]), V.add(hc, V.add(V.mul(up, 1.5), V.mul(hb, 0.6))), Q(up, hb));
      const plume = take('slope', 1, 2, 3, [pop]) || take('slope', 2, 2, 3, [pop]);
      put(ids, plume, V.add(hc, V.add(V.mul(up, 2.2), V.mul(hb, 0.4))), Q(V.norm(V.add(up, V.mul(hb, 0.8))), hb));
    } else if (headType === 'vfin') {
      put(ids, take('box', 2, 2, 3, [arm2]), hc, hq);
      put(ids, take('box', 2, 1, 1, [eyeT?.color || pop]) || eyeT, V.add(hc, V.mul(hb, -1.05)), Q(V.mul(hb, -1), up), { w: 2, d: 1 });
      const fin = take('box', 3, 1, 1, [P.accent && /Yellow/.test(P.accent.name) ? P.accent : pop]) || take('box', 2, 1, 1, [pop]);
      for (const s of [-1, 1]) { const fd = V.norm(V.add(up, V.mul(hr, s * 0.9))); put(ids, fin, V.add(V.add(hc, V.mul(hb, -1.1)), V.add(V.mul(up, 0.7), V.mul(fd, 1.3))), Q(V.mul(hb, -1), fd), { w: 1, d: fin?.L || 3 }); }
      put(ids, take('round', 1, 1, 1, [pop]), V.add(V.add(hc, V.mul(hb, -1.15)), V.mul(up, 0.7)), Q(V.mul(hb, -1), up));
    } else if (headType === 'cockpit') {
      const dc = at(Cc, 0.9, -1.7);
      put(ids, take('round', 2, 2, 3, [pop]), dc, Q(fwdC, up));
      put(ids, take('round', 2, 2, 1, [pop]), V.add(dc, V.mul(fwdC, 0.8)), Q(fwdC, up));
      put(ids, take('box', 2, 2, 1, [arm1]), hc, hq);
      put(ids, eyeT, V.add(hc, V.add(V.mul(up, 0.3), V.mul(hb, -0.9))), Q(V.mul(hb, -1), up));
    } else if (headType === 'hoop') {
      put(ids, take('box', 1, 1, 3, [frame2]), hc, hq);
      put(ids, take('round', 1, 1, 1, [arm2]), V.add(hc, V.mul(hb, -0.6)), Q(V.mul(hb, -1), up));
      const hcol = greys.find(c => !/Black/.test(c.name)) || frame;
      chain(ids, at(Cc, 1.3, 1.2, -1.8 * wsc), at(Cc, 4.6, 1.4, 0), at(Cc, 1.3, 1.2, 1.8 * wsc), [hcol], 0);
      plate(ids, take('slope', 2, 2, 3, [arm2]), at(Cc, 1.6, -1.5), up, V.norm(V.add(fwdC, V.mul(up, 0.3))));
    } else if (headType === 'camera') {
      put(ids, take('round', 2, 2, 3, [frame]), hc, Q(hr, up));
      put(ids, eyeT, V.add(hc, V.mul(hb, -1.1)), Q(V.mul(hb, -1), up));
      put(ids, take('box', 2, 1, 1, [arm1]), V.add(hc, V.mul(up, 1.1)), hq, { w: 2, d: 1 });
    } else if (headType === 'knight') {
      put(ids, take('box', 2, 2, 3, [arm2]), hc, hq);
      for (const o of [-0.5, 0.5]) put(ids, take('box', 1, 1, 1, [frame2]), V.add(V.add(hc, V.mul(hb, -1.05)), V.mul(hr, o)), Q(V.mul(hb, -1), up));
      put(ids, eyeT, V.add(V.add(hc, V.mul(hb, -1.1)), V.mul(up, 0.3)), Q(V.mul(hb, -1), up));
      const crest = deco(['spike'], [arm1, pop]); if (crest) put(ids, crest, V.add(hc, V.mul(up, 1.2)), Q(V.norm(V.add(up, V.mul(hb, 0.6))), hb));
    } else {
      put(ids, take('box', 2, 1, 3, [frame2]) || take('box', 2, 2, 3, [frame2]), hc, hq, { w: 2, d: 1 });
      if (headType === 'visor') put(ids, take('box', 2, 1, 1, [pop]), V.add(hc, V.mul(hb, -0.6)), Q(V.mul(hb, -1), up), { w: 2, d: 1 });
      put(ids, eyeT, V.add(V.add(hc, V.mul(hb, -0.75)), V.mul(up, headType === 'cyclops' ? 0.1 : -0.3)), Q(V.mul(hb, -1), up));
      plate(ids, take('slope', 2, 2, 3, [arm1]), V.add(hc, V.add(V.mul(up, 1.1), V.mul(hb, 0.2))), up, V.mul(hb, -1));
    }
    if (arch === 'frame' && rnd() < 0.55) {
      const fin = take('box', 3, 1, 1, [arm1]) || take('box', 2, 1, 1, [arm1]);
      for (const s of [-1, 1]) { const fu = V.norm(V.add(up, V.mul(hr, s * 0.5))); put(ids, fin, V.add(V.add(hc, V.mul(hr, s * 1.1)), V.mul(fu, 1.4)), Q(V.mul(hb, 1), fu), { w: 1, d: fin?.L || 3 }); }
    }
  });
  b.mechStyle = { arch, pod, weapon, headType };
  b.species = 'm' + arch;
  let low = Infinity;
  for (const p of b.pieces) if (p.world) low = Math.min(low, p.world.y - (p.h || 3) * 0.2);
  if (isFinite(low)) for (const p of b.pieces) if (p.world) p.world.y -= low;
  return b.pieces.length >= 30;
}

// ---- Astro bots: slim ball-jointed robots with tapered limbs, big clear eyes and a neon accent ----
function astroBot(b, S, kind) {
  const K = creatureKit(b), { deco, put, run } = K, ball = K.ball;
  const rnd = b.rand, R = (a, c) => a + (c - a) * rnd(), sg = () => (rnd() < 0.5 ? -1 : 1), pk = a => a[Math.floor(rnd() * a.length)];
  const P = b.pal, I = [0, 0, 0, 1], Q = frameQuat, sc = [0.75, 0.85, 0.95, 1.05, 1.2, 1.35, 1.5][S];
  const uniq = arr => [...new Map(arr.filter(Boolean).map(c => [c.id, c])).values()];
  const darks = uniq(b.types.filter(t => /Gray|Grey|Black/.test(t.color.name) && !t.color.trans && t.count >= 3).map(t => t.color));
  const black = darks.find(c => /^Black/.test(c.name)) || darks[0] || P.joint || P.secondary;
  const greyA = darks.find(c => /Dark/.test(c.name) && c.id !== black.id) || darks.find(c => c.id !== black.id) || black;
  const greyB = darks.find(c => c.id !== black.id && c.id !== greyA.id) || greyA;
  const allBlack = rnd() < 0.35, base = allBlack ? black : greyA, base2 = allBlack ? greyA : greyB, dk = black;
  const transCols = uniq(b.types.filter(t => t.color.trans && t.count >= 1 && (t.shape === 'round' || t.shape === 'box')).map(t => t.color));
  const glow = transCols.length ? pk(transCols) : P.accent || P.primary;
  // Exact colour first, then the other greys, so a missing black never turns a limb yellow.
  const take = (shape, L, W, h, cols) => {
    for (const c of [...cols, base, base2, dk]) { const t = c && K.takeX(shape, L, W, h, c); if (t) return t; }
    return K.take(shape, L, W, h, cols);
  };
  const gl = (shape, L, W, h) => { const t = K.takeX(shape, L, W, h, glow); return t; };
  if (!take('round', 1, 1, 3, [base]) || !take('round', 2, 2, 3, [base]) || !take('box', 2, 2, 3, [base])) return false;
  const rod = (ids, a, c, col = base, th = 3) => {
    const len = V.len(V.sub(c, a)); if (len < 0.3) return;
    const d = V.norm(V.sub(c, a)), n = Math.max(1, Math.round(len / (th === 3 ? 1.2 : 0.4)));
    for (let i = 0; i < n; i++) put(ids, take('round', 1, 1, th, [col]), V.add(a, V.mul(d, (i + 0.5) * len / n)), Q(d, [0.01, 0, 1]));
  };
  // Tapered limb: fat 2x2 rounds that shrink to thin 1x1 rounds (the "cone" pieces).
  const cone = (ids, a, c, cols, fat = 0.6, th = 3) => {
    const len = V.len(V.sub(c, a)); if (len < 0.4) return;
    const d = V.norm(V.sub(c, a)), step = th === 3 ? 1.2 : 0.4, n = Math.max(2, Math.round(len / step));
    for (let i = 0; i < n; i++) {
      const t = i < n * fat ? take('round', 2, 2, th, [cols[i % cols.length]]) : take('round', 1, 1, th, [cols[0]]);
      put(ids, t, V.add(a, V.mul(d, (i + 0.5) * len / n)), Q(d, [0.01, 0, 1]));
    }
  };
  const bandRing = (ids, c, axis, col) => put(ids, take('round', 2, 2, 1, [col]), c, Q(axis, [0.01, 0, 1]));
  const eye1 = () => gl('round', 1, 1, 1) || K.take('round', 1, 1, 1, [glow]), eye2 = () => { const t = K.takeX('round', 2, 2, 1, glow); return t && t.color.trans ? t : null; };
  const fingers = (ids, wr, f, side, col = base2, tip = true) => {
    put(ids, take('box', 2, 2, 1, [col]) || take('box', 2, 2, 3, [col]), V.add(wr, V.mul(f, 0.5)), Q(f, side));
    for (const o of [-0.6, 0, 0.6]) {
      put(ids, take('round', 1, 1, 3, [col]), V.add(V.add(wr, V.mul(f, 1.7)), V.mul(side, o)), Q(f, side));
      if (tip && o === 0) put(ids, eye1(), V.add(V.add(wr, V.mul(f, 2.45)), V.mul(side, o)), Q(f, side));
    }
  };
  b.astro = { kind };
  let ok;
  if (kind === 'dog') ok = astroDog(); else if (kind === 'spider') ok = astroSpider(); else ok = astroHuman();
  let low = Infinity;
  for (const p of b.pieces) if (p.world) low = Math.min(low, p.world.y - (p.h || 3) * 0.2);
  if (isFinite(low)) for (const p of b.pieces) if (p.world) p.world.y -= low;
  b.species = 'a' + kind;
  return ok && b.pieces.length >= 30;

  function astroHuman() {
    const tall = R(1.05, 1.3), l1 = 3.6 * sc * tall, l2 = 3.6 * sc * tall, stride = R(0.4, 2.0) * sc, side = sg(), bend = R(0, 0.7) * sc;
    const hipY = 1.5 + (l1 + l2) * 0.93 - bend, P0 = [0, hipY, 0], yaw = R(-0.3, 0.3);
    const legs = {};
    for (const s of [-1, 1]) {
      const fwd = s === side, foot = [s * (1.1 * sc + R(0, 0.5)), 0.2, fwd ? -stride : stride * 0.5], ankle = V.add(foot, [0, 1.5, 0.2]), hip = [s * 1.1 * sc, hipY, 0];
      legs[s] = { foot, ankle, hip, knee: ik(hip, ankle, l1, l2, [s * 0.1, 0, -1]) };
    }
    const lean = R(-0.05, 0.3), up = V.norm(rotX([0, 1, 0], -lean)), back = rotX([0, 0, 1], -lean), right = [1, 0, 0];
    const at = (o, u, bk = 0, r = 0) => V.add(V.add(V.add(o, V.mul(up, u)), V.mul(back, bk)), V.mul(right, r));
    const chestY = 3.4 * sc, Cc = at(P0, chestY), sw = 2.5 * sc;
    run('Build the cone feet', ids => {
      for (const s of [-1, 1]) {
        const L = legs[s], fw = [0, 0, -1];
        put(ids, take('round', 2, 2, 3, [dk]), V.add(L.foot, [0, 0.6, 0.2]), Q([0, 1, 0], [0, 0, 1]));
        put(ids, take('slope', 2, 2, 3, [dk, base]), V.add(L.foot, [0, 0.55, -1.0]), Q([0, 1, 0], [0, 0, 1]));
        if (rnd() < 0.6) put(ids, eye2() || eye1(), V.add(L.foot, [0, -0.05, 0.2]), Q([0, 1, 0], [0, 0, 1]));
        put(ids, take('box', 2, 1, 1, [base2]) || take('box', 1, 1, 1, [base2]), V.add(L.foot, [0, 1.3, 0.35]), Q([0, 1, 0], [0, 0, 1]));
        put(ids, ball(base2), L.ankle, I);
      }
    });
    run('Build the cone shins', ids => {
      for (const s of [-1, 1]) {
        const L = legs[s], d = V.norm(V.sub(L.knee, L.ankle)), fw = V.norm(V.cross([1, 0, 0], d));
        cone(ids, L.ankle, L.knee, [base, base2, base], 0.22);
        // fat part is near the knee: swap by adding collars
        for (const k of [0.45, 0.62, 0.78]) bandRing(ids, V.lerp(L.ankle, L.knee, k), d, k > 0.6 ? base2 : dk);
        if (rnd() < 0.5) put(ids, take('slope', 2, 1, 3, [base2]) || take('slope', 2, 2, 3, [base2]), V.add(V.lerp(L.ankle, L.knee, 0.6), V.mul(fw, 1.0)), Q(d, V.mul(fw, -1)));
        put(ids, ball(base2), L.knee, I);
      }
    });
    run('Build the thin thighs', ids => {
      for (const s of [-1, 1]) {
        const L = legs[s], d = V.norm(V.sub(L.hip, L.knee));
        rod(ids, L.knee, L.hip, dk);
        put(ids, take('box', 1, 2, 3, [base]) || take('box', 2, 2, 3, [base]), V.add(V.lerp(L.knee, L.hip, 0.55), [0, 0, -0.55]), Q(d, [1, 0, 0]));
        put(ids, ball(base2), L.hip, I);
      }
    });
    run('Build the pelvis', ids => {
      put(ids, take('box', 2, 2, 3, [dk]), P0, Q(up, back));
      put(ids, take('round', 2, 2, 1, [base2]), at(P0, -0.7), Q(up, back));
      for (const s of [-1, 1]) put(ids, take('round', 2, 2, 1, [base]), at(P0, 0, 0, s * 1.5), Q([s, 0, 0], up));
      put(ids, ball(base2), at(P0, 1.2), I);
      rod(ids, at(P0, 1.1), at(P0, chestY - 1.2), dk);
    });
    const slim = rnd() < 0.5;
    run('Build the chest', ids => {
      put(ids, take('box', 2, 2, 3, [base]), Cc, Q(up, back));
      put(ids, take('box', 2, 2, 3, [base2]), at(Cc, 1.2), Q(up, back));
      for (const s of [-1, 1]) {
        put(ids, take('box', 1, 2, 3, [dk]) || take('box', 2, 2, 3, [dk]), at(Cc, 1.2, 0, s * 1.8), Q(up, back));
        put(ids, take('slope', 2, 2, 3, [base2]), at(Cc, 0, 0, s * 2.0), Q(V.norm(V.add(up, [0, -2, 0])), back));
      }
      put(ids, take('slope', 2, 2, 3, [base2]), at(Cc, -0.1, -1.4), Q(up, [0, -0.5, -1]));
      const core = eye2() || gl('round', 1, 1, 1);
      put(ids, core, at(Cc, 0.5, -1.05), Q([0, 0, -1], up));
      for (const s of [-1, 1]) { const st = gl('box', 1, 2, 1) || gl('box', 2, 1, 1); if (rnd() < 0.8) put(ids, st, at(Cc, 1.2, -1.05, s * 1.5), Q([0, 0, -1], up)); }
      const vent = take('box', 1, 2, 1, [dk]) || take('box', 2, 1, 1, [dk]);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) put(ids, vent, at(Cc, 0.5 + i * 0.5, -1.05, s * 2.0), Q([0, 0, -1], up), { w: 2, d: 1 });
    });
    const shs = {}; for (const s of [-1, 1]) shs[s] = at(Cc, 1.5, 0, s * sw);
    const stance = pk(['down', 'down', 'baton', 'point']);
    run('Build the thin arms', ids => {
      for (const s of [-1, 1]) {
        const raise = stance === 'baton' && s === side ? 2.0 : stance === 'point' && s === side ? 1.2 : 0;
        const u = V.norm(V.add(V.add(V.mul(right, s * 0.35), V.mul(up, raise ? raise * 0.5 - 0.6 : -1)), V.mul(back, raise ? -0.3 : R(-0.2, 0.2))));
        const el = V.add(shs[s], V.mul(u, 3.0 * sc));
        const f = raise ? V.norm(V.add(V.add(V.mul(up, raise > 1.5 ? 1 : 0.1), V.mul(back, -1.0)), V.mul(right, s * 0.3))) : V.norm(V.add(V.add(V.mul(up, -1), V.mul(back, R(-0.8, 0))), V.mul(right, s * 0.1)));
        const wr = V.add(el, V.mul(f, 2.6 * sc)), fd = V.norm(V.sub(wr, el));
        put(ids, ball(base2), shs[s], I);
        cone(ids, el, shs[s], [base, base2], 0.25);
        put(ids, ball(base2), el, I);
        rod(ids, el, V.add(el, V.mul(fd, 0.9)), dk);
        put(ids, take('round', 2, 2, 3, [dk]), V.add(el, V.mul(fd, 1.9)), Q(fd, [0, 0, 1])); rod(ids, V.add(el, V.mul(fd, 2.5)), V.add(wr, V.mul(fd, -0.2)), base2);
        put(ids, ball(base2), wr, I);
        fingers(ids, V.add(wr, V.mul(fd, 0.4)), fd, V.norm(V.cross(fd, [0, 0, 1])).some(Math.abs) ? V.norm(V.cross(fd, [0, 0, 1])) : [1, 0, 0], base2, true);
        if (raise > 1.5) rod(ids, V.add(wr, V.mul(fd, 1.0)), V.add(wr, V.mul(fd, 1.0 + 6 * sc)), dk);
        shs[s].arm = { el, wr, fd };
      }
      for (const s of [-1, 1]) put(ids, take('round', 2, 2, 1, [base2]), at(Cc, 1.5, 0, s * (sw - 0.9)), Q([s, 0, 0], up));
    });
    const pack = pk(['jet', 'jet', 'wings', 'none']);
    if (pack === 'jet') run('Build the jet pack', ids => {
      const pc = at(Cc, 1.0, 1.9);
      for (let i = 0; i < 2; i++) put(ids, take('round', 2, 2, 3, [dk]), at(pc, i * 1.2 - 0.6, 0, i ? 0.0 : 0), Q(up, back));
      put(ids, eye2() || gl('round', 1, 1, 1), at(pc, 1.25), Q(up, back));
      for (const s of [-1, 1]) put(ids, take('slope', 2, 2, 3, [base]), at(pc, 0.0, 0.2, s * 1.6), Q(up, V.mul(right, -s)));
      const nz = deco(['spike'], [base2]);
      put(ids, take('round', 1, 1, 3, [base2]), at(pc, -1.5), Q(up, back));
      put(ids, nz || take('slope', 2, 2, 3, [base2]), at(pc, -2.2), Q(V.mul(up, -1), back));
      rod(ids, at(Cc, 0.9, 0.9), at(pc, 0, -0.4), dk);
    });
    if (pack === 'wings') run('Build the wings', ids => {
      const wt = gl('box', 4, 1, 1) || gl('box', 2, 1, 1) || K.take('box', 2, 1, 1, [glow]), wl = wt?.L || 2;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const fu = V.norm(V.add(up, V.mul(right, s * (0.35 + i * 0.25))));
        put(ids, wt, at(Cc, 1.6 + i * 0.4 + wl * 0.4, 1.35 + i * 0.25, s * (1.3 + i * 1.0)), Q(back, fu), { w: 1, d: wl });
      }
    });
    run('Build the head', ids => {
      const yawH = R(-0.4, 0.4), hb = rotY(back, yawH), hr = V.cross(up, hb), neck = at(Cc, 2.1), fw = V.mul(hb, -1);
      rod(ids, at(Cc, 1.7), V.add(neck, V.mul(up, 0.6)), dk);
      const hc = V.add(neck, V.mul(up, 1.6)), hq = Q(up, hb);
      put(ids, ball(base2), neck, I);
      put(ids, take('box', 2, 2, 3, [base2]), hc, hq);
      put(ids, take('box', 2, 2, 1, [base]), V.add(hc, V.mul(up, 0.9)), hq);
      const style = pk(['twin', 'twin', 'twin', 'cyclops', 'tri']);
      const e2 = eye2();
      if (style === 'cyclops') put(ids, e2 || eye1(), V.add(V.add(hc, V.mul(fw, 1.05)), V.mul(up, 0.2)), Q(fw, up));
      else if (style === 'tri') for (const o of [-0.6, 0, 0.6]) put(ids, eye1(), V.add(V.add(hc, V.mul(fw, 1.05)), V.add(V.mul(hr, o), V.mul(up, 0.35))), Q(fw, up));
      else for (const o of [-0.5, 0.5]) put(ids, e2 && rnd() < 0.5 ? e2 : eye1(), V.add(V.add(hc, V.mul(fw, 1.05)), V.add(V.mul(hr, o), V.mul(up, 0.25))), Q(fw, up));
      for (const s of [-1, 1]) {
        put(ids, take('round', 2, 2, 1, [dk]), V.add(hc, V.mul(hr, s * 1.05)), Q(V.mul(hr, s), up));
        if (rnd() < 0.7) { const ad = V.norm(V.add(up, V.mul(hr, s * 0.45))); rod(ids, V.add(hc, V.add(V.mul(hr, s * 0.7), V.mul(up, 1.0))), V.add(hc, V.add(V.mul(hr, s * 1.8), V.mul(up, 3.0))), dk); put(ids, take('round', 1, 1, 1, [base2]), V.add(hc, V.add(V.mul(hr, s * 1.9), V.mul(up, 3.2))), Q(ad, hb)); }
      }
      if (rnd() < 0.5) put(ids, take('slope', 2, 2, 3, [dk]), V.add(hc, V.add(V.mul(up, 1.5), V.mul(hb, 0.6))), Q(up, V.mul(hb, -1)));
    });
    b.mechStyle = { arch: 'astro', pod: pack, weapon: stance, headType: 'twin' };
    return true;
  }

  function astroDog() {
    const bodyY = (3.6 + R(0, 0.8)) * sc, len = 3 + (S > 2 ? 1 : 0), zs = []; for (let i = 0; i < len; i++) zs.push((i - (len - 1) / 2) * 2);
    const hy = bodyY, q0 = Q([0, 1, 0], [0, 0, 1]);
    const hips = [], legs = [];
    const front = zs[0], rear = zs[zs.length - 1];
    for (const [z, fr] of [[front, true], [rear, false]]) for (const s of [-1, 1]) {
      const hip = [s * 1.5 * sc, hy - 0.3, z], foot = [s * (1.9 * sc + R(0, 0.6)), 0.2, z + R(-0.8, 0.8)], ankle = V.add(foot, [0, 1.3, 0]), l = 2.8 * sc * (fr ? 1 : 1.05);
      legs.push({ hip, foot, ankle, fr, s, knee: ik(hip, ankle, l, l, [s * 0.35, 0, fr ? 1 : -1]) });
    }
    run('Build the paws', ids => {
      for (const L of legs) {
        put(ids, take('round', 2, 2, 3, [dk]), V.add(L.foot, [0, 0.6, 0]), q0);
        put(ids, take('box', 2, 2, 1, [base2]), V.add(L.foot, [0, 1.3, 0]), q0);
        for (const o of [-0.45, 0.45]) put(ids, take('round', 1, 1, 1, [dk]), V.add(L.foot, [o, 0.05, -1.0]), q0);
        put(ids, ball(base2), L.ankle, I);
      }
    });
    run('Build the legs', ids => {
      for (const L of legs) {
        const dl = V.norm(V.sub(L.knee, L.ankle)), du = V.norm(V.sub(L.hip, L.knee));
        rod(ids, L.ankle, L.knee, dk); put(ids, take('box', 1, 2, 3, [base]) || take('box', 2, 2, 3, [base]), V.lerp(L.ankle, L.knee, 0.5), Q(dl, [1, 0, 0]));
        put(ids, ball(base2), L.knee, I);
        rod(ids, L.knee, L.hip, dk);
        bandRing(ids, V.lerp(L.knee, L.hip, 0.55), du, base2);
        put(ids, take('round', 2, 2, 3, [base2]), V.lerp(L.knee, L.hip, 0.3), Q(du, [0, 0, 1]));
      }
    });
    run('Build the body', ids => {
      zs.forEach((z, i) => {
        put(ids, take('box', 2, 2, 3, [i % 2 ? base : base2]), [0, hy, z], q0);
        put(ids, take('box', 2, 2, 3, [base]), [0, hy + 1.2, z], q0);
        put(ids, take('round', 2, 2, 1, [dk]), [0, hy - 0.9, z], q0);
        for (const s of [-1, 1]) put(ids, take('round', 1, 1, 1, [i % 2 ? dk : base2]), [s * 1.05, hy + 0.2, z], Q([s, 0, 0], [0, 1, 0]));
      });
      for (const s of [-1, 1]) for (const z of [front, rear]) put(ids, take('round', 2, 2, 3, [dk]), [s * 1.5, hy - 0.3, z], Q([s, 0, 0], [0, 1, 0]));
      if (rnd() < 0.7) put(ids, gl('box', 1, 2, 1) || take('box', 1, 2, 1, [base2]), [0, hy + 1.95, 0], q0);
    });
    run('Build the head', ids => {
      const nb = [0, hy + 1.8, front - 1.0], hc = [0, hy + 4.3 * sc, front - 2.4 * sc], fw = [0, -0.1, -1];
      for (const t of [0.2, 0.55, 0.9]) put(ids, take('round', 2, 2, 3, [dk, base]), V.lerp(nb, V.add(hc, [0, -1.2, 0.4]), t), Q(V.norm(V.sub(hc, nb)), [0, 0, 1]));
      put(ids, take('box', 2, 2, 3, [base]), V.add(hc, [0, -0.6, 0.2]), q0);
      put(ids, take('box', 2, 2, 3, [base2]), hc, q0);
      put(ids, take('box', 2, 2, 1, [dk]), V.add(hc, [0, 0.95, 0]), q0);
      put(ids, take('slope', 2, 2, 3, [dk]), V.add(hc, [0, -0.5, -1.7]), Q([0, 1, 0], [0, 0, 1]));
      put(ids, take('round', 1, 1, 3, [dk]), V.add(hc, [0, -0.9, -2.5]), Q([0, 0, -1], [0, 1, 0]));
      const e2 = eye2();
      for (const s of [-1, 1]) {
        put(ids, e2 || eye1(), V.add(hc, [s * 0.65, 0.65, -1.05]), Q([0, 0.2, -1], [0, 1, 0]));
        const ear = V.add(hc, [s * 1.35, 0.7, 0.2]);
        put(ids, ball(base2), ear, I);
        put(ids, take('box', 1, 2, 3, [base]) || take('box', 2, 2, 3, [base]), V.add(ear, [s * 0.8, -1.0, 0]), Q(V.norm([s * 0.7, -1, 0]), [0, 0, 1]));
        put(ids, take('slope', 2, 2, 3, [dk]), V.add(ear, [s * 1.1, -2.2, 0]), Q(V.norm([s * 0.5, -1, 0]), [s, 0, 0]));
      }
    });
    run('Build the tail', ids => {
      const t0 = [0, hy + 0.8, rear + 1.2];
      put(ids, ball(base2), t0, I);
      rod(ids, t0, V.add(t0, [0, 1.8 * sc, 2.2 * sc]), dk);
      put(ids, eye1(), V.add(t0, [0, 2.0 * sc, 2.5 * sc]), Q(V.norm([0, 0.6, 1]), [0, 1, 0]));
    });
    b.mechStyle = { arch: 'astro', pod: 'dog', weapon: 'none', headType: 'dog' };
    return true;
  }

  function astroSpider() {
    const hy = (5.5 + R(0, 1.2)) * sc, Pc = [0, hy, 0], q0 = Q([0, 1, 0], [0, 0, 1]);
    const legs = [];
    for (const z of [-1.2, 1.6]) for (const s of [-1, 1]) {
      const reach = (z < 0 ? R(5.5, 7.5) : R(4.5, 6.5)) * sc, tip = [s * reach, 0.2, z * R(1.8, 3.2)];
      legs.push({ s, z, root: [s * 1.5, hy - 0.4, z * 0.6], tip, mid: [s * (reach * 0.5), hy * 0.55, z * 1.2] });
    }
    run('Build the blade legs', ids => {
      for (const L of legs) {
        const segs = [[L.root, L.mid, 0], [L.mid, L.tip, 1]];
        for (const [a, c, k] of segs) {
          const len = V.len(V.sub(c, a)), d = V.norm(V.sub(c, a)), n = Math.max(2, Math.round(len / 1.15)), side = V.norm(V.cross(d, [0, 0, 1]));
          for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n, p = V.add(a, V.mul(d, (i + 0.5) * len / n)), w = k ? 1 - t * 0.85 : 1;
            const part = k ? (t < 0.45 ? take('box', 2, 2, 3, [i % 2 ? dk : base]) : t < 0.75 ? take('box', 2, 1, 3, [dk]) || take('box', 1, 1, 3, [dk]) : take('round', 1, 1, 3, [dk])) : take('round', 1, 1, 3, [dk]);
            put(ids, part, p, Q(d, side));
          }
        }
        put(ids, ball(base2), L.root, I); put(ids, ball(base2), L.mid, I);
        const tipd = V.norm(V.sub(L.tip, L.mid)), sp = deco(['spike'], [dk, base]);
        put(ids, sp || take('slope', 2, 2, 3, [dk]), V.add(L.tip, V.mul(tipd, 0.5)), Q(tipd, [0, 0, 1]));
        for (const k of [0.3, 0.5]) put(ids, take('box', 2, 1, 1, [base2]) || take('box', 1, 1, 1, [base2]), V.add(V.lerp(L.mid, L.tip, k), [0, 0.9 * (1 - k), 0]), q0);
      }
    });
    run('Build the hips', ids => {
      put(ids, take('box', 2, 2, 3, [dk]), V.add(Pc, [0, -0.3, 0]), q0);
      for (const s of [-1, 1]) put(ids, take('box', 2, 2, 3, [base]), V.add(Pc, [s * 1.2, 0, 0.2]), q0);
      put(ids, take('round', 2, 2, 1, [base2]), V.add(Pc, [0, -1.2, 0]), q0);
    });
    run('Build the torso', ids => {
      const tc = V.add(Pc, [0, 1.8, 0]);
      put(ids, take('box', 2, 2, 3, [base]), tc, q0);
      put(ids, take('box', 2, 2, 3, [dk]), V.add(tc, [0, 1.2, 0]), q0);
      for (const s of [-1, 1]) {
        put(ids, take('slope', 2, 2, 3, [base2]), V.add(tc, [s * 1.9, 1.2, -0.2]), Q([0, 1, 0], [-s, 0, 0]));
        put(ids, take('box', 2, 2, 3, [dk]), V.add(tc, [s * 2.0, 0.2, 0.2]), q0);
      }
      put(ids, eye2() || eye1(), V.add(tc, [0, 0.4, -1.05]), Q([0, 0, -1], [0, 1, 0]));
      for (const o of [-0.6, 0.6]) put(ids, eye1(), V.add(tc, [o, -0.5, -1.05]), Q([0, 0, -1], [0, 1, 0]));
    });
    run('Build the head', ids => {
      const hc = V.add(Pc, [0, 5.4, -0.2]);
      put(ids, ball(base2), V.add(Pc, [0, 4.3, 0]), I);
      put(ids, take('box', 2, 2, 3, [dk]), hc, q0);
      put(ids, take('slope', 2, 2, 3, [dk]), V.add(hc, [0, 1.1, 0.3]), Q([0, 1, 0], [0, 0, 1]));
      for (const o of [-0.75, 0.75]) { put(ids, eye1(), V.add(hc, [o, 0.1, -1.05]), Q([0, 0, -1], [0, 1, 0])); put(ids, eye1(), V.add(hc, [o * 2.0, -0.2, -0.6]), Q([0, 0, -1], [0, 1, 0])); }
      for (const s of [-1, 1]) put(ids, take('round', 2, 2, 3, [base]), V.add(hc, [s * 1.5, -0.2, -0.4]), Q([0, 0, 1], [0, 1, 0]));
    });
    run('Build the claw arms', ids => {
      for (const s of [-1, 1]) {
        const sh = V.add(Pc, [s * 2.6, 3.4, 0]), el = V.add(sh, [s * 1.6 * sc, -1.6, -1.0]), wr = V.add(el, [s * 0.9, -2.4 * sc, -2.0]), fd = V.norm(V.sub(wr, el));
        put(ids, ball(base2), sh, I); rod(ids, sh, el, dk); put(ids, ball(base2), el, I); cone(ids, el, wr, [base, dk], 0.4);
        const side = V.norm(V.cross(fd, [0, 1, 0]));
        put(ids, ball(base2), wr, I); fingers(ids, wr, fd, side, dk, true);
      }
    });
    run('Add the wing blades', ids => {
      const wt = gl('box', 4, 1, 1) || gl('box', 2, 1, 1) || K.take('box', 2, 1, 1, [glow]), wl = wt?.L || 2;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) put(ids, wt, V.add(Pc, [s * (2.0 + wl / 2 + i * wl * 0.85), 4.9 + i * 0.4, 0.3]), Q(V.norm([-s * 0.15, 1, 0]), [s, 0, 0]), { w: 1, d: wl });
    });
    b.mechStyle = { arch: 'astro', pod: 'spider', weapon: 'none', headType: 'spider' };
    return true;
  }
}

// ---- Shared kit for world-placed builds (boats, castles, insects, blasters) ----
function wkit(b) {
  const K = creatureKit(b), { put, run, deco } = K;
  const rnd = b.rand, R = (a, c) => a + (c - a) * rnd(), pk = a => a[Math.floor(rnd() * a.length)];
  const Q = frameQuat, UP = Q([0, 1, 0], [0, 0, 1]), P = b.pal;
  const uniq = arr => [...new Map(arr.filter(Boolean).map(c => [c.id, c])).values()];
  const trans = uniq(b.types.filter(t => t.color.trans && t.count >= 1).map(t => t.color));
  const glow = trans.length ? pk(trans) : P.accent || P.primary;
  const greys = uniq(b.types.filter(t => /Gray|Grey|Black|Tan|Brown|White/.test(t.color.name) && !t.color.trans && t.count >= 3).map(t => t.color));
  const get = (shape, wx, wz, h, cols) => {
    for (const [a, c] of [[wx, wz], [2, 2], [1, 2], [2, 1], [1, 1]]) { const t = K.take(shape, a, c, h, cols); if (t) return [t, a, c]; }
    return [null];
  };
  // Axis-aligned block centred on pos. wx and wz are its footprint in studs.
  const blk = (ids, cols, wx, wz, h, pos, shape = 'box') => { const [t, a, c] = get(shape, wx, wz, h, cols); if (!t) return null; put(ids, t, pos, UP, { w: a, d: c }); return t; };
  // Slope whose sloped face looks toward `face`.
  const slp = (ids, cols, across, along, pos, face) => { const [t, a, c] = get('slope', across, along, 3, cols); if (!t) return null; put(ids, t, pos, Q([0, 1, 0], V.mul(face, -1)), { w: a, d: c }); return t; };
  const axisHint = ax => (Math.abs(ax[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]);
  const rod = (ids, a, c, col, th = 3) => {
    const len = V.len(V.sub(c, a)); if (len < 0.3) return;
    const d = V.norm(V.sub(c, a)), n = Math.max(1, Math.round(len / (th === 3 ? 1.2 : 0.4)));
    for (let i = 0; i < n; i++) put(ids, K.take('round', 1, 1, th, [col]), V.add(a, V.mul(d, (i + 0.5) * len / n)), Q(d, axisHint(d)));
  };
  // Round piece (1x1 or 2x2) standing on `axis`.
  const cyl = (ids, cols, d, h, pos, axis = [0, 1, 0]) => put(ids, K.take('round', d, d, h, cols) || K.take('box', d, d, h, cols), pos, Q(axis, axisHint(axis)));
  const tile = (ids, cols, x0, x1, z0, z1, y, h, shape = 'box', skip) => {
    const nx = Math.max(1, Math.round((x1 - x0) / 2)), nz = Math.max(1, Math.round((z1 - z0) / 2)), ux = (x1 - x0) / nx, uz = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (skip && skip(i, j)) continue;
      blk(ids, [cols[(i + j) % cols.length]], Math.round(ux), Math.round(uz), h, [x0 + ux * (i + 0.5), y, z0 + uz * (j + 0.5)], shape);
    }
  };
  // A run of 1xN bricks laid along z (alongZ) or x.
  const strip = (ids, col, along, a0, len, fixed, y, h) => {
    let c = a0; const end = a0 + len;
    while (c < end - 0.01) {
      const n = end - c >= 4 ? 4 : end - c >= 2 ? 2 : 1;
      blk(ids, [col], along === 'z' ? 1 : n, along === 'z' ? n : 1, h, along === 'z' ? [fixed, y, c + n / 2] : [c + n / 2, y, fixed]);
      c += n;
    }
  };
  return { K, put, run, deco, rnd, R, pk, Q, UP, P, uniq, glow, greys, get, blk, slp, rod, cyl, tile, strip, take: K.take, ball: K.ball };
}

// ---- Boats: curved brick hulls, five kinds ----
function brickBoat(b, S) {
  const k = wkit(b), { blk, slp, rod, cyl, tile, strip, run, put, rnd, R, pk, glow, P, UP, Q, greys, take } = k;
  const style = globalThis.__boat || ['sail', 'galleon', 'tug', 'speed', 'viking'][(Math.imul(CSEED ^ 0x51ed, 0x85ebca6b) >>> 9) % 5];
  const L = 2 * Math.round(1.3 * Z({ sail: [8, 10, 12, 14, 16, 18, 20], galleon: [10, 12, 14, 16, 18, 20, 22], tug: [8, 10, 10, 12, 14, 16, 18], speed: [8, 10, 10, 12, 14, 16, 18], viking: [10, 12, 14, 16, 18, 20, 22] }[style], S) / 2);
  const W = 2 * Math.round(Z(style === 'speed' ? [4, 4, 4, 4, 6, 6, 6] : [4, 4, 4, 6, 6, 6, 8], S) / 2);
  const hc = style === 'speed' ? 2 : Z(style === 'galleon' ? [2, 3, 3, 4, 4, 5, 5] : [2, 2, 2, 3, 3, 4, 4], S);
  const hullC = P.primary, trim = P.secondary || hullC, dark = greys.find(c => /Black|Dark/.test(c.name)) || P.joint || trim, white = greys.find(c => /White/.test(c.name)) || P.secondary || trim, deckC = greys.find(c => /Tan|Brown/.test(c.name)) || P.joint || trim, acc = P.accent || trim;
  const prof = (z, c) => {
    const u = z / (L / 2);
    const f = style === 'viking' ? Math.max(0.2, 1 - Math.abs(u) ** 2.2) : u < -0.25 ? Math.max(0.2, 1 - ((-u - 0.25) / 0.75) ** 1.4) : u > 0.8 ? 0.85 : 1;
    return (W / 2) * f * (0.75 + 0.25 * (hc > 1 ? c / (hc - 1) : 1));
  };
  const xs = [], zs = [];
  for (let i = 0; i < W / 2; i++) xs.push(-W / 2 + 1 + 2 * i);
  for (let j = 0; j < L / 2; j++) zs.push(-L / 2 + 1 + 2 * j);
  const inC = (x, z, c) => zs.length && Math.abs(x) <= prof(z, c) + 0.01 && z >= -L / 2 && z <= L / 2;
  const deckClosed = style !== 'sail' && style !== 'viking';
  const deckY = hc * 1.2 + (deckClosed ? 0.4 : 0), sternZ = L / 2, bowZ = -L / 2;
  run('Build the hull', ids => {
    for (let c = 0; c < hc; c++) for (const x of xs) for (const z of zs) {
      if (!inC(x, z, c)) continue;
      const edge = !(inC(x - 2, z, c) && inC(x + 2, z, c) && inC(x, z - 2, c) && inC(x, z + 2, c));
      if (c > 0 && !edge) continue;
      blk(ids, [c === hc - 1 && hc > 1 ? trim : c === 0 && hc > 2 ? dark : hullC], 2, 2, 3, [x, (c + 0.5) * 1.2, z]);
    }
    // Pointed bow: a slope on the very tip.
    const tip = zs.find(z => inC(0.01, z, hc - 1) || inC(1, z, hc - 1));
    if (tip !== undefined && style !== 'viking') for (const x of xs) if (inC(x, tip, hc - 1) && !inC(x, tip - 2, hc - 1)) slp(ids, [hullC], 2, 2, [x, (hc - 0.5) * 1.2, tip - 2], [0, 0, -1]);
  });
  if (deckClosed) run('Lay the deck', ids => { for (const x of xs) for (const z of zs) if (inC(x, z, hc - 1)) blk(ids, [deckC], 2, 2, 1, [x, hc * 1.2 + 0.2, z]); });
  const rowZ = (ids, col, x, z0, len, y) => strip(ids, col, 'z', z0, len, x, y, 3);
  const rowX = (ids, col, z, x0, len, y) => strip(ids, col, 'x', x0, len, z, y, 3);
  const mast = (ids, x, z, h, col = dark) => rod(ids, [x, deckY, z], [x, deckY + h, z], col);
  const flag = (ids, x, y, z, col = acc, s = 0) => { blk(ids, [col], 1, 2, 1, [x, y, z + 0.5 + s]); cyl(ids, [dark], 1, 1, [x, y + 0.4, z + s]); };
  if (style === 'sail') {
    const mh = L * 0.72, mz = bowZ + L * 0.38, n = Math.max(3, Math.floor(mh / 1.2) - 1);
    run('Step the mast and boom', ids => {
      mast(ids, 0, mz, mh); flag(ids, 0, deckY + mh + 0.2, mz);
      rod(ids, [0, deckY + 1.0, mz + 0.4], [0, deckY + 1.0, sternZ - 0.6], dark);
      if (rnd() < 0.7) { const cz = sternZ - 3; for (const x of [-1, 1]) if (inC(x, cz, hc - 1)) { blk(ids, [trim], 2, 2, 3, [x, deckY + 0.6, cz]); blk(ids, [trim], 2, 2, 3, [x, deckY + 1.8, cz]); } blk(ids, [hullC], 2, 2, 1, [0, deckY + 2.6, cz]); }
    });
    run('Hoist the sails', ids => {
      const aft = (sternZ - 1 - mz) * 0.92, fore = (mz - bowZ - 1) * 0.85;
      for (let r = 0; r < n; r++) {
        const y = deckY + 1.7 + r * 1.2, f = 1 - r / (n + 0.5);
        if (y + 0.6 > deckY + mh) break;
        rowZ(ids, white, 0, mz + 0.5, Math.max(1, Math.round(aft * f)), y);
        if (r < n - 1) rowZ(ids, r % 2 ? trim : white, 0, mz - 0.5 - Math.max(1, Math.round(fore * (1 - r / (n - 0.2)))), Math.max(1, Math.round(fore * (1 - r / (n - 0.2)))), y);
      }
    });
  } else if (style === 'galleon') {
    const mh = L * 0.62, ms = [[bowZ + L * 0.33, 1], [bowZ + L * 0.66, 0.75]];
    run('Build the stern castle', ids => {
      const z0 = sternZ - 5;
      for (let c = hc; c < hc + 2; c++) for (const x of xs) for (const z of zs) {
        if (z < z0 || !inC(x, z, hc - 1)) continue;
        const edge = !(inC(x - 2, z, hc - 1) && inC(x + 2, z, hc - 1) && z + 2 <= sternZ && z - 2 >= z0 - 0.01);
        if (!edge) continue;
        const glass = c === hc + 0 && z > sternZ - 2 && rnd() < 0.8;
        if (glass) { blk(ids, [glow], 2, 1, 3, [x, (c + 0.5) * 1.2, z + 0.5]); blk(ids, [trim], 2, 1, 3, [x, (c + 0.5) * 1.2, z - 0.5]); } else blk(ids, [c === hc + 1 ? trim : hullC], 2, 2, 3, [x, (c + 0.5) * 1.2, z]);
      }
      for (const x of xs) for (const z of zs) if (z >= z0 && inC(x, z, hc - 1)) blk(ids, [deckC], 2, 2, 1, [x, (hc + 2) * 1.2 + 0.2, z]);
    });
    run('Raise the masts and square sails', ids => {
      for (const [mz, sc] of ms) {
        const h = mh * sc; mast(ids, 0, mz, h);
        const tiers = Math.max(2, Math.round(h / 4.6));
        for (let t = 0; t < tiers; t++) {
          const y0 = deckY + 1.2 + t * (h - 2) / tiers, wd = Math.max(2, 2 * Math.round((W + 2) * (1 - t * 0.2) / 2));
          rod(ids, [-wd / 2 - 0.5, y0 + 3.6 / tiers * 0.0 + 3.2, mz], [wd / 2 + 0.5, y0 + 3.2, mz], dark);
          for (let r = 0; r < 2; r++) rowX(ids, r ? white : t % 2 ? trim : white, mz - 0.5 - Math.sin(t) * 0.2, -wd / 2, wd, y0 + 0.6 + r * 1.2);
        }
        cyl(ids, [dark], 2, 1, [0, deckY + h + 0.2, mz]); flag(ids, 0, deckY + h + 0.6, mz, acc, 0.5);
      }
      rod(ids, [0, deckY + 0.8, bowZ + 1], [0, deckY + 2.6, bowZ - 3], dark);
    });
    run('Add the cannons', ids => {
      for (const z of zs) { if (z < bowZ + 3 || z > sternZ - 6) continue; for (const s of [-1, 1]) { const x = s * (prof(z, 1) + 0.9); put(ids, take('round', 1, 1, 3, [dark]), [x, 1.8, z], Q([1, 0, 0], [0, 1, 0])); put(ids, take('round', 1, 1, 1, [P.accent || dark]), [x + s * 0.8, 1.8, z], Q([s, 0, 0], [0, 1, 0])); } }
    });
  } else if (style === 'tug') {
    run('Build the cabin', ids => {
      const cz = sternZ - 3, wallH = Z([1, 1, 2, 2, 2, 2, 3], S) + 1;
      for (let c = 0; c < wallH; c++) for (const x of [-1, 1]) for (const dz of [-2, 0]) {
        const z = cz + dz, out = [[x, 0], [0, dz < 0 ? -1 : 1]];
        if (!inC(x, z, hc - 1)) continue;
        const front = dz < 0, win = c === 1 || (c === 0 && wallH === 1);
        if (win && front) { blk(ids, [glow], 2, 1, 3, [x, deckY + (c + 0.5) * 1.2, z - 0.5]); blk(ids, [white], 2, 1, 3, [x, deckY + (c + 0.5) * 1.2, z + 0.5]); }
        else blk(ids, [c === wallH - 1 ? trim : white], 2, 2, 3, [x, deckY + (c + 0.5) * 1.2, z]);
      }
      const ry = deckY + wallH * 1.2 + 0.2;
      for (const x of [-1, 1]) for (const dz of [-2, 0]) blk(ids, [hullC], 2, 2, 1, [x, ry, cz + dz]);
      cyl(ids, [dark, trim], 2, 3, [0, ry + 0.8, cz - 1]); cyl(ids, [acc], 2, 3, [0, ry + 2.0, cz - 1]); cyl(ids, [dark], 2, 1, [0, ry + 2.8, cz - 1]);
      cyl(ids, [white], 2, 1, [W / 2 + 0.2, deckY + 1.0, cz], [1, 0, 0]);
      put(ids, take('round', 1, 1, 1, [glow]), [0, ry + 0.6, cz + 1.3], Q([0, 1, 0], [0, 0, 1]));
    });
    run('Add the fenders and winch', ids => {
      for (const x of xs) if (inC(x, bowZ + 1, 0)) cyl(ids, [dark], 2, 1, [x, 0.6, zs[0] - 1.2], [0, 0, -1]);
      mast(ids, 0, bowZ + 3, 4); cyl(ids, [acc], 2, 1, [0, deckY + 0.6, bowZ + 4]);
    });
  } else if (style === 'speed') {
    run('Add the windshield and seats', ids => {
      const wz = bowZ + L * 0.42;
      for (const x of xs) if (inC(x, wz, hc - 1)) { slp(ids, [glow], 2, 2, [x, deckY + 0.6, wz], [0, 0, -1]); }
      for (const x of xs) for (const z of [wz + 3, wz + 5]) if (inC(x, z, hc - 1) && z < sternZ - 1) { blk(ids, [dark], 2, 2, 3, [x, deckY + 0.6, z]); blk(ids, [trim], 1, 2, 3, [x, deckY + 1.8, z + 0.5]); }
      for (const s of [-1, 1]) strip(ids, acc, 'z', bowZ + 3, L - 6, s * (W / 2 - 0.5), deckY + 0.2, 1);
    });
    run('Add the outboard engines', ids => {
      for (const x of W > 4 ? [-2, 2] : [0]) { blk(ids, [dark], 2, 2, 3, [x, deckY + 0.6, sternZ + 1]); put(ids, take('round', 1, 1, 3, [dark]), [x, deckY - 0.5, sternZ + 2.0], Q([0, 1, 0], [0, 0, 1])); rod(ids, [x, deckY - 1.0, sternZ + 2.0], [x, 0.4, sternZ + 2.0], dark); cyl(ids, [trim], 2, 1, [x, 0.2, sternZ + 2.0], [0, 0, 1]); }
      slp(ids, [trim], 2, 2, [0, deckY + 1.2, sternZ - 0.4], [0, 0, 1]);
    });
  } else {
    run('Raise the dragon prow and stern', ids => {
      const px = (z, c) => prof(z, c);
      for (const [z, dir] of [[bowZ, -1], [sternZ, 1]]) {
        const z0 = z - dir * 1.2;
        for (let i = 0; i < 4; i++) blk(ids, [i % 2 ? trim : hullC], 2, 2, 3, [0, deckY + (i + 0.5) * 1.2 + 0.1, z0 + dir * i * 0.45]);
        slp(ids, [trim], 2, 2, [0, deckY + 4.8 + 0.6, z0 + dir * 1.8], [0, 0, dir]);
        if (dir < 0) {
          blk(ids, [hullC], 2, 2, 3, [0, deckY + 6.0 + 0.6, z0 - 0.4]);
          for (const s of [-1, 1]) put(ids, take('round', 1, 1, 1, [glow]), [s * 0.5, deckY + 6.8, z0 - 1.45], Q([0, 0, -1], [0, 1, 0]));
          slp(ids, [dark], 2, 2, [0, deckY + 6.0 + 0.6, z0 - 2.2], [0, 0, -1]);
          for (const s of [-1, 1]) rod(ids, [s * 0.9, deckY + 7.0, z0 - 0.2], [s * 1.6, deckY + 8.6, z0 + 0.6], trim);
        }
      }
    });
    run('Hang the shields and oars', ids => {
      let i = 0;
      for (const z of zs) { if (Math.abs(z) > L / 2 - 2) continue; for (const s of [-1, 1]) { const x = s * (prof(z, hc - 1) + 0.15); cyl(ids, [i % 2 ? acc : white], 2, 1, [x, hc * 1.2 - 0.4, z], [s, 0, 0]); rod(ids, [s * (prof(z, hc - 1) - 0.4), hc * 1.2 + 0.4, z + 1.0], [s * (prof(z, hc - 1) + 3.0), 0.6, z + 1.6], dark); } i++; }
    });
    run('Raise the mast and striped sail', ids => {
      const mh = L * 0.5; mast(ids, 0, 0, mh); rod(ids, [-W / 2 - 1.5, deckY + mh - 1.4, 0], [W / 2 + 1.5, deckY + mh - 1.4, 0], dark);
      const wd = W + 2;
      for (let r = 0; r < Math.max(2, Math.floor((mh - 2.6) / 1.2)); r++) rowX(ids, r % 2 ? white : acc, -0.3, -wd / 2, wd, deckY + 0.7 + r * 1.2);
      flag(ids, 0, deckY + mh + 0.2, 0);
      for (const s of [-1, 1]) blk(ids, [deckC], 1, 2, 3, [s * 0.5, deckY + 0.6, 2.2]);
    });
  }
  b.species = 'boat_' + style;
  b.noFinish = true;
  let low = Infinity;
  for (const p of b.pieces) if (p.world) low = Math.min(low, p.world.y - (p.h || 3) * 0.2);
  if (isFinite(low)) for (const p of b.pieces) if (p.world) p.world.y -= low;
  return b.pieces.length >= 20;
}

// ---- Castles: round towers, curtain walls, gatehouses, cone roofs ----
function brickCastle(b, S) {
  const k = wkit(b), { blk, slp, rod, cyl, run, put, rnd, glow, P, Q, greys, take } = k, K2 = k.K;
  const style = globalThis.__castle || ['keep', 'tower', 'fortress'][(Math.imul(CSEED ^ 0x2c1b, 0x85ebca6b) >>> 8) % 3];
  const stone = greys.filter(c => /Gray|Grey|Tan|White/.test(c.name)), s1 = stone[0] || P.secondary || P.primary, s2 = stone[1] || s1;
  const roofC = P.primary, flagC = P.accent || P.secondary || roofC, dark = greys.find(c => /Black|Dark/.test(c.name)) || s2;
  const H = Z([3, 4, 5, 6, 7, 8, 9], S);
  const ringPts = (cx, cz, r, n) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i * 2 * Math.PI / n) * r, cz + Math.sin(i * 2 * Math.PI / n) * r]);
  const col = (c, i) => ((c + i) & 1 ? s2 : s1);
  // Round tower: a ring of 2x2 round bricks with arrow slits, battlements and an optional cone roof.
  const tower = (ids, cx, cz, r, courses, roof = true) => {
    const pts = ringPts(cx, cz, r, Math.max(8, Math.round(2 * Math.PI * r / 1.7)));
    for (let c = 0; c < courses; c++) pts.forEach(([x, z], i) => {
      if (c % 3 === 1 && i % 3 === 0) put(ids, K2.takeX('round', 1, 1, 3, glow) || take('round', 1, 1, 3, [dark]), [x, (c + 0.5) * 1.2, z], Q([0, 1, 0], [0, 0, 1]));
      else cyl(ids, [col(c, i)], 2, 3, [x, (c + 0.5) * 1.2, z]);
    });
    const ty = courses * 1.2;
    pts.forEach(([x, z], i) => { cyl(ids, [s2], 2, 1, [x, ty + 0.2, z]); if (!roof && i % 2 === 0) cyl(ids, [col(1, i)], 2, 3, [x, ty + 1.0, z]); });
    if (roof) {
      pts.forEach(([x, z]) => cyl(ids, [roofC], 2, 3, [cx + (x - cx) * 0.8, ty + 1.0, cz + (z - cz) * 0.8]));
      pts.filter((_, i) => i % 2 === 0).forEach(([x, z]) => cyl(ids, [roofC], 2, 3, [cx + (x - cx) * 0.4, ty + 2.2, cz + (z - cz) * 0.4]));
      cyl(ids, [roofC], 2, 3, [cx, ty + 3.4, cz]); rod(ids, [cx, ty + 4.0, cz], [cx, ty + 5.8, cz], dark);
      blk(ids, [flagC], 2, 1, 1, [cx + 1.0, ty + 5.4, cz]);
    }
  };
  // Straight wall of 2x2 bricks with merlons; `gap` leaves a gateway.
  const wall = (ids, x0, z0, x1, z1, courses, gap) => {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 2)), dx = (x1 - x0) / n, dz = (z1 - z0) / n;
    for (let i = 0; i <= n; i++) {
      const x = x0 + dx * i, z = z0 + dz * i, g = gap && gap(i, n);
      for (let c = 0; c < courses; c++) if (!(g && c < 3)) blk(ids, [col(c, i)], 2, 2, 3, [x, (c + 0.5) * 1.2, z]);
      blk(ids, [s1], 2, 2, 1, [x, courses * 1.2 + 0.2, z]);
      if (i % 2 === 0) blk(ids, [s2], 2, 2, 3, [x, courses * 1.2 + 1.0, z]);
    }
  };
  // Square keep with window rows and a stepped hip roof.
  const keep = (ids, cx, cz, nx, nz, courses) => {
    const cell = (i, j, a, d) => [cx + (i - (a - 1) / 2) * 2, cz + (j - (d - 1) / 2) * 2];
    for (let c = 0; c < courses; c++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (!(i === 0 || j === 0 || i === nx - 1 || j === nz - 1)) continue;
      const [x, z] = cell(i, j, nx, nz), y = (c + 0.5) * 1.2, front = j === 0 && i > 0 && i < nx - 1;
      if (c % 3 === 1 && front) { blk(ids, [glow], 2, 1, 3, [x, y, z - 0.5]); blk(ids, [s1], 2, 1, 3, [x, y, z + 0.5]); }
      else blk(ids, [col(c, i + j)], 2, 2, 3, [x, y, z]);
    }
    const ty = courses * 1.2;
    let a = nx, d = nz, ry = ty;
    while (a >= 1 && d >= 1) {
      for (let i = 0; i < a; i++) for (let j = 0; j < d; j++) {
        const edge = i === 0 || j === 0 || i === a - 1 || j === d - 1, [x, z] = cell(i, j, a, d);
        if (edge) slp(ids, [roofC], 2, 2, [x, ry + 0.6, z], i === 0 ? [-1, 0, 0] : i === a - 1 ? [1, 0, 0] : j === 0 ? [0, 0, -1] : [0, 0, 1]);
        else blk(ids, [roofC], 2, 2, 3, [x, ry + 0.6, z]);
      }
      ry += 1.2; a -= 2; d -= 2;
    }
    rod(ids, [cx, ry + 0.2, cz], [cx, ry + 2.0, cz], dark); blk(ids, [flagC], 2, 1, 1, [cx + 1.0, ry + 1.7, cz]);
  };
  if (style === 'tower') {
    const courses = H * 2 + 2, r = [2.4, 2.6, 3.0, 3.3, 3.6, 3.9, 4.2][S];
    run('Build the base wall', ids => { ringPts(0, 0, r + 2.6, 12).forEach(([x, z], i) => { cyl(ids, [s2], 2, 3, [x, 0.6, z]); cyl(ids, [s1], 2, 1, [x, 1.4, z]); if (i % 2 === 0) cyl(ids, [s1], 2, 3, [x, 2.2, z]); }); });
    run('Build the tower', ids => tower(ids, 0, 0, r, courses, false));
    run('Add the balcony and spire roof', ids => {
      const ty = courses * 1.2 + 0.4;
      for (const [x, z] of ringPts(0, 0, r + 1.2, 10)) cyl(ids, [s1], 2, 1, [x, ty - 0.2, z]);
      ringPts(0, 0, r + 1.2, 10).forEach(([x, z], i) => { if (i % 2 === 0) cyl(ids, [dark], 1, 3, [x, ty + 0.6, z]); });
      for (const [x, z] of ringPts(0, 0, r - 0.5, Math.round(2 * Math.PI * (r - 0.5) / 1.7))) cyl(ids, [roofC], 2, 3, [x, ty + 0.8, z]);
      for (const [x, z] of ringPts(0, 0, r * 0.45, 6)) cyl(ids, [roofC], 2, 3, [x, ty + 2.0, z]);
      cyl(ids, [roofC], 2, 3, [0, ty + 3.2, 0]); rod(ids, [0, ty + 3.8, 0], [0, ty + 6.2, 0], dark); blk(ids, [flagC], 2, 1, 1, [1.0, ty + 5.8, 0]);
    });
  } else if (style === 'keep') {
    const nx = Z([3, 3, 3, 4, 4, 5, 5], S), nz = Z([3, 3, 3, 3, 4, 4, 5], S), X = nx + 1, Zc = nz + 1;
    run('Build the corner towers', ids => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(ids, sx * X, sz * Zc, 1.7, H + 1); });
    run('Build the curtain walls', ids => {
      wall(ids, -X + 2, -Zc, X - 2, -Zc, H - 1, (i, n) => i === Math.round(n / 2)); wall(ids, -X + 2, Zc, X - 2, Zc, H - 1);
      wall(ids, -X, -Zc + 2, -X, Zc - 2, H - 1); wall(ids, X, -Zc + 2, X, Zc - 2, H - 1);
    });
    run('Raise the central keep', ids => keep(ids, 0, 0, Math.max(2, nx - 1), Math.max(2, nz - 1), H + 2));
  } else {
    const nx = Z([3, 3, 4, 4, 5, 6, 6], S), nz = Z([3, 3, 3, 4, 4, 5, 6], S), X = nx * 2, Zc = nz * 2;
    run('Build the corner towers', ids => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(ids, sx * X, sz * Zc, 2.0, H + 2); });
    run('Build the gatehouse and walls', ids => {
      wall(ids, -X + 3, -Zc, X - 3, -Zc, H, (i, n) => Math.abs(i - n / 2) < 0.6); wall(ids, -X + 3, Zc, X - 3, Zc, H);
      wall(ids, -X, -Zc + 3, -X, Zc - 3, H); wall(ids, X, -Zc + 3, X, Zc - 3, H);
      for (const sx of [-1, 1]) for (let c = H; c < H + 2; c++) blk(ids, [col(c, 0)], 2, 2, 3, [sx * 2.0, (c + 0.5) * 1.2, -Zc]);
      slp(ids, [s1], 2, 2, [0, 3 * 1.2 + 0.6, -Zc - 0.6], [0, 0, -1]);
    });
    run('Add the inner keep', ids => keep(ids, 0, Zc * 0.25, 2, 2, H + 1));
  }
  b.species = 'castle_' + style;
  b.noFinish = true;
  return b.pieces.length >= 30;
}

// ---- Insects: segmented bodies, six jointed legs, antennae and wings ----
const INSECTS = ['ant', 'beetle', 'ladybug', 'bee', 'butterfly', 'dragonfly', 'mantis', 'grasshopper'];
function brickInsect(b, S) {
  const k = wkit(b), { K, blk, slp, rod, cyl, run, put, rnd, R, pk, glow, P, Q, greys, take, ball, uniq } = k;
  const sp = globalThis.__insect && INSECTS.includes(globalThis.__insect) ? globalThis.__insect : INSECTS[(Math.imul(CSEED ^ 0x7a3d, 0x85ebca6b) >>> 7) % INSECTS.length];
  const sc = [0.75, 0.85, 0.95, 1.05, 1.2, 1.35, 1.5][S], I = [0, 0, 0, 1];
  const byName = rx => uniq(b.types.filter(t => rx.test(t.color.name) && !t.color.trans && t.count >= 2).map(t => t.color))[0];
  const dark = byName(/^Black/) || greys.find(c => /Dark/.test(c.name)) || P.joint || P.secondary, white = byName(/White/) || P.secondary;
  const mainC = sp === 'ladybug' ? byName(/Red/) || P.primary : sp === 'bee' ? byName(/Yellow|Orange/) || P.primary : sp === 'ant' ? byName(/Brown|Dark Red|Reddish/) || dark : P.primary;
  const second = sp === 'bee' ? dark : P.secondary || mainC, accent = P.accent || second;
  const F0 = K.frameOf(0, 0);
  const blob = (ids, c, Rr, cols, opt) => K.blob(ids, c, Rr.map(v => v * sc), F0, cols, opt);
  const eye = (ids, pos, n, big) => { const t = big ? K.takeX('round', 2, 2, 1, glow) || take('round', 2, 2, 1, [dark]) : take('round', 1, 1, 1, [dark, white]); put(ids, t, pos, Q(n, [0, 1, 0])); };
  const legs = (ids, hipZs, hipY, hipW, reach, l1, l2, col, thick, splay = 0.3) => {
    hipZs.forEach((z, idx) => {
      for (const s of [-1, 1]) {
        const hip = [s * hipW, hipY, z], foot = [s * (hipW + reach * (1 - 0.12 * Math.abs(idx - 1))), 0.2, z + (idx - (hipZs.length - 1) / 2) * 1.2 * splay * 3], ankle = V.add(foot, [0, 0.7, 0]);
        const knee = ik(hip, ankle, l1 * sc, l2 * sc, [s * 0.4, 1, 0]);
        K.bone(ids, hip, knee, [col], !thick); put(ids, ball(col), knee, I); K.bone(ids, knee, ankle, [col], true);
        put(ids, take('round', 1, 1, 1, [dark]), foot, Q([0, 1, 0], [0, 0, 1]));
      }
    });
  };
  const antennae = (ids, hc, club, len = 3) => {
    for (const s of [-1, 1]) {
      const p0 = V.add(hc, [s * 0.5, 0.6, -1.0]), p2 = V.add(p0, [s * 1.4 * sc, len * sc, -2.4 * sc]);
      K.chain(ids, p0, V.add(p0, [s * 0.4, len * 0.9 * sc, -1.0 * sc]), p2, [dark], 0);
      if (club) put(ids, take('round', 1, 1, 3, [accent]), V.add(p2, [0, 0.4, -0.2]), Q([0, 1, 0], [0, 0, 1]));
    }
  };
  const panel = (ids, root, spanDir, chordDir, span, chord, cols, shape, rim = true) => {
    let nrm = V.norm(V.cross(chordDir, spanDir)); if (nrm[1] < 0) nrm = V.mul(nrm, -1);
    const n = Math.max(1, Math.round(span / 2));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, wd = chord * (shape ? shape(t) : 1), m = Math.max(1, Math.round(wd / 2));
      for (let j = 0; j < m; j++) {
        const off = (j - (m - 1) / 2) * 2, pos = V.add(V.add(root, V.mul(spanDir, t * span)), V.mul(chordDir, off));
        const edge = rim && (i === n - 1 || j === 0 || j === m - 1);
        put(ids, take('box', 2, 2, 1, [edge ? cols[1] || cols[0] : cols[0]]), pos, Q(nrm, spanDir));
      }
    }
    return nrm;
  };
  const legH = { ant: 3.4, beetle: 2.2, ladybug: 1.8, bee: 2.6, butterfly: 2.6, dragonfly: 2.4, mantis: 3.6, grasshopper: 2.6 }[sp] * sc;
  const bodyY = legH + 1.0, thZ = 0;
  let headC;
  run('Build the legs', ids => {
    const thick = sp === 'beetle' || sp === 'ladybug';
    const hz = sp === 'dragonfly' ? [-1.4, -0.4, 0.6] : sp === 'mantis' ? [0.4, 1.4, 2.4] : [-1.2, 0.2, 1.6];
    const hw = sp === 'ladybug' ? 2.2 : sp === 'beetle' ? 2.2 : 1.3;
    const reach = { ant: 3.8, beetle: 2.2, ladybug: 1.6, bee: 2.6, butterfly: 2.2, dragonfly: 1.8, mantis: 3.2, grasshopper: 2.4 }[sp];
    if (sp === 'grasshopper') {
      legs(ids, [-1.4, -0.2], bodyY - 0.4, 1.2, 2.2, 2.8, 2.8, dark, false);
      for (const s of [-1, 1]) {
        const hip = [s * 1.5, bodyY, 1.4], knee = [s * 2.8 * sc, bodyY + 2.2 * sc, 4.2 * sc], ankle = [s * 3.2 * sc, 0.9, 0.2];
        K.bone(ids, hip, knee, [mainC, dark], false); put(ids, ball(dark), knee, I); K.bone(ids, knee, ankle, [dark], true);
        put(ids, take('round', 1, 1, 1, [dark]), [s * 3.2 * sc, 0.2, 0.2], Q([0, 1, 0], [0, 0, 1]));
      }
    } else if (sp === 'mantis') legs(ids, [hz[1], hz[2]], bodyY - 0.6, 1.2, 3.0, 3.6, 3.8, mainC, false, 0.6);
    else legs(ids, hz, bodyY - 0.5, hw, reach, legH * 0.95, legH * 1.1, sp === 'ant' || sp === 'butterfly' || sp === 'dragonfly' ? dark : mainC === dark ? second : dark, thick);
  });
  run('Build the body', ids => {
    if (sp === 'ant') {
      blob(ids, [0, bodyY, 0], [1.6, 1.4, 2.4], { main: mainC, stripe: dark });
      blob(ids, [0, bodyY + 0.6, 4.4 * sc], [2.2, 2.0, 3.0], { main: mainC, belly: dark });
      blob(ids, [0, bodyY + 0.4, -4.0 * sc], [1.4, 1.4, 1.6], { main: mainC });
      headC = [0, bodyY + 0.4, -4.0 * sc];
    } else if (sp === 'beetle') {
      blob(ids, [0, bodyY, -1.2 * sc], [2.4, 1.5, 2.0], { main: dark });
      blob(ids, [0, bodyY + 1.0, 1.8 * sc], [3.4, 2.0, 4.2], { main: mainC, stripe: second });
      for (const s of [-1, 1]) put(ids, take('slope', 2, 2, 3, [mainC]), [s * 3.0 * sc, bodyY + 0.6, 6.4 * sc], Q([0, 1, 0], [0, 0, 1]));
      blob(ids, [0, bodyY + 0.2, -4.0 * sc], [1.4, 1.2, 1.4], { main: dark });
      headC = [0, bodyY + 0.2, -4.0 * sc];
    } else if (sp === 'ladybug') {
      const c = [0, bodyY + 0.4, 0.8], Rr = [3.6 * sc, 2.2 * sc, 3.6 * sc];
      blob(ids, c, [3.6, 2.2, 3.6], { main: mainC });
      const nx = Math.ceil(Rr[0] / 2), ny = Math.ceil(Rr[1] / 1.2), nz = Math.ceil(Rr[2] / 2), inside = (i, j, kk) => (i * 2 / Rr[0]) ** 2 + (j * 1.2 / Rr[1]) ** 2 + (kk * 2 / Rr[2]) ** 2 <= 1.05;
      for (const [i, kk] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, 2], [0, -2]]) { let jm = -ny; for (let j = -ny; j <= ny; j++) if (inside(i, j, kk)) jm = j; if (inside(i, jm, kk)) put(ids, take('round', 2, 2, 1, [dark]), [c[0] + i * 2, c[1] + jm * 1.2 + 0.8, c[2] + kk * 2], Q([0, 1, 0], [0, 0, 1])); }
      blk(ids, [dark], 2, 2, 3, [0, bodyY + 0.2, -3.8 * sc]); blk(ids, [dark], 2, 2, 1, [0, bodyY + 1.1, -3.8 * sc]);
      headC = [0, bodyY + 0.2, -3.8 * sc];
    } else if (sp === 'bee') {
      blob(ids, [0, bodyY, 0], [2.0, 1.8, 2.2], { main: dark });
      for (let i = 0; i < 3; i++) blob(ids, [0, bodyY + 0.2 - i * 0.1, (3.0 + i * 2.0) * sc], [1.9 - i * 0.2, 1.7 - i * 0.2, 1.0], { main: i % 2 ? dark : mainC });
      put(ids, take('slope', 2, 2, 3, [dark]), [0, bodyY - 0.2, 9.4 * sc], Q([0, 1, 0], [0, 0, -1]));
      blob(ids, [0, bodyY + 0.3, -3.2 * sc], [1.5, 1.4, 1.3], { main: mainC });
      headC = [0, bodyY + 0.3, -3.2 * sc];
    } else if (sp === 'butterfly') {
      blob(ids, [0, bodyY, 0], [1.2, 1.2, 1.8], { main: dark });
      K.chain(ids, [0, bodyY, 1.4 * sc], [0, bodyY - 0.2, 4 * sc], [0, bodyY - 0.6, 7 * sc], [dark, second], 0.45);
      blob(ids, [0, bodyY + 0.3, -2.4 * sc], [1.1, 1.1, 1.1], { main: dark });
      headC = [0, bodyY + 0.3, -2.4 * sc];
    } else if (sp === 'dragonfly') {
      blob(ids, [0, bodyY, 0], [1.7, 1.5, 2.0], { main: mainC, stripe: dark });
      K.chain(ids, [0, bodyY, 1.8 * sc], [0, bodyY + 0.3, 6 * sc], [0, bodyY - 0.2, 12 * sc], [mainC, dark, accent], 0.4);
      blob(ids, [0, bodyY + 0.2, -2.8 * sc], [1.6, 1.3, 1.2], { main: dark });
      headC = [0, bodyY + 0.2, -2.8 * sc];
    } else if (sp === 'mantis') {
      blob(ids, [0, bodyY - 0.4, 4.2 * sc], [1.6, 1.4, 3.2], { main: mainC });
      K.chain(ids, [0, bodyY - 0.2, 1.8 * sc], [0, bodyY + 3.0 * sc, 0.6 * sc], [0, bodyY + 6.0 * sc, -1.6 * sc], [mainC, second], 0.5);
      headC = [0, bodyY + 7.0 * sc, -2.2 * sc];
      blk(ids, [mainC], 2, 2, 3, headC); slp(ids, [mainC], 2, 2, [0, headC[1] + 1.0, headC[2] + 0.2], [0, 0, -1]);
    } else {
      blob(ids, [0, bodyY, 0], [1.6, 1.4, 2.2], { main: mainC });
      blob(ids, [0, bodyY + 0.2, 4.0 * sc], [1.4, 1.2, 3.4], { main: mainC, stripe: second });
      blob(ids, [0, bodyY - 0.2, -3.4 * sc], [1.5, 1.5, 1.6], { main: mainC });
      headC = [0, bodyY - 0.2, -3.4 * sc];
    }
  });
  run('Add the head, eyes and antennae', ids => {
    const hc = headC, big = sp === 'dragonfly' || sp === 'mantis';
    for (const s of [-1, 1]) {
      if (sp === 'dragonfly') eye(ids, [s * 1.3, hc[1] + 0.5, hc[2] - 0.6], [s, 0, 0], true);
      else eye(ids, [s * 0.9, hc[1] + 0.6, hc[2] - (sp === 'mantis' ? 0.9 : 1.1) * sc], [0, 0.2, -1], big);
    }
    if (sp === 'dragonfly') eye(ids, [0, hc[1] + 0.8, hc[2] - 1.2], [0, 0.3, -1], true);
    antennae(ids, hc, sp === 'butterfly' || sp === 'ladybug' || sp === 'bee', sp === 'grasshopper' ? 5 : 3);
    if (sp === 'ant' || sp === 'beetle' || sp === 'mantis') for (const s of [-1, 1]) slp(ids, [dark], 1, 2, [s * 0.7, hc[1] - 0.6, hc[2] - 1.8 * sc], [-s * 0.6, 0, -1]);
    if (sp === 'beetle' && rnd() < 0.55) { rod(ids, V.add(hc, [0, 0.6, -1.0]), V.add(hc, [0, 2.8 * sc, -2.6 * sc]), dark); put(ids, take('slope', 1, 2, 3, [dark]), V.add(hc, [0, 3.3 * sc, -3.0 * sc]), Q([0, 1, 0], [0, 0, -1])); }
  });
  if (['butterfly', 'dragonfly', 'bee'].includes(sp)) run('Add the wings', ids => {
    const wc = byName(/Trans/) || glow, wcol = K.takeX('box', 2, 2, 1, glow) ? glow : accent;
    for (const s of [-1, 1]) {
      if (sp === 'butterfly') {
        panel(ids, [s * 1.2, bodyY + 1.0, -0.6], V.norm([s, 0.85, -0.45]), [0, 0, 1], 8 * sc, 7 * sc, [mainC, dark], t => 0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)));
        panel(ids, [s * 1.2, bodyY + 1.0, 1.0], V.norm([s, 0.6, 0.7]), [0, 0, 1], 6 * sc, 5 * sc, [accent, dark], t => 0.5 + 0.8 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)));
      } else if (sp === 'dragonfly') {
        for (const z of [-0.6, 1.8]) panel(ids, [s * 1.4, bodyY + 1.0, z], V.norm([s, 0.12, 0]), [0, 0, 1], 10 * sc, 2.4, [wcol, dark], null, false);
      } else for (const z of [-0.2, 2.0]) panel(ids, [s * 1.2, bodyY + 1.8, z], V.norm([s, 0.9, 0.1]), [0, 0, 1], 4.4 * sc, 2.4, [wcol], t => 1 - 0.4 * t, false);
    }
  });
  if (sp === 'beetle' && rnd() < 0.3) run('Open the wing cases', ids => { for (const s of [-1, 1]) slp(ids, [mainC], 2, 2, [s * 1.2, bodyY + 4.0, 3.0], [s, 0, 0]); });
  if (sp === 'grasshopper') run('Fold the wings', ids => { for (const s of [-1, 1]) for (let z = 1; z < 8 * sc; z += 2) blk(ids, [second], 1, 2, 1, [s * 0.6, bodyY + 2.0 + z * 0.02, z * 1.0 + 0.5]); });
  if (sp === 'mantis') run('Add the raptor arms', ids => {
    for (const s of [-1, 1]) {
      const sh = [s * 0.9, bodyY + 4.8 * sc, -1.2 * sc], el = V.add(sh, [s * 1.3, -2.4 * sc, -1.8 * sc]), hd = V.add(el, [s * 0.2, 2.4 * sc, -2.4 * sc]);
      K.bone(ids, sh, el, [mainC], false); put(ids, ball(second), el, I); K.bone(ids, el, hd, [mainC, dark], true);
      for (let i = 0; i < 3; i++) put(ids, take('slope', 1, 1, 3, [dark]) || take('round', 1, 1, 1, [dark]), V.add(V.lerp(el, hd, 0.3 + i * 0.25), [s * 0.5, -0.1, 0]), Q([s, 0, 0], [0, 1, 0]));
    }
  });
  b.species = 'i_' + sp;
  b.noFinish = true;
  let low = Infinity;
  for (const p of b.pieces) if (p.world) low = Math.min(low, p.world.y - (p.h || 3) * 0.2);
  if (isFinite(low)) for (const p of b.pieces) if (p.world) p.world.y -= low;
  return b.pieces.length >= 30;
}

// ---- Blasters: six kinds, barrel pointing to -z, standing on the grip ----
const BLASTERS = ['pistol', 'rifle', 'ray', 'rocket', 'minigun', 'plasma'];
// Drop world-placed pieces that ended up floating apart from the main body (happens when a set lacks the sizes a layout wants).
function pruneIslands(b, tol = 0.45) {
  const ps = b.pieces;
  if (!ps.some(p => p.world)) return 0;
  const rot = (q, v) => { // rotate v by quaternion [x,y,z,w]
    const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
  };
  const I = [0, 0, 0, 1];
  // Oriented box of every piece: world pieces use their rotation, grid pieces their cells (a plate is 0.4 high).
  const ob = ps.map(p => {
    if (p.world) {
      const q = p.quat || I, hf = [Math.max(0.2, (p.w || 1) / 2), Math.max(0.1, (p.h || 3) * 0.2), Math.max(0.2, (p.d || 1) / 2)];
      return { c: [p.world.x, p.world.y, p.world.z], q, inv: [-q[0], -q[1], -q[2], q[3]], hf, r: Math.hypot(...hf) };
    }
    const hf = [p.w / 2, (p.h * 0.4) / 2, p.d / 2];
    return { c: [p.x + hf[0], p.y * 0.4 + hf[1], p.z + hf[2]], q: I, inv: I, hf, r: Math.hypot(...hf) };
  });
  const pts = [];
  for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) for (const sz of [-1, 0, 1]) pts.push([sx, sy, sz]);
  // Do any sample points of A (corners, edge middles, face centres) lie inside B?
  const inside = (A, B) => {
    for (const s of pts) {
      const d = rot(A.q, [s[0] * A.hf[0], s[1] * A.hf[1], s[2] * A.hf[2]]);
      const l = rot(B.inv, [A.c[0] + d[0] - B.c[0], A.c[1] + d[1] - B.c[1], A.c[2] + d[2] - B.c[2]]);
      if (Math.abs(l[0]) <= B.hf[0] + tol && Math.abs(l[1]) <= B.hf[1] + tol && Math.abs(l[2]) <= B.hf[2] + tol) return true;
    }
    return false;
  };
  const n = ps.length, par = ps.map((_, i) => i), fd = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) {
    const A = ob[a], B = ob[c];
    if (!ps[a].world && !ps[c].world) { par[fd(a)] = fd(c); continue; } // grid pieces are joined by construction
    if (Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1], A.c[2] - B.c[2]) > A.r + B.r + tol) continue;
    if (inside(A, B) || inside(B, A)) par[fd(a)] = fd(c);
  }
  const size = new Map(); for (let i = 0; i < n; i++) { const r = fd(i); size.set(r, (size.get(r) || 0) + 1); }
  let best = null; for (const [r, m] of size) if (best === null || m > size.get(best)) best = r;
  const map = new Map(), out = [];
  ps.forEach((p, i) => { if (fd(i) === best) { map.set(i, out.length); out.push(p); } });
  if (out.length === ps.length) return 0;
  const lost = ps.length - out.length;
  b.pieces.length = 0; out.forEach(p => b.pieces.push(p));
  for (const st of b.steps) st.pieces = st.pieces.filter(i => map.has(i)).map(i => map.get(i));
  b.steps = b.steps.filter(st => st.pieces.length);
  return lost;
}

function brickBlaster(b, S) {
  const k = wkit(b), { K, blk, slp, rod, cyl, tile, run, put, rnd, R, pk, glow, P, Q, greys, take, uniq } = k;
  const sp = globalThis.__blaster && BLASTERS.includes(globalThis.__blaster) ? globalThis.__blaster : BLASTERS[(Math.imul(CSEED ^ 0x3b9d, 0x85ebca6b) >>> 6) % BLASTERS.length];
  const body = P.primary, trim = P.secondary || body, acc = P.accent || trim, dark = greys.find(c => /Black|Dark/.test(c.name)) || P.joint || trim, steel = greys.find(c => /Gray|Grey/.test(c.name)) || trim;
  const ZQ = Q([0, 0, 1], [0, 1, 0]);
  const zc = (ids, col, d, h, x, y, z) => put(ids, take('round', d, d, h, [col]) || take('box', d, d, h, [col]) || take('round', 1, 1, h, [col]) || take('box', 1, 1, h, [col]), [x, y, z], ZQ);
  const zrings = (ids, cols, d, x, y, z0, n, step = 0.42) => { for (let i = 0; i < n; i++) zc(ids, cols[i % cols.length], d, 1, x, y, z0 + i * step); };
  const zrod = (ids, col, x, y, z0, z1) => rod(ids, [x, y, z0], [x, y, z1], col);
  const grip = (ids, z, courses, col = dark, w = 2) => { for (let c = 0; c < courses; c++) blk(ids, [c % 2 ? trim : col], w, 2, 3, [0, (c + 0.5) * 1.2, z + c * 0.18]); return courses * 1.2; };
  const lens = (ids, x, y, z, d = 1) => put(ids, K.takeX('round', d, d, 1, glow) || take('round', d, d, 1, [acc]), [x, y, z], ZQ);
  const sz = Z([0, 1, 2, 3, 4, 5, 6], S);
  let top;
  if (sp === 'pistol') {
    const g = [2, 2, 3, 3, 3, 4, 4][sz], len = [6, 6, 8, 8, 10, 10, 12][sz];
    run('Build the grip', ids => { top = grip(ids, len / 2 - 1, g); blk(ids, [steel], 2, 1, 1, [0, 0.2, len / 2 - 1 + 1.4]); });
    run('Build the slide and frame', ids => {
      for (let z = -len / 2; z < len / 2; z += 2) { blk(ids, [body], 2, 2, 3, [0, top + 0.6, z + 1]); blk(ids, [trim], 2, 2, 1, [0, top + 1.4, z + 1]); }
      blk(ids, [dark], 2, 2, 3, [0, top - 0.6, len / 2 - 1 - (g > 2 ? 0 : 0)]);
      for (let z = -len / 2 + 1; z < len / 2 - 3; z += 2) blk(ids, [dark], 2, 2, 1, [0, top - 0.2, z]);
      slp(ids, [dark], 2, 2, [0, top - 0.6, -len / 2 + 1], [0, 0, -1]);
    });
    run('Add the barrel and sights', ids => {
      zc(ids, dark, 2, 3, 0, top + 0.6, -len / 2 - 0.6); zrings(ids, [steel, dark], 2, 0, top + 0.6, -len / 2 - 1.5, 3); lens(ids, 0, top + 0.6, -len / 2 - 2.9);
      blk(ids, [dark], 1, 1, 1, [0, top + 1.8, -len / 2 + 0.5]); blk(ids, [dark], 1, 1, 1, [-0.5, top + 1.8, len / 2 - 0.5]); blk(ids, [dark], 1, 1, 1, [0.5, top + 1.8, len / 2 - 0.5]);
      for (const s of [-1, 1]) put(ids, K.takeX('box', 1, 2, 1, glow) || take('box', 1, 2, 1, [acc]), [s * 1.05, top + 0.8, 0], Q([s, 0, 0], [0, 1, 0]));
      if (sz >= 3) { blk(ids, [dark], 2, 1, 1, [0, top - 1.0, -len / 2 - 0.5]); blk(ids, [dark], 1, 2, 1, [0, top - 0.6, -len / 2 + 0.5]); }
    });
  } else if (sp === 'rifle') {
    const len = [10, 12, 14, 16, 18, 20, 22][sz], g = [2, 2, 3, 3, 3, 3, 4][sz], gz = len * 0.12;
    run('Build the grip and magazine', ids => {
      top = grip(ids, gz, g);
      for (let c = 0; c < 2; c++) blk(ids, [steel], 2, 1, 3, [0, top - 0.6 - c * 1.2, -2.2 - c * 0.5]);
    });
    run('Build the receiver and stock', ids => {
      for (let z = -len * 0.3; z < len * 0.2; z += 2) { blk(ids, [body], 2, 2, 3, [0, top + 0.6, z + 1]); blk(ids, [trim], 2, 2, 1, [0, top + 1.4, z + 1]); }
      for (let c = 0; c < 3; c++) blk(ids, [c === 1 ? trim : body], 2, 2, 3, [0, top + 0.6 - c * 0.3, len * 0.2 + 1 + c * 2 - (c === 2 ? 0 : 0)]);
      slp(ids, [dark], 2, 2, [0, top - 0.6, len * 0.2 + 5], [0, 0, 1]); blk(ids, [dark], 2, 2, 1, [0, top - 0.2, len * 0.2 + 3]); blk(ids, [dark], 2, 1, 3, [0, top - 1.2, len * 0.2 + 5.5]);
    });
    run('Add the long barrel and scope', ids => {
      const z0 = -len * 0.3; zrod(ids, dark, 0, top + 0.6, z0 - 0.2, z0 - len * 0.4); zrings(ids, [steel, dark], 2, 0, top + 0.6, z0 - len * 0.14, 3, 0.8);
      zc(ids, dark, 2, 3, 0, top + 0.6, z0 - len * 0.4 - 0.2); lens(ids, 0, top + 0.6, z0 - len * 0.4 - 1.0);
      const sy = top + 2.6;
      for (let i = 0; i < 2; i++) zc(ids, i ? dark : steel, 2, 3, 0, sy, -1 + i * 1.2); lens(ids, 0, sy, -1.8, 2); lens(ids, 0, sy, 1.9, 2);
      blk(ids, [dark], 1, 1, 3, [0, top + 1.7, -0.6]); blk(ids, [dark], 1, 1, 3, [0, top + 1.7, 0.8]);
      for (const s of [-1, 1]) rod(ids, [s * 0.4, top + 0.2, z0 - len * 0.22], [s * 1.8, 0.2, z0 - len * 0.22 - 1.4], dark);
    });
  } else if (sp === 'ray') {
    const len = [8, 8, 10, 12, 12, 14, 16][sz], g = 2 + (sz > 3 ? 1 : 0);
    run('Build the grip', ids => { top = grip(ids, len * 0.25, g); cyl(ids, [steel], 2, 1, [0, 0.2, len * 0.25 + 0.2]); });
    run('Build the finned body', ids => {
      const n = Math.round(len / 1.2), y = top + 1.2;
      for (let i = 0; i < n; i++) zc(ids, i % 3 === 2 ? trim : body, 2, 3, 0, y, -len / 2 + 0.6 + i * 1.2 + 0.6);
      cyl(ids, [body], 2, 3, [0, y + 1.0, len * 0.25 + 0.6]);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) slp(ids, [i === 1 ? acc : trim], 1, 2, [s * 1.0, y + 0.6 + i * 0.2, len / 2 - 0.4 - i * 1.2], [s, 0, 0.3]);
      slp(ids, [trim], 2, 2, [0, y + 1.9, len / 2 - 0.8], [0, 0, 1]);
    });
    run('Add the glowing tip and coils', ids => {
      const y = top + 1.2; lens(ids, 0, y, -len / 2 - 0.3, 2); put(ids, K.takeX('round', 1, 1, 3, glow) || take('round', 1, 1, 3, [acc]), [0, y, -len / 2 - 1.0], ZQ);
      zrings(ids, [acc, dark], 2, 0, y, -len / 2 + 2.4, 5, 0.4);
      rod(ids, [0, y + 1.2, -len * 0.18], [0, y + 3.4, -len * 0.18 - 0.6], dark); lens(ids, 0, y + 3.8, -len * 0.18 - 0.8, 1);
      if (sz > 2) for (const s of [-1, 1]) lens(ids, s * 1.05, y, len * 0.05, 1);
    });
  } else if (sp === 'rocket') {
    const len = [10, 12, 14, 16, 18, 20, 22][sz], g = 2;
    run('Build the grips and shoulder rest', ids => {
      top = grip(ids, -len * 0.05, g); blk(ids, [dark], 2, 1, 3, [0, 1.8, -len * 0.3]); blk(ids, [dark], 2, 1, 3, [0, 0.6, -len * 0.3]);
      slp(ids, [dark], 2, 2, [0, top + 0.2, len * 0.4], [0, 0, 1]);
    });
    run('Build the launch tube', ids => {
      const n = Math.round(len / 1.2), y = top + 1.4;
      for (let i = 0; i < n; i++) zc(ids, i % 4 === 3 ? acc : i % 2 ? body : trim, 2, 3, 0, y, -len / 2 + 0.6 + i * 1.2 + 0.6);
      zrings(ids, [dark, steel], 2, 0, y, len / 2 + 0.6, 3); cyl(ids, [steel], 2, 1, [0, y, len / 2 + 1.9]);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) blk(ids, [dark], 1, 1, 1, [s * 1.1, y + (i - 1) * 0.7, len / 2 - 0.4]);
      zc(ids, acc, 2, 3, 0, y, -len / 2 - 0.6); zc(ids, body, 1, 3, 0, y, -len / 2 - 1.7); const sp2 = K.deco(['spike'], [dark]); put(ids, sp2 || take('slope', 2, 2, 3, [dark]), [0, y, -len / 2 - 2.4], Q([0, 0, -1], [0, 1, 0]));
      blk(ids, [dark], 2, 1, 3, [-1.6, y + 0.6, -len * 0.1]); lens(ids, -1.6, y + 0.6, -len * 0.1 - 0.55, 1);
      blk(ids, [dark], 1, 1, 3, [0, y + 1.9, -len * 0.2]); blk(ids, [steel], 1, 1, 1, [0, y + 2.7, -len * 0.2]);
    });
  } else if (sp === 'minigun') {
    const len = [8, 10, 12, 12, 14, 16, 18][sz], g = 2, n = sz > 3 ? 8 : 6;
    run('Build the grip and ammo box', ids => {
      top = grip(ids, len * 0.2, g);
      for (let c = 0; c < 2; c++) blk(ids, [steel], 2, 2, 3, [-2.2, top - 0.6 - c * 1.2, len * 0.1]);
      K.chain(ids, [-1.4, top - 0.6, len * 0.1], [-1.8, top + 0.2, -len * 0.05], [-0.4, top + 0.6, -len * 0.2], [acc, dark], 0);
    });
    run('Build the motor housing', ids => { for (let z = 0; z < len * 0.4; z += 2) { blk(ids, [body], 2, 2, 3, [0, top + 0.6, len * 0.4 - z - 1]); blk(ids, [trim], 2, 2, 1, [0, top + 1.4, len * 0.4 - z - 1]); } blk(ids, [dark], 2, 2, 3, [0, top + 2.2, len * 0.3]); blk(ids, [dark], 2, 1, 1, [0, top + 3.0, len * 0.3]); });
    run('Add the spinning barrels', ids => {
      const y = top + 0.6 + 0.0, z1 = len * 0.4 - len * 0.4 - len * 0.02, z2 = -len * 0.55;
      for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n; zrod(ids, dark, Math.cos(a) * 0.95, y + Math.sin(a) * 0.95, z1 - 0.2, z2); }
      zrod(ids, steel, 0, y, z1 - 0.2, z2 + 0.4);
      for (const z of [z1 - 0.8, (z1 + z2) / 2, z2 + 0.6]) zc(ids, steel, 2, 1, 0, y, z);
      zrings(ids, [acc, dark], 2, 0, y, z2 + 1.4, 2);
    });
  } else {
    const len = [10, 12, 14, 14, 16, 18, 20][sz];
    run('Build the grips and tank', ids => {
      top = grip(ids, len * 0.22, 2, dark); blk(ids, [dark], 2, 1, 3, [0, top - 0.6, -len * 0.18]);
      for (let c = 0; c < 2; c++) cyl(ids, [c ? acc : steel], 2, 3, [-2.4, top + 0.2 + c * 1.2, len * 0.35]);
      K.chain(ids, [-2.0, top + 1.4, len * 0.3], [-1.6, top + 0.8, len * 0.1], [-0.8, top + 2.0, -len * 0.1], [dark], 0);
    });
    run('Build the cannon barrel', ids => {
      const y = top + 2.0, n = Math.round(len / 1.2);
      for (let i = 0; i < n; i++) {
        const z = -len / 2 + 0.6 + i * 1.2 + 0.6;
        for (const [dx, dy] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) zc(ids, i % 3 === 1 ? trim : body, 2, 3, dx, y + dy, z);
        zc(ids, glow ? glow : acc, 2, 3, 0, y, z);
      }
      for (const [dx, dy] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) zrod(ids, dark, dx * 1.25, y + dy * 1.25, -len / 2 - 0.3, -len / 2 - 2.5);
      zrings(ids, [acc, dark], 2, 0, y, -len / 2 - 0.4, 4); lens(ids, 0, y, -len / 2 - 2.2, 2);
      blk(ids, [dark], 2, 2, 3, [0, y - 2.9, len * 0.05]); blk(ids, [dark], 2, 2, 3, [0, y - 1.7, len * 0.05]);
      for (const s of [-1, 1]) slp(ids, [trim], 1, 2, [s * 3.1, y, len * 0.15], [s, 0, 0]);
    });
  }
  if (sz >= 2) run('Add the rails, lights and detail plates', ids => {
    const ws = b.pieces.filter(p => p.world);
    let z0 = 1e9, z1 = -1e9; for (const p of ws) { z0 = Math.min(z0, p.world.z); z1 = Math.max(z1, p.world.z); }
    const n = Math.min(4 + sz * 2, Math.floor((z1 - z0) / 1.6));
    for (let i = 0; i < n; i++) {
      const z = z0 + 1 + i * ((z1 - z0 - 2) / Math.max(1, n - 1));
      // Sit each detail on whatever is really under it, so nothing floats.
      let top = -1e9, side = 0, sy = 0;
      for (const p of ws) {
        if (Math.abs(p.world.z - z) > 0.8) continue;
        const t = p.world.y + (p.h || 3) * 0.2;
        if (Math.abs(p.world.x) < 0.9 && t > top) top = t;
        if (Math.abs(p.world.x) > side) { side = Math.abs(p.world.x); sy = p.world.y; }
      }
      if (top > -1e8) blk(ids, [i % 2 ? acc : dark], 1, 1, 1, [0, top + 0.2, z]);
      if (i % 2 === 0 && side > 0.8) for (const s of [-1, 1]) put(ids, K.takeX('round', 1, 1, 1, glow) || take('round', 1, 1, 1, [acc]), [s * (side + 0.2), sy, z], Q([s, 0, 0], [0, 1, 0]));
    }
  });
  b.species = 'b_' + sp;
  b.noFinish = true;
  return b.pieces.length >= 20;
}

// ---- Posed creatures: monsters, dinosaurs and animals built on a real skeleton ----
// Bodies are ellipsoids of 2x2 bricks on a tilted grid; legs use IK; necks and tails follow curves.
function creatureKit(b) {
  const fits = (t, shape, L, W, h) => t.count > 0 && t.h === h && !t.tile && t.shape === shape && ((t.L === L && t.W === W) || (t.L === W && t.W === L));
  const take = (shape, L, W, h, cols) => {
    const c = b.types.filter(t => fits(t, shape, L, W, h));
    for (const col of cols) if (col) { const f = c.find(t => t.color.id === col.id); if (f) return f; }
    // Stick to one colour until it runs out (bands), not whichever has most left (confetti).
    return c.sort((x, y) => b.famRank(x) - b.famRank(y) || (y.total || y.count) - (x.total || x.count) || (x.key < y.key ? -1 : 1))[0] || null;
  };
  const deco = (kinds, cols = []) => {
    const ds = b.decos.filter(t => t.count > 0 && kinds.includes(t.deco));
    for (const col of cols) if (col) { const f = ds.find(t => t.color.id === col.id); if (f) return f; }
    return ds.sort((x, y) => y.count - x.count)[0] || null;
  };
  const ball = col => ({ num: 'ball', ld: 'ball', name: 'Technic Ball Joint', img: '', color: col, key: 'ball|' + col.id, shape: 'ball', studs: false, h: 2, L: 1, W: 1, count: 9999 });
  const put = (ids, t, pos, q, extra = {}) => {
    if (!t || t.count < 1) return;
    const L = t.L || 1, W = t.W || 1, h = t.h || 3, r = Math.max(L, W, h * 0.4) * 0.6;
    ids.push(b.putWorld(t, t.shape || 'deco', { x: pos[0], y: pos[1], z: pos[2] }, { x: r, y: r, z: r }, { quat: q, w: L, d: W, h, deco: t.deco || null, studs: !!t.studs, L, W, ...extra }));
  };
  const run = (label, fn) => { b.step(label); const ids = []; fn(ids); if (ids.length) b.addToStep(ids); };
  const frameOf = (yaw, pitch, roll = 0) => {
    let ux = [1, 0, 0], uy = [0, 1, 0], uz = [0, 0, 1];
    const rz = v => [v[0] * Math.cos(roll) - v[1] * Math.sin(roll), v[0] * Math.sin(roll) + v[1] * Math.cos(roll), v[2]];
    [ux, uy, uz] = [ux, uy, uz].map(v => rotY(rotX(rz(v), pitch), yaw));
    return { ux, uy, uz, fwd: V.mul(uz, -1) };
  };
  const loc = (F, c, x, y, z) => V.add(c, V.add(V.add(V.mul(F.ux, x), V.mul(F.uy, y)), V.mul(F.uz, z)));
  // Ellipsoid of 2x2 bricks. R = half-size in studs; cols = { main, belly, stripe }.
  const blob = (ids, c, R, F, cols, opt = {}) => {
    const nx = Math.ceil(R[0] / 2), ny = Math.ceil(R[1] / 1.2), nz = Math.ceil(R[2] / 2);
    const inside = (i, j, k) => (i * 2 / R[0]) ** 2 + (j * 1.2 / R[1]) ** 2 + (k * 2 / R[2]) ** 2 <= 1.05;
    const q = frameQuat(F.uy, F.uz);
    // A body wants dozens of 2x2 bricks. If the asked-for colour does not have enough, switch the whole body to the colour that does, instead of a patchwork.
    let cells = 0; for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) for (let k = -nz; k <= nz; k++) if (inside(i, j, k)) cells++;
    const have = new Map(); for (const t of b.types) if (t.count > 0 && t.shape === 'box' && t.h === 3 && t.L === 2 && t.W === 2 && !t.tile && !t.color.trans) have.set(t.color.id, (have.get(t.color.id) || 0) + t.count);
    const byId = new Map(b.types.map(t => [t.color.id, t]));
    const enough = id => (have.get(id) || 0) >= cells * 0.7;
    const fix = col => {
      if (!col || enough(col.id)) return col;
      const ok = [...have.keys()].filter(enough).sort((x, y) => b.famRank(byId.get(x)) - b.famRank(byId.get(y)) || have.get(y) - have.get(x))[0];
      return ok !== undefined ? byId.get(ok).color : col;
    };
    cols = { ...cols, main: fix(cols.main), belly: cols.belly && fix(cols.belly), stripe: cols.stripe && fix(cols.stripe) };
    for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) for (let k = -nz; k <= nz; k++) {
      if (!inside(i, j, k)) continue;
      const p = loc(F, c, i * 2, j * 1.2, k * 2);
      const belly = cols.belly && j < 0 && j <= -ny * 0.4;
      const col = belly ? cols.belly : cols.stripe && ((j + k) & 1) ? cols.stripe : cols.main;
      if (opt.round !== false && !inside(i, j + 1, k) && j >= 0 && (i || k)) {
        const o = Math.abs(i) >= Math.abs(k) ? V.mul(F.ux, Math.sign(i)) : V.mul(F.uz, Math.sign(k));
        const t = take('slope', 2, 2, 3, [col]);
        if (t) { put(ids, t, p, frameQuat(F.uy, V.mul(o, -1))); continue; }
      }
      put(ids, take('box', 2, 2, 3, [col]), p, q);
    }
  };
  // Thick (2x2) or thin (1x1) round bricks stacked along a straight bone.
  const bone = (ids, a, c, cols, thin, side = [0, 0, 1]) => {
    const len = V.len(V.sub(c, a));
    if (len < 0.4) return;
    const dir = V.norm(V.sub(c, a)), q = frameQuat(dir, side), n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i < n; i++) {
      const col = cols[i % cols.length];
      const t = thin ? take('round', 1, 1, 3, [col]) : take('round', 2, 2, 3, [col]) || take('box', 2, 2, 3, [col]);
      put(ids, t, V.add(a, V.mul(dir, (i + 0.5) * len / n)), q);
    }
  };
  const bez = (p0, p1, p2, t) => V.add(V.add(V.mul(p0, (1 - t) ** 2), V.mul(p1, 2 * t * (1 - t))), V.mul(p2, t * t));
  // Neck or tail: a curve whose first part is 2x2 rounds and the rest 1x1 rounds.
  const chain = (ids, p0, p1, p2, cols, thick = 0.5) => {
    let len = 0, prev = p0;
    for (let i = 1; i <= 24; i++) { const p = bez(p0, p1, p2, i / 24); len += V.len(V.sub(p, prev)); prev = p; }
    const n = Math.max(1, Math.round(len / 1.15));
    for (let i = 0; i < n; i++) {
      const a = bez(p0, p1, p2, i / n), c = bez(p0, p1, p2, (i + 1) / n), dir = V.norm(V.sub(c, a));
      const col = cols[i % cols.length];
      const t = i < n * thick ? take('round', 2, 2, 3, [col]) || take('box', 2, 2, 3, [col]) : take('round', 1, 1, 3, [col]);
      put(ids, t, V.lerp(a, c, 0.5), frameQuat(dir, [0, 1, 0.01]));
    }
    return V.norm(V.sub(p2, bez(p0, p1, p2, 0.92)));
  };
  const takeX = (shape, L, W, h, col) => col && b.types.find(t => fits(t, shape, L, W, h) && t.color.id === col.id) || null;
  return { take, takeX, deco, ball, put, run, frameOf, loc, blob, bone, chain, bez };
}

// spec: a body plan. All lengths are in studs at size Large; the caller scales them.
function creature(b, S, spec) {
  const K = creatureKit(b), { take, deco, ball, put, run, frameOf, loc, blob, bone, chain } = K;
  const rnd = b.rand, R = (a, c) => a + (c - a) * rnd(), sg = () => (rnd() < 0.5 ? -1 : 1);
  const P = b.pal, pool = [P.primary, P.secondary, P.accent, P.joint].filter(Boolean);
  const pk = arr => arr[Math.floor(rnd() * arr.length)];
  const main = spec.main || pk(pool.slice(0, 3)), others = pool.filter(c => c.id !== main.id);
  const belly = rnd() < 0.7 ? pk(others) : null, stripe = rnd() < 0.35 ? pk(others) : null;
  const limbCol = rnd() < 0.6 ? main : pk(others), dark = P.joint || pk(others), hornCol = pk([...others, main]);
  const cols = { main, belly, stripe };
  const sc = [0.6, 0.72, 0.86, 1, 1.2, 1.4, 1.6][S];
  const s = v => v * sc;
  const I = [0, 0, 0, 1];
  const ears = (ids, c, F, kind) => {
    for (const side of [-1, 1]) {
      const p = loc(F, c, side * 1.2, 1.4, 0.4);
      if (kind === 'pointy') put(ids, take('slope', 2, 1, 3, [main]) || take('slope', 2, 2, 3, [main]), p, frameQuat(V.add(F.uy, V.mul(F.ux, side * 0.3)), F.fwd));
      else if (kind === 'long') bone(ids, p, V.add(p, V.mul(V.norm(V.add(F.uy, V.add(V.mul(F.ux, side * 0.35), V.mul(F.uz, 0.3)))), s(3.2))), [main, belly || main], false);
      else if (kind === 'flap') { const t = take('box', 4, 3, 1, [main]) || take('box', 4, 2, 1, [main]); put(ids, t, loc(F, c, side * 2.6, 0.3, 0.6), frameQuat(V.mul(F.ux, side), F.uz), { w: t?.L || 4, d: t?.W || 2 }); }
      else put(ids, take('round', 1, 1, 3, [main]), p, frameQuat(F.uy, F.uz));
    }
  };
  // The head: skull blob, snout, jaw with teeth, eyes, horns/crest/frill.
  const head = (ids, c, H, F) => {
    blob(ids, c, H.R, F, { main: H.col || main, belly: H.col ? null : belly }, { round: H.round !== false });
    let tip = loc(F, c, 0, 0, -H.R[2]);
    if (H.snout) {
      const sn = loc(F, c, 0, -H.R[1] * 0.25, -H.R[2] - H.snout / 2 + 0.6);
      blob(ids, sn, [Math.max(1.6, H.R[0] * 0.65), Math.max(1.2, H.R[1] * 0.55), H.snout / 2 + 0.4], F, { main: H.col || main });
      tip = loc(F, sn, 0, 0, -H.snout / 2 - 0.6);
    }
    if (H.jaw) {
      const jf = frameOf(0, 0); const ja = H.jaw;
      const hinge = loc(F, c, 0, -H.R[1] - 0.3, -H.R[2] * 0.3);
      const down = V.norm(V.add(F.fwd, V.mul(F.uy, -Math.tan(ja))));
      const jl = (H.snout || 2) + H.R[2] * 0.6;
      const jt = take('box', Math.min(6, Math.max(2, Math.round(jl))), 2, 1, [belly || main]) || take('box', 4, 2, 1, [main]) || take('box', 2, 2, 1, [main]);
      if (jt) put(ids, jt, V.add(hinge, V.mul(down, (jt.L) / 2)), frameQuat(V.cross(down, F.ux), V.mul(down, -1)), { w: jt.W, d: jt.L });
      const tooth = deco(['spike'], [{ id: 15 }]) || take('round', 1, 1, 1, [{ id: 15 }]);
      if (H.teeth && tooth) for (let i = 0; i < Math.min(6, Math.round(jl)); i++) for (const side of [-1, 1]) {
        const along = 0.6 + i * 1.0;
        put(ids, tooth, V.add(V.add(hinge, V.mul(down, along)), V.add(V.mul(F.ux, side * 0.7), V.mul(F.uy, 0.25))), frameQuat(F.uy, F.uz));
        put(ids, tooth, V.add(loc(F, c, side * 0.7, -H.R[1] - 0.1, -H.R[2] * 0.3), V.mul(F.fwd, along)), frameQuat(V.mul(F.uy, -1), F.uz));
      }
    }
    const eyeT = deco(['eye']) || b.types.find(t => t.count >= 1 && t.shape === 'round' && t.L === 1 && t.h === 1 && t.color.trans) || take('round', 1, 1, 1, [{ id: 0 }]);
    const nE = H.eyes || 2;
    for (let i = 0; i < nE; i++) {
      const sx = nE === 1 ? 0 : (i / (nE - 1) - 0.5) * 2 * (H.R[0] * 0.7), sy = H.R[1] * (0.25 + (nE > 2 ? (i % 2) * 0.35 : 0));
      const p = loc(F, c, sx, sy, -H.R[2] - 0.15);
      put(ids, eyeT, p, frameQuat(F.fwd, F.uy));
      if (nE === 1) put(ids, take('round', 2, 2, 1, [{ id: 15 }]) || eyeT, V.add(p, V.mul(F.uz, 0.2)), frameQuat(F.fwd, F.uy));
    }
    const horn = deco(['spike'], [hornCol, { id: 15 }]);
    if (H.horns && horn) for (const side of H.horns === 1 ? [0] : [-1, 1]) {
      const p = loc(F, c, side * H.R[0] * 0.6, H.R[1] + 0.2, -H.R[2] * 0.2);
      const d = V.norm(V.add(V.add(F.uy, V.mul(F.ux, side * H.spread)), V.mul(F.fwd, H.hornFwd || 0.2)));
      put(ids, horn, p, frameQuat(d, F.uz));
    }
    if (H.noseHorn && horn) put(ids, horn, V.add(tip, V.mul(F.uy, H.R[1] * 0.6)), frameQuat(V.norm(V.add(F.uy, F.fwd)), F.uz));
    if (H.ears) ears(ids, c, F, H.ears);
    if (H.crest) { const t = deco(['fin']) || take('slope', 2, 1, 3, [hornCol]); for (let i = 0; i < 3; i++) put(ids, t, loc(F, c, 0, H.R[1] + 0.5, -0.5 + i * 1.1), frameQuat(V.norm(V.add(F.uy, V.mul(F.uz, 0.6))), F.uz)); }
    if (H.frill) {
      const t = take('box', 2, 2, 1, [hornCol]) || take('box', 2, 2, 1, [main]);
      for (let i = -3; i <= 3; i++) { const a = i * 0.42; put(ids, t, loc(F, c, Math.sin(a) * (H.R[0] + 1.6), Math.cos(a) * (H.R[1] + 1.4), H.R[2] * 0.6), frameQuat(F.uz, V.norm(V.add(V.mul(F.ux, Math.sin(a)), V.mul(F.uy, Math.cos(a)))))); }
    }
    if (H.trunk) { const a = tip, c2 = V.add(a, V.add(V.mul(F.fwd, 1.5), V.mul(F.uy, -s(3)))), e = V.add(a, V.add(V.mul(F.fwd, R(1, 3)), V.mul(F.uy, -s(5)))); chain(ids, a, c2, e, [main], 0.4); }
    if (H.tusks && horn) for (const side of [-1, 1]) put(ids, horn, loc(F, c, side * 1.0, -H.R[1], -H.R[2] - 0.5), frameQuat(V.norm(V.add(F.fwd, V.mul(F.uy, -0.3))), F.uy));
    if (H.beak) { const t = take('slope', 2, 2, 3, [hornCol]) || take('slope', 2, 1, 3, [hornCol]); put(ids, t, V.add(tip, V.mul(F.fwd, 0.6)), frameQuat(F.uy, F.uz)); }
  };

  // --- Layout ---
  const BR = spec.body.R.map(s);
  const legN = spec.legs || 0, legLen = s(spec.legLen || 0);
  const hipH = legN ? legLen + (spec.hipLift || 0) : BR[1] + (spec.sit || 0);
  const bodyC = [0, hipH + BR[1] * (spec.bodyUp ?? 0.5), 0];
  const BF = frameOf(R(-0.12, 0.12), spec.body.pitch || 0);
  const legs = [];
  if (legN) {
    const rows = legN / 2;
    for (let r = 0; r < rows; r++) for (const side of [-1, 1]) {
      const zf = rows === 1 ? (spec.legZ ?? 0.1) : -0.65 + (1.3 * r) / (rows - 1);
      const hip = loc(BF, bodyC, side * BR[0] * (spec.hipX ?? 0.6), -BR[1] * 0.45, zf * BR[2]);
      const stride = (r + (side > 0 ? 1 : 0)) % 2 ? 1 : -1;
      const out = s(spec.splay || 0.3) * side;
      const foot = [hip[0] + out, 0.2, hip[2] + stride * s(spec.stride ?? R(0.6, 1.4))];
      const front = rows > 1 && r === 0;
      const pole = spec.spidery ? [side, 1.6, 0] : rows === 1 ? [0, 0.2, -1] : front ? [0, 0, 1] : [0, 0, -1];
      legs.push({ hip, foot, pole, side, len: (spec.legLen2 && r === rows - 1 ? s(spec.legLen2) : legLen) });
    }
  }
  run('Build the feet', ids => {
    for (const L of legs) {
      const t = take('box', spec.foot?.[0] || 3, spec.foot?.[1] || 2, 1, [dark, limbCol]) || take('box', 2, 2, 1, [dark]);
      put(ids, t, L.foot, frameQuat([0, 1, 0], [0, 0, 1]), { w: t?.W || 2, d: t?.L || 3 });
      const claw = spec.claws && deco(['spike'], [{ id: 15 }]);
      if (claw) for (const o of [-0.6, 0.6]) put(ids, claw, V.add(L.foot, [o, 0.2, -1.6]), frameQuat([0, 0.3, -1], [0, 1, 0]));
    }
  });
  run('Build the legs', ids => {
    for (const L of legs) {
      const ankle = V.add(L.foot, [0, 0.5, 0]);
      const d = V.len(V.sub(L.hip, ankle)), l = Math.max(d * 0.55, L.len * 0.5);
      const knee = ik(L.hip, ankle, l, l, L.pole);
      bone(ids, ankle, knee, [limbCol, belly || limbCol], spec.thin);
      put(ids, ball(limbCol), knee, I);
      bone(ids, knee, L.hip, [limbCol, main], spec.thin);
      put(ids, ball(main), L.hip, I);
    }
  });
  run('Build the body', ids => {
    blob(ids, bodyC, BR, BF, cols);
    if (spec.body2) { const R2 = spec.body2.R.map(s); blob(ids, loc(BF, bodyC, 0, s(spec.body2.dy || 0), BR[2] + R2[2] * 0.8), R2, frameOf(0, spec.body2.pitch || 0), { main: stripe || main, stripe: main, belly }); }
  });
  // Back details along the spine.
  if (spec.back) run(spec.back === 'shell' ? 'Build the shell' : 'Add the back ' + (spec.back === 'plates' ? 'plates' : spec.back === 'sail' ? 'sail' : 'spikes'), ids => {
    const n = Math.max(3, Math.round(BR[2] * 1.1));
    for (let i = 0; i < n; i++) {
      const z = -BR[2] * 0.8 + (1.6 * BR[2] * i) / (n - 1), h = Math.sqrt(Math.max(0.05, 1 - (z / BR[2]) ** 2));
      const base = loc(BF, bodyC, 0, BR[1] * h + 0.4, z);
      if (spec.back === 'plates') { const t = take('slope', 2, 2, 3, [hornCol]) || take('box', 2, 2, 1, [hornCol]); for (const sd of [-1, 1]) put(ids, t, V.add(base, V.mul(BF.ux, sd * 0.6)), frameQuat(V.norm(V.add(BF.uy, V.mul(BF.ux, sd * 0.5))), BF.uz)); }
      else if (spec.back === 'sail') { const hh = 1 + 3 * h; for (let k = 0; k < hh; k++) put(ids, take('box', 1, 2, 3, [hornCol]) || take('box', 2, 2, 3, [hornCol]), V.add(base, V.mul(BF.uy, k * 1.2)), frameQuat(BF.uy, BF.ux), { w: 1, d: 2 }); }
      else if (spec.back === 'shell') { for (const sd of [-1, 0, 1]) put(ids, take('slope', 2, 2, 3, [hornCol]), V.add(base, V.mul(BF.ux, sd * 2)), frameQuat(BF.uy, V.mul(sd ? V.mul(BF.ux, sd) : BF.uz, -1))); }
      else { const t = deco(['spike'], [hornCol]) || take('slope', 2, 1, 3, [hornCol]); put(ids, t, base, frameQuat(V.norm(V.add(BF.uy, V.mul(BF.uz, 0.4))), BF.uz)); }
    }
  });
  // Neck(s) and head(s).
  const heads = spec.heads || 1, Hs = spec.head;
  run(heads > 1 ? 'Build the necks and heads' : spec.neck ? 'Build the neck and head' : 'Build the head', ids => {
    for (let h = 0; h < heads; h++) {
      const off = heads === 1 ? 0 : (h / (heads - 1) - 0.5) * 2;
      const yaw = R(-0.45, 0.45) + off * 0.5, pitch = R(-0.25, 0.25);
      let at = loc(BF, bodyC, off * BR[0] * 0.5, BR[1] * (spec.neckUp ?? 0.35), -BR[2] * 0.85);
      let fwd = BF.fwd;
      if (spec.neck) {
        const nl = s(spec.neck.len), rise = spec.neck.rise + R(-0.2, 0.2);
        const dir = V.norm(rotY([0, Math.sin(rise), -Math.cos(rise)], yaw * 0.6));
        const end = V.add(at, V.mul(dir, nl));
        const mid = V.add(V.lerp(at, end, 0.5), [0, spec.neck.bend ? s(spec.neck.bend) : 0, 0]);
        fwd = chain(ids, at, mid, end, [main, belly || main], spec.neck.thick ?? 0.6);
        at = end;
      }
      const HR = Hs.R.map(s);
      const hF = frameOf(yaw, pitch + (spec.neck ? -0.2 : 0), R(-0.15, 0.15));
      const c = V.add(at, V.add(V.mul(hF.fwd, HR[2] * 0.6), V.mul(hF.uy, HR[1] * 0.2)));
      head(ids, c, { ...Hs, R: HR, snout: Hs.snout ? s(Hs.snout) : 0, jaw: Hs.jaw ? R(Hs.jaw * 0.5, Hs.jaw) : 0, spread: R(0.3, 0.9) }, hF);
    }
  });
  if (spec.tail) run('Build the tail', ids => {
    const T = spec.tail, tl = s(T.len) * R(0.8, 1.2);
    const a = loc(BF, bodyC, 0, BR[1] * (T.up ?? 0.1), BR[2] * 0.85);
    const side = sg() * R(0, T.curl || 0.3) * tl;
    const end = V.add(a, [side, tl * Math.sin(T.rise ?? 0), tl * Math.cos(T.rise ?? 0)]);
    const mid = V.add(V.lerp(a, end, 0.5), [side * -0.4, s(T.arc ?? -0.5), 0]);
    const d = chain(ids, a, mid, end, [main, stripe || main], T.thick ?? 0.5);
    const tip = T.tip;
    if (tip === 'spikes') { const t = deco(['spike'], [hornCol]); if (t) for (const sd of [-1, 1]) for (const k of [0, 1]) put(ids, t, V.add(end, V.mul(d, -k * 1.2)), frameQuat(V.norm(V.add([sd, 0.4, 0], V.mul(d, 0.3))), [0, 1, 0])); }
    else if (tip === 'club') blob(ids, V.add(end, V.mul(d, 1)), [2, 1.2, 2], frameOf(0, 0), { main: hornCol });
    else if (tip === 'stinger') { const t = deco(['spike'], [hornCol]); if (t) put(ids, t, V.add(end, V.mul(d, 0.6)), frameQuat(d, [0, 1, 0])); }
    else if (tip === 'fan') { const t = take('slope', 2, 2, 3, [hornCol]); for (const sd of [-1, 0, 1]) put(ids, t, V.add(end, [sd * 1.2, 0, 0.6]), frameQuat(V.norm(V.add(d, [sd * 0.5, 0, 0])), [0, 1, 0])); }
  });
  // Arms (bipeds, brutes, crabs).
  if (spec.arms) run(spec.arms.claw ? 'Build the claws' : 'Build the arms', ids => {
    const A = spec.arms;
    for (const side of [-1, 1]) {
      const sh = loc(BF, bodyC, side * BR[0] * 0.85, BR[1] * (A.up ?? 0.1), -BR[2] * (A.fwd ?? 0.5));
      const reach = s(A.len);
      const hand = A.ground ? [sh[0] + side * s(1.2), 0.6, sh[2] - s(R(0.5, 2))] : V.add(sh, V.mul(V.norm([side * R(0.2, 0.6), R(-0.8, 0.4), -R(0.6, 1)]), reach));
      const el = ik(sh, hand, reach * 0.55, reach * 0.55, [side, 0.3, 0.6]);
      put(ids, ball(main), sh, I);
      bone(ids, sh, el, [main, limbCol], A.thin);
      put(ids, ball(limbCol), el, I);
      bone(ids, el, hand, [limbCol, main], A.thin);
      if (A.claw) {
        const d = V.norm(V.sub(hand, el)), t = take('slope', 2, 2, 3, [hornCol]) || take('box', 2, 2, 3, [hornCol]);
        put(ids, t, V.add(hand, V.add(V.mul(d, 1.0), [0, 0.6, 0])), frameQuat([0, 1, 0], V.mul(d, -1)));
        put(ids, t, V.add(hand, V.add(V.mul(d, 1.0), [0, -0.6, 0])), frameQuat([0, -1, 0], V.mul(d, -1)));
      } else {
        const c = deco(['spike'], [{ id: 15 }]);
        if (c && A.claws) for (const o of [-0.6, 0, 0.6]) put(ids, c, V.add(hand, [o, 0, 0]), frameQuat(V.norm(V.sub(hand, el)), [0, 1, 0]));
      }
    }
  });
  if (spec.tentacles) run('Add the tentacles', ids => {
    for (let i = 0; i < spec.tentacles; i++) {
      const a0 = (i / spec.tentacles) * Math.PI * 2 + R(-0.2, 0.2);
      const a = loc(BF, bodyC, Math.cos(a0) * BR[0] * 0.8, -BR[1] * 0.5, Math.sin(a0) * BR[2] * 0.8);
      const out = [Math.cos(a0), 0, Math.sin(a0)];
      const end = V.add(a, V.add(V.mul(out, s(R(4, 7))), [0, R(-1, 3), 0]));
      chain(ids, a, V.add(V.lerp(a, end, 0.5), [0, s(-1.5), 0]), [end[0], Math.max(0.6, end[1]), end[2]], [stripe || main, main], 0.3);
    }
  });
  if (spec.wings) run('Add the wings', ids => {
    const t = take('box', 4, 2, 1, [hornCol]) || take('box', 2, 2, 1, [hornCol]), flap = R(0.1, 0.7);
    for (const side of [-1, 1]) for (let i = 0; i < spec.wings; i++) for (let k = 0; k < 3; k++) {
      const p = loc(BF, bodyC, side * (BR[0] + 1 + i * 2.4), BR[1] * 0.6 + i * 2.4 * Math.sin(flap), -BR[2] * 0.4 + k * 2);
      put(ids, t, p, frameQuat(V.norm([-side * Math.sin(flap), Math.cos(flap), 0]), [0, 0, 1]), { w: 2, d: 2 });
    }
  });
  return b.pieces.length >= 12;
}

const CREATURES = {
  // Dinosaurs
  rex: r => ({ legs: 2, legLen: 5, foot: [3, 2], claws: true, body: { R: [3, 2.6, 4.5], pitch: -0.15 }, legZ: 0.15, neck: { len: 2.5, rise: 0.6, thick: 1 }, neckUp: 0.5, head: { R: [2.4, 2, 2.4], snout: 2.5, jaw: 0.5, teeth: true }, tail: { len: 9, rise: 0.15, arc: 0.5, thick: 0.55 }, arms: { len: 2, thin: true, claws: true, up: -0.2 }, back: r() < 0.3 ? 'spikes' : null }),
  raptor: r => ({ legs: 2, legLen: 4.5, thin: true, foot: [2, 2], claws: true, body: { R: [2, 1.8, 3.4], pitch: -0.25 }, legZ: 0.1, neck: { len: 3.5, rise: 0.9, bend: -0.8, thick: 0.3 }, head: { R: [1.5, 1.3, 1.8], snout: 2.5, jaw: 0.4, teeth: true, crest: r() < 0.6 }, tail: { len: 10, rise: 0.25, curl: 0.15, arc: 0.6, thick: 0.25 }, arms: { len: 3, thin: true, claws: true } }),
  sauropod: r => ({ legs: 4, legLen: 5, foot: [2, 2], body: { R: [3.4, 2.8, 5] }, neck: { len: 11, rise: 1.0, bend: 1.5, thick: 0.45 }, neckUp: 0.4, head: { R: [1.3, 1.2, 1.5], snout: 1 }, tail: { len: 12, rise: -0.1, curl: 0.4, arc: 0.3, thick: 0.4 } }),
  trike: r => ({ legs: 4, legLen: 3.2, foot: [2, 2], body: { R: [3.4, 2.4, 4.6] }, head: { R: [2.2, 1.8, 2], snout: 1.8, beak: true, horns: 2, hornFwd: 1.4, noseHorn: true, frill: true }, neckUp: 0.1, tail: { len: 5, rise: -0.2, thick: 0.6 } }),
  stego: r => ({ legs: 4, legLen: 3, legLen2: 4.5, foot: [2, 2], body: { R: [3, 3, 4.8], pitch: 0.12 }, back: 'plates', head: { R: [1.3, 1.2, 1.6], snout: 1.5 }, neckUp: -0.2, tail: { len: 7, rise: 0.15, thick: 0.5, tip: 'spikes' } }),
  ankylo: r => ({ legs: 4, legLen: 2.2, foot: [2, 2], body: { R: [4, 2, 4.6] }, back: 'spikes', head: { R: [2, 1.4, 1.8], snout: 1, horns: 2, spread: 1 }, neckUp: 0, tail: { len: 7, rise: 0, curl: 0.3, thick: 0.45, tip: 'club' } }),
  spino: r => ({ ...CREATURES.rex(r), back: 'sail', head: { R: [1.8, 1.5, 2], snout: 3.5, jaw: 0.35, teeth: true } }),
  // Monsters
  brute: r => ({ legs: 2, legLen: 3, foot: [3, 2], claws: true, body: { R: [3.6, 3.6, 3], pitch: 0.45 }, bodyUp: 0.9, legZ: 0.2, head: { R: [1.8, 1.6, 1.6], jaw: 0.5, teeth: true, horns: r() < 0.7 ? 2 : 0, eyes: r() < 0.3 ? 1 : 2 }, neckUp: 0.8, arms: { len: 8, ground: true, up: 0.5, fwd: 0.2, claws: true }, back: r() < 0.5 ? 'spikes' : null }),
  spider: r => ({ legs: 8, legLen: 5, spidery: true, splay: 3.5, thin: true, stride: 0.6, hipX: 0.5, foot: [1, 1], body: { R: [2.4, 1.8, 2.4] }, body2: { R: [3.6, 3, 4], dy: 0.6, pitch: 0.2 }, head: { R: [1.6, 1.2, 1.2], eyes: r() < 0.5 ? 4 : 6, jaw: 0.6, teeth: true }, neckUp: -0.1 }),
  scorpion: r => ({ legs: 6, legLen: 3.5, spidery: true, splay: 2.6, thin: true, foot: [1, 1], body: { R: [3, 1.6, 4] }, head: { R: [1.6, 1.1, 1.2], eyes: 2 }, arms: { len: 5, claw: true, up: 0, fwd: 0.8 }, tail: { len: 10, rise: 1.4, arc: 3, thick: 0.6, tip: 'stinger', up: 0.3 } }),
  blob: r => ({ legs: 0, sit: 0.6, body: { R: [4.4, 3.8, 4] }, bodyUp: 0, head: { R: [2.2, 1.4, 1.2], eyes: Math.ceil(r() * 4) + 1, jaw: 0.4, teeth: true, horns: r() < 0.5 ? 2 : 0 }, neckUp: 0.3, tentacles: 4 + Math.floor(r() * 4) }),
  serpent: r => ({ legs: 0, sit: -0.6, body: { R: [3, 1.6, 3.6] }, neck: { len: 12, rise: 1.2, bend: 3, thick: 0.85 }, neckUp: 0.2, head: { R: [2, 1.6, 2], snout: 2, jaw: 0.6, teeth: true, horns: r() < 0.6 ? 2 : 0, crest: r() < 0.4 }, tail: { len: 10, rise: 0, curl: 0.7, arc: 0, thick: 0.6, tip: r() < 0.5 ? 'stinger' : null }, back: 'spikes' }),
  hydra: r => ({ legs: 4, legLen: 3.5, foot: [3, 2], claws: true, body: { R: [3.6, 2.8, 4.4] }, heads: 3, neck: { len: 6, rise: 0.8, bend: 1, thick: 0.5 }, neckUp: 0.5, head: { R: [1.4, 1.2, 1.4], snout: 1.5, jaw: 0.5, teeth: true, horns: 2 }, tail: { len: 7, rise: 0, curl: 0.4, thick: 0.5, tip: 'spikes' }, wings: r() < 0.4 ? 2 : 0, back: 'spikes' }),
  cyclops: r => ({ legs: 2, legLen: 5, foot: [3, 2], body: { R: [3, 3.4, 2.6], pitch: 0.15 }, bodyUp: 0.9, legZ: 0, head: { R: [2, 2, 1.8], eyes: 1, jaw: 0.3, teeth: true, horns: r() < 0.6 ? 1 : 2 }, neckUp: 0.9, arms: { len: 6, up: 0.4, fwd: 0.1, claws: true } }),
  bug: r => ({ legs: 6, legLen: 3, spidery: true, splay: 2.2, thin: true, foot: [1, 1], body: { R: [2.4, 1.8, 2.8] }, body2: { R: [3.2, 2.4, 4], dy: 0.4 }, head: { R: [1.6, 1.3, 1.3], eyes: 2, jaw: 0.5, teeth: true, horns: 2, spread: 0.3, hornFwd: 1.2 }, wings: r() < 0.6 ? 1 : 0 }),
  dragon: r => ({ legs: 4, legLen: 4, foot: [3, 2], claws: true, body: { R: [3, 2.6, 4.6], pitch: -0.1 }, neck: { len: 6, rise: 0.9, bend: 1, thick: 0.6 }, neckUp: 0.5, head: { R: [1.8, 1.5, 1.8], snout: 2, jaw: 0.5, teeth: true, horns: 2, hornFwd: -0.6 }, tail: { len: 10, rise: 0.1, curl: 0.5, thick: 0.4, tip: 'spikes' }, wings: 2, back: 'spikes' }),
  // Animals
  dog: r => ({ legs: 4, legLen: 4, thin: r() < 0.5, foot: [2, 2], body: { R: [2, 2, 3.6] }, neck: { len: 2, rise: 1.0, thick: 1 }, neckUp: 0.4, head: { R: [1.6, 1.6, 1.6], snout: r() < 0.7 ? 1.8 : 0, ears: r() < 0.5 ? 'pointy' : 'flap' }, tail: { len: 3.5, rise: 0.9, curl: 0.3, thick: 0.2 } }),
  cat: r => ({ legs: 4, legLen: 3.6, thin: true, foot: [2, 2], body: { R: [1.8, 1.8, 3.4] }, neckUp: 0.6, head: { R: [1.8, 1.6, 1.5], ears: 'pointy', eyes: 2 }, tail: { len: 6, rise: 1.3, curl: 0.6, arc: 1, thick: 0 } }),
  horse: r => ({ legs: 4, legLen: 6, thin: true, foot: [2, 2], body: { R: [2.4, 2.4, 4.4] }, neck: { len: 4.5, rise: 1.1, thick: 1 }, neckUp: 0.5, head: { R: [1.4, 1.4, 1.6], snout: 2.2, ears: 'pointy', crest: true }, tail: { len: 4, rise: -0.6, curl: 0.2, thick: 0.4 } }),
  giraffe: r => ({ legs: 4, legLen: 7.5, thin: true, foot: [2, 2], body: { R: [2.2, 2.2, 3.4], pitch: 0.2 }, neck: { len: 10, rise: 1.25, thick: 0.6 }, neckUp: 0.5, head: { R: [1.2, 1.2, 1.4], snout: 1.6, horns: 2, spread: 0.1, ears: 'nub' }, tail: { len: 3, rise: -1, thick: 0 } }),
  bird: r => ({ legs: 2, legLen: 3.5, thin: true, foot: [2, 2], claws: true, body: { R: [2.2, 2.4, 3], pitch: -0.4 }, legZ: 0.1, neckUp: 0.7, head: { R: [1.4, 1.4, 1.4], beak: true, crest: r() < 0.5 }, tail: { len: 3, rise: 0.3, thick: 0, tip: 'fan' }, wings: 1 }),
  bunny: r => ({ legs: 4, legLen: 2.4, legLen2: 3.2, foot: [3, 2], body: { R: [2.4, 2.4, 3], pitch: 0.35 }, neckUp: 0.8, head: { R: [1.8, 1.6, 1.6], ears: 'long' }, tail: { len: 1, rise: 0.5, tip: 'club', thick: 0 } }),
  turtle: r => ({ legs: 4, legLen: 1.8, splay: 1.4, foot: [2, 2], body: { R: [4, 2.2, 4.4] }, bodyUp: 0.3, back: 'shell', neck: { len: 2.5, rise: 0.4, thick: 1 }, neckUp: -0.2, head: { R: [1.3, 1.1, 1.3] }, tail: { len: 1.5, rise: -0.3, thick: 0 } }),
  elephant: r => ({ legs: 4, legLen: 4.5, foot: [2, 2], body: { R: [3.4, 3.2, 4.4] }, neckUp: 0.4, head: { R: [2.2, 2.2, 1.8], ears: 'flap', trunk: true, tusks: true }, tail: { len: 3, rise: -1.2, thick: 0 } }),
  bear: r => ({ legs: 4, legLen: 3.6, foot: [3, 2], claws: true, body: { R: [3, 3, 4], pitch: -0.1 }, neckUp: 0.5, head: { R: [2, 1.8, 1.8], snout: 1.4, ears: 'nub', jaw: r() < 0.4 ? 0.4 : 0, teeth: true }, tail: { len: 1, rise: 0.3, thick: 1 } }),
};
const CREATURE_SETS = {
  dinosaur: ['rex', 'raptor', 'sauropod', 'trike', 'stego', 'ankylo', 'spino'],
  monster: ['brute', 'spider', 'scorpion', 'blob', 'serpent', 'hydra', 'cyclops', 'bug', 'dragon'],
  animal: ['dog', 'cat', 'horse', 'giraffe', 'bird', 'bunny', 'turtle', 'elephant', 'bear'],
};
const SPECIES = {
  mframe: 'Frame mech', mronin: 'Ronin mech', mtrooper: 'Trooper mech', mgundam: 'Gundam-style mech', msquad: 'Squad mech',
  boat_sail: 'Sailboat', boat_galleon: 'Pirate galleon', boat_tug: 'Tugboat', boat_speed: 'Speedboat', boat_viking: 'Viking longship',
  castle_keep: 'Castle with keep', castle_tower: 'Round tower', castle_fortress: 'Fortress',
  i_ant: 'Ant', i_beetle: 'Beetle', i_ladybug: 'Ladybug', i_bee: 'Bee', i_butterfly: 'Butterfly', i_dragonfly: 'Dragonfly', i_mantis: 'Praying mantis', i_grasshopper: 'Grasshopper',
  b_pistol: 'Pistol', b_rifle: 'Rifle', b_ray: 'Ray gun', b_rocket: 'Rocket launcher', b_minigun: 'Minigun', b_plasma: 'Plasma cannon', ahuman: 'Astro bot', adog: 'Astro dog', aspider: 'Blade spider',
  rex: 'T. rex', raptor: 'Raptor', sauropod: 'Long-neck', trike: 'Triceratops', stego: 'Stegosaurus', ankylo: 'Ankylosaurus', spino: 'Spinosaurus',
  brute: 'Brute', spider: 'Giant spider', scorpion: 'Scorpion', blob: 'Tentacle blob', serpent: 'Sea serpent', hydra: 'Three-headed hydra', cyclops: 'Cyclops', bug: 'Mega bug', dragon: 'Dragon',
  dog: 'Dog', cat: 'Cat', horse: 'Horse', giraffe: 'Giraffe', bird: 'Bird', bunny: 'Bunny', turtle: 'Turtle', elephant: 'Elephant', bear: 'Bear',
};
function posedCreature(b, S, kind) {
  const set = CREATURE_SETS[kind], force = globalThis.__creature, name = force && set.includes(force) ? force : set[(Math.imul(CSEED ^ 0x9e37, 0x85ebca6b) >>> 7) % set.length];
  b.creature = name;
  b.species = name;
  const ok = creature(b, S, CREATURES[name](b.rand));
  // Rest the lowest piece on the ground.
  let low = Infinity;
  for (const p of b.pieces) if (p.world) low = Math.min(low, p.world.y - (p.h || 3) * 0.2);
  if (isFinite(low)) for (const p of b.pieces) if (p.world) p.world.y -= low;
  return ok;
}

// ---- House: laid course by course like a real LEGO build ----
function brickHouse(b, S) {
  const K = creatureKit(b), { take, takeX, deco, put, run } = K;
  const rnd = b.rand, pk = a => a[Math.floor(rnd() * a.length)], I = [0, 0, 0, 1];
  const P = b.pal;
  const W = 2 * Math.round(Z([3, 4, 5, 6, 7, 8, 9], S) + (rnd() < 0.4 ? 1 : 0)), D = 2 * Math.round(Z([3, 3, 4, 4, 5, 6, 7], S) + (rnd() < 0.3 ? 1 : 0));
  const storeys = S >= 3 && rnd() < 0.45 ? 2 : 1, floorC = S >= 2 ? 4 : 3, courses = floorC * storeys;
  const roof = pk(S >= 2 ? ['gable', 'gable', 'hip', 'flat', 'gable'] : ['gable', 'flat']);
  const porch = S >= 2 && rnd() < 0.55, chimney = roof !== 'flat' && rnd() < 0.6;
  const cols = [P.primary, P.secondary, P.accent].filter(Boolean).sort(() => rnd() - 0.5);
  const wall = cols[0], wall2 = rnd() < 0.5 ? cols[1] : wall, trim = cols[1] || P.joint, roofC = pick2(), doorC = cols[2] || P.joint;
  function pick2() { const sl = new Map(); for (const t of b.types) if (t.shape === 'slope' && !t.color.trans && t.L === 2 && t.W === 2) sl.set(t.color.id, [t.color, (sl.get(t.color.id)?.[1] || 0) + t.count]); const o = [...sl.values()].filter(v => v[1] >= 8).map(v => v[0]).filter(c => c.id !== wall.id); return o.length ? pk(o) : P.joint; }
  const glass = b.types.find(t => t.count >= 4 && t.color.trans && t.shape === 'box' && t.h === 3 && t.W === 1) || null;
  const Y = c => 0.4 + c * 1.2 + 0.6;
  const ALONG = (x, z, L, horiz) => horiz ? { pos: [x + L / 2, 0, z + 0.5], ex: { w: L, d: 1 } } : { pos: [x + 0.5, 0, z + L / 2], ex: { w: 1, d: L } };
  // Openings per wall side (0 front, 1 right, 2 back, 3 left): [start, width, c0, c1]
  const open = { 0: [], 1: [], 2: [], 3: [] };
  const doorW = W >= 10 && rnd() < 0.4 ? 4 : 2, doorX = W / 2 - doorW / 2;
  open[0].push([doorX, doorW, 0, 3, 'door']);
  const winW = pk([2, 2, 4]), winH = pk([2, 2, 3].map(v => Math.min(v, floorC - 1)));
  for (let f = 0; f < storeys; f++) {
    const c0 = f * floorC + 1, c1 = Math.min(c0 + winH, (f + 1) * floorC - (f === storeys - 1 ? 0 : 0));
    const spots = (len, avoid) => { const out = []; const gap = winW + pk([2, 3, 4]); for (let s = 2; s + winW <= len - 2; s += gap) if (!avoid || !(s < avoid[0] + avoid[1] + 1 && s + winW > avoid[0] - 1)) out.push(s); return out; };
    const sym = arr => arr.filter(s => true);
    for (const s of spots(W, f === 0 ? [doorX, doorW] : null)) open[0].push([s, winW, c0, c1, 'win']);
    for (const s of spots(W)) open[2].push([s, winW, c0, c1, 'win']);
    for (const s of spots(D)) { open[1].push([s, winW, c0, c1, 'win']); open[3].push([s, winW, c0, c1, 'win']); }
  }
  // Mirror front windows so the front reads balanced.
  const isOpen = (side, u, c) => open[side].some(([s, w, c0, c1]) => u >= s && u < s + w && c >= c0 && c < c1);
  const lay = (ids, side, c, col) => {
    const horiz = side === 0 || side === 2, len = horiz ? W : D;
    const odd = c % 2 === 1, own = horiz ? !odd : odd; // corners alternate between walls
    let u = own ? 0 : 1; const end = own ? len : len - 1;
    let first = true;
    while (u < end) {
      if (isOpen(side, u, c)) { u++; first = true; continue; }
      let run2 = 0; while (u + run2 < end && !isOpen(side, u + run2, c)) run2++;
      let L = run2 >= 4 ? 4 : run2 >= 2 ? 2 : 1;
      if (first && odd && run2 >= 3 && L === 4) L = 2;
      if (first && !odd && run2 >= 3 && L === 4 && rnd() < 0.3) L = 3 <= run2 ? 2 : L;
      first = false;
      let t = take('box', L, 1, 3, [col]);
      if (!t) { L = 1; t = take('box', 1, 1, 3, [col]); }
      const x = side === 0 ? u : side === 2 ? u : side === 1 ? W - 1 : 0, z = side === 0 ? 0 : side === 2 ? D - 1 : u;
      const a = ALONG(x, z, L, horiz); a.pos[1] = Y(c);
      put(ids, t, a.pos, I, a.ex);
      u += L;
    }
  };
  run('Lay the base plates', ids => {
    const z0 = porch ? -3 : -1, x0 = -1, x1 = W + 1, z1 = D + 1;
    for (let z = z0; z < z1; z += 2) for (let x = x0; x < x1;) {
      const L = x + 4 <= x1 ? 4 : 2, t = take('box', L, 2, 1, [P.joint]) || take('box', 2, 2, 1, [P.joint]);
      put(ids, t, [x + L / 2, 0.2, z + 1], I, { w: L, d: 2 }); x += L;
    }
  });
  for (let f = 0; f < storeys; f++) {
    run(storeys > 1 ? (f ? 'Build the upstairs walls' : 'Build the ground floor walls') : 'Build the walls', ids => {
      for (let c = f * floorC; c < (f + 1) * floorC; c++) {
        const col = c === (f + 1) * floorC - 1 && f < storeys - 1 ? trim : f ? wall2 : wall;
        for (const side of [0, 1, 2, 3]) lay(ids, side, c, col);
      }
    });
    run(f ? 'Fit the upstairs windows' : storeys > 1 ? 'Fit the door and windows' : 'Fit the door and windows', ids => {
      for (const side of [0, 1, 2, 3]) for (const [s, w, c0, c1, kind] of open[side]) {
        if (c0 < f * floorC || c0 >= (f + 1) * floorC) continue;
        const horiz = side === 0 || side === 2;
        const x = side === 1 ? W - 1 : side === 3 ? 0 : s, z = side === 0 ? 0 : side === 2 ? D - 1 : s;
        const lint = take('box', w, 1, 1, [trim]) || take('box', 2, 1, 1, [trim]);
        const top = ALONG(x, z, w, horiz); top.pos[1] = 0.4 + c1 * 1.2 + 0.2;
        if (c1 < courses) put(ids, lint, top.pos, I, top.ex);
        if (kind === 'door') {
          for (let c = c0; c < c1; c++) { const a = ALONG(x, z + (horiz ? 0.35 : 0), w, horiz); a.pos[1] = Y(c); put(ids, take('box', w, 1, 3, [doorC]) || take('box', 2, 1, 3, [doorC]), a.pos, I, a.ex); }
        } else {
          const sill = ALONG(x + (side === 1 ? 0.5 : side === 3 ? -0.5 : 0), z + (side === 0 ? -0.5 : side === 2 ? 0.5 : 0), w, horiz); sill.pos[1] = 0.4 + c0 * 1.2 - 0.2;
          put(ids, take('box', w, 1, 1, [trim]) || lint, sill.pos, I, sill.ex);
          if (glass) for (let c = c0; c < c1; c++) for (let k = 0; k < w; k += glass.L) { const a = ALONG(horiz ? x + k : x, horiz ? z : z + k, glass.L, horiz); a.pos[1] = Y(c); put(ids, glass, a.pos, I, a.ex); }
        }
      }
    });
  }
  const topY = 0.4 + courses * 1.2;
  if (porch) run('Build the porch', ids => {
    const post = take('round', 1, 1, 3, [trim]) || take('box', 1, 1, 3, [trim]);
    for (const x of [0, W - 1]) for (let c = 0; c < floorC; c++) put(ids, post, [x + 0.5, Y(c), -2.5], I);
    const pc = 0.4 + floorC * 1.2;
    for (let x = -1; x < W + 1;) { const L = x + 4 <= W + 1 ? 4 : 2; put(ids, take('box', L, 2, 1, [trim]) || take('box', 2, 2, 1, [trim]), [x + L / 2, pc + 0.2, -2], I, { w: L, d: 2 }); x += L; }
    for (let x = -1; x < W + 1; x += 2) put(ids, take('slope', 2, 2, 3, [roofC]), [x + 1, pc + 0.4 + 0.6, -2], I);
  });
  run('Lay the ceiling', ids => {
    for (let z = -1; z < D + 1; z += 2) for (let x = -1; x < W + 1;) { const L = x + 4 <= W + 1 ? 4 : 2; put(ids, take('box', L, 2, 1, [trim]) || take('box', 2, 2, 1, [trim]), [x + L / 2, topY + 0.2, z + 1], I, { w: L, d: 2 }); x += L; }
  });
  const ry = topY + 0.4;
  if (roof === 'flat') {
    run('Build the roof wall', ids => {
      for (let x = -1; x < W + 1; x += 2) { put(ids, take('box', 2, 1, 3, [wall]), [x + 1, ry + 0.6, -0.5], I, { w: 2, d: 1 }); put(ids, take('box', 2, 1, 3, [wall]), [x + 1, ry + 0.6, D + 0.5], I, { w: 2, d: 1 }); }
      for (let z = 0; z < D; z += 2) { put(ids, take('box', 2, 1, 3, [wall]), [-0.5, ry + 0.6, z + 1], I, { w: 1, d: 2 }); put(ids, take('box', 2, 1, 3, [wall]), [W + 0.5, ry + 0.6, z + 1], I, { w: 1, d: 2 }); }
    });
    run('Add the roof garden', ids => {
      const bush = take('round', 2, 2, 3, [{ id: 2 }, { id: 10 }, P.accent]);
      for (let i = 0; i < Math.max(2, W / 3); i++) put(ids, bush, [1 + Math.floor(rnd() * (W - 2)) + 0.5, ry + 0.6, 1 + Math.floor(rnd() * (D - 2)) + 0.5], I);
      const d = deco(['dish', 'antenna']); if (d) put(ids, d, [W - 1.5, ry + 0.6, D - 1.5], I);
    });
    return true;
  }
  run('Build the roof', ids => {
    for (let i = 0; ; i++) {
      const f = -1 + i, bz = D + 1 - i, y = ry + i * 1.2 + 0.6;
      if (bz - f < 2) break;
      const xa = roof === 'hip' ? -1 + i : -1, xb = roof === 'hip' ? W + 1 - i : W + 1;
      if (xb - xa < 2) break;
      if (bz - f <= 2) { for (let x = xa; x < xb; x += 2) put(ids, take('box', 2, 2, 3, [roofC]) , [x + 1, y, f + 1], I); break; }
      for (let x = xa; x < xb;) { const L = x + 4 <= xb ? 4 : 2, t = (L === 4 && takeX('slope', 4, 2, 3, roofC)) || takeX('slope', 2, 2, 3, roofC) || take('slope', 2, 2, 3, [roofC]), LL = t?.L === 4 || t?.W === 4 ? L : 2;
        put(ids, t, [x + LL / 2, y, f + 1], I, { w: LL, d: 2 }); put(ids, t, [x + LL / 2, y, bz - 1], frameQuat([0, 1, 0], [0, 0, -1]), { w: LL, d: 2 }); x += LL; }
      if (roof === 'hip') for (let z = f + 2; z < bz - 2; z += 2) { const t = take('slope', 2, 2, 3, [roofC]); put(ids, t, [xa + 1, y, z + 1], frameQuat([0, 1, 0], [1, 0, 0])); put(ids, t, [xb - 1, y, z + 1], frameQuat([0, 1, 0], [-1, 0, 0])); }
      else for (const x of [0, W - 1]) for (let z = f + 2; z < bz - 2; z += 2) put(ids, take('box', 2, 1, 3, [wall2]) || take('box', 1, 1, 3, [wall2]), [x + 0.5, y, z + 1], I, { w: 1, d: 2 });
      const inner = roof === 'hip' ? [xa + 2, xb - 2] : [1, W - 1];
      for (let z = f + 2; z < bz - 2; z += 2) for (let x = inner[0]; x < inner[1]; x += 2) put(ids, take('box', 2, 2, 1, [P.joint]), [x + 1, y - 0.4, z + 1], I);
    }
  });
  if (chimney) run('Build the chimney', ids => {
    const t = take('box', 2, 2, 3, [P.joint, trim]), x = W - 3, z = Math.max(0, Math.floor(D / 2) - 2);
    for (let c = 0; c < Math.ceil(D / 2) + 2; c++) put(ids, t, [x + 1, ry + c * 1.2 + 0.6, z + 1], I);
  });
  return true;
}

// ---- Shared helpers for brick-placed vehicles ----
function vkit(b) {
  const K = creatureKit(b), I = [0, 0, 0, 1];
  // Fill a rectangle with bricks or plates (h = 3 or 1), bottom at y.
  const slab = (ids, x0, x1, z0, z1, y, h, cols) => {
    const hh = h * 0.4;
    for (let z = z0; z < z1;) {
      const W = z + 2 <= z1 ? 2 : 1;
      for (let x = x0; x < x1;) {
        let L = x + 4 <= x1 ? 4 : x + 2 <= x1 ? 2 : 1, t = null;
        while (L >= 1 && !(t = K.take('box', L, W, h, cols))) L = L === 4 ? 2 : L - 1;
        if (!t) { x++; continue; }
        K.put(ids, t, [x + L / 2, y + hh / 2, z + W / 2], I, { w: L, d: W });
        x += L;
      }
      z += W;
    }
  };
  const face = f => frameQuat([0, 1, 0], V.mul(f, -1));
  const slope = (ids, pos, f, cols, L = 2, W = 2) => K.put(ids, K.take('slope', L, W, 3, cols) || K.take('slope', 2, 2, 3, cols), pos, face(f));
  const ground = () => { let low = Infinity; for (const p of b.pieces) if (p.world) low = Math.min(low, p.world.y - (p.h || 3) * 0.2); if (isFinite(low)) for (const p of b.pieces) if (p.world) p.world.y -= low; };
  return { ...K, I, slab, face, slope, ground };
}

function brickCar(b, S) {
  const K = vkit(b), { take, deco, put, run, slab, slope, I } = K;
  const rnd = b.rand, pk = a => a[Math.floor(rnd() * a.length)], R = (a, c) => a + (c - a) * rnd();
  const P = b.pal, cols = [P.primary, P.secondary, P.accent].filter(Boolean).sort(() => rnd() - 0.5);
  const main = cols[0], trim = cols[1] || P.joint, pop = cols[2] || trim, frame = P.joint || trim;
  const blk = b.types.find(t => t.color.name === 'Black') ? b.types.find(t => t.color.name === 'Black').color : frame;
  const glass = b.types.find(t => t.color.trans && t.shape === 'slope' && t.count >= 2) || b.types.find(t => t.color.trans && t.shape === 'box' && t.h === 3 && t.count >= 2);
  const style = pk(['hotrod', 'hotrod', 'kart', 'roadster', 'coupe']);
  b.carStyle = style;
  const sc = [0.8, 0.85, 0.95, 1, 1.15, 1.3, 1.45][S];
  const W = style === 'kart' ? 4 : 6, L = 2 * Math.round((style === 'kart' ? 6 : R(7, 9)) * sc), z0 = -L / 2, z1 = L / 2;
  const fz = z0 + 2.5, rz = z1 - 2.5, x0 = -W / 2, x1 = W / 2, base = 1.9;
  const tyre = deco(['wheel'], [blk]);
  const wheel = (ids, x, z, big) => {
    const wq = frameQuat([0, 1, 0], [0, 0, 1]), k = (big ? 2.1 : 1.5) * Math.min(1.3, sc), r = 0.95 * k;
    if (tyre) put(ids, tyre, [x, r, z], wq, { h: 4.75, scale: k });
    else for (const o of big ? [-0.6, 0.6] : [0]) put(ids, take('round', 2, 2, 3, [blk]), [x + o, r, z], frameQuat([1, 0, 0], [0, 1, 0]));
    put(ids, take('round', 2, 2, 1, [frame, trim]) || take('round', 1, 1, 1, [frame]), [x + Math.sign(x) * 0.45 * k, r, z], frameQuat([Math.sign(x), 0, 0], [0, 1, 0]));
  };
  run('Build the chassis', ids => {
    for (const x of [x0, x1 - 1]) slab(ids, x, x + 1, z0 + 1, z1 - 1, base, 1, [frame, blk]);
    slab(ids, x0, x1, fz - 1, fz + 1, base + 0.4, 1, [frame]);
    slab(ids, x0, x1, rz - 1, rz + 1, base + 0.4, 1, [frame]);
  });
  run('Fit the wheels', ids => {
    const big = style === 'hotrod' || style === 'roadster';
    for (const s of [-1, 1]) { wheel(ids, s * (W / 2 + 0.9), fz, false); wheel(ids, s * (W / 2 + (big ? 1.3 : 0.9)), rz, big); }
  });
  const y1 = base + 0.8;
  if (style === 'kart') {
    run('Build the tub', ids => {
      slab(ids, x0, x1, z0 + 1, z1 - 1, y1, 1, [main]);
      for (const s of [-1, 1]) slab(ids, s < 0 ? x0 : x1 - 1, s < 0 ? x0 + 1 : x1, z0 + 3, z1 - 2, y1 + 0.4, 3, [main]);
      for (let x = x0; x < x1; x += 2) slope(ids, [x + 1, y1 + 0.4 + 0.6, z0 + 1], [0, 0, -1], [main]);
      slab(ids, x0, x1, z1 - 2, z1, y1 + 0.4, 3, [trim]);
    });
    run('Add the seat and steering wheel', ids => {
      slab(ids, -1, 1, 0, 2, y1 + 0.4, 1, [blk]);
      slab(ids, -1, 1, 2, 3, y1 + 0.4, 3, [blk]);
      put(ids, take('round', 1, 1, 3, [blk]), [0, y1 + 1.2, -1.5], frameQuat([0, 1, 0.6], [0, 0, 1]));
      put(ids, take('round', 2, 2, 1, [blk]), [0, y1 + 1.9, -1.9], frameQuat([0, 0.6, -1], [0, 1, 0]));
      if (rnd() < 0.6) slab(ids, x0 - 1, x1 + 1, z1 - 1, z1, y1 + 1.6, 1, [pop]);
    });
  } else {
    const cabZ0 = style === 'coupe' ? -1 : 0, cabZ1 = z1 - 1, hoodTop = y1 + (style === 'roadster' ? 1.2 : 0.4);
    run('Build the body', ids => {
      slab(ids, x0, x1, z0 + 1, z1, y1, 1, [main]);
      slab(ids, x0, x1, cabZ0, cabZ1, y1 + 0.4, 3, [main]);
      slab(ids, x0, x1, cabZ0, cabZ1, y1 + 1.6, 3, [main]);
      for (const s of [-1, 1]) slab(ids, s < 0 ? x0 - 1 : x1, s < 0 ? x0 : x1 + 1, cabZ0 + 1, cabZ1, y1 + 0.4, 1, [pop]);
      if (style === 'roadster') {
        slab(ids, x0 + 1, x1 - 1, z0 + 2, cabZ0, y1 + 0.4, 3, [main]);
        for (let x = x0 + 1; x < x1 - 1; x += 2) slope(ids, [x + 1, y1 + 1.0, z0 + 1], [0, 0, -1], [main]);
      }
    });
    run('Add the flame stripes', ids => {
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) put(ids, take('box', 2, 1, 1, [pop]) || take('box', 1, 1, 1, [pop]), [s * (W / 2 + 0.1), y1 + 1.0 + (i % 2) * 0.4, cabZ0 + 0.5 + i * 1.1], frameQuat([s, 0, 0], [0, 1, 0]), { w: 1, d: 2 });
    });
    if (style === 'hotrod' || style === 'roadster') run('Build the engine', ids => {
      slab(ids, -1, 1, z0 + 2, cabZ0 - 1, y1 + 0.4, 3, [frame]);
      slab(ids, -1, 1, z0 + 2, cabZ0 - 1, y1 + 1.6, 1, [blk]);
      for (const z of [z0 + 2.5, z0 + 3.5]) put(ids, take('round', 1, 1, 3, [glass ? glass.color : pop, pop]), [0, y1 + 2.6, z], I);
      for (const s of [-1, 1]) {
        const a = [s * 1.6, y1 + 1.0, z0 + 3], e = [s * (W / 2 + 0.8), y1 + 0.2, cabZ1];
        K.chain(ids, a, [s * (W / 2 + 0.8), y1 + 0.6, (a[2] + e[2]) / 2 - 2], e, [frame], 0);
      }
      slab(ids, x0 + 1, x1 - 1, z0, z0 + 1, base + 0.4, 3, [trim]);
      slab(ids, x0 + 1, x1 - 1, z0, z0 + 1, base + 1.6, 3, [trim]);
      for (let i = 0; i < 3; i++) put(ids, take('box', 4, 1, 1, [blk]) || take('box', 2, 1, 1, [blk]), [0, base + 0.8 + i * 0.8, z0 - 0.1], frameQuat([0, 0, -1], [0, 1, 0]), { w: 4, d: 1 });
    });
    else run('Build the bonnet', ids => {
      slab(ids, x0, x1, z0 + 1, cabZ0, y1 + 0.4, 3, [main]);
      for (let x = x0; x < x1; x += 2) slope(ids, [x + 1, y1 + 1.6 + 0.6, cabZ0 - 1], [0, 0, -1], [main]);
    });
    run(style === 'coupe' ? 'Build the cabin' : 'Build the chopped roof', ids => {
      const ry = y1 + 2.8;
      for (const s of [-1, 1]) for (const z of [cabZ0 + 0.5, cabZ1 - 0.5]) for (let k = 0; k < (style === 'coupe' ? 2 : 2); k++) put(ids, take('round', 1, 1, 3, [style === 'coupe' ? main : frame]) || take('box', 1, 1, 3, [main]), [s * (W / 2 - 0.5), ry + 0.6 + k * 1.2, z], I);
      if (style === 'coupe' && glass) for (let x = x0 + 1; x < x1 - 1; x += 2) put(ids, glass, [x + 1, ry + 1.2, cabZ0 + 0.5], K.face([0, 0, -1]));
      slab(ids, x0, x1, cabZ0, cabZ1, ry + 2.4, 1, [style === 'hotrod' ? trim : main]);
      if (style === 'hotrod') slope(ids, [0, ry + 2.8 + 0.6, cabZ0 + 1], [0, 0, -1], [trim]);
    });
    if (rnd() < 0.4) run('Mount the guns', ids => {
      for (const s of [-1, 1]) { const g = [s * 1.5, y1 + 2.4, z0 + 1]; K.bone(ids, [g[0], g[1], cabZ0 - 1], g, [P.joint || frame], true); put(ids, take('round', 1, 1, 1, [pop]), [g[0], g[1], z0 - 0.2], frameQuat([0, 0, -1], [0, 1, 0])); }
    });
  }
  run('Add the lights', ids => {
    const lt = b.types.find(t => t.color.trans && t.shape === 'round' && t.L === 1 && t.h === 1) || take('round', 1, 1, 1, [pop]);
    for (const s of [-1, 1]) { put(ids, lt, [s * (W / 2 - 0.5), base + 1.4, z0 - 0.1], frameQuat([0, 0, -1], [0, 1, 0])); put(ids, take('round', 1, 1, 1, [P.accent || pop]), [s * (W / 2 - 0.5), base + 1.4, z1 + 0.1], frameQuat([0, 0, 1], [0, 1, 0])); }
  });
  b.noFinish = true;
  K.ground();
  return b.pieces.length >= 25;
}

function brickShip(b, S) {
  const K = vkit(b), { take, put, run, slab, slope, I } = K;
  const rnd = b.rand, pk = a => a[Math.floor(rnd() * a.length)], R = (a, c) => a + (c - a) * rnd();
  const P = b.pal, cols = [P.primary, P.secondary, P.accent].filter(Boolean).sort(() => rnd() - 0.5);
  const hull = cols[0], band = cols[1] || P.joint, pop = cols[2] || band, frame = P.joint || band;
  const glass = b.types.find(t => t.color.trans && t.shape === 'slope' && t.count >= 2) || b.types.find(t => t.color.trans && t.h === 3 && t.count >= 2);
  const lay = pk(['dart', 'twinboom', 'xwing', 'wedge']);
  b.shipStyle = lay;
  const sc = [0.7, 0.8, 0.9, 1, 1.2, 1.4, 1.6][S];
  const L = 2 * Math.round(R(8, 11) * sc), FW = lay === 'wedge' ? 6 : 4, z0 = -L / 2, z1 = L / 2, y = 1.0;
  const bandAt = z => { const k = Math.floor((z - z0) / 2); return k % 4 === 2 || (lay !== 'wedge' && k === 1) ? band : hull; };
  run('Build the fuselage', ids => {
    for (let z = z0 + 2; z < z1; z += 2) {
      const w = lay === 'wedge' ? Math.min(FW, 2 + 2 * Math.floor((z - z0) / 3)) : FW, c = bandAt(z);
      slab(ids, -w / 2, w / 2, z, z + 2, y, 3, [c]);
      slab(ids, -w / 2, w / 2, z, z + 2, y + 1.2, 1, [z < 0 ? frame : c]);
    }
  });
  run('Shape the nose', ids => {
    for (let x = -1; x < 1; x += 2) slope(ids, [x + 1, y + 0.6, z0 + 1], [0, 0, -1], [hull, band]);
    for (let x = -FW / 2; x < FW / 2; x += 2) if (Math.abs(x + 1) > 1) slope(ids, [x + 1, y + 0.6, z0 + 3], [Math.sign(x + 1) * 0.3, 0, -1], [hull]);
    slope(ids, [0, y + 2.2, z0 + 3], [0, 0, -1], [band, hull]);
  });
  run('Fit the canopy', ids => {
    const t = glass || take('slope', 2, 2, 3, [P.joint]);
    put(ids, t, [0, y + 2.2, z0 + 5], K.face([0, 0, -1]));
    put(ids, take('box', 2, 2, 1, [glass ? glass.color : frame]) || t, [0, y + 1.8, z0 + 7], I);
    slope(ids, [0, y + 2.2, z0 + 9], [0, 0, 1], [hull]);
  });
  const span = Math.round(R(5, 8) * sc), wingY = y + 0.4;
  const tips = [];
  run(lay === 'xwing' ? 'Build the X-wings' : 'Build the wings', ids => {
    if (lay === 'xwing') {
      for (const s of [-1, 1]) for (const v of [-1, 1]) {
        const a = 0.3 * v, out = [s * Math.cos(a), Math.sin(a), 0], q = frameQuat([-s * Math.sin(a), Math.cos(a), 0], [0, 0, 1]);
        for (let i = 0; i < span; i += 2) for (let z = 0; z < 6; z += 2) put(ids, take('box', 2, 2, 1, [i >= span - 2 ? pop : hull]), V.add([s * (FW / 2 + 1), wingY + 0.6 + v * 0.3, z1 - 7 + z], V.mul(out, i + 0.2)), q);
        tips.push(V.add([s * (FW / 2 + 1), wingY + 0.6 + v * 0.3, z1 - 6], V.mul(out, span)));
      }
    } else {
      const sweep = lay === 'wedge' ? 1.2 : R(0.4, 0.9);
      for (const s of [-1, 1]) {
        for (let i = 0; i < span; i++) {
          const zs = z1 - 6 + Math.round(i * sweep), ze = Math.min(z1, zs + Math.max(2, 6 - Math.round(i * 0.5)));
          const xa = s < 0 ? -FW / 2 - i - 1 : FW / 2 + i;
          slab(ids, xa, xa + 1, zs, ze, wingY, 1, [i >= span - 2 ? pop : i % 3 === 1 ? band : hull]);
        }
        tips.push([s * (FW / 2 + span), wingY + 0.6, z1 - 6 + Math.round(span * sweep)]);
      }
    }
  });
  if (lay === 'twinboom') run('Build the engine booms', ids => {
    for (const s of [-1, 1]) { const x = s * (FW / 2 + Math.max(2, Math.round(span * 0.5))); for (let z = z0 + 4; z < z1; z += 1.2) put(ids, take('round', 2, 2, 3, [z > 0 ? hull : band]), [x, wingY + 1.2, z], frameQuat([0, 0, 1], [0, 1, 0])); }
  });
  run('Add the engines', ids => {
    for (const s of [-1, 1]) {
      const x = s * (FW / 2 - 1);
      for (let k = 0; k < 2; k++) put(ids, take('round', 2, 2, 3, [frame]), [x, y + 1.2, z1 + 0.6 + k * 1.2], frameQuat([0, 0, 1], [0, 1, 0]));
      const th = b.types.find(t => t.color.trans && t.shape === 'round' && t.L === 2) || take('round', 2, 2, 1, [pop]);
      put(ids, th, [x, y + 1.2, z1 + 2.9], frameQuat([0, 0, 1], [0, 1, 0]));
    }
  });
  run('Mount the wingtip guns', ids => {
    for (const t of tips) { K.bone(ids, V.add(t, [0, 0, 1]), V.add(t, [0, 0, -5 * sc]), [P.joint || frame], true); put(ids, take('round', 1, 1, 1, [pop]), V.add(t, [0, 0, -5 * sc - 0.4]), frameQuat([0, 0, -1], [0, 1, 0])); }
  });
  run('Add the tail fins', ids => {
    const fin = take('box', 4, 1, 1, [hull]) || take('box', 2, 1, 1, [hull]);
    const n = lay === 'dart' ? 1 : 2;
    for (let i = 0; i < n; i++) { const x = n === 1 ? 0 : (i ? 1 : -1) * (FW / 2 - 0.5), lean = n === 1 ? 0 : (i ? 0.35 : -0.35); for (let k = 0; k < 2; k++) put(ids, fin, [x + lean * (k + 0.5), y + 2.2 + k * 1.0, z1 - 2 + k], frameQuat([Math.cos(lean), Math.sin(lean), 0], [0, 0, 1]).map(v => v), { w: 1, d: fin?.L || 4 }); }
  });
  run('Add the details', ids => {
    for (let i = 0; i < 3; i++) put(ids, take('box', 2, 1, 1, [frame]) || take('box', 1, 1, 1, [frame]), [(i - 1) * 1.0, y + 1.8, z1 - 5], frameQuat([0, 1, 0], [1, 0, 0]), { w: 1, d: 2 });
    for (const s of [-1, 1]) put(ids, take('box', 1, 1, 1, [pop]), [s * (FW / 2 + 0.2), y + 0.8, z0 + 6], frameQuat([s, 0, 0], [0, 1, 0]));
  });
  b.noFinish = true;
  K.ground();
  return b.pieces.length >= 30;
}

const PLAN_FN = {
  bcar: b => brickCar(b, b.S), bship: b => brickShip(b, b.S),
  bhouse: b => brickHouse(b, b.S), bboat: b => brickBoat(b, b.S), bcastle: b => brickCastle(b, b.S), binsect: b => brickInsect(b, b.S), bblaster: b => brickBlaster(b, b.S),
  pmonster: b => posedCreature(b, b.S, 'monster'), pdino: b => posedCreature(b, b.S, 'dinosaur'), panimal: b => posedCreature(b, b.S, 'animal'),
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
    insect: { score: Math.max(0, Math.min(3, lvl(pieces, 15, 35, 80) + (animalBits ? 1 : 0))), why: 'Segmented body, jointed legs and wings' },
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
      const order = [plans[Math.floor(rand0() * plans.length)], ...[...plans].sort(() => rand0() - 0.5), ...(KINDS[k].fallback || [])];
      let best = null;
      for (const plan of [...new Set(order)]) {
        for (let S = maxS; S >= 0; S--) {
          CSEED = seed >>> 0;
          ZSEED = plan === "dino" ? 0 : (seed * 2654435761 + tryN * 40503) >>> 0 || 1;
          const b = new Builder(inv, makeRng(seed * 31 + S * 7 + plan.length + tryN * 977));
          b.S = S;
          let ok = PLAN_FN[plan](b);
          // Only builds that really come together are accepted: every piece attached by studs or a joint, nothing overlapping.
          // Grid builders pass by construction; world-placed ones must pass the checker or the next plan / a grid fallback is used.
          let dirty = false;
          if (b.pieces.some(p => p.world)) { const r = checkBuild(b.pieces); dirty = !!(r.floating.length || r.overlaps.length); if (dirty) ok = false; }
          if (ok && !b.creature && !b.noFinish && plan !== 'posed' && plan !== 'bhouse') finish(b, S);
          if (ok && b.pieces.length >= (S === 0 ? 5 : 8)) { best = { b, plan, S }; break; }
          if (!best || (best.dirty && !dirty) || (best.dirty === dirty && b.pieces.length > best.b.pieces.length)) best = { b, plan, S, weak: true, dirty };
        }
        if (best && !best.weak) break;
      }
      if (!champ || (champ.dirty && !best.dirty) || (!!champ.dirty === !!best.dirty && best.b.pieces.length > champ.b.pieces.length)) champ = best;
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
    kind, kindLabel: KINDS[kind].label, plan, planLabel: best.b.species ? SPECIES[best.b.species] : PLAN_LABEL[plan], size: best.S, seed, ok: !best.weak,
    pieces: b.pieces, steps: b.steps.filter(s => s.pieces.length), palette: inv.palette, leftover,
  };
}

// Build one plan on its own, without the quality gate. Used by scripts/builder-report.js to see which builders pass the checker.
export function rawBuild(parts, plan, { seed = 1, S = 2 } = {}) {
  const inv = buildInventory(parts);
  CSEED = seed >>> 0; ZSEED = plan === 'dino' ? 0 : (seed * 2654435761) >>> 0 || 1;
  const b = new Builder(inv, makeRng(seed * 31 + S * 7 + plan.length));
  b.S = S;
  const ok = PLAN_FN[plan](b);
  return { ok, pieces: b.pieces };
}
export const PLAN_NAMES = () => Object.keys(PLAN_FN);
