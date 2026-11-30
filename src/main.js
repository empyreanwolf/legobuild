import './style.css';
import { generate, analyze } from './generator.js';
import { generateTechnic, analyzeTechnic, technicStock } from './technic.js';

// Bricks style stacks studded bricks; Technic style criss-crosses beams joined with pins.
const makeBuild = (parts, opts) => (state.style === 'technic' ? generateTechnic : generate)(parts, opts);
import { Viewer } from './render.js';
import { shrink, scanWithAI, colourGuess, buildPile, sandboxPile, COLOR_NAMES, colorOf } from './scan.js';

const $ = id => document.getElementById(id);
const els = {
  form: $('form'), setnum: $('setnum'), build: $('build'), empty: $('empty'), status: $('status'),
  title: $('title'), name: $('name'), meta: $('meta'), panel: $('panel'), viewtools: $('viewtools'),
  stepnum: $('stepnum'), steptotal: $('steptotal'), steplabel: $('steplabel'), callout: $('callout'),
  prev: $('prev'), next: $('next'), scrub: $('scrub'), partsum: $('partsum'), partlist: $('partlist'),
  reroll: $('reroll'), share: $('share'), reframe: $('reframe'), final: $('final'),
  size: $('size'), kinds: $('kinds'), boxes: $('boxes'), realtoggle: $('realtoggle'), loading: $('loading'), print: $('print'), printout: $('printout'),
  keydlg: $('keydlg'), keyform: $('keyform'), keyinput: $('keyinput'),
};

let viewer = null;
const state = { data: null, build: null, step: 0, mode: 'surprise', seed: 0, setNum: '', size: 'auto', real: store0('btb:real') !== 'off' };
function store0(k) { try { return localStorage.getItem(k); } catch { return null; } }

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } },
};

function normalize(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  return s && !/-\d+$/.test(s) ? `${s}-1` : s;
}

// "31058, 10696 + 60337" -> ['31058-1', '10696-1', '60337-1']
function parseSets(raw) {
  return [...new Set(String(raw || '').split(/[,+;\s]+/).map(normalize).filter(Boolean))];
}

// Load every box and pour all their bricks into one pile.
async function loadSets(list) {
  const datas = [];
  for (const num of list) {
    setStatus(list.length > 1 ? `Looking up set ${num} (${datas.length + 1} of ${list.length})…` : `Looking up set ${num}…`);
    datas.push(await fetchSet(num));
  }
  const pile = new Map();
  for (const d of datas) for (const p of d.parts) {
    const k = `${p.num}|${p.color.id}`;
    const have = pile.get(k);
    if (have) have.qty += p.qty; else pile.set(k, { ...p });
  }
  return {
    sets: datas.map(d => d.set),
    set: { num: datas.map(d => d.set.num).join(' + '), name: datas.map(d => d.set.name).join(' + ') },
    parts: [...pile.values()],
  };
}

function setsLabel() {
  return state.data.sets.map(x => `${x.name} (${x.num})`).join(' + ');
}

// "My boxes": every set you add is remembered in this browser. Tap a box to put it in the pile or take it out.
function myBoxes() { try { return JSON.parse(store.get('btb:myboxes') || '[]'); } catch { return []; } }
function saveMyBoxes(list) { store.set('btb:myboxes', JSON.stringify(list)); }
function rememberBoxes(sets) {
  const list = myBoxes();
  for (const x of sets) if (!list.some(b => b.num === x.num)) list.push({ num: x.num, name: x.name, img: x.img });
  saveMyBoxes(list);
}
function setSelection(sets) { state.sets = sets; store.set('btb:selected', JSON.stringify(sets)); }

