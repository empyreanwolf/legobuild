// Photo scanning: shrink a photo, ask a vision AI (or read colours locally) and turn the answer into a parts pile.

const COLORS = {
  white: [15, 'White', 'FFFFFF'], black: [0, 'Black', '05131D'], red: [4, 'Red', 'C91A09'], blue: [1, 'Blue', '0055BF'],
  yellow: [14, 'Yellow', 'F2CD37'], green: [2, 'Green', '237841'], orange: [25, 'Orange', 'FE8A18'], tan: [19, 'Tan', 'E4CD9E'],
  'light bluish gray': [71, 'Light Bluish Gray', 'A0A5A9'], 'dark bluish gray': [72, 'Dark Bluish Gray', '6C6E68'],
  'dark red': [59, 'Dark Red', '720E0F'], 'dark green': [288, 'Dark Green', '184632'], lime: [27, 'Lime', 'BBE90B'],
  'dark blue': [272, 'Dark Blue', '0A3463'], 'medium blue': [73, 'Medium Blue', '5A93DB'], 'reddish brown': [70, 'Reddish Brown', '582A12'],
  'dark orange': [68, 'Dark Orange', 'A95500'], 'dark tan': [28, 'Dark Tan', '958A73'], pink: [29, 'Pink', 'FC97AC'], purple: [22, 'Purple', '81007B'],
  'trans-clear': [47, 'Trans-Clear', 'FCFCFC', 1], 'trans-red': [36, 'Trans-Red', 'C91A09', 1], 'trans-blue': [43, 'Trans-Light Blue', '96709F', 1],
  'trans-orange': [182, 'Trans-Orange', 'F08F1C', 1], 'trans-yellow': [46, 'Trans-Yellow', 'F5CD2A', 1], 'trans-green': [34, 'Trans-Green', '237841', 1],
  'trans-neon green': [35, 'Trans-Neon Green', 'C0FF00', 1], 'trans-pink': [45, 'Trans-Dark Pink', 'DF6695', 1],
};
const ALIAS = { gray: 'light bluish gray', grey: 'light bluish gray', 'light gray': 'light bluish gray', 'light grey': 'light bluish gray', 'light bluish grey': 'light bluish gray', 'dark gray': 'dark bluish gray', 'dark grey': 'dark bluish gray', 'dark bluish grey': 'dark bluish gray', 'trans clear': 'trans-clear', transparent: 'trans-clear', clear: 'trans-clear', 'trans red': 'trans-red', 'trans-light blue': 'trans-blue', 'trans-pink': 'trans-pink', brown: 'reddish brown', magenta: 'pink' };

export function colorOf(name) {
  let k = String(name || '').toLowerCase().trim().replace(/_/g, ' ');
  k = ALIAS[k] || k;
  if (!COLORS[k]) { k = Object.keys(COLORS).find(c => k.includes(c)) || 'light bluish gray'; }
  const [id, nm, rgb, trans] = COLORS[k];
  return { id, name: nm, rgb, trans: !!trans };
}

// Real part numbers for the sizes the builder understands.
const BRICK = { '1x1': 3005, '1x2': 3004, '1x3': 3622, '1x4': 3010, '1x6': 3009, '1x8': 3008, '2x2': 3003, '2x3': 3002, '2x4': 3001, '2x6': 2456 };
const PLATE = { '1x1': 3024, '1x2': 3023, '1x3': 3623, '1x4': 3710, '1x6': 3666, '1x8': 3460, '2x2': 3022, '2x3': 3021, '2x4': 3020, '2x6': 3795, '2x8': 3034, '4x4': 3031, '4x6': 3032, '6x6': 3958 };
const TILE = { '1x1': '3070b', '1x2': '3069b', '1x3': 63864, '1x4': 2431, '2x2': '3068b', '2x4': 87079 };
const SLOPE = { '1x2': 3040, '2x2': 3039, '2x3': 3038, '2x4': 3037 };
const ROUND = { '1x1': 3062, '2x2': 3941 };
const RPLATE = { '1x1': 4073, '2x2': 4032 };
const BEAM = { 2: 43857, 3: 32523, 5: 32316, 7: 32524, 9: 40490, 11: 32525, 13: 41239 };

const kk = (a, b) => `${Math.min(a, b)}x${Math.max(a, b)}`;

