// Drum kit engine: one kit, computed sample by sample.
// The rule of this kit: there is no noise anywhere. Every click, wire and cymbal is a crowd of
// pure tones, and each tone has a fixed pitch that belongs to this kit. No reverb, no effects.
// Works in the browser (window.Drums) and in Node (require), so the same code can render WAV files later.
(function (root) {
'use strict';

const TAU = Math.PI * 2;
const LAYERS = [0.25, 0.5, 0.75, 1]; // velocity layers
const RR = 3;                        // round-robin takes per layer

// ---------- small tools ----------

function rng(seed) { // mulberry32: a seeded random source, so every take is repeatable
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function jit(r, amt) { return 1 + (r() - 0.5) * 2 * amt; }

// Vary: how far a take may stray. u is a random level around 1; vary 1 leaves it as it is.
function loose(u, vary) { return vary === undefined || vary === 1 ? u : Math.max(0, 1 + (u - 1) * vary); }

function peak(x) {
  let p = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; }
  return p;
}

// Loudness of a hit: the level of its first 80 ms.
function loud(x, sr) {
  const n = Math.round(sr * 0.08);
  let s = 0;
  for (let i = 0; i < Math.min(n, x.length); i++) s += x[i] * x[i];
  return Math.sqrt(s / n);
}

// Level of a wire rattle that lasts about wt seconds. Steadier than its peak, which jumps from take to take.
function wireLevel(w, wt, sr) {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] * w[i];
  return Math.sqrt(s / (wt * sr)) || 1;
}

// Biquad, in place. A linear filter only changes how loud each tone is, so the rule still holds.
function filt(x, type, f, q, sr) {
  const w = TAU * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  const a0 = 1 + al, a1 = -2 * c / a0, a2 = (1 - al) / a0;
  let b0, b1;
  if (type === 'lp') { b1 = (1 - c) / a0; b0 = b1 / 2; }
  else { b1 = -(1 + c) / a0; b0 = -b1 / 2; } // hp
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s = x[i], y = b0 * s + z1;
    z1 = b1 * s - a1 * y + z2;
    z2 = b0 * s - a2 * y;
    x[i] = y;
  }
  return x;
}

// One decaying pure tone, added into out from sample `start`. Two multiplies per sample.
function ring(out, sr, f, tau, amp, ph, start) {
  if (f >= sr * 0.47 || amp <= 1e-5) return;
  start = start || 0;
  const w = TAU * f / sr, d = Math.exp(-1 / (tau * sr)), k = 2 * d * Math.cos(w), d2 = d * d;
  let y1 = amp * Math.sin(ph - w) / d, y2 = amp * Math.sin(ph - 2 * w) / d2;
  const end = Math.min(out.length, start + Math.ceil(tau * sr * Math.log(amp / 1e-5)));
  for (let i = start; i < end; i++) {
    const y = k * y1 - d2 * y2;
    out[i] += y; y2 = y1; y1 = y;
  }
}

// A decaying tone whose pitch bends at the start (a drum skin under tension).
function sweep(out, sr, f0, bend, bendTau, tau, amp, ph) {
  const n = Math.min(out.length, Math.ceil(tau * sr * 12));
  const dE = Math.exp(-1 / (tau * sr)), dB = Math.exp(-1 / (bendTau * sr));
  let e = amp, b = bend;
  for (let i = 0; i < n; i++) {
    out[i] += e * Math.sin(ph);
    ph += TAU * f0 * (1 + b) / sr;
    e *= dE; b *= dB;
  }
}

// A click without noise: a cluster of very short tones.
// Their pitches belong to the kit (kr), their levels and phases to the take (r).
function splash(out, sr, r, kr, count, fLo, fHi, tau, amp, spread, vary) {
  for (let i = 0; i < count; i++) {
    const u = (i + kr()) / count, f = fLo * Math.pow(fHi / fLo, u);
    // Scatter: the high tones land first and the low ones a few milliseconds later, like a crack in ice.
    ring(out, sr, f, tau * (0.6 + 0.8 * kr()), amp * loose(0.4 + 1.2 * r(), vary) / Math.sqrt(count), r() * TAU,
      Math.round((spread || 0) * (1 - u) * sr));
  }
}

// The parts below are extras: each is silent until its slider is raised. They draw from their own
// random sources (K.kx for the kit, K.xr for the take), so turning one on never moves anything else.

// The shell: a few tones of the wood itself, between the body and the click. A harder hit wakes them more.
function shell(out, sr, f0, amt, v, K) {
  if (!(amt > 0)) return;
  const kx = K.kx('shell'), xr = K.xr('shell');
  for (let k = 0; k < 5; k++) {
    ring(out, sr, f0 * (3.1 + 1.8 * k + kx()), 0.018 + 0.03 * kx(),
      amt * 0.4 * Math.pow(v, 1.2) * (0.6 + 0.8 * xr()) / (1 + 0.4 * k), xr() * 0.5);
  }
}