function renderBoxes() {
  const list = myBoxes();
  els.boxes.hidden = !list.length;
  if (!list.length) return;
  const sel = new Set(state.sets || []);
  const label = document.createElement('span');
  label.className = 'boxes-label';
  label.textContent = 'My boxes';
  const chips = list.map(x => {
    const c = document.createElement('span');
    c.className = 'box';
    const on = sel.has(x.num);
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'box-toggle';
    t.setAttribute('aria-pressed', String(on));
    t.title = on ? 'In the pile. Tap to leave it out.' : 'Not in the pile. Tap to add it.';
    t.innerHTML = `<i class="tick" aria-hidden="true"></i>${x.img ? `<img src="${x.img}" alt="">` : ''}<span><b>${escapeHtml(x.num)}</b> ${escapeHtml(x.name)}</span>`;
    t.onclick = () => {
      const next = on ? state.sets.filter(n => n !== x.num) : [...(state.sets || []), x.num];
      if (!next.length) { setStatus('Keep at least one box in the pile.'); return; }
      run({ sets: next, mode: state.mode });
    };
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'box-x';
    rm.setAttribute('aria-label', `Forget set ${x.num}`);
    rm.title = 'Remove from My boxes';
    rm.textContent = '×';
    rm.onclick = () => {
      saveMyBoxes(myBoxes().filter(b => b.num !== x.num));
      const next = (state.sets || []).filter(n => n !== x.num);
      setSelection(next);
      if (on && next.length) run({ sets: next, mode: state.mode });
      else renderBoxes();
    };
    c.append(t, rm);
    return c;
  });
  const extra = [];
  if (list.length > 1 && list.some(x => !sel.has(x.num))) {
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'box-add';
    all.textContent = 'Use all my boxes';
    all.onclick = () => run({ sets: list.map(x => x.num), mode: state.mode });
    extra.push(all);
  }
  els.boxes.replaceChildren(label, ...chips, ...extra);
}

function setStatus(msg, err = false) {
  els.status.hidden = !msg;
  els.status.textContent = msg || '';
  els.status.classList.toggle('err', err);
}

async function fetchSet(num) {
  const cached = store.get('btb2:set:' + num);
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
  store.set('btb2:set:' + num, JSON.stringify(body));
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
  window.__viewer = viewer;
  return viewer;
}