// Turn one AI part guess into a part the builder knows, or null if we can't rebuild it.
export function toPart(g) {
  const type = String(g.type || '').toLowerCase();
  let L = Math.round(+g.L || 0), W = Math.round(+g.W || 0);
  const m = String(g.name || '').match(/(\d+) x (\d+)/);
  if ((!L || !W) && m) { L = +m[1]; W = +m[2]; }
  const color = colorOf(g.color);
  const qty = Math.max(1, Math.min(200, Math.round(+g.qty || 1)));
  const make = (num, name, cat) => ({ num: String(num), ld: String(num), name, cat, qty, img: `https://cdn.rebrickable.com/media/parts/ldraw/${color.id}/${String(num).replace(/\D+$/, '') ? num : num}.png`, color });
  const key = L && W ? kk(L, W) : '';
  if (type === 'brick' && BRICK[key]) return make(BRICK[key], `Brick ${key.replace('x', ' x ')}`, 11);
  if (type === 'plate' && PLATE[key]) return make(PLATE[key], `Plate ${key.replace('x', ' x ')}`, 14);
  if (type === 'tile' && TILE[key]) return make(TILE[key], `Tile ${key.replace('x', ' x ')}`, 19);
  if (type === 'slope' && SLOPE[key]) return make(SLOPE[key], `Slope 45 ${key.replace('x', ' x ')}`, 37);
  if (type === 'round' && ROUND[key]) return make(ROUND[key], `Brick Round ${key.replace('x', ' x ')}`, 5);
  if (type === 'roundplate' && RPLATE[key]) return make(RPLATE[key], `Plate Round ${key.replace('x', ' x ')}`, 14);
  if (type === 'technic_beam') {
    const n = Math.max(2, Math.min(13, L || W));
    const have = Object.keys(BEAM).map(Number).reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
    return make(BEAM[have], `Technic Beam 1 x ${have} Thick`, 51);
  }
  if (type === 'technic_pin') return make(2780, 'Technic Pin', 53);
  if (type === 'wheel') return make(4624, 'Wheel 2 x 2', 29);
  if (type === 'hinge') return make(3937, 'Hinge Brick 1 x 2 Base', 7);
  return null;
}

export const COLOR_NAMES = Object.values(COLORS).filter(c => !c[3]).map(c => c[1]);

// Sandbox: every common part in the colours you choose, plenty of each. Roles tell the builder which colour is which.
export function sandboxPile({ main, second, accent, frame = 'Dark Bluish Gray' }) {
  const roles = [[main, 'main'], [second, 'second'], [accent, 'accent'], [frame, 'frame']];
  const parts = [], seen = new Set();
  const add = p => { const k = `${p.num}|${p.color.id}`; if (!seen.has(k)) { seen.add(k); parts.push(p); } };
  const sizes = (type, table, cat, qty, name) => Object.keys(table).map(k => { const [L, W] = k.split('x').map(Number); return { type, L, W, qty, name }; });
  for (const [cname, role] of roles) {
    const gs = [
      ...sizes('brick', BRICK, 11, 40), ...sizes('plate', PLATE, 14, 40), ...sizes('tile', TILE, 19, 20), ...sizes('slope', SLOPE, 37, 20),
      { type: 'round', L: 1, W: 1, qty: 40 }, { type: 'round', L: 2, W: 2, qty: 12 }, { type: 'roundplate', L: 1, W: 1, qty: 40 }, { type: 'roundplate', L: 2, W: 2, qty: 12 },
    ];
    for (const g of gs) { const p = toPart({ ...g, color: cname }); if (p) add({ ...p, role }); }
    if (role !== 'frame') {
      const mk = (num, name, cat, qty) => { const color = colorOf(cname); add({ num: String(num), ld: String(num), name, cat, qty, img: '', color, role }); };
      mk(3937, 'Hinge Brick 1 x 2 Base', 7, 8); mk(32013, 'Technic Pin Connector Perpendicular', 53, 8); mk(87087, 'Panel 1 x 2 x 1 Fairing', 7, 8);
    }
  }
  const dark = colorOf(frame);
  add({ num: '98138', ld: '98138', name: 'Bar 4L Light Saber Blade', cat: 7, qty: 6, img: '', color: colorOf('Trans-Pink'), role: 'accent' });
  add({ num: '4276', ld: '4276', name: 'Equipment Hose Nozzle', cat: 7, qty: 6, img: '', color: dark, role: 'frame' });
  add({ num: '3941', ld: '3941', name: 'Brick Round 1 x 1', cat: 5, qty: 12, img: '', color: colorOf('Trans-Pink') });
  // A second grey for two-tone mech frames.
  const g2 = colorOf(/Dark/.test(frame || '') ? 'Light Bluish Gray' : 'Dark Bluish Gray');
  for (const [num, name, cat, qty] of [['4032', 'Plate Round 2 x 2', 21, 40], ['4073', 'Plate Round 1 x 1', 21, 40], ['3062b', 'Brick Round 1 x 1', 20, 40], ['3941', 'Brick Round 2 x 2', 20, 12], ['3003', 'Brick 2 x 2', 11, 16], ['3004', 'Brick 1 x 2', 11, 16], ['3022', 'Plate 2 x 2', 14, 16], ['3039', 'Slope 45 2 x 2', 3, 12]]) add({ num, ld: num, name, cat, qty, img: '', color: g2, role: 'frame' });
  // Wheels and canopy glass for cars and starfighters.
  add({ num: '56891', ld: '56891', name: 'Tyre 30.4 x 14', cat: 29, qty: 12, img: '', color: colorOf('Black') });
  add({ num: '56902', ld: '56902', name: 'Wheel Rim 18 x 14', cat: 29, qty: 12, img: '', color: colorOf('Light Bluish Gray') });
  add({ num: '3039', ld: '3039', name: 'Slope 45 2 x 2', cat: 3, qty: 12, img: '', color: colorOf('Trans-Clear') });
  add({ num: '98138', ld: '98138', name: 'Tile Round 1 x 1', cat: 19, qty: 12, img: '', color: colorOf('Trans-Orange') || colorOf('Trans-Yellow') });
  // Creature bits: claws/teeth, big horns, eyes.
  const white = colorOf('White'), blk = colorOf('Black');
  add({ num: '53451', ld: '53451', name: 'Barb / Claw / Tooth Small', cat: 27, qty: 40, img: '', color: white, role: 'accent' });
  add({ num: '87747', ld: '87747', name: 'Barb / Horn Large', cat: 27, qty: 16, img: '', color: white, role: 'accent' });
  add({ num: '87747', ld: '87747', name: 'Barb / Horn Large', cat: 27, qty: 16, img: '', color: colorOf(accent) || white, role: 'accent' });
  add({ num: '4073', ld: '4073', name: 'Plate Round 1 x 1', cat: 21, qty: 24, img: '', color: blk });
  add({ num: '98138', ld: '98138', name: 'Tile Round 1 x 1 Eye', cat: 19, qty: 12, img: '', color: colorOf('Trans-Yellow') || white });
  add({ num: '3065', ld: '3065', name: 'Brick 1 x 2 without Bottom Tube', cat: 11, qty: 60, img: '', color: colorOf('Trans-Clear') || white });
  return parts;
}

