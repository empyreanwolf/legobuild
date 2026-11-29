import './style.css';
import { generate } from './generator.js';
import { Viewer } from './render.js';

const $ = id => document.getElementById(id);
const els = {
  form: $('form'), setnum: $('setnum'), build: $('build'), empty: $('empty'), status: $('status'),
  title: $('title'), name: $('name'), meta: $('meta'), panel: $('panel'), viewtools: $('viewtools'),
  stepnum: $('stepnum'), steptotal: $('steptotal'), steplabel: $('steplabel'), callout: $('callout'),
  prev: $('prev'), next: $('next'), scrub: $('scrub'), partsum: $('partsum'), partlist: $('partlist'),
  reroll: $('reroll'), share: $('share'), reframe: $('reframe'), final: $('final'),
  keydlg: $('keydlg'), keyform: $('keyform'), keyinput: $('keyinput'),
};

let viewer = null;
const state = { data: null, build: null, step: 0, mode: 'surprise', seed: 0, setNum: '' };

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } },
};

function normalize(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  return s && !/-\d+$/.test(s) ? `${s}-1` : s;
}

function setStatus(msg, err = false) {
  els.status.hidden = !msg;
  els.status.textContent = msg || '';
  els.status.classList.toggle('err', err);
}

async function fetchSet(num) {
  const cached = store.get('btb:set:' + num);
  if (cached) { try { return JSON.parse(cached); } catch { /* ignore */ } }
  const headers = {};
  const key = store.get('btb:key');
  if (key) headers['x-rb-key'] = key;
  const res = await fetch(`/api/set?num=${encodeURIComponent(num)}`, { headers });
  const body = await res.json().catch(() => ({ message: 'The server sent something unexpected.' }));
  if (res.status === 401) {
    try { localStorage.removeItem('btb:key'); } catch { /* ignore */ }
    const k = await askForKey(body.error === 'bad_key' ? 'That key was rejected by Rebrickable. Paste it again (32 letters and numbers).' : '');
    if (k) return fetchSet(num);
    throw new Error('A Rebrickable key is needed to look up sets.');
  }
  if (!res.ok) throw new Error(body.message || `Lookup failed (${res.status}).`);
  store.set('btb:set:' + num, JSON.stringify(body));
  return body;
}

function askForKey(note) {
  return new Promise(resolve => {
    els.keyinput.value = '';
    $('keynote').textContent = note || '';
    els.keydlg.showModal();
    els.keydlg.addEventListener('close', () => {
      const k = els.keydlg.returnValue === 'ok' ? els.keyinput.value.trim() : '';
      if (k) store.set('btb:key', k);
      resolve(k);
    }, { once: true });
  });
}

function ensureViewer() {
  if (!viewer) viewer = new Viewer($('canvas'));
  return viewer;
}

async function run({ setNum, mode, seed }) {
  state.mode = mode; state.setNum = setNum;
  state.seed = seed ?? Math.floor(Math.random() * 1e9);
  els.build.disabled = true;
  try {
    if (!state.data || state.data.set.num !== setNum) {
      setStatus(`Looking up set ${setNum}…`);
      state.data = await fetchSet(setNum);
    }
    setStatus('Snapping bricks together…');
    await new Promise(r => setTimeout(r, 20));
    const build = generate(state.data.parts, { seed: state.seed, mode });
    if (!build.pieces.length) throw new Error("This set doesn't have enough regular bricks to build with. Try a different set.");
    state.build = build;
    setStatus('');
    show();
    updateUrl();
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    els.build.disabled = false;
  }
}

function show() {
  const b = state.build, s = state.data.set;
  els.empty.hidden = true;
  els.panel.hidden = false;
  els.title.hidden = false;
  els.viewtools.hidden = false;
  els.name.textContent = b.name;
  const total = state.data.parts.reduce((n, p) => n + p.qty, 0);
  els.meta.textContent = `${b.planLabel} made from ${s.name} (${s.num}), using ${b.pieces.length} of ${total} pieces`;
  const v = ensureViewer();
  v.resize();
  v.load(b);
  els.scrub.max = b.steps.length - 1;
  renderParts();
  goStep(0);
}

function groupPieces(idxs) {
  const m = new Map();
  for (const i of idxs) {
    const p = state.build.pieces[i];
    const g = m.get(p.key) || { p, n: 0 };
    g.n++; m.set(p.key, g);
  }
  return [...m.values()];
}