async function run({ sets, mode, seed, size }) {
  const setNum = sets.join(',');
  setSelection(sets);
  state.mode = mode; state.setNum = setNum; state.size = size ?? els.size.value;
  state.seed = seed ?? Math.floor(Math.random() * 1e9);
  els.build.disabled = true;
  try {
    if (!state.data || state.loadedKey !== setNum) {
      state.data = await loadSets(sets);
      rememberBoxes(state.data.sets);
      state.loadedKey = setNum;
      // A new pile starts at "fit the box" so an old Tiny choice can't shrink it.
      if (size === undefined && els.size.value !== 'auto') { els.size.value = 'auto'; state.size = 'auto'; }
      state.kindsBricks = analyze(state.data.parts);
      state.kindsTechnic = analyzeTechnic(state.data.parts);
      const st = technicStock(state.data.parts);
      const bricks = state.kindsBricks[0]?.score || 0;
      state.techOk = state.kindsTechnic.some(k => k.score >= 2);
      // Technic-heavy piles start in Technic style.
      if (!state.styleChosen) state.style = state.techOk && (bricks < 2 || st.beamCount * 3 > st.inv.types.reduce((n, t) => n + t.count, 0)) ? 'technic' : 'bricks';
      if (!state.techOk) state.style = 'bricks';
    }
    state.kinds = state.style === 'technic' ? state.kindsTechnic : state.kindsBricks;
    if (state.mode !== 'surprise' && !state.kinds.some(k => k.kind === mode && k.score > 0)) { mode = 'surprise'; state.mode = mode; }
    renderBoxes();
    renderKinds();
    setStatus('Snapping bricks together…');
    await new Promise(r => setTimeout(r, 20));
    const build = makeBuild(state.data.parts, { seed: state.seed, mode, size: state.size });
    if (!build.pieces.length) throw new Error("Not enough regular bricks to build with. Try adding another box.");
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

const LEVEL = ['Missing parts', 'Tight fit', 'Good', 'Great'];
function renderKinds() {
  els.kinds.hidden = false;
  const surprise = document.createElement('button');
  surprise.type = 'button';
  surprise.className = 'kind surprise';
  surprise.innerHTML = '<span>Surprise me</span><small>Any good match</small>';
  surprise.setAttribute('aria-pressed', String(state.mode === 'surprise'));
  surprise.onclick = () => run({ sets: state.sets, mode: 'surprise' });
  const chips = state.kinds.map(k => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'kind';
    b.disabled = k.score === 0;
    b.title = k.why;
    b.setAttribute('aria-pressed', String(state.mode === k.kind));
    b.innerHTML = `<span>${k.label}</span><small><span class="meter">${[1, 2, 3].map(i => `<i class="${k.score >= i ? 'on' : ''}"></i>`).join('')}</span>${k.score ? LEVEL[k.score] : escapeHtml(k.why)}</small>`;
    b.onclick = () => run({ sets: state.sets, mode: k.kind });
    return b;
  });
  const extra = [];
  if (state.techOk) {
    const seg = document.createElement('span');
    seg.className = 'style-seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Build style');
    for (const [v, label] of [['bricks', 'Bricks'], ['technic', 'Technic']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-pressed', String(state.style === v));
      b.title = v === 'technic' ? 'Beams joined with pins' : 'Bricks stacked on studs';
      b.onclick = () => { if (state.style === v) return; state.style = v; state.styleChosen = true; run({ sets: state.sets, mode: state.mode }); };
      seg.append(b);
    }
    extra.push(seg);
  }
  els.kinds.replaceChildren(...extra, surprise, ...chips);
}

function show() {
  const b = state.build;
  els.empty.hidden = true;
  els.panel.hidden = false;
  els.title.hidden = false;
  els.viewtools.hidden = false;
  els.name.textContent = b.name;
  const total = state.data.parts.reduce((n, p) => n + p.qty, 0);
  els.meta.textContent = `${b.planLabel} made from ${setsLabel()}, using ${b.pieces.length} of ${total} pieces (${new Set(b.pieces.map(p => p.key || p.num)).size} different parts)`;
  const v = ensureViewer();
  v.resize();
  v.load(b);
  els.scrub.max = b.steps.length - 1;
  renderParts();
  const crank = $('crank');
  crank.hidden = !b.pieces.some(p => p.shape === 'tgear');
  crank.setAttribute('aria-pressed', 'false'); crank.textContent = 'Turn the crank';
  viewer.setSpinning(false);
  showOverview();
  loadReal();
  setTimeout(updateSizeLabels, 30);
}

function loadReal() {
  els.realtoggle.textContent = state.real ? 'Simple blocks' : 'Real LEGO shapes';
  els.realtoggle.setAttribute('aria-pressed', String(state.real));
  if (!state.real) { els.loading.hidden = true; return viewer.useRealParts(false); }
  state.realReady = viewer.useRealParts(true, (d, n) => {
    els.loading.hidden = d >= n;
    els.loading.textContent = `Loading real LEGO shapes ${d}/${n}`;
  });
  return state.realReady;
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
    ? `<img src="${p.img}" alt="${escapeHtml(p.name)}" />`
    : `<span class="swatch" style="background:#${p.color.rgb}"></span>`;
  d.innerHTML = `<div class="img">${img}</div><b>${n}x</b><small>${escapeHtml(shortName(p.name))}<br>${escapeHtml(p.color.name)}</small>`;
  d.title = `${p.name} (${p.num}), ${p.color.name}`;
  return d;
}

function shortName(n) { return n.length > 34 ? n.slice(0, 32) + '…' : n; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

// Show how many pieces each size would use, for this pile and this type of build.
const SIZE_NAMES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Giant', 'Colossal'];
function updateSizeLabels() {
  const b = state.build;
  if (!b) return;
  for (const opt of els.size.options) {
    const g = makeBuild(state.data.parts, { seed: state.seed, mode: b.kind, size: opt.value });
    const n = `${g.pieces.length} pieces`;
    opt.textContent = opt.value === 'auto' ? `Fit the box (${SIZE_NAMES[g.size]}): ${n}` : `${SIZE_NAMES[+opt.value]}: ${n}${g.size !== +opt.value ? ' (box too small)' : ''}`;
  }
}
els.size.addEventListener('change', () => { if (state.build) run({ sets: state.sets, mode: state.mode, seed: state.seed, size: els.size.value }); });

// Start on the finished model, so people can decide if they want to build it.
function showOverview() {
  const b = state.build;
  state.step = -1;
  $('overview').hidden = false;
  $('stepview').hidden = true;
  $('ovsize').textContent = `${b.pieces.length} pieces, ${b.steps.length} steps`;
  viewer.showAll();
}
$('start').addEventListener('click', () => goStep(0));
$('crank').addEventListener('click', () => {
  const on = !viewer.spinning;
  viewer.setSpinning(on);
  $('crank').setAttribute('aria-pressed', String(on));
  $('crank').textContent = on ? 'Stop' : 'Turn the crank';
});

function goStep(n, animate = true) {
  const steps = state.build.steps;
  $('overview').hidden = true;
  $('stepview').hidden = false;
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
  if (state.size !== 'auto') u.searchParams.set('size', state.size); else u.searchParams.delete('size');
  u.searchParams.set('style', state.style);
  history.replaceState(null, '', u);
}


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
  // Typed sets are added to the boxes already in the pile. Empty box + Build uses the pile as it is.
  const typed = parseSets(raw);
  let sets = [...new Set([...(state.sets || []), ...typed])];
  if (!sets.length) sets = myBoxes().map(x => x.num);
  if (!sets.length) { setStatus('Type the set number from your LEGO box, like 31058.'); els.setnum.focus(); return; }
  els.setnum.value = '';
  run({ sets, mode: state.mode || 'surprise' });
});
els.reroll.addEventListener('click', () => run({ sets: state.sets, mode: state.mode }));
els.realtoggle.addEventListener('click', () => {
  state.real = !state.real;
  store.set('btb:real', state.real ? 'on' : 'off');
  loadReal();
});
els.print.addEventListener('click', printBook);