// Merge the same part+colour and drop anything we can't rebuild (listed separately).
export function buildPile(guess) {
  const pile = new Map(), skipped = [];
  for (const g of guess.parts || []) {
    const p = toPart(g);
    if (!p) { skipped.push(g); continue; }
    const k = `${p.num}|${p.color.id}`;
    if (pile.has(k)) pile.get(k).qty += p.qty; else pile.set(k, p);
  }
  return { parts: [...pile.values()], skipped };
}

// Shrink the photo so it uploads fast: longest side 1280px, JPEG.
export async function shrink(file, max = 1280) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const thumb = document.createElement('canvas');
  const t = 72 / Math.max(c.width, c.height);
  thumb.width = Math.round(c.width * t); thumb.height = Math.round(c.height * t);
  thumb.getContext('2d').drawImage(c, 0, 0, thumb.width, thumb.height);
  return { image: c.toDataURL('image/jpeg', 0.85), thumb: thumb.toDataURL('image/jpeg', 0.7), canvas: c };
}

// Free mode: no AI, just the model's main colours. Skips the background (colours along the photo edge).
export function colourGuess(canvas) {
  const n = 64, s = document.createElement('canvas');
  s.width = s.height = n;
  const x = s.getContext('2d'); x.drawImage(canvas, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data;
  const near = Object.entries(COLORS).map(([k, [, , rgb]]) => [k, [parseInt(rgb.slice(0, 2), 16), parseInt(rgb.slice(2, 4), 16), parseInt(rgb.slice(4, 6), 16)]]);
  const nearest = (r, g, b) => { let best = null, bd = 1e9; for (const [k, c] of near) { if (k.startsWith('trans')) continue; const dd = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (dd < bd) { bd = dd; best = k; } } return best; };
  const all = {}, edge = {};
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 4, k = nearest(d[o], d[o + 1], d[o + 2]);
    all[k] = (all[k] || 0) + 1;
    if (i < 4 || j < 4 || i >= n - 4 || j >= n - 4) edge[k] = (edge[k] || 0) + 1;
  }
  const bg = new Set(Object.entries(edge).filter(([, v]) => v > 40).map(([k]) => k));
  const top = Object.entries(all).filter(([k, v]) => !bg.has(k) && v > 25).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const tot = top.reduce((a, [, v]) => a + v, 0) || 1;
  const parts = [];
  for (const [k, v] of top) {
    const share = v / tot, c = COLORS[k][1];
    parts.push({ type: 'brick', L: 4, W: 2, color: c, qty: Math.max(2, Math.round(share * 14)) });
    parts.push({ type: 'brick', L: 2, W: 2, color: c, qty: Math.max(2, Math.round(share * 10)) });
    parts.push({ type: 'brick', L: 2, W: 1, color: c, qty: Math.max(2, Math.round(share * 12)) });
    parts.push({ type: 'plate', L: 2, W: 2, color: c, qty: Math.max(2, Math.round(share * 8)) });
    parts.push({ type: 'plate', L: 4, W: 2, color: c, qty: Math.max(2, Math.round(share * 6)) });
  }
  return { title: 'Colour match', kind: 'other', summary: 'Free mode: only the main colours were read from the photo, so these are generic bricks.', parts, steps: [] };
}

export async function scanWithAI(image, provider, key, mode = 'model') {
  const res = await fetch('/api/scan', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key ? { 'x-ai-key': key } : {}) },
    body: JSON.stringify({ image, provider, mode }),
  });
  const body = await res.json().catch(() => ({ message: 'The server sent something unexpected.' }));
  if (!res.ok) throw Object.assign(new Error(body.message || `Scan failed (${res.status}).`), { code: body.error });
  return body;
}
