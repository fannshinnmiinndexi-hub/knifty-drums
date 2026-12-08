// The page (index.html, drums.js, patterns.js, presets.js, app.js, all unchanged) as the plugin's window
// sees it. This file is loaded after drums.js and before app.js. The page renders and plays its kit
// with Web Audio; here the plugin does both. The page's kit becomes a list of settings whose sliders
// are the plugin's parameters, a hit from a pad, a key or the pattern is sent to the plugin, and Web
// Audio gets stand-ins that make no sound, so no audio device is opened.
(() => {
'use strict';
const host = window.chrome && window.chrome.webview;
const send = (m) => { if (host) host.postMessage(JSON.stringify(m)); };
const D = window.Drums;

// ---- the plugin's parameters: 64 ids per piece, in the page's order (see tools/make-table.js) ----
const SKIP = ['real', 'rec'];        // the recordings are not in the plugin
const ROWS = [];                     // [piece id, key, param id, lo, hi, is a choice]
D.PIECES.forEach((P, pi) => P.rows.forEach((r, ri) => { if (!SKIP.includes(r[0])) ROWS.push([P.id, r[0], pi * 64 + ri, r[2], r[3]]); }));
for (const P of D.PIECES) P.rows = P.rows.filter((r) => !SKIP.includes(r[0]));
const VOLUME = 1000, SEED = 1001, RR = 1002, LAYERS = 1003;
const byId = new Map(ROWS.map((r) => [r[2], r]));
const pieceIndex = Object.fromEntries(D.PIECES.map((P, i) => [P.id, i]));
const tidy = (x) => Number(x.toPrecision(12)); // so 0.35 that went through the plugin is the page's 0.35 again

// ---- the page's kit, without its sound ----
let kit = null;            // the kit the page uses now (it makes a new one on Reset)
let synced = false;        // the window has had the plugin's settings
const last = {};           // param id -> the value the plugin has, as the window last saw it
let lastSeed = null;
class PluginKit extends D.Kit {
  constructor(...a) { super(...a); kit = this; }
  hit() { return null; }                               // the plugin renders the takes
  invalidate() { return []; }
  // a hit: the page makes a sound of it with Web Audio; the stand-ins hand it to the plugin when it is due
  pick(pieceId, v) { return { hit: { x: [0], ab: { piece: pieceIndex[pieceId], v } }, gain: 1 }; }
}
D.Kit = PluginKit;

// ---- stand-ins for Web Audio ----
const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {} });
const node = (extra) => Object.assign({ connect(n) { return n; }, disconnect() {} }, extra);
class StandInContext {
  constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = node(); }
  get currentTime() { return performance.now() / 1000; }
  resume() { return Promise.resolve(); }
  createGain() { return node({ gain: param() }); }
  createStereoPanner() { return node({ pan: param() }); }
  createBuffer() { return {}; }
  decodeAudioData() { return Promise.reject(new Error('no recordings in the plugin')); }
  createBufferSource() {
    return node({
      buffer: null,
      start(t) {
        const b = this.buffer;
        if (!b || b.piece === undefined) return;
        const ms = Math.max(0, ((t || 0) - performance.now() / 1000) * 1000);
        send({ t: 'hit', p: b.piece, v: b.v, in: Math.round(ms * 10) / 10 });
      }
    });
  }
}
window.AudioContext = StandInContext;

// ---- the window is not a browser page ----
const style = document.createElement('style');
style.textContent = `
  header { padding: 10px 16px; }
  main { padding: 14px 16px; gap: 16px; max-width: none; grid-template-columns: minmax(0, 1fr) 300px; }
  #pads { gap: 8px; }
  .pad { height: 84px; }
  .hint { margin: 6px 0 12px; }
  #midiBtn, #kitBtn, #recBtn, .side > p.hint:last-child { display: none; }
  .pad.played { background: linear-gradient(to top, #2f2a22, #8a6a45); }
`;
document.head.appendChild(style);

