// The page: pads, sliders and a 16-step pattern. All sound comes from drums.js.
(function () {
'use strict';
const D = Drums, $ = id => document.getElementById(id);
const ctx = new AudioContext({ latencyHint: 'interactive' });
const master = ctx.createGain();
master.gain.value = 0.8;
master.connect(ctx.destination);

let kit, sel = 'kick', useRR = true, useLayers = true, openHat = null;
let queue = [], pumping = false;
const SEQ_V = [0, 0.3, 0.6, 1];
const pat = {};
for (const p of D.PIECES) pat[p.id] = new Array(16).fill(0);

// ---------- rendering in the background ----------

function enqueue(pieceId) { // top layer first: it sets the piece's level
  const ids = pieceId ? [pieceId] : [sel, ...D.PIECES.map(p => p.id).filter(id => id !== sel)];
  if (!pieceId) queue = []; else queue = queue.filter(q => q[0] !== pieceId);
  const add = [];
  for (const id of ids) for (let l = kit.layers.length - 1; l >= 0; l--) for (let r = 0; r < kit.rr; r++) add.push([id, l, r]);
  queue = pieceId ? add.concat(queue) : add;
  if (!pumping) { pumping = true; setTimeout(pump, 0); }
}

function pump() {
  const t0 = performance.now();
  while (queue.length && performance.now() - t0 < 8) { const q = queue.shift(); kit.hit(q[0], q[1], q[2]); }
  $('status').textContent = queue.length ? 'Rendering… ' + queue.length + ' takes left' : 'Ready';
  if (queue.length) setTimeout(pump, 0); else pumping = false;
}

// ---------- playing ----------

function play(id, v, when, which) { // which: 'kit' or 'rec' plays one half of the take alone
  if (ctx.state === 'suspended') ctx.resume();
  v = Math.max(0.05, Math.min(1, v));
  const { hit, gain } = kit.pick(id, v, useRR, useLayers, which);
  if (!hit) return;
  if (!hit.ab) {
    hit.ab = ctx.createBuffer(1, hit.x.length, kit.sr);
    hit.ab.copyToChannel(hit.x, 0);
  }
  const src = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner(), t = when || ctx.currentTime;
  src.buffer = hit.ab;
  g.gain.value = gain * kit.params[id].level;
  pan.pan.value = D.PIECES.find(p => p.id === id).pan; // the takes are mono; the page places them
  src.connect(g).connect(pan).connect(master);
  src.start(t);
  if (id === 'hatC' || id === 'hatO') { // a new hat hit closes the ringing open hat
    if (openHat) openHat.gain.setTargetAtTime(0, t, 0.008);
    openHat = id === 'hatO' ? g : null;
  }
  const pad = $('pad-' + id);
  setTimeout(() => { pad.classList.add('hit'); setTimeout(() => pad.classList.remove('hit'), 70); },
    Math.max(0, (t - ctx.currentTime) * 1000));
}

// ---------- sequencer ----------

let playing = false, step = 0, nextT = 0, timer = null;

function tick() {
  const bpm = +$('bpm').value, dur = 60 / bpm / 4, swing = +$('swing').value;
  while (nextT < ctx.currentTime + 0.25) {
    const t = nextT + (step % 2 ? swing * dur : 0), s = step;
    for (const p of D.PIECES) {
      const l = pat[p.id][s];
      if (l) play(p.id, SEQ_V[l] + (Math.random() - 0.5) * 0.06, t);
    }
    setTimeout(() => {
      document.querySelectorAll('.cell.now').forEach(c => c.classList.remove('now'));
      if (playing) document.querySelectorAll('.cell[data-s="' + s + '"]').forEach(c => c.classList.add('now'));
    }, Math.max(0, (t - ctx.currentTime) * 1000));
    step = (step + 1) % 16;
    nextT += dur;
  }
}

function toggle() {
  playing = !playing;
  $('playBtn').textContent = playing ? 'Stop' : 'Play';
  $('playBtn').classList.toggle('on', playing);
  if (playing) { ctx.resume(); step = 0; nextT = ctx.currentTime + 0.08; tick(); timer = setInterval(tick, 40); }
  else { clearInterval(timer); document.querySelectorAll('.cell.now').forEach(c => c.classList.remove('now')); }
}

// ---------- interface ----------

const HINTS = {
  level: 'How loud this piece is on this page. It is not part of the sound.',
  tune: 'Pitch.',
  decay: 'How long it rings.',
  punch: 'How far the pitch falls at the start of the hit.',
  click: 'The click at the very start of the hit.',
  tone: 'Odd harmonics on hard hits. They fade before the body does.',
  scatter: 'The high tones of the click land first, the low ones a few milliseconds later.',
  symp: 'How much the other drums and the snare wires answer this hit.',
  wires: 'How loud the snare wires are.',
  wireLen: 'How long the wires rattle.',
  snap: 'The click of the stick on the head.',
  body: 'How much of the snare head sounds under the stick.',
  knock: 'The wooden knock of the stick.',
  bright: 'More high tones.',
  shimmer: 'Pairs of tones a few Hz apart that beat against each other.',
  // the extras, under More
  beater: 'What the beater is made of: soft felt on the left, hard plastic on the right.',
  dropT: 'How fast the pitch falls. Short is tight, long is a swoop.',
  boom: 'Part of the body keeps ringing after the rest has gone.',
  shell: 'Tones of the wooden shell, between the body and the click.',
  ring: 'How long the tones above the lowest keep ringing. Low is damped, high is open.',
  over: 'How loud the tones above the lowest are.',
  bend: 'How far the pitch falls at the start of the hit.',
  rim: 'Rimshot: the stick catches the metal hoop as well as the head.',
  wireTone: 'The pitch of the wire strands, dark to bright. The other drums and the side stick follow.',
  clang: 'How hard the strike drives the metal. Low leaves separate tones, like a bell; high fills the gaps between them.',
  thin: 'Cuts the low tones. Left of the middle gives more body.',
  wash: 'How much the tones wobble and smear into each other after the strike.',
  bloom: 'How late the high tones arrive after the strike.',
  bell: 'The bell of the ride: one low tone and four above it.',
  tip: 'The click of the stick tip.',
  vary: 'How much one take differs from the next. At 0 every take has the same strength and tuning.',
  real: 'A recorded hit under this piece\'s own sound, from the kit chosen under Recording. On drums the kit keeps the body and the pitch; the recording adds skin, stick and air. It follows Tune.',
  rec: 'Which recorded kit Real uses. Big Rusty: close microphones, several takes of every hit. Virtuosity: a jazz kit, from a microphone at middle distance. Open Source: short and tight, one take per hit (public domain by its maker\'s word; it has no licence file).',
};

function fmt(v) { const a = Math.abs(v); return a >= 20 ? v.toFixed(0) : a > 0 && a < 0.1 ? v.toFixed(3) : v.toFixed(2); }

function sliders(box, rows, values, onChange) {
  box.innerHTML = '';
  for (const [key, label, min, max, , , names] of rows) {
    const row = document.createElement('div'); row.className = 'row';
    const name = document.createElement('span'); name.textContent = label; row.title = HINTS[key] || '';
    if (names) { // a choice between names, not a slider
      const pick = document.createElement('select');
      names.forEach((n, i) => pick.add(new Option(n, i)));
      pick.value = values[key];
      pick.onchange = () => { const before = Object.assign({}, values); values[key] = +pick.value; pick.blur(); onChange(key, before); };
      row.append(name, pick); box.append(row);
      continue;
    }
    const inp = document.createElement('input'), val = document.createElement('span');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = (max - min) / 200; inp.value = values[key];
    val.textContent = fmt(values[key]);
    inp.oninput = () => { val.textContent = fmt(+inp.value); if (key === 'level') values[key] = +inp.value; };
    inp.onchange = () => { const before = Object.assign({}, values); values[key] = +inp.value; onChange(key, before); };
    row.append(name, inp, val); box.append(row);
  }
}

// Every change to a piece's sound is remembered, so Back can undo it: one slider move or one roll at a time.
const hist = {};

function remember(id, before) {
  (hist[id] = hist[id] || []).push(before);
  if (hist[id].length > 50) hist[id].shift();
  $('backBtn').disabled = false;
}

// The Real slider needs recorded takes. Each piece has a pack for each recorded kit, in
// packs/<recorded kit>/, loaded the first time it is wanted. A pack is a script, so it loads even when
// the page is opened straight from a folder.
const packs = {}, loading = {};
const recOf = id => D.REC[Math.round(kit.params[id].rec)].id; // the recorded kit this piece's Recording choice points at
const packName = id => recOf(id) + '/' + id;

function loadPack(id) {
  const rec = recOf(id), name = rec + '/' + id;
  if (packs[name]) return Promise.resolve();
  return loading[name] || (loading[name] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'packs/' + name + '.js'; s.onload = res; s.onerror = () => rej(new Error('no pack ' + name));
    document.head.append(s);
  }).then(async () => {
    const pack = DrumPacks[rec][id], takes = [];
    for (const layer of pack.takes) {
      const row = [];
      for (const b64 of layer) {
        const bin = atob(b64), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        row.push((await ctx.decodeAudioData(bytes.buffer)).getChannelData(0).slice()); // decoded at the kit's sample rate
      }
      takes.push(row);
    }
    pack.takes = null; // the text of the pack is not needed again
    packs[name] = { id, rec, takes, pitch: pack.pitch };
    kit.setReal(id, rec, takes, pack.pitch);
  }).catch(e => { delete loading[name]; throw e; })); // a pack that failed may be tried again
}