function chip(p, n) {
  const d = document.createElement('div');
  d.className = 'chip';
  const img = p.img
    ? `<img src="${p.img}" alt="${escapeHtml(p.name)}" loading="lazy" />`
    : `<span class="swatch" style="background:#${p.color.rgb}"></span>`;
  d.innerHTML = `<div class="img">${img}</div><b>${n}x</b><small>${escapeHtml(shortName(p.name))}<br>${escapeHtml(p.color.name)}</small>`;
  d.title = `${p.name} (${p.num}), ${p.color.name}`;
  return d;
}

function shortName(n) { return n.length > 34 ? n.slice(0, 32) + '…' : n; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function goStep(n, animate = true) {
  const steps = state.build.steps;
  n = Math.max(0, Math.min(steps.length - 1, n));
  state.step = n;
  const st = steps[n];
  els.stepnum.textContent = n + 1;
  els.steptotal.textContent = `of ${steps.length}`;
  els.steplabel.textContent = st.label;
  els.callout.replaceChildren(...groupPieces(st.pieces).map(g => chip(g.p, g.n)));
  els.scrub.value = n;
  els.prev.disabled = n === 0;
  els.next.textContent = n === steps.length - 1 ? 'Done' : 'Next';
  viewer.showStep(n, animate);
}

function renderParts() {
  const all = state.build.pieces.map((_, i) => i);
  const groups = groupPieces(all).sort((a, b) => b.n - a.n);
  const total = state.data.parts.reduce((n, p) => n + p.qty, 0);
  els.partsum.textContent = `${state.build.pieces.length} pieces used, ${total - state.build.pieces.length} left in the box.`;
  els.partlist.replaceChildren(...groups.map(({ p, n }) => {
    const li = document.createElement('li');
    li.innerHTML = `${p.img ? `<img src="${p.img}" alt="" loading="lazy" />` : `<span class="swatch" style="background:#${p.color.rgb};width:40px;height:28px;border:2px solid #14202b;border-radius:4px"></span>`}
      <span class="pname">${escapeHtml(p.name)}<small>${escapeHtml(p.color.name)}, part ${escapeHtml(p.num)}</small></span><b>${n}x</b>`;
    return li;
  }));
}

function updateUrl() {
  const u = new URL(location.href);
  u.searchParams.set('set', state.setNum);
  u.searchParams.set('mode', state.mode);
  u.searchParams.set('seed', state.seed);
  history.replaceState(null, '', u);
}

function currentMode() { return new FormData(els.form).get('mode') || 'surprise'; }

els.form.addEventListener('submit', e => {
  e.preventDefault();
  const raw = els.setnum.value.trim();
  // Someone pasted their Rebrickable key into the set box: save it as the key instead.
  if (/^[0-9a-f]{32}(-1)?$/i.test(raw)) {
    store.set('btb:key', raw.slice(0, 32));
    els.setnum.value = '';
    setStatus('Key saved in this browser. Now type a set number from your box, like 31058.');
    els.setnum.focus();
    return;
  }
  const n = normalize(raw);
  if (!n) return;
  els.setnum.value = n;
  run({ setNum: n, mode: currentMode() });
});
els.reroll.addEventListener('click', () => run({ setNum: state.setNum, mode: currentMode() }));
els.prev.addEventListener('click', () => goStep(state.step - 1));
els.next.addEventListener('click', () => {
  if (state.step === state.build.steps.length - 1) { viewer.showAll(); return; }
  goStep(state.step + 1);
});
els.scrub.addEventListener('input', () => goStep(+els.scrub.value, false));
els.reframe.addEventListener('click', () => viewer.frame());
els.final.addEventListener('click', () => viewer.showAll());
els.share.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); els.share.textContent = 'Link copied'; }
  catch { els.share.textContent = 'Copy failed'; }
  setTimeout(() => { els.share.textContent = 'Copy link'; }, 1600);
});
document.querySelectorAll('.tabs button').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b === btn));
  $('pane-steps').hidden = btn.dataset.tab !== 'steps';
  $('pane-parts').hidden = btn.dataset.tab !== 'parts';
}));
document.addEventListener('keydown', e => {
  if (!state.build || e.target.matches('input:not([type=range]), textarea')) return;
  if (e.key === 'ArrowRight') goStep(state.step + 1);
  if (e.key === 'ArrowLeft') goStep(state.step - 1);
});

// Open a shared link: ?set=31058-1&mode=robot&seed=123
const q = new URLSearchParams(location.search);
if (q.get('set')) {
  const mode = q.get('mode') || 'surprise';
  const r = els.form.querySelector(`input[name=mode][value=${CSS.escape(mode)}]`);
  if (r) r.checked = true;
  els.setnum.value = q.get('set');
  run({ setNum: normalize(q.get('set')), mode, seed: q.get('seed') ? +q.get('seed') : undefined });
}