// Rimshot: the stick catches the metal hoop as it lands on the head. The hoop adds a few bright
// tones that ring for a moment.
function rim(out, sr, f0, amt, v, K) {
  if (!(amt > 0)) return;
  const kx = K.kx('rim'), xr = K.xr('rim');
  for (let k = 0; k < 7; k++) {
    ring(out, sr, f0 * (2.4 + 1.45 * k + kx()), 0.02 + 0.06 * kx(),
      amt * 0.45 * Math.pow(v, 1.5) * (0.6 + 0.8 * xr()) / Math.sqrt(1 + k), xr() * 0.5);
  }
}

// Real: a recorded hit under the piece's own sound. This is the one place where the kit is not math.
// The kit keeps the body and the pitch: a drum's recording loses everything below `cut`, so two
// fundamentals never fight. The recording ends when the piece does. At 1 it is as loud as the piece
// itself is above the cut (like against like), so the body stays in front.
// takes[layer][take]: soft to hard, mono, at the kit's sample rate. depth: 0 = softest layer, 1 = hardest.
// ratio plays the recording faster or slower, so it follows Tune.
// Returns the recording alone, as long as x, at the level it has in the mix when Real is 1.
function recorded(x, takes, depth, rr, cut, ratio, sr) {
  const L = takes[Math.round(depth * (takes.length - 1))];
  let src = L[rr % L.length];
  if (ratio > 1) { // played faster: first take away the tones that would land above what the sample rate can hold
    src = Float32Array.from(src);
    for (let k = 0; k < 4; k++) filt(src, 'lp', 0.48 * sr / ratio, 0.7, sr);
  }
  // The recording starts a third of a millisecond late, so the fade-in of a take leaves its attack alone.
  const n = x.length, d = Math.round(sr * 0.0003), s = new Float32Array(n);
  const m = Math.max(0, Math.min(n - d, ratio === 1 ? src.length : Math.floor((src.length - 1) / ratio)));
  if (ratio === 1) for (let i = 0; i < m; i++) s[i + d] = src[i];
  else for (let i = 0; i < m; i++) { // a smooth curve through the four nearest samples
    const t = i * ratio, j = Math.floor(t), u = t - j;
    const a = src[j - 1] || 0, b = src[j], c = src[j + 1] || 0, e = src[j + 2] || 0;
    s[i + d] = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - e + u * (3 * (b - c) + e - a)));
  }
  let ref = x;
  if (cut) {
    filt(s, 'hp', cut, 0.7, sr); filt(s, 'hp', cut, 0.7, sr);
    ref = filt(filt(Float32Array.from(x), 'hp', cut, 0.7, sr), 'hp', cut, 0.7, sr);
  }
  const f = Math.floor(m * 0.65); // the last third fades, so a long recording is never cut off
  for (let i = f; i < m; i++) s[i + d] *= 0.5 + 0.5 * Math.cos(Math.PI * (i - f) / (m - f));
  const g = loud(ref, sr) / (loud(s, sr) || 1e-9);
  for (let i = 0; i < n; i++) s[i] *= g;
  return s;
}

// Sets a take's level, cuts the silence off its end and fades both ends.
// The last quarter fades out (half a second at most); the first fifth of a millisecond fades in.
function finish(x, lvl, sr) {
  let end = x.length - 1;
  while (end > 0 && Math.abs(x[end]) * lvl < 3e-5) end--;
  end = Math.min(x.length, end + Math.round(sr * 0.01));
  x = x.subarray(0, end);
  const fade = Math.min(Math.round(sr * 0.5), end >> 2), fin = Math.round(sr * 0.0002);
  for (let i = 0; i < end; i++) {
    let g = lvl;
    if (i >= end - fade) g *= (end - i) / fade;
    if (i < fin) g *= 0.5 - 0.5 * Math.cos(Math.PI * (i + 1) / (fin + 1));
    x[i] *= g;
  }
  return x;
}

// Wire tone: one slider on the snare moves every strand's pitch, dark to bright. 1 in the middle.
const wireTone = sn => Math.pow(3, sn.wireTone - 0.5);

// Membrane mode ratios of an ideal drum head.
const HEAD = [1, 1.593, 2.136, 2.296, 2.653, 2.918];
// No real head is ideal: the seed bends each overtone a little, so every seed has its own drums.
const skew = (kr, k) => HEAD[k] * (k ? 1 + (kr() - 0.5) * 0.06 : 1);
const DRUMS = ['kick', 'snare', 'tomL', 'tomM', 'tomH'];

// Snare wires: 36 strands, each with its own pitch. A strand bounces about once per cycle of the
// snare head and rings for a few milliseconds each time it lands. It lands harder while the drum
// that was hit (head) is pushing toward it, so the rattle follows that drum.
function wires(w, head, hp, period, wt, r, sr, seed, tone) {
  const wr = rng(hash(seed + '|wires'));
  const delay = Math.round(0.0012 * sr), tEnd = Math.min(wt * 6, w.length / sr - 0.005);
  for (let s = 0; s < 36; s++) {
    const fs = 1800 * tone * Math.pow(5.5, wr()), gt = 0.0012 + 0.003 * wr();
    let t = 0.0012 + r() * period;
    while (t < tEnd) {
      const i = Math.floor(t * sr);
      const a = Math.exp(-t / wt) * Math.max(0, 0.45 + 1.1 * head[Math.max(0, i - delay)] / hp);
      if (a > 1e-3) ring(w, sr, fs * jit(r, 0.03), gt, a * (0.5 + r()), r() * TAU, i);
      t += period * (0.5 + r());
    }
  }
}

