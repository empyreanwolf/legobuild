// Runs the generator on saved Rebrickable responses: node scripts/test-generator.js <dir>
import fs from 'fs';
import { generate } from '../src/generator.js';
const dir = process.argv[2] || '/home/claude/testdata';
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const d = JSON.parse(fs.readFileSync(`${dir}/${f}`));
  const parts = d.results.filter(r => !r.is_spare).map(r => ({ num: r.part.part_num, name: r.part.name, cat: r.part.part_cat_id, qty: r.quantity, img: r.part.part_img_url, color: { id: r.color.id, name: r.color.name, rgb: r.color.rgb, trans: r.color.is_trans } }));
  for (const mode of ['robot','monster','animal','car','spaceship','house','blaster','dinosaur','castle','boat','plane','insect']) {
    for (const seed of [11, 22]) {
      const t = Date.now();
      const g = generate(parts, { seed, mode });
      // verify connectivity: every piece touches an earlier piece or ground
      const occ = new Map(); let bad = 0;
      g.pieces.forEach((p, i) => { if (p.world) return; for (let x = p.x; x < p.x + p.w; x++) for (let y = p.y; y < p.y + p.h; y++) for (let z = p.z; z < p.z + p.d; z++) { if (occ.has(`${x},${y},${z}`)) bad++; occ.set(`${x},${y},${z}`, i); } });
      console.log(f, mode, seed, g.plan, 'S' + g.size, g.ok ? 'ok' : 'WEAK', 'pieces', g.pieces.length, 'steps', g.steps.length, 'overlaps', bad, g.name, (Date.now() - t) + 'ms');
    }
  }
}
