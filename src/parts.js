// Turns a Rebrickable parts list into build pieces the generator understands.
// Units: x/z in studs, height (h) in plates (1 brick = 3 plates).

const SKIP_CATS = new Set([12, 22, 25, 30, 31, 45, 46, 52, 53, 54, 58, 17]);
const SKIP_NAME = /sticker|minifig|technic pin|technic axle|technic bush|connector|gear|string|chain|rubber|hose|separator|cable|battery|motor|hub \/|light unit|control unit/i;
const BRICK_CATS = new Set([3, 5, 6, 8, 11, 20, 37, 16]);
const PLATE_CATS = new Set([9, 14, 21, 49]);
const TILE_CATS = new Set([15, 19, 67]);
const BEAM_CATS = new Set([51]);
const WHEEL_CATS = new Set([29]);

function parseFrac(s) {
  if (!s) return null;
  s = s.trim();
  let m = s.match(/^(\d+) (\d+)\/(\d+)$/);
  if (m) return +m[1] + +m[2] / +m[3];
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return +m[1] / +m[2];
  m = s.match(/^(\d+(?:\.\d+)?)$/);
  return m ? +m[1] : null;
}

export function parseDims(name) {
  const m = name.match(/(\d+) x (\d+)(?: x (\d+ \d\/\d|\d+\/\d|\d+(?:\.\d+)?))?/);
  if (!m) return null;
  return { a: +m[1], b: +m[2], c: parseFrac(m[3]) };
}

function decoKind(name) {
  const n = name.toLowerCase();
  if (/hinge|arm mechanical/.test(n)) return 'hinge';
  if (/pin connector|axle connector|connector angled|bush|driving ring|towball|steering|cross block/.test(n)) return 'conn';
  if (/hose|nozzle|engine|piston|\btap\b|binocular|exhaust|cylinder/.test(n)) return 'pipe';
  if (/gear/.test(n)) return 'gear';
  if (/vehicle track|tread|caterpillar/.test(n)) return 'pad';
  if (/panel|fairing/.test(n)) return 'panel';
  if (/wheel|tyre|tire|rim/.test(n)) return 'wheel';
  if (/eye/.test(n)) return 'eye';
  if (/claw|horn|tooth|teeth|talon|barb|spike|tusk|fang|cone|flame/.test(n)) return 'spike';
  if (/antenna|bar |bar$|lightsaber|whip|rod|pole|mast|lever/.test(n)) return 'antenna';
  if (/panel|fairing|wing|fin|shield|armor/.test(n)) return 'fin';
  if (/propeller|rotor|fan/.test(n)) return 'rotor';
  if (/arm|hand|leg|tail/.test(n)) return 'limb';
  if (/dish|radar/.test(n)) return 'dish';
  return 'gem';
}