// ---- the window follows the plugin ----
function setValue(id, n) {
  last[id] = n;
  if (id === SEED) return;
  if (id === RR || id === LAYERS) {
    const b = document.getElementById(id === RR ? 'rrBtn' : 'layBtn');
    if (b.classList.contains('on') !== (n >= 0.5)) b.click();
    return;
  }
  const r = byId.get(id);
  if (!r || !kit) return;
  const [pid, key, , lo, hi] = r;
  const v = tidy(lo + n * (hi - lo));
  kit.params[pid][key] = key === 'level' || !Number.isInteger(lo) || !Number.isInteger(hi) ? v : v;
}
function refresh() {
  // the page draws the sliders of the piece in view again when its name in the grid is clicked
  const name = document.querySelector('.seqrow > span.sel') || document.querySelector('.seqrow > span');
  if (name) name.click();
  // which preset the sliders stand at, as the page works it out
  const sel = document.getElementById('presetSel');
  const KEEP = ['level', 'real', 'rec'];
  const i = PRESETS.findIndex((pr) => D.PIECES.every((P) => P.rows.every((row) => KEEP.includes(row[0]) ||
    kit.params[P.id][row[0]] === ((pr.pieces[P.id] || {})[row[0]] ?? row[4]))));
  sel.value = i;
  document.getElementById('presetAbout').textContent = i < 0 ? 'Your own sliders.' : PRESETS[i].about;
}
function setSeed(text) {
  lastSeed = text;
  const box = document.getElementById('seed');
  box.value = text;
  if (kit && kit.seed !== text) kit.setSeed(text);
}

// ---- the plugin follows the window: every 100 ms, whatever changed is sent ----
function norm(id) {
  if (id === RR) return document.getElementById('rrBtn').classList.contains('on') ? 1 : 0;
  if (id === LAYERS) return document.getElementById('layBtn').classList.contains('on') ? 1 : 0;
  const [pid, key, , lo, hi] = byId.get(id);
  return Math.min(1, Math.max(0, (kit.params[pid][key] - lo) / (hi - lo)));
}
setInterval(() => {
  if (!synced || !kit) return;
  for (const id of [...byId.keys(), RR, LAYERS]) {
    const n = norm(id);
    if (last[id] === undefined || Math.abs(last[id] - n) > 1e-9) { last[id] = n; send({ t: 'edit', id, v: n }); }
  }
  if (kit.seed !== lastSeed) { lastSeed = kit.seed; send({ t: 'seed', text: kit.seed }); }
}, 100);

let lastHits = null, lastReady = null;
if (host) host.addEventListener('message', (e) => {
  const m = e.data;
  if (!m || !m.t) return;
  if (m.t === 'state') {
    for (const [id, n] of m.norm) setValue(id, n);
    setSeed(m.seed);
    synced = true;
    refresh();
  } else if (m.t === 'param') {
    setValue(m.id, m.v);
    if (byId.has(m.id)) refresh();
  } else if (m.t === 'seed') {
    setSeed(m.text);
  } else if (m.t === 'live') {
    // the pads light up for the hits from the MIDI track too
    if (lastHits) m.hits.forEach((c, i) => {
      if (c === lastHits[i]) return;
      const pad = document.getElementById('pad-' + D.PIECES[i].id);
      pad.classList.add('played'); setTimeout(() => pad.classList.remove('played'), 90);
    });
    lastHits = m.hits;
    if (m.ready !== lastReady) {
      lastReady = m.ready;
      document.getElementById('status').textContent = m.ready ? 'Ready' : 'The plugin is making the kit…';
    }
  }
});
addEventListener('DOMContentLoaded', () => {
  for (const p of document.querySelectorAll('main > div > p.hint')) {
    if (p.textContent.startsWith('Click high')) p.textContent = 'Click high on a pad for a hard hit, low for a soft one. Keys A S D F G H J K L ; play the pads, Shift makes it soft, Space starts the pattern. What you play here is not recorded; the MIDI track plays the kit as before. Click outside the window to give the keys back to Cubase.';
    else p.textContent = 'Click a step to cycle soft, medium, hard, off. The pattern plays the plugin while this window is open.';
  }
});
addEventListener('load', () => send({ t: 'hello' }));
})();