// Sympathy: the kit is one object. Hit one drum and the others hum at their own pitches,
// and the snare wires buzz along. K.all holds every piece's slider values.
function sympathy(out, me, amt, v, r, sr, K) {
  if (!(amt > 0)) return out;
  const start = Math.round(0.004 * sr);
  for (const id of DRUMS) if (id !== me) ring(out, sr, K.all[id].tune * jit(r, 0.003), 0.25, amt * 0.12 * v, 0, start);
  if (me === 'snare') return out;
  const sn = K.all.snare, w = new Float32Array(out.length);
  const wt = sn.wireLen * 0.8, tone = wireTone(sn);
  wires(w, out, peak(out) || 1, 1 / sn.tune, wt, r, sr, K.seed, tone);
  filt(w, 'lp', (7000 + 7000 * v) * Math.max(1, tone), 0.7, sr);
  const g = amt * 0.047 * v * sn.wires / wireLevel(w, wt, sr);
  for (let i = 0; i < out.length; i++) out[i] += w[i] * g;
  return out;
}

// ---------- the drums ----------
// p = slider values, v = velocity 0..1, r = random source for this take,
// kr = random source fixed by the seed (the instrument itself), K = { all, seed }.

function kick(p, v, r, kr, sr, K) {
  const vy = p.vary;
  const tau = p.decay * (0.7 + 0.3 * v) * jit(r, 0.05 * vy);
  // Boom: part of the body keeps ringing after the rest has gone. It is the same tone, so the two never fight.
  const boom = 0.5 * p.boom * (0.5 + 0.5 * v), tauB = tau * 2.5;
  const n = Math.ceil(sr * (boom > 0 ? Math.min(4, tauB * 8 + 0.1) : Math.min(2.5, tau * 8 + 0.1)));
  const out = new Float32Array(n);
  const f0 = p.tune * jit(r, 0.006 * vy);
  // A harder hit stretches the head more, so the pitch starts higher and falls further.
  let b1 = p.punch * (1.2 + 3.3 * v), b2 = 0.12 * v;
  const d1 = Math.exp(-1 / (p.dropT * sr)), d2 = Math.exp(-1 / (0.11 * sr)), dE = Math.exp(-1 / (tau * sr));
  const dB = Math.exp(-1 / (tauB * sr));
  const h3 = 0.25 * p.tone * v, h5 = 0.12 * p.tone * v; // odd harmonics: the edge of a hard hit
  let ph = r() * 0.4, e = 1, eb = boom;
  for (let i = 0; i < n; i++) {
    const e2 = e * e; // the harmonics die sooner than the body, so the tail is clean
    let s = e * (Math.sin(ph) + h3 * e2 * Math.sin(3 * ph) + h5 * e2 * e2 * Math.sin(5 * ph));
    if (eb) s += eb * Math.sin(ph);
    out[i] = s;
    ph += TAU * f0 * (1 + b1 + b2) / sr; e *= dE; b1 *= d1; b2 *= d2; eb *= dB;
  }
  sweep(out, sr, f0 * skew(kr, 1), 0.3 * v, 0.02, 0.05, 0.18 * v, 0);     // skin overtone
  ring(out, sr, f0 * 2.3, 0.012, 0.3 * v, r() * TAU);                 // felt thud
  ring(out, sr, f0 * 3.6, 0.009, 0.2 * v, r() * TAU);
  const bf = Math.pow(4, p.beater - 0.5); // the beater: soft felt at one end, hard plastic at the other
  splash(out, sr, r, kr, 20, 1800 * bf, 6500 * bf, 0.0025 / Math.sqrt(bf),
    p.click * (0.15 + 0.85 * v * v) * 0.6 * jit(r, 0.2 * vy), p.scatter * 0.012, vy);
  shell(out, sr, f0, p.shell, v, K);
  filt(out, 'lp', 900 + 12000 * Math.pow(v, 1.5), 0.7, sr);
  return sympathy(out, 'kick', p.symp, v, r, sr, K);
}