const noPack = () => { $('status').textContent = 'No recording found for this piece'; };

function changed(id) { // the piece's sound changed: render it again, save, and play it
  const go = () => {
    kit.invalidate(id).forEach(d => d !== id && enqueue(d));
    enqueue(id);
    save();
    play(id, 0.85);
  };
  if (kit.params[id].real > 0 && !packs[packName(id)]) { // wait for the recording, so the first thing she hears is the real mix
    save();
    $('status').textContent = 'Loading the recording…';
    loadPack(id).then(go, noPack);
  } else go();
}

function select(id) {
  sel = id;
  const P = D.PIECES.find(p => p.id === id);
  $('pieceName').textContent = P.name;
  document.querySelectorAll('.pad').forEach(p => p.classList.toggle('sel', p.id === 'pad-' + id));
  document.querySelectorAll('.seqrow > span').forEach(s => s.classList.toggle('sel', s.dataset.id === id));
  const onChange = (key, before) => {
    if (key === 'level') { save(); play(id, 0.85); return; } // Level is not part of the sound
    remember(id, before);
    changed(id);
  };
  sliders($('pieceRows'), P.rows.filter(r => !r[5]), kit.params[id], onChange);
  sliders($('moreRows'), P.rows.filter(r => r[5]), kit.params[id], onChange); // the extras
  $('backBtn').disabled = !(hist[id] && hist[id].length);
}

