// Vercel serverless function: POST /api/scan  { image: "data:image/jpeg;base64,...", provider: "claude"|"openai"|"gemini" }
// Sends the photo to a vision model and returns the model's guess at the bricks and how it was built.
// Keys: env ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY, or the x-ai-key header (saved in the browser).

const PROMPT = `You are a LEGO expert. Look at this photo of a LEGO model and work out what it is made of and how to build it.
Reply with ONLY one JSON object, no prose, in this shape:
{
 "title": "short name for the model",
 "kind": "robot|mech|monster|animal|car|spaceship|house|blaster|dinosaur|castle|boat|plane|other",
 "summary": "one or two sentences on what you see",
 "parts": [
  {"type":"brick|plate|tile|slope|round|technic_beam|technic_pin|wheel|ball_joint|hinge|other",
   "name":"Rebrickable-style part name, e.g. Brick 2 x 4 or Plate 1 x 2 or Technic Beam 1 x 5 Thick",
   "L":2,"W":4,"color":"LEGO colour name, e.g. Light Bluish Gray, Dark Bluish Gray, White, Black, Red, Blue, Yellow, Trans-Clear",
   "qty":3,"where":"where it is in the model"}
 ],
 "steps": ["Build order, from the bottom up, 6 to 14 short steps naming the parts used."]
}
Be honest: only list parts you can actually see or reasonably infer. Group identical parts. For brick, plate, tile and slope give L and W in studs (L is the longer side). For technic_beam give the hole count as L and W 1. Use qty 1 when unsure.`;

const PARTS_PROMPT = PROMPT.replace('Look at this photo of a LEGO model and work out what it is made of and how to build it.', 'This photo shows loose LEGO pieces (not a built model). Identify every distinct piece type and colour you can see and count them carefully.')
  .replace('"kind": "robot|monster|animal|car|spaceship|house|blaster|dinosaur|castle|boat|plane|other"', '"kind": "other"')
  .replace('"steps": ["Build order, from the bottom up, 6 to 14 short steps naming the parts used."]', '"steps": []')
  .replace('"where":"where it is in the model"', '"where":""');

function pickJson(text) {
  const t = String(text || '').replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t);
}

async function claude(image, key, PROMPT) {
  const m = image.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: 3000,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }, { type: 'text', text: PROMPT }] }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `Claude ${r.status}`), { status: r.status });
  return j.content.map(c => c.text || '').join('');
}

async function openai(image, key, PROMPT) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o', response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `OpenAI ${r.status}`), { status: r.status });
  return j.choices[0].message.content;
}

async function gemini(image, key, PROMPT) {
  const m = image.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: m[1], data: m[2] } }, { text: PROMPT }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `Gemini ${r.status}`), { status: r.status });
  return j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
}

const ENV = { claude: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY' };
const CALL = { claude, openai, gemini };

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ message: 'POST a photo.' }); return; }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const provider = CALL[body.provider] ? body.provider : 'claude';
  const key = req.headers['x-ai-key'] || process.env[ENV[provider]];
  if (!key) { res.status(401).json({ error: 'no_key', message: `Add your ${provider} API key to scan photos.` }); return; }
  if (!/^data:image\//.test(body.image || '')) { res.status(400).json({ message: 'Send a photo.' }); return; }
  try {
    const text = await CALL[provider](body.image, key, body.mode === 'parts' ? PARTS_PROMPT : PROMPT);
    res.status(200).json(pickJson(text));
  } catch (e) {
    const bad = e.status === 401 || e.status === 403;
    res.status(bad ? 401 : 502).json({ error: bad ? 'bad_key' : 'ai_failed', message: bad ? 'That API key was rejected. Check it and try again.' : `The AI couldn't read that photo: ${e.message}` });
  }
}