function snare(p, v, r, kr, sr, K) {
  const vy = p.vary, tone = wireTone(p);
  const wt = p.wireLen * (0.55 + 0.45 * v) * jit(r, 0.06 * vy);
  const n = Math.ceil(sr * Math.min(2, Math.max(p.decay * Math.max(1, 0.65 * p.ring), wt) * 8 + 0.05));
  const head = new Float32Array(n);
  const f0 = p.tune * jit(r, 0.005 * vy);
  const A = [1, 0.6, 0.32, 0.28, 0.18, 0.14], T = [1, 0.65, 0.5, 0.45, 0.35, 0.3];
  for (let k = 0; k < 6; k++) { // harder hits wake the upper modes; Ring lets them last
    sweep(head, sr, f0 * skew(kr, k), p.bend * v, 0.025,
      p.decay * T[k] * (k ? p.ring : 1) * jit(r, 0.1 * vy), A[k] * Math.pow(v, k * 0.35) * jit(r, 0.3 * vy), r() * 0.5);
  }
  const hp = peak(head) || 1;
  const w = new Float32Array(n);
  wires(w, head, hp, 1 / f0, wt, r, sr, K.seed, tone);
  filt(w, 'lp', (7000 + 7000 * v) * Math.max(1, tone), 0.7, sr);
  const wa = p.wires * (1 - 0.35 * v) * 0.172 / wireLevel(w, wt, sr); // soft hits are mostly wire, hard hits mostly crack
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = head[i] / hp * 0.9 + w[i] * wa;
  splash(out, sr, r, kr, 24, 2500, 12000, 0.0015, p.snap * (0.2 + 0.8 * v * v) * 0.8 * (1 + 0.6 * p.rim),
    p.scatter * 0.008, vy); // stick; a rimshot cracks harder
  rim(out, sr, f0, p.rim, v, K);
  filt(out, 'lp', 3000 + 15000 * Math.pow(v, 1.3), 0.7, sr);
  return sympathy(out, 'snare', p.symp, v, r, sr, K);
}