async function printBook() {
  const b = state.build;
  els.print.disabled = true; els.print.textContent = 'Preparing…';
  try {
    if (state.real && state.realReady) await state.realReady;
    const { shots, final } = viewer.stepImages(b.steps.length);
    if (state.step < 0) showOverview(); else goStep(state.step, false);
    const chips = idxs => groupPieces(idxs).map(({ p, n }) =>
      `<div class="p-chip">${p.img ? `<img src="${p.img}" alt="">` : ''}<b>${n}x</b>${escapeHtml(p.color.name)}</div>`).join('');
    const all = groupPieces(b.pieces.map((_, i) => i)).sort((a, c) => c.n - a.n);
    els.printout.innerHTML = `
      <section class="p-cover">
        <h1>${escapeHtml(b.name)}</h1>
        <p>${escapeHtml(b.planLabel)} made from ${escapeHtml(setsLabel())}. ${b.pieces.length} pieces, ${b.steps.length} steps.</p>
        <img class="hero" src="${final}" alt="Finished model">
        <div class="p-parts">${all.map(({ p, n }) => `<div class="p-chip">${p.img ? `<img src="${p.img}" alt="">` : ''}<b>${n}x</b>${escapeHtml(p.color.name)}</div>`).join('')}</div>
      </section>
      ${b.steps.map((st, i) => `
        <section class="p-step">
          <img class="shot" src="${shots[i]}" alt="Step ${i + 1}">
          <div><div class="p-num">${i + 1}</div><div class="p-label">${escapeHtml(st.label)}</div><div class="p-call">${chips(st.pieces)}</div></div>
        </section>`).join('')}`;
    await Promise.all([...els.printout.querySelectorAll('img')].map(img => img.complete ? 0 : new Promise(r => { img.onload = img.onerror = r; })));
    window.print();
  } finally {
    els.print.disabled = false; els.print.textContent = 'Print / PDF';
  }
}
els.prev.addEventListener('click', () => goStep(state.step - 1));
els.next.addEventListener('click', () => {
  if (state.step === state.build.steps.length - 1) { showOverview(); return; }
  goStep(state.step + 1);
});
els.scrub.addEventListener('input', () => goStep(+els.scrub.value, false));
els.reframe.addEventListener('click', () => viewer.frame());
els.final.addEventListener('click', () => showOverview());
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
try { state.sets = JSON.parse(store.get('btb:selected') || '[]'); } catch { state.sets = []; }
state.sets = state.sets.filter(n => myBoxes().some(b => b.num === n));
renderBoxes();
if (!q.get('set') && state.sets.length) setStatus(`Your pile is ready (${state.sets.length} box${state.sets.length > 1 ? 'es' : ''}). Tap Build, or add another set number.`);
if (q.get('set')) {
  const mode = q.get('mode') || 'surprise';
  if (q.get('size')) els.size.value = q.get('size');
  if (q.get('style')) { state.style = q.get('style') === 'technic' ? 'technic' : 'bricks'; state.styleChosen = true; }
  run({ sets: parseSets(q.get('set')), mode, seed: q.get('seed') ? +q.get('seed') : undefined, size: q.get('size') || 'auto' });
}