// Returns null if the part isn't used by the builder.
export function classify(p) {
  const name = p.name;
  // Technic joints, hoses and gears have no stud footprint but make good details.
  if (!/sticker|minifig|string|chain|rubber|cable|battery|motor|light unit|control unit/i.test(name) &&
      /pin connector|axle connector|connector angled|technic bush|driving ring|towball|steering|hose|nozzle|engine (cylinder|piston|connecting)|technic gear|gear rack/i.test(name) &&
      !/^technic (pin|axle) \d/i.test(name)) return { kind: 'deco', deco: decoKind(name) };
  if (SKIP_CATS.has(p.cat) || SKIP_NAME.test(name)) {
    if (!/brick|plate|beam/i.test(name) || /pin|axle|connector|gear/i.test(name)) return null;
  }
  const dims = parseDims(name);
  const lower = name.toLowerCase();
  const isBrickish = BRICK_CATS.has(p.cat) || /^(technic )?brick/i.test(name);
  const isPlate = PLATE_CATS.has(p.cat) || /^(technic )?plate|^wedge plate/i.test(name);
  const isTile = TILE_CATS.has(p.cat) || /^tile/i.test(name);
  const isBeam = BEAM_CATS.has(p.cat) && /^technic beam/i.test(name);

  if (WHEEL_CATS.has(p.cat) && !isPlate) return { kind: 'deco', deco: 'wheel' };

  if (isBeam) {
    // Only straight beams are used as build pieces. "Technic Beam 1 x 7 Thick" or "Technic Beam 7"
    let len = null;
    if (dims && dims.a === 1) len = dims.b;
    else if (!dims) { const m = name.match(/beam (\d+)/i); if (m) len = +m[1]; }
    if (!len || /shape|bent|frame|angle|t-shape|l-shape|h-shape/i.test(name)) return { kind: 'deco', deco: 'limb' };
    return { kind: 'piece', shape: 'beam', L: len, W: 1, h: /thin/i.test(name) ? 1 : 2, studs: false };
  }

  if ((isBrickish || isPlate || isTile) && dims) {
    let h = isBrickish ? 3 : 1;
    if (isBrickish && dims.c) h = Math.max(1, Math.round(dims.c * 3));
    if (h > 9) return { kind: 'deco', deco: 'gem' };
    let shape = 'box';
    if (/round|cone|dish|cylinder/.test(lower)) shape = /cone/.test(lower) ? 'cone' : 'round';
    else if (/inverted/.test(lower)) shape = 'invslope';
    else if (/slope|sloped|curved|wedge|arch/.test(lower) && !/plate/.test(lower)) shape = 'slope';
    let studs = !isTile && !/no studs|curved|smooth|dish/.test(lower) && shape !== 'cone';
    if (shape === 'cone') h = Math.max(h, 3);
    const L = dims.a, W = dims.b;
    if (L > 16 || W > 16) return null;
    if ((shape === 'round' || shape === 'cone') && L !== W) shape = 'box';
    return { kind: 'piece', shape, L, W, h, studs, tile: isTile };
  }

  if (/^cone/i.test(name)) return { kind: 'piece', shape: 'cone', L: 1, W: 1, h: 3, studs: false };
  if (/^dish/i.test(name) && dims) return { kind: 'piece', shape: 'round', L: dims.a, W: dims.a, h: 1, studs: false };

  return { kind: 'deco', deco: decoKind(name) };
}

export function hex(rgb) { return '#' + (rgb || '888888'); }

function saturation(rgb) {
  const n = parseInt(rgb, 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}
function lightness(rgb) {
  const n = parseInt(rgb, 16);
  return (((n >> 16) * 0.3) + (((n >> 8) & 255) * 0.59) + ((n & 255) * 0.11)) / 255;
}

// Build the inventory: pieces grouped by type (part + color), with counts.
export function buildInventory(parts) {
  const types = [];
  const decos = [];
  const unused = [];
  for (const p of parts) {
    const c = classify(p);
    if (!c) { unused.push(p); continue; }
    const base = { num: p.num, ld: p.ld, name: p.name, img: p.img, color: p.color };
    if (c.kind === 'piece') types.push({ ...base, ...c, key: `${p.num}|${p.color.id}`, count: p.qty, total: p.qty });
    else decos.push({ ...base, deco: c.deco, key: `${p.num}|${p.color.id}`, count: p.qty, total: p.qty });
  }
  // Colour palette by stud volume (opaque colours only)
  const vol = new Map();
  for (const t of types) {
    if (t.color.trans) continue;
    const v = t.L * t.W * t.h * t.count;
    vol.set(t.color.id, (vol.get(t.color.id) || 0) + v);
  }
  const colorById = new Map(types.map(t => [t.color.id, t.color]));
  const ranked = [...vol.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => colorById.get(id));
  const neutral = c => saturation(c.rgb) < 0.18;
  const bright = ranked.filter(c => !neutral(c));
  const primary = bright[0] || ranked[0];
  const secondary = ranked.find(c => c !== primary && (neutral(c) || bright.indexOf(c) > 0)) || primary;
  const joint = ranked.find(c => neutral(c) && lightness(c.rgb) < 0.45 && c !== primary && c !== secondary) || secondary;
  // Accent for eyes: trans colour or a bright colour that's not primary
  const allColors = [...new Map([...types, ...decos].map(t => [t.color.id, t.color])).values()];
  const accent = allColors.find(c => c.trans && saturation(c.rgb) > 0.3)
    || bright.find(c => c !== primary && c !== secondary && saturation(c.rgb) > 0.5)
    || allColors.find(c => lightness(c.rgb) > 0.85) || secondary;
  const palette = { primary, secondary, joint, accent };
  // Sandbox piles say which colour plays which part (main, second, accent, frame).
  for (const [role, k] of [['main', 'primary'], ['second', 'secondary'], ['accent', 'accent'], ['frame', 'joint']]) {
    const c = parts.find(p => p.role === role)?.color;
    if (c) palette[k] = c;
  }
  return { types, decos, unused, palette };
}