// The seed and the sliders are remembered in this browser. Only values that differ from the
// built-in ones are stored, so a later change to the built-in kit still arrives.
const STORE = 'drum-kit-settings';

function save() {
  const pieces = {};
  for (const P of D.PIECES) for (const row of P.rows) {
    const v = kit.params[P.id][row[0]];
    if (v !== row[4]) (pieces[P.id] = pieces[P.id] || {})[row[0]] = v;
  }
  try { localStorage.setItem(STORE, JSON.stringify({ seed: kit.seed, pieces })); } catch (e) {}
  showPreset();
}

// ---------- presets ----------
// A preset (presets.js) sets every slider of every piece, except the ones in KEEP. Back undoes it piece by piece.
const KEEP = ['level', 'real', 'rec'];
let own = null; // her own sliders, kept when a preset replaces them, so "Your own sliders" can bring them back

function presetValues(pr, P) {
  const o = {}, mine = pr.pieces[P.id] || {};
  for (const row of P.rows) if (!KEEP.includes(row[0])) o[row[0]] = row[0] in mine ? mine[row[0]] : row[4];
  return o;
}

function currentPreset() { // the preset the sliders stand at now, or -1
  return PRESETS.findIndex(pr => D.PIECES.every(P => {
    const want = presetValues(pr, P);
    return Object.keys(want).every(k => kit.params[P.id][k] === want[k]);
  }));
}

function showPreset() {
  const i = currentPreset();
  $('presetSel').value = i;
  $('presetAbout').textContent = i < 0 ? 'Your own sliders.' : PRESETS[i].about;
}