// ---- Scan a photo ----
const scan = { image: '', thumb: '', canvas: null, guess: null, pile: null };
const sc = id => document.getElementById(id);
const KEY = p => 'btb:ai:' + p;
function scanKeyUi() {
  const p = sc('scanprov').value;
  sc('scankeyrow').hidden = p === 'free';
  sc('scankey').value = store.get(KEY(p)) || '';
}
sc('scanbtn').addEventListener('click', () => { scanKeyUi(); sc('scandlg').showModal(); });
sc('scanprov').addEventListener('change', scanKeyUi);
sc('scanmode').addEventListener('change', () => {
  const parts = sc('scanmode').value === 'parts';
  sc('scanbuild').textContent = parts ? 'Add to my pieces' : 'Build it in 3D';
  sc('scandlg').querySelector('p').textContent = parts
    ? 'Spread your loose bricks out on a plain background and take a photo. The AI counts them and adds them to a "My pieces" box you can build from, alone or with your sets. Counts are estimates, so check them.'
    : 'Take or pick a photo of a LEGO model. The AI lists the bricks it sees, then the app rebuilds a similar model in 3D with steps. It is a best guess: hidden bricks can\'t be seen.';
});
sc('scanfile').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  sc('scanmsg').textContent = '';
  try {
    const r = await shrink(f);
    Object.assign(scan, r);
    sc('scanprev').src = r.image; sc('scanprev').hidden = false;
  } catch { sc('scanmsg').textContent = "Couldn't open that photo. Try a JPG or PNG."; }
});
sc('scango').addEventListener('click', async () => {
  const msg = sc('scanmsg');
  if (!scan.image) { msg.textContent = 'Pick a photo first.'; return; }
  const prov = sc('scanprov').value, key = sc('scankey').value.trim(), pm = sc('scanmode').value;
  if (pm === 'parts' && prov === 'free') { msg.textContent = 'Identifying loose pieces needs an AI. Pick Claude, ChatGPT or Gemini.'; return; }
  if (prov !== 'free') store.set(KEY(prov), key);
  sc('scango').disabled = true;
  msg.textContent = prov === 'free' ? 'Reading colours…' : 'Looking at the bricks… this takes 10-20 seconds.';
  try {
    scan.guess = prov === 'free' ? colourGuess(scan.canvas) : await scanWithAI(scan.image, prov, key, pm);
    scan.pile = buildPile(scan.guess);
    msg.textContent = '';
    renderScan();
  } catch (e) {
    msg.textContent = e.message;
  } finally { sc('scango').disabled = false; }
});
function renderScan() {
  const g = scan.guess, { parts, skipped } = scan.pile;
  const out = sc('scanout');
  const rows = parts.map((p, i) => `<li class="scan-part"><i class="scan-sw" style="background:#${p.color.rgb}"></i><input type="number" min="0" max="200" value="${p.qty}" data-i="${i}" aria-label="Quantity"> ${escapeHtml(p.name)}, ${escapeHtml(p.color.name)}</li>`).join('');
  out.innerHTML = `<h3>${escapeHtml(g.title || 'Your model')}</h3><p>${escapeHtml(g.summary || '')}</p>
    <h3>Bricks it can rebuild</h3><ul>${rows || '<li>None found. Try a clearer photo.</li>'}</ul>
    ${skipped.length ? `<h3>Seen but not rebuildable</h3><ul>${skipped.map(x => `<li>${escapeHtml(x.qty || 1)}x ${escapeHtml(x.name || x.type)}, ${escapeHtml(x.color || '')}</li>`).join('')}</ul>` : ''}
    ${(g.steps || []).length ? `<h3>How it looks like it was built</h3><ol>${g.steps.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ol>` : ''}`;
  out.hidden = false;
  sc('scanbuild').hidden = !parts.length;
  out.querySelectorAll('input[data-i]').forEach(inp => inp.addEventListener('input', () => { scan.pile.parts[+inp.dataset.i].qty = Math.max(0, +inp.value || 0); }));
}
sc('scanbuild').addEventListener('click', () => {
  if (sc('scansand').checked && sc('scanmode').value !== 'parts') {
    // Pick the photo's colours by how many bricks wear them: greys are the frame, then body, armour, trim.
    const tally = new Map();
    for (const p of scan.pile.parts) tally.set(p.color.name, (tally.get(p.color.name) || 0) + p.qty);
    const names = [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    const isGrey = n => /gray|black/i.test(n);
    const bright = names.filter(n => !isGrey(n) && n !== 'White');
    const roles = { main: bright[0] || 'Blue', second: names.includes('White') ? 'White' : (bright[1] || 'White'), accent: bright[1] && bright[1] !== 'White' ? bright[1] : (bright[2] || 'Red'), frame: names.find(n => /dark.*gray|black/i.test(n)) || 'Dark Bluish Gray' };
    sc('scandlg').close();
    buildSandbox(roles, 'mech', `Sandbox from photo: ${scan.guess.title || 'model'}`);
    return;
  }
  if (sc('scanmode').value === 'parts') {
    // Merge into one persistent "My pieces" box so every photo adds to the same pile.
    const num = 'mypieces-1';
    let old = null; try { old = JSON.parse(store.get('btb2:set:' + num) || 'null'); } catch { /* ignore */ }
    const pile = new Map();
    for (const p of [...(old?.parts || []), ...scan.pile.parts.filter(p => p.qty > 0)]) {
      const k = `${p.num}|${p.color.id}`;
      if (pile.has(k)) pile.get(k).qty += p.qty; else pile.set(k, { ...p });
    }
    const parts = [...pile.values()], total = parts.reduce((n, p) => n + p.qty, 0);
    store.set('btb2:set:' + num, JSON.stringify({ set: { num, name: 'My pieces', year: '', img: scan.thumb || old?.set.img || '', numParts: total }, parts }));
    sc('scandlg').close();
    const sel = [...new Set([...(state.sets || []), num])];
    state.loadedKey = null;
    run({ sets: sel, mode: 'surprise' });
    return;
  }
  let parts = scan.pile.parts.filter(p => p.qty > 0).map(p => ({ ...p }));
  // A photo only shows a few bricks; scale the pile up so the generator has enough to work with.
  const seen = parts.reduce((n, p) => n + p.qty, 0), f = seen && seen < 90 ? Math.ceil(90 / seen) : 1;
  if (f > 1) parts = parts.map(p => ({ ...p, qty: p.qty * f }));
  const num = `photo${Date.now().toString(36)}-1`;
  const total = parts.reduce((n, p) => n + p.qty, 0);
  const data = { set: { num, name: scan.guess.title || 'Photo model', year: '', img: scan.thumb, numParts: total }, parts };
  store.set('btb2:set:' + num, JSON.stringify(data));
  sc('scandlg').close();
  const kind = scan.guess.kind;
  run({ sets: [num], mode: ['robot', 'mech', 'monster', 'animal', 'car', 'spaceship', 'house', 'blaster', 'insect', 'dinosaur', 'castle', 'boat', 'plane'].includes(kind) ? kind : 'surprise' });
});


// ---- Sandbox ----
function buildSandbox(roles, mode, name) {
  const parts = sandboxPile(roles);
  const num = `sandbox${Date.now().toString(36)}-1`;
  const total = parts.reduce((n, p) => n + p.qty, 0);
  store.set('btb2:set:' + num, JSON.stringify({ set: { num, name: name || `Sandbox: ${roles.main}, ${roles.second}, ${roles.accent}`, year: '', img: '', numParts: total }, parts }));
  state.style = 'bricks'; state.styleChosen = true;
  els.size.value = '3';
  run({ sets: [num], mode, size: '3' });
}
const sdef = { main: 'Blue', second: 'White', accent: 'Red', frame: 'Dark Bluish Gray' };
for (const k of Object.keys(sdef)) {
  const sel = sc('sand-' + k);
  sel.innerHTML = COLOR_NAMES.map(n => `<option${n === sdef[k] ? ' selected' : ''}>${n}</option>`).join('');
}
const LOOKS = { 'Black & neon': ['Black', 'Dark Bluish Gray', 'Lime', 'Black'], 'Classic blue': ['Blue', 'White', 'Red', 'Dark Bluish Gray'], 'Arctic': ['White', 'Light Bluish Gray', 'Medium Blue', 'Dark Bluish Gray'], 'Sunset': ['Dark Orange', 'Black', 'Yellow', 'Dark Bluish Gray'] };
sc('sand-look').addEventListener('change', e => {
  const v = LOOKS[e.target.value]; if (!v) return;
  ['main', 'second', 'accent', 'frame'].forEach((k, i) => { const sel = sc('sand-' + k); if ([...sel.options].some(o => o.value === v[i])) sel.value = v[i]; });
});
sc('sandbtn').addEventListener('click', () => sc('sanddlg').showModal());
sc('sandgo').addEventListener('click', () => {
  const roles = Object.fromEntries(Object.keys(sdef).map(k => [k, sc('sand-' + k).value]));
  sc('sanddlg').close();
  buildSandbox(roles, 'mech');
});

// Build stamp so you can tell which version is live.
document.getElementById('ver').textContent = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