// Side stick: the same snare, played thin. The stick lies on the head and its shaft hits the rim.
// The damped head keeps only its upper tones, and briefly. The rest is the snare's own stick click,
// a short knock from the wood, and a little wire. It follows the snare's tuning, wires and seed.
function stick(p, v, r, kr, sr, K) {
  const vy = p.vary, sn = K.all.snare, tone = wireTone(sn), f0 = sn.tune * jit(r, 0.005 * vy);
  const wt = sn.wireLen * 0.4 * (0.55 + 0.45 * v) * jit(r, 0.06 * vy);
  const n = Math.ceil(sr * Math.min(1, Math.max(p.decay, wt) * 8 + 0.05));
  const head = new Float32Array(n);
  const A = [0.2, 0.7, 1, 0.9, 0.7, 0.6], T = [0.5, 1, 0.9, 0.85, 0.75, 0.7]; // the lowest tone is nearly gone
  for (let k = 0; k < 6; k++) {
    sweep(head, sr, f0 * skew(kr, k), 0.03 * v, 0.02,
      p.decay * T[k] * jit(r, 0.1 * vy), A[k] * Math.pow(v, k * 0.2) * jit(r, 0.25 * vy), r() * 0.5);
  }
  const hp = peak(head) || 1;
  const w = new Float32Array(n);
  wires(w, head, hp, 1 / f0, wt, r, sr, K.seed, tone);
  filt(w, 'lp', (7000 + 7000 * v) * Math.max(1, tone), 0.7, sr);
  const wa = p.wires * (1 - 0.35 * v) * 0.172 / wireLevel(w, wt, sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = head[i] / hp * 0.9 * p.body + w[i] * wa;
  // Same call as the snare's stick click, so it lands on the same pitches.
  splash(out, sr, r, kr, 24, 2500, 12000, 0.0015, p.click * (0.2 + 0.8 * v * v) * 0.8, sn.scatter * 0.008, vy);
  splash(out, sr, r, kr, 8, 900, 2600, 0.005, p.knock * (0.3 + 0.7 * v) * 0.7, 0, vy); // the wood
  filt(out, 'hp', 250, 0.7, sr); // thin: nothing below the head's upper tones
  return filt(out, 'lp', 3000 + 15000 * Math.pow(v, 1.3), 0.7, sr);
}

function tom(p, v, r, kr, sr, K, id) {
  const vy = p.vary;
  const tau = p.decay * (0.75 + 0.25 * v);
  const n = Math.ceil(sr * Math.min(3, tau * 8 + 0.05));
  const out = new Float32Array(n);
  const f0 = p.tune * jit(r, 0.005 * vy);
  const A = [1, 0.4, 0.2, 0.15], T = [1, 0.5, 0.35, 0.3];
  for (let k = 0; k < 4; k++) { // Ring and Overtones act on the tones above the lowest
    sweep(out, sr, f0 * skew(kr, k), p.punch * 0.35 * v, p.dropT,
      tau * T[k] * (k ? p.ring : 1) * jit(r, 0.08 * vy), A[k] * (k ? p.over : 1) * Math.pow(v, k * 0.4) * jit(r, 0.25 * vy), r() * 0.4);
  }
  splash(out, sr, r, kr, 16, 800, 5000, 0.004, p.snap * (0.15 + 0.85 * v * v) * 0.7, p.scatter * 0.012, vy);
  shell(out, sr, f0, p.shell, v, K);
  filt(out, 'lp', 1200 + 13000 * Math.pow(v, 1.4), 0.7, sr);
  return sympathy(out, id, p.symp, v, r, sr, K);
}

// Cymbals and hats: a crowd of inharmonic tones.
// Shimmer comes from pairs of tones a few Hz apart, which beat against each other.
// The strike squares the sum, which fills the gaps between tones the way a real cymbal's metal does.
// Wash (crash, ride): the tones are split into groups and each group's level wobbles on its own,
// fast and deep right after the strike, slow later. That smears each tone into a narrow band,
// so the crowd reads as a wash and not as a chord. The wobble is itself made of sines.
function metal(S) {
  const G = S.wash ? 8 : 1;
  return function (p, v, r, kr, sr) {
    // Extras. Wash, Bloom, Bell and Stick tip exist only on the cymbals that have them.
    const opt = x => x === undefined ? 1 : x;
    const vy = p.vary, wash = opt(p.wash), bell = opt(p.bell), tip = opt(p.tip), bl = opt(p.bloom);
    // Bloom slider: 0 = the highs are there at once, 1 = this cymbal's own bloom, 2 = they start from nothing.
    const bloom = bl <= 1 ? S.bloom * bl : S.bloom + (1 - S.bloom) * (bl - 1);
    const dec = p.decay * (0.6 + 0.4 * v) * jit(r, 0.05 * vy);
    const n = Math.ceil(sr * Math.min(S.maxLen, dec * 7 + 0.05));
    const bufs = [];
    for (let g = 0; g < 2 * G; g++) bufs.push(new Float32Array(n)); // G low groups, then G high groups
    const tilt = S.tilt - 0.5 * p.bright - 0.45 * v; // harder and brighter = flatter spectrum
    const pk = S.peak ? S.peak * p.tune * (0.6 + 0.4 * v) : 0; // where the cymbal is loudest
    for (let i = 0; i < S.n; i++) {
      // Pitches belong to the instrument (kr); levels and phases to the take (r),
      // like hitting the same cymbal in a slightly different spot.
      const f = (S.fLo + (S.fHi - S.fLo) * Math.pow((i + kr()) / S.n, S.pow)) * p.tune;
      const twinD = 0.0015 + kr() * 0.005, twin = kr() < 0.5;
      const tau = dec * Math.pow(f / (S.fLo * p.tune), -S.damp) * (0.75 + 0.5 * kr());
      const shape = pk ? (f < pk ? Math.pow(f / pk, S.rise) : Math.pow(f / pk, -tilt)) : Math.pow(f / 1000, -tilt);
      const a = shape * loose(0.5 + r(), vy);
      const buf = bufs[(f > S.split * p.tune ? G : 0) + i % G];
      ring(buf, sr, f, tau, a, r() * TAU);
      if (twin) ring(buf, sr, f * (1 + twinD), tau, a * p.shimmer, r() * TAU);
    }
    if (S.bell) {
      const B = [1, 1.48, 2.02, 2.71, 3.43];
      for (let k = 0; k < B.length; k++) ring(bufs[0], sr, S.bell * p.tune * B[k], dec * 0.9, S.bellAmp * bell * jit(r, 0.2 * vy) / (k + 1), r() * TAU);
    }
    // Mix the groups. Bloom: the highs arrive a moment after the strike, as energy climbs up the metal.
    const s = new Float32Array(n), bt = S.bloomT * (0.5 + v), depth = (S.wash || 0) * wash * (0.3 + 0.7 * v), dt = dec * 0.5;
    for (let g = 0; g < bufs.length; g++) {
      const b = bufs[g], high = g >= G;
      const slow = TAU * (0.7 + 5 * kr()), f1 = TAU * (20 + 60 * kr()), f2 = TAU * (20 + 60 * kr());
      const p0 = r() * TAU, p1 = r() * TAU, p2 = r() * TAU;
      const mod = t => (1 + depth * (0.5 * Math.sin(slow * t + p0) +
        0.55 * Math.exp(-t / dt) * (Math.sin(f1 * t + p1) + Math.sin(f2 * t + p2)))) *
        (high ? 1 - bloom * Math.exp(-t / bt) : 1);
      let m0 = mod(0);
      for (let i0 = 0; i0 < n; i0 += 64) {
        const m1 = mod((i0 + 64) / sr), end = Math.min(n, i0 + 64), dm = (m1 - m0) / 64;
        let m = m0;
        for (let i = i0; i < end; i++) { s[i] += b[i] * m; m += dm; }
        m0 = m1;
      }
    }
    const pk0 = peak(s) || 1, q = bufs[0]; // reuse
    for (let i = 0; i < n; i++) { s[i] /= pk0; q[i] = s[i] * s[i]; }
    filt(q, 'hp', 2500, 0.7, sr);
    const im = S.im * p.clang * (0.25 + 0.75 * v) / (peak(q) || 1);
    for (let i = 0; i < n; i++) s[i] += q[i] * im;
    splash(s, sr, r, kr, 16, 6000, 16000, 0.0008, S.tick * tip * v, 0, vy); // stick tip
    filt(s, 'hp', S.hp * p.tune * p.thin, 0.7, sr);
    return filt(s, 'lp', Math.min(20000, 6000 + 14000 * v), 0.7, sr);
  };
}

const HAT = { n: 110, fLo: 1800, fHi: 15500, pow: 1, tilt: 0.3, damp: 0.4, split: 6000, bloom: 0, bloomT: 0.01,
  im: 0.5, tick: 0.3 };
const hatC = metal(Object.assign({}, HAT, { hp: 3500, maxLen: 0.8 }));
const hatO = metal(Object.assign({}, HAT, { hp: 3000, maxLen: 2.5 }));
// Crash and ride are loudest in the upper middle and thin below it; too much low end makes a gong.
const crash = metal({ n: 260, fLo: 300, fHi: 15000, pow: 1, peak: 5000, rise: 0.7, tilt: 0.9, damp: 0.35, split: 3000,
  bloom: 0.65, bloomT: 0.045, im: 0.6, wash: 0.8, tick: 0.15, hp: 350, maxLen: 4 });
const ride = metal({ n: 180, fLo: 350, fHi: 13000, pow: 1.1, peak: 3500, rise: 0.5, tilt: 1.0, damp: 0.3, split: 3500,
  bloom: 0.2, bloomT: 0.03, im: 0.25, wash: 0.3, tick: 0.5, hp: 300, bell: 392, bellAmp: 0.5, maxLen: 4.5 });

// ---------- the kit ----------
// Slider rows: [key, label, min, max, default]
// The drums are tuned in fifths (G, D, A, E) so the kit agrees with itself without leaning major or minor.
// dyn: how fast a piece gets louder with velocity (loudness follows velocity to the power dyn).

// A sixth entry marks an extra: the page puts it under "More". Every extra starts where it changes
// nothing, so the kit sounds exactly as it did before the extras existed until one is moved.

const LEVEL = v => ['level', 'Level', 0, 1.5, v];
// The recorded kits the Real slider can use, in the order of the Recording choice. make-packs.js makes their packs.
const REC = [{ id: 'rusty', name: 'Big Rusty' }, { id: 'virt', name: 'Virtuosity' }, { id: 'open', name: 'Open Source' }];
// A seventh entry is a list of names: the row is a choice between them, not a slider.
const MORE = rows => rows.concat([['vary', 'Vary', 0, 2, 1], ['real', 'Real', 0, 1, 0]]).map(r => r.concat(1))
  .concat([['rec', 'Recording', 0, REC.length - 1, 0, 1, REC.map(k => k.name)]]);
// cut: where a drum's recording is cut off below (Hz), so the kit keeps the body and the pitch. Cymbals have none.
const tomCut = p => 2.5 * p.tune;
const tomRows = (tune, decay) => [LEVEL(0.85), ['tune', 'Tune (Hz)', 50, 300, tune], ['decay', 'Decay', 0.05, 1, decay],
  ['punch', 'Pitch drop', 0, 1, 0.5], ['snap', 'Stick', 0, 1, 0.4],
  ['scatter', 'Scatter', 0, 1, 0.3], ['symp', 'Sympathy', 0, 1, 0.3]].concat(MORE([
  ['ring', 'Ring', 0.2, 2.2, 1], ['over', 'Overtones', 0, 2, 1], ['dropT', 'Drop time', 0.01, 0.21, 0.05], ['shell', 'Shell', 0, 1, 0]]));
const cymRows = (level, dMin, dMax, decay, bright, extra) => [LEVEL(level), ['tune', 'Tune', 0.5, 2, 1],
  ['decay', 'Decay', dMin, dMax, decay], ['bright', 'Bright', 0, 1, bright], ['shimmer', 'Shimmer', 0, 1, 0.5]].concat(MORE([
  ['clang', 'Clang', 0, 2, 1], ['thin', 'Thin', 0.5, 2.5, 1]].concat(extra || [])));
const WASH = [['wash', 'Wash', 0, 2, 1], ['bloom', 'Bloom', 0, 2, 1]];

const PIECES = [
  { id: 'kick', name: 'Kick', key: 'a', notes: [36, 35], pan: 0, dyn: 0.9, synth: kick, cut: p => 3 * p.tune, rows: [LEVEL(1),
    ['tune', 'Tune (Hz)', 30, 90, 49], ['decay', 'Decay', 0.05, 0.8, 0.2], ['punch', 'Punch', 0, 1, 0.5],
    ['click', 'Click', 0, 1, 0.45], ['tone', 'Edge', 0, 1, 0.35], ['scatter', 'Scatter', 0, 1, 0.3], ['symp', 'Sympathy', 0, 1, 0.3]].concat(MORE([
    ['beater', 'Beater', 0, 1, 0.5], ['dropT', 'Drop time', 0.004, 0.064, 0.016], ['boom', 'Boom', 0, 1, 0], ['shell', 'Shell', 0, 1, 0]])) },
  { id: 'snare', name: 'Snare', key: 's', notes: [38, 40], pan: 0, dyn: 0.8, synth: snare, cut: p => 1.6 * p.tune, rows: [LEVEL(0.9),
    ['tune', 'Tune (Hz)', 120, 300, 196], ['decay', 'Head decay', 0.03, 0.4, 0.085], ['wires', 'Wires', 0, 1, 0.6],
    ['wireLen', 'Wire length', 0.03, 0.5, 0.14], ['snap', 'Snap', 0, 1, 0.5], ['scatter', 'Scatter', 0, 1, 0.3], ['symp', 'Sympathy', 0, 1, 0.3]].concat(MORE([
    ['ring', 'Ring', 0.2, 2.2, 1], ['bend', 'Pitch drop', 0, 0.28, 0.07], ['rim', 'Rim', 0, 1, 0], ['wireTone', 'Wire tone', 0, 1, 0.5]])) },
  { id: 'stick', name: 'Side stick', key: 'd', notes: [37], pan: 0, dyn: 0.9, group: 'snare', synth: stick, cut: () => 250, rows: [LEVEL(0.7),
    ['body', 'Head', 0, 1, 0.5], ['decay', 'Decay', 0.01, 0.12, 0.04], ['knock', 'Knock', 0, 1, 0.5],
    ['click', 'Click', 0, 1, 0.5], ['wires', 'Wires', 0, 1, 0.5]].concat(MORE([])) },
  { id: 'hatC', name: 'Closed hat', key: 'f', notes: [42, 44], pan: -0.3, dyn: 1.35, group: 'hat', synth: hatC,
    rows: cymRows(0.55, 0.01, 0.2, 0.031, 0.5) },
  { id: 'hatO', name: 'Open hat', key: 'g', notes: [46], pan: -0.3, dyn: 1.35, group: 'hat', synth: hatO,
    rows: cymRows(0.5, 0.1, 1.2, 0.3, 0.5) },
  { id: 'tomL', name: 'Low tom', key: 'h', notes: [41, 43], pan: 0.35, dyn: 1, synth: tom, cut: tomCut, rows: tomRows(73.4, 0.3) },
  { id: 'tomM', name: 'Mid tom', key: 'j', notes: [45, 47], pan: 0.1, dyn: 1, synth: tom, cut: tomCut, rows: tomRows(110, 0.26) },
  { id: 'tomH', name: 'High tom', key: 'k', notes: [48, 50], pan: -0.2, dyn: 1, synth: tom, cut: tomCut, rows: tomRows(164.8, 0.22) },
  { id: 'crash', name: 'Crash', key: 'l', notes: [49, 57], pan: -0.35, dyn: 1, synth: crash, rows: cymRows(0.6, 0.2, 2.5, 0.9, 0.5, WASH) },
  { id: 'ride', name: 'Ride', key: ';', notes: [51, 59], pan: 0.4, dyn: 0.95, synth: ride,
    rows: cymRows(0.55, 0.3, 3, 1.2, 0.4, WASH.concat([['bell', 'Bell', 0, 8, 1], ['tip', 'Stick tip', 0, 2, 1]])) },
];

const byId = Object.fromEntries(PIECES.map(p => [p.id, p]));

// How far Tune has moved a piece from its built-in pitch. The side stick has no Tune: it is the snare.
function tuned(P, all) {
  const Q = P.rows.some(r => r[0] === 'tune') ? P : byId[P.group];
  return all[Q.id].tune / Q.rows.find(r => r[0] === 'tune')[4];
}

class Kit {
  // opts.layers and opts.rr can ask for more velocity layers and takes, for the WAV render.
  constructor(sr, seed, opts) {
    this.sr = sr; this.seed = seed || 'Claude'; // the seed decides every fixed pitch in the kit
    this.layers = (opts && opts.layers) || LAYERS; this.rr = (opts && opts.rr) || RR;
    this.params = {};
    for (const p of PIECES) this.params[p.id] = Object.fromEntries(p.rows.map(r => [r[0], r[4]]));
    this.cache = {}; this.norm = {}; this.last = {};
    this.real = {}; // recorded takes for the Real slider: real[piece][recorded kit]; empty until setReal
    this.side = {}; // the two halves of a take, the kit's own sound and the recording, kept for hearing them apart
  }

  // Give a piece the takes of one recorded kit (an id from REC): takes[layer][take], soft to hard, mono,
  // at this kit's sample rate. pitch plays them faster, for a recorded kit that lacks this drum.
  setReal(pieceId, recId, takes, pitch) {
    (this.real[pieceId] = this.real[pieceId] || {})[recId] = { takes, pitch: pitch || 1 };
    this.forget(pieceId);
  }

  // The recording that the piece's Recording choice points at, if it has been given.
  recOf(pieceId) { const R = this.real[pieceId]; return R && R[REC[Math.round(this.params[pieceId].rec)].id]; }

  forget(pieceId) { delete this.cache[pieceId]; delete this.norm[pieceId]; delete this.side[pieceId]; }

  // Call after a slider changes. Returns the pieces that must be rendered again: the drums hum in
  // each other's hits and the side stick is the snare, so changing one drum redoes all of them.
  invalidate(pieceId) {
    const ids = DRUMS.includes(pieceId) ? DRUMS.concat('stick') : [pieceId];
    for (const id of ids) this.forget(id);
    return ids;
  }

  setSeed(seed) { this.seed = seed; this.cache = {}; this.norm = {}; this.side = {}; }

  // One rendered take: a mono Float32Array. Rendered once, then kept.
  hit(pieceId, layer, rr) { return this.take(pieceId, layer, rr, false); }

  // The same take with the kit's own sound only, whatever Real says.
  dry(pieceId, layer, rr) { return this.take(pieceId, layer, rr, true); }

  // The same take with the recording only: what Real at 1 adds beside the kit's own sound.
  // Null when the recording has not been given.
  wet(pieceId, layer, rr) {
    if (!this.recOf(pieceId)) return null;
    const lvl = this.dry(pieceId, layer, rr).lvl, w = this.sideOf(pieceId).wet, key = layer + '.' + rr;
    if (w[key]) return w[key];
    const s = this.rec(pieceId, layer, this.synth(pieceId, layer, rr), rr);
    const wl = Math.min(lvl, 0.97 / (peak(s) || 1)); // the level of the kit's own take, so the two halves add up to the mix
    return (w[key] = { x: finish(s, wl, this.sr), lvl: wl });
  }

  sideOf(pieceId) { return this.side[pieceId] || (this.side[pieceId] = { cache: {}, norm: {}, wet: {} }); }

  // The piece's own sound for one take, before its level is set.
  synth(pieceId, layer, rr) {
    const P = byId[pieceId], take = pieceId + '|' + layer + '|' + rr, inst = this.seed + '|' + (P.group || pieceId);
    const r = rng(hash(take)), kr = rng(hash(inst));
    // The extras get random sources of their own, one per extra: xr for the take, kx for the kit.
    const K = { all: this.params, seed: this.seed, xr: name => rng(hash(take + '|' + name)), kx: name => rng(hash(inst + '|' + name)) };
    return P.synth(this.params[pieceId], this.layers[layer], r, kr, this.sr, K, pieceId);
  }

  // The recording that goes with x, the piece's own sound for this take.
  rec(pieceId, layer, x, rr) {
    const P = byId[pieceId], p = this.params[pieceId], R = this.recOf(pieceId), top = this.layers.length - 1;
    return recorded(x, R.takes, top ? layer / top : 1, rr, P.cut ? P.cut(p) : 0, tuned(P, this.params) * R.pitch, this.sr);
  }

  take(pieceId, layer, rr, dry) {
    const p = this.params[pieceId], real = p.real > 0 && !!this.recOf(pieceId);
    if (!real) dry = false; // no recording in the mix: the take already is the kit's own sound
    const c = dry ? this.sideOf(pieceId).cache : this.cache[pieceId] || (this.cache[pieceId] = {}), key = layer + '.' + rr;
    if (c[key]) return c[key];
    const top = this.layers.length - 1, nm = dry ? this.sideOf(pieceId).norm : this.norm[pieceId] || (this.norm[pieceId] = {});
    if (nm.ref === undefined && (layer !== top || rr)) this.take(pieceId, top, 0, dry); // the loudest take sets the piece's level
    if (nm[layer] === undefined && rr) this.take(pieceId, layer, 0, dry);              // take 0 sets its layer's level
    const P = byId[pieceId], v = this.layers[layer], sr = this.sr, x = this.synth(pieceId, layer, rr);
    if (real && !dry) { const s = this.rec(pieceId, layer, x, rr); for (let i = 0; i < x.length; i++) x[i] += s[i] * p.real; }
    const e = loud(x, sr) || 1e-9, pk = peak(x) || 1;
    if (nm.ref === undefined) nm.ref = e * 0.7 / pk;
    if (nm[layer] === undefined) nm[layer] = e;
    // Every layer sits on one loudness curve, so crossing from one layer to the next is smooth.
    // Takes within a layer keep a third of their natural difference in level (more or less with Vary).
    let lvl = nm.ref * Math.pow(v, P.dyn) * Math.pow(e / nm[layer], Math.min(1, 0.3 * p.vary)) / e;
    lvl = Math.min(lvl, 0.97 / pk); // a take may never clip
    return (c[key] = { x: finish(x, lvl, sr), lvl });
  }

  // Choose a take for velocity v. Returns the take and the gain that covers the gap to its layer.
  // which: 'kit' gives the kit's own sound only, 'rec' the recording only (null if there is none).
  pick(pieceId, v, useRR, useLayers, which) {
    const L = this.layers;
    let layer = L.length - 1;
    if (useLayers) for (let i = 0, best = Infinity; i < L.length; i++) {
      const d = Math.abs(v - L[i]);
      if (d < best) { best = d; layer = i; }
    }
    let rr = 0;
    if (useRR && this.rr > 1) {
      rr = Math.floor(Math.random() * (this.rr - 1));
      if (rr >= this.last[pieceId]) rr++; // never the same take twice in a row
      this.last[pieceId] = rr;
    }
    const hit = which === 'kit' ? this.dry(pieceId, layer, rr) : which === 'rec' ? this.wet(pieceId, layer, rr) : this.hit(pieceId, layer, rr);
    return { hit, gain: Math.pow(v / L[layer], byId[pieceId].dyn) };
  }
}

const api = { LAYERS, RR, PIECES, DRUMS, REC, Kit };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.Drums = api;
})(typeof self !== 'undefined' ? self : this);