function applyPreset(i) {
  if (i < 0 && !own) { showPreset(); return; }
  const want = {};
  for (const P of D.PIECES) want[P.id] = i < 0 ? own[P.id] : presetValues(PRESETS[i], P);
  if (i >= 0 && currentPreset() < 0) { own = {}; for (const P of D.PIECES) own[P.id] = presetValues({ pieces: kit.params }, P); }
  for (const P of D.PIECES) {
    const vals = kit.params[P.id];
    if (!Object.keys(want[P.id]).some(k => vals[k] !== want[P.id][k])) continue;
    remember(P.id, Object.assign({}, vals));
    Object.assign(vals, want[P.id]);
    kit.invalidate(P.id);
  }
  select(sel); save(); enqueue(); play(sel, 0.85);
}

function loadKit(fresh) { // fresh: forget what was remembered and go back to the built-in kit
  let s = {};
  if (fresh === true) {
    try { localStorage.removeItem(STORE); } catch (e) {}
    $('seed').value = 'Claude';
    for (const id in hist) delete hist[id];
  }
  else try { s = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
  if (typeof s.seed === 'string' && s.seed) $('seed').value = s.seed;
  kit = new D.Kit(ctx.sampleRate, $('seed').value.trim() || 'Claude');
  for (const P of D.PIECES) for (const [key, , min, max, , , names] of P.rows) {
    const v = s.pieces && s.pieces[P.id] && s.pieces[P.id][key];
    if (typeof v === 'number' && isFinite(v)) kit.params[P.id][key] = Math.min(max, Math.max(min, names ? Math.round(v) : v));
  }
  // Recordings: hand the new kit the packs already loaded, and fetch any that the saved sliders ask for.
  for (const name in packs) { const p = packs[name]; kit.setReal(p.id, p.rec, p.takes, p.pitch); }
  for (const P of D.PIECES) if (kit.params[P.id].real > 0 && !packs[packName(P.id)]) loadPack(P.id).then(() => enqueue(P.id), () => {});
  select(sel);
  showPreset();
  enqueue();
}

$('presetSel').add(new Option('Your own sliders', -1));
PRESETS.forEach((pr, i) => $('presetSel').add(new Option(pr.name, i)));
$('presetSel').onchange = () => { applyPreset(+$('presetSel').value); $('presetSel').blur(); };

for (const p of D.PIECES) {
  const pad = document.createElement('div');
  pad.className = 'pad'; pad.id = 'pad-' + p.id;
  pad.innerHTML = '<span>' + p.name + '</span><kbd>' + p.key + '</kbd>';
  pad.onpointerdown = e => {
    const r = pad.getBoundingClientRect();
    select(p.id);
    play(p.id, 0.15 + 0.85 * (1 - (e.clientY - r.top) / r.height));
  };
  $('pads').append(pad);

  const row = document.createElement('div'); row.className = 'seqrow';
  const name = document.createElement('span'); name.textContent = p.name; name.dataset.id = p.id;
  name.onclick = () => select(p.id);
  row.append(name);
  for (let s = 0; s < 16; s++) {
    const c = document.createElement('div');
    c.className = 'cell l0'; c.dataset.s = s; c.dataset.id = p.id;
    c.onclick = () => {
      const l = pat[p.id][s] = (pat[p.id][s] + 1) % 4;
      c.className = 'cell l' + l + (c.classList.contains('now') ? ' now' : '');
      if (l && !playing) play(p.id, SEQ_V[l]);
    };
    row.append(c);
  }
  $('seq').append(row);
}

function setPattern(i) { // load one of the patterns in patterns.js
  const P = PATTERNS[i];
  for (const p of D.PIECES) for (let s = 0; s < 16; s++) pat[p.id][s] = +(P.rows[p.id] || '')[s] || 0;
  document.querySelectorAll('.cell').forEach(c => c.className = 'cell l' + pat[c.dataset.id][c.dataset.s]);
  $('bpm').value = P.bpm; $('bpmVal').textContent = P.bpm; $('swing').value = P.swing || 0;
}
PATTERNS.forEach((P, i) => $('patSel').add(new Option(P.name, i)));
$('patSel').onchange = () => { setPattern(+$('patSel').value); $('patSel').blur(); };
setPattern(0);

$('playBtn').onclick = toggle;
$('bpm').oninput = () => $('bpmVal').textContent = $('bpm').value;
$('rrBtn').onclick = () => $('rrBtn').classList.toggle('on', useRR = !useRR);
$('layBtn').onclick = () => $('layBtn').classList.toggle('on', useLayers = !useLayers);
$('clearBtn').onclick = () => {
  for (const p of D.PIECES) pat[p.id].fill(0);
  document.querySelectorAll('.cell').forEach(c => c.className = 'cell l0');
};
$('resetBtn').onclick = () => loadKit(true);
// Roll: nudge every sound slider of this piece at random, a fifth of its range at most.
// Level, Tune, Real and Recording stay where they are. Back takes the roll away again.
$('rollBtn').onclick = () => {
  const P = D.PIECES.find(p => p.id === sel), vals = kit.params[sel];
  remember(sel, Object.assign({}, vals));
  for (const [key, , min, max] of P.rows) {
    if (key === 'level' || key === 'tune' || key === 'real' || key === 'rec') continue;
    const t = (vals[key] - min) / (max - min) + (Math.random() - 0.5) * 0.4;
    vals[key] = min + Math.round(Math.min(1, Math.max(0, t)) * 200) * (max - min) / 200;
  }
  select(sel); changed(sel);
};
$('backBtn').onclick = () => {
  const h = hist[sel];
  if (!h || !h.length) return;
  Object.assign(kit.params[sel], h.pop(), { level: kit.params[sel].level }); // Level is not part of the sound: keep it
  select(sel); changed(sel);
};
// The two halves of this piece, each by itself: its own sound, and the recording as Real at 1 adds it.
// Both play at the level they have in that mix, so what she hears is what goes in.
$('kitBtn').onclick = () => play(sel, 0.85, 0, 'kit');
$('recBtn').onclick = () => {
  const id = sel;
  if (packs[packName(id)]) { play(id, 0.85, 0, 'rec'); return; }
  $('status').textContent = 'Loading the recording…';
  loadPack(id).then(() => { enqueue(id); play(id, 0.85, 0, 'rec'); }, noPack);
};
// Whether More is open is remembered too.
try { $('more').open = localStorage.getItem(STORE + '-more') === '1'; } catch (e) {}
$('more').ontoggle = () => { try { localStorage.setItem(STORE + '-more', $('more').open ? '1' : '0'); } catch (e) {} };
// The seed decides every fixed pitch in the kit. Sliders stay as they are.
function reseed() { kit.setSeed($('seed').value.trim() || 'Claude'); save(); enqueue(); play(sel, 0.85); }
$('seed').onchange = () => { $('seed').blur(); reseed(); };
$('diceBtn').onclick = () => {
  const C = 'bdfgklmnprstvz', V = 'aeiou', pickOf = a => a[Math.floor(Math.random() * a.length)];
  $('seed').value = pickOf(C) + pickOf(V) + pickOf(C) + pickOf(V) + pickOf(C) + pickOf(V);
  reseed();
};
$('copyBtn').onclick = async () => {
  const text = JSON.stringify({ seed: kit.seed, pieces: kit.params }, null, 1);
  try { await navigator.clipboard.writeText(text); }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  $('copyBtn').textContent = 'Copied';
  setTimeout(() => $('copyBtn').textContent = 'Copy settings', 1200);
};
$('midiBtn').onclick = async () => {
  if (!navigator.requestMIDIAccess) { $('midiBtn').textContent = 'No MIDI in this browser'; return; }
  try {
    const midi = await navigator.requestMIDIAccess();
    const onMsg = e => {
      const [st, note, vel] = e.data;
      if ((st & 0xf0) !== 0x90 || !vel) return;
      const P = D.PIECES.find(p => p.notes.includes(note));
      if (P) play(P.id, vel / 127);
    };
    const hook = () => midi.inputs.forEach(i => i.onmidimessage = onMsg);
    hook(); midi.onstatechange = hook;
    $('midiBtn').textContent = 'MIDI: ' + midi.inputs.size + ' input' + (midi.inputs.size === 1 ? '' : 's');
    $('midiBtn').classList.add('on');
  } catch (e) { $('midiBtn').textContent = 'MIDI refused'; }
};

addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT' && e.target.type === 'text') return;
  if (e.code === 'Space') { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); toggle(); return; }
  const P = D.PIECES.find(p => p.key === e.key.toLowerCase() || (p.key === ';' && e.key === ':'));
  if (P) play(P.id, e.shiftKey ? 0.3 : 0.85);
});

loadKit();
})();
