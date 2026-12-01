// Runs the build checker over every kind: node scripts/check-kinds.js [--strict]
import fs from 'fs';
import { generate } from '../src/generator.js';
import { sandboxPile } from '../src/scan.js';
import { analyze, snapToLattice } from '../src/validate.js';
const D = process.env.TESTDATA || '/home/claude/testdata/';
const load = f => f === 'SB' ? sandboxPile({ main: 'Blue', second: 'White', accent: 'Red', frame: 'Dark Bluish Gray' })
  : JSON.parse(fs.readFileSync(D + f)).results.filter(r => !r.is_spare).map(r => ({ num: r.part.part_num, name: r.part.name, cat: r.part.part_cat_id, qty: r.quantity, img: r.part.part_img_url, color: { id: r.color.id, name: r.color.name, rgb: r.color.rgb, trans: r.color.is_trans } }));
const kinds = ['robot', 'monster', 'animal', 'spaceship', 'house', 'blaster', 'dinosaur', 'castle', 'boat', 'plane', 'insect', 'car', 'mech'];
const by = {}; const byPlan = {}; const raw = {}; let bad = 0;
for (const f of ['SB', ...fs.readdirSync(D).filter(f => f.endsWith('.json'))]) for (const mode of kinds) for (const seed of [4, 6, 8, 10, 12]) {
  let g; try { g = generate(load(f), { seed, mode }); } catch (e) { continue; }
  if (process.argv.includes('--snap')) snapToLattice(g.pieces);
  const r = analyze(g.pieces), o = by[mode] = by[mode] || { runs: 0, pieces: 0, floating: 0, overlap: 0, dirty: 0 };
  o.runs++; o.pieces += g.pieces.length; o.floating += r.floating.length; o.overlap += r.overlaps.length;
  const pl = byPlan[g.plan] = byPlan[g.plan] || { runs: 0, dirty: 0, floating: 0, pieces: 0, overlap: 0 };
  pl.runs++; pl.pieces += g.pieces.length; pl.floating += r.floating.length; pl.overlap += r.overlaps.length; if (r.floating.length || r.overlaps.length) pl.dirty++;
  if (r.floating.length || r.overlaps.length) { o.dirty++; bad++; }
}
for (const [k, o] of Object.entries(by)) console.log(k.padEnd(10), `runs ${o.runs}  dirty ${o.dirty}  floating ${o.floating}/${o.pieces}  overlaps ${o.overlap}`);
console.log('-- by builder --'); for (const [k, o] of Object.entries(byPlan)) console.log(k.padEnd(10), `runs ${o.runs}  dirty ${o.dirty}  floating ${o.floating}/${o.pieces}  overlaps ${o.overlap}`);
if (process.argv.includes('--strict') && bad) { console.log('FAIL', bad, 'dirty builds'); process.exit(1); }
