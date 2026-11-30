// Vercel serverless function: GET /api/set?num=31058-1
// Looks up a LEGO set on Rebrickable and returns a compact parts list.
// The Rebrickable key comes from the REBRICKABLE_KEY env var (set in Vercel),
// or from the x-rb-key header as a fallback (entered in the app's settings).

const RB = 'https://rebrickable.com/api/v3/lego';

// Owner's own Rebrickable key (free, read-only). Used when no env var or browser key is set.
const DEFAULT_KEY = '232429185c89420e183439ed77c70f2e';

async function rb(path, key) {
  const res = await fetch(`${RB}${path}`, { headers: { Authorization: `key ${key}`, Accept: 'application/json' } });
  if (res.status === 404) return { notFound: true };
  if (res.status === 401 || res.status === 403) { const e = new Error('bad key'); e.badKey = true; throw e; }
  if (!res.ok) throw new Error(`Rebrickable ${res.status}`);
  return res.json();
}

export function normalizeSetNum(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  if (!s) return '';
  return /-\d+$/.test(s) ? s : `${s}-1`;
}

export default async function handler(req, res) {
  const key = process.env.REBRICKABLE_KEY || req.headers['x-rb-key'] || DEFAULT_KEY;
  if (!key) {
    res.status(401).json({ error: 'no_key', message: 'Add a Rebrickable API key in Vercel (REBRICKABLE_KEY) or in the app settings.' });
    return;
  }
  const num = normalizeSetNum(req.query.num);
  if (!num) {
    res.status(400).json({ error: 'bad_num', message: 'Type a set number, like 31058.' });
    return;
  }
  try {
    const set = await rb(`/sets/${encodeURIComponent(num)}/`, key);
    if (set.notFound) {
      res.status(404).json({ error: 'not_found', message: `Set ${num} wasn't found on Rebrickable. Check the number on the box.` });
      return;
    }
    const parts = [];
    let next = `/sets/${encodeURIComponent(num)}/parts/?page_size=1000`;
    let guard = 0;
    while (next && guard++ < 20) {
      const page = await rb(next, key);
      for (const r of page.results || []) {
        if (r.is_spare) continue;
        parts.push({
          num: r.part.part_num,
          name: r.part.name,
          cat: r.part.part_cat_id,
          qty: r.quantity,
          img: r.part.part_img_url,
          ld: (r.part.external_ids && r.part.external_ids.LDraw && r.part.external_ids.LDraw[0]) || null,
          color: { id: r.color.id, name: r.color.name, rgb: r.color.rgb, trans: r.color.is_trans },
        });
      }
      next = page.next ? page.next.replace(RB, '') : null;
    }
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({
      set: { num: set.set_num, name: set.name, year: set.year, img: set.set_img_url, numParts: set.num_parts },
      parts,
    });
  } catch (e) {
    if (e.badKey) {
      res.status(401).json({ error: 'bad_key', message: 'Rebrickable rejected the API key. Check the key and try again.' });
      return;
    }
    res.status(502).json({ error: 'upstream', message: `Couldn't reach Rebrickable (${e.message}). Try again in a minute.` });
  }
}
