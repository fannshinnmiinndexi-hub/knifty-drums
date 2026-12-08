// Presets: named settings of the one kit. A preset lists only the sliders that differ from the
// built-in kit; every other slider goes back to its built-in value. A preset never touches the seed,
// Level, Real or Recording, so those stay as she set them.
// The page and the VST3 plugin both read this file (vst3/tools/make-presets.js writes the plugin's presets).
(function (root) {
'use strict';

const DRUMS = ['kick', 'snare', 'tomL', 'tomM', 'tomH'], TOMS = ['tomL', 'tomM', 'tomH'];
const HATS = ['hatC', 'hatO'], CYMS = ['crash', 'ride'], METAL = HATS.concat(CYMS);
const ALL = DRUMS.concat('stick', METAL);
// each(['a', 'b'], { x: 1 }) gives { a: { x: 1 }, b: { x: 1 } }
const each = (ids, vals) => Object.fromEntries(ids.map(id => [id, Object.assign({}, vals)]));
// toms([low, mid, high] tunes, [low, mid, high] decays, the rest for all three)
const toms = (tune, decay, more) => Object.fromEntries(TOMS.map((id, i) =>
  [id, Object.assign({}, tune && { tune: tune[i] }, decay && { decay: decay[i] }, more)]));
// kit(a, b, ...) lays the parts over each other, piece by piece
const kit = (...parts) => { const out = {}; for (const p of parts) for (const id in p) out[id] = Object.assign(out[id] || {}, p[id]); return out; };

const PRESETS = [
  { name: 'Built-in', about: 'The kit as it was designed.', pieces: {} },

  // ---------- how much it rings ----------
  { name: 'Dry', about: 'Short and close. Nothing rings on.', pieces: kit(
    { kick: { decay: 0.13, click: 0.5 }, snare: { decay: 0.06, wireLen: 0.09, ring: 0.6 }, stick: { decay: 0.03 },
      hatC: { decay: 0.022 }, hatO: { decay: 0.2 }, crash: { decay: 0.6, wash: 0.7 }, ride: { decay: 0.8 } },
    toms(null, [0.18, 0.16, 0.14], { ring: 0.6 }), each(DRUMS, { symp: 0.1 })) },
  { name: 'Open', about: 'Everything rings, and the drums answer each other.', pieces: kit(
    { kick: { decay: 0.3, boom: 0.2 }, snare: { decay: 0.12, ring: 1.6, wireLen: 0.2 },
      hatO: { decay: 0.45 }, crash: { decay: 1.4 }, ride: { decay: 1.8 } },
    toms(null, [0.45, 0.4, 0.34], { ring: 1.5 }), each(DRUMS, { symp: 0.7 })) },
  { name: 'Machine', about: 'Every hit is the same, like a drum machine.', pieces: kit(
    each(ALL, { vary: 0 }), each(DRUMS, { symp: 0, scatter: 0 }),
    { kick: { decay: 0.16 }, snare: { wireLen: 0.11 }, hatC: { decay: 0.025 } }) },
  { name: 'Loose', about: 'A loose drummer: no two hits alike.', pieces: kit(
    each(ALL, { vary: 2 }), each(DRUMS, { scatter: 0.6 })) },

  // ---------- styles ----------
  { name: 'Funk', about: 'High and tight. Tuned in fifths from A.', pieces: kit(
    { kick: { tune: 55, decay: 0.14, punch: 0.6, click: 0.6, beater: 0.65, dropT: 0.012 },
      snare: { tune: 220, decay: 0.065, wires: 0.7, wireLen: 0.1, snap: 0.7, ring: 0.8, rim: 0.3, wireTone: 0.65, bend: 0.05 },
      stick: { click: 0.7, knock: 0.6 }, hatC: { decay: 0.02, bright: 0.65, thin: 1.2 }, hatO: { decay: 0.22, bright: 0.6 },
      crash: { decay: 0.7, bright: 0.6 }, ride: { tip: 1.5, bell: 1.5 } },
    toms([82.4, 123.5, 185], [0.2, 0.18, 0.15])) },
  { name: 'Rock', about: 'Big and low, with a rimshot. Tuned in fifths from F.', pieces: kit(
    { kick: { tune: 43.7, decay: 0.24, punch: 0.65, click: 0.7, beater: 0.8, tone: 0.5, boom: 0.15 },
      snare: { tune: 174.6, decay: 0.11, wires: 0.7, wireLen: 0.2, snap: 0.65, rim: 0.45, ring: 1.2 },
      hatC: { decay: 0.04, bright: 0.6 }, hatO: { decay: 0.45 },
      crash: { decay: 1.5, bright: 0.65, wash: 1.2 }, ride: { decay: 1.5, bell: 2 } },
    toms([65.4, 98, 146.8], [0.4, 0.36, 0.3], { punch: 0.65, snap: 0.55, over: 1.2 })) },
  { name: 'Metal', about: 'All attack: a hard beater, a cracking snare, bright cymbals.', pieces: kit(
    { kick: { tune: 52, decay: 0.1, click: 1, beater: 1, punch: 0.4, tone: 0.2, scatter: 0.1, dropT: 0.008, symp: 0 },
      snare: { tune: 215, decay: 0.07, snap: 0.9, rim: 0.6, wires: 0.5, wireLen: 0.1, wireTone: 0.7, scatter: 0.15 },
      hatC: { decay: 0.018, bright: 0.8 }, crash: { decay: 1.2, bright: 0.8, bloom: 0.5 }, ride: { bell: 3, tip: 1.6, bright: 0.6 } },
    toms(null, [0.2, 0.18, 0.16], { snap: 0.8, punch: 0.7, dropT: 0.03, symp: 0.1 })) },
  { name: 'Jazz', about: 'Small, open drums and dark cymbals. Tuned in fifths from C.', pieces: kit(
    { kick: { tune: 65.4, decay: 0.3, punch: 0.3, click: 0.2, beater: 0.25, tone: 0.15, symp: 0.5 },
      snare: { tune: 261.6, decay: 0.11, wires: 0.45, wireLen: 0.2, snap: 0.4, ring: 1.7, wireTone: 0.4 },
      stick: { knock: 0.7 }, hatC: { tune: 0.9, decay: 0.035, bright: 0.35 }, hatO: { tune: 0.9, decay: 0.4, bright: 0.35 },
      crash: { tune: 0.85, decay: 1.3, bright: 0.35, thin: 0.8, wash: 1.3 },
      ride: { decay: 2, bright: 0.35, bell: 1.5, tip: 1.5, wash: 1.2 } },
    toms([98, 146.8, 220], [0.4, 0.35, 0.3], { ring: 1.6, over: 1.3, snap: 0.3, punch: 0.3 })) },
  { name: 'Ballad', about: 'Soft and long: felt on the kick, long wires, a slow crash.', pieces: kit(
    { kick: { tune: 46, decay: 0.28, click: 0.25, beater: 0.3, punch: 0.4, boom: 0.25 },
      snare: { tune: 185, decay: 0.1, wires: 0.7, wireLen: 0.28, snap: 0.35, wireTone: 0.4, ring: 1.2 },
      hatC: { decay: 0.035, bright: 0.4 }, crash: { decay: 1.8, bloom: 1.4, wash: 1.3, bright: 0.45 }, ride: { decay: 2, tip: 0.8 } },
    toms(null, [0.45, 0.4, 0.34], { snap: 0.3 })) },
  { name: 'Boom bap', about: 'A short, edgy kick and a snare with long wires. Dark hats.', pieces: kit(
    { kick: { tune: 52, decay: 0.16, punch: 0.7, click: 0.35, beater: 0.45, tone: 0.5, shell: 0.2 },
      snare: { tune: 185, decay: 0.09, wires: 0.75, wireLen: 0.18, snap: 0.6, wireTone: 0.45 },
      hatC: { tune: 0.9, decay: 0.028, bright: 0.3 }, hatO: { tune: 0.9, bright: 0.3 } },
    each(['kick', 'snare', 'hatC', 'hatO'], { vary: 0.6 })) },
  { name: 'Sub', about: 'A long, low kick that booms; everything else short.', pieces: kit(
    { kick: { tune: 38, decay: 0.35, punch: 0.8, dropT: 0.04, click: 0.2, beater: 0.4, tone: 0.1, boom: 0.7, scatter: 0 },
      snare: { tune: 190, decay: 0.05, wires: 0.8, wireLen: 0.16, snap: 0.7, ring: 0.5 },
      hatC: { decay: 0.015, thin: 1.6, bright: 0.7 }, hatO: { decay: 0.25, thin: 1.5 } },
    toms(null, [0.5, 0.45, 0.4], { punch: 1, dropT: 0.12, snap: 0.15, over: 0.4 }), each(DRUMS, { symp: 0 })) },
  { name: 'Marching', about: 'A very tight high snare, a big soft bass drum, tenor toms.', pieces: kit(
    { kick: { tune: 58, decay: 0.4, beater: 0.2, click: 0.2, punch: 0.3, boom: 0.3 },
      snare: { tune: 262, decay: 0.05, wires: 0.9, wireLen: 0.12, wireTone: 0.85, snap: 0.8, rim: 0.2, ring: 0.5 },
      crash: { clang: 1.6, decay: 1.2 } },
    toms([147, 196, 262], [0.16, 0.14, 0.12], { snap: 0.7 })) },

  // ---------- what hits, and what is hit ----------
  { name: 'Felt', about: 'Soft sticks and a felt beater: round, with little click.', pieces: kit(
    { kick: { beater: 0, click: 0.15 }, snare: { snap: 0.2, wires: 0.5, wireTone: 0.3 }, ride: { tip: 0.3 } },
    toms(null, null, { snap: 0.1 }), each(METAL, { bright: 0.2, clang: 0.7 })) },
  { name: 'Plastic', about: 'Hard beater and hard tips: every hit clicks.', pieces: kit(
    { kick: { beater: 1, click: 0.8 }, snare: { snap: 0.85, scatter: 0.2 }, ride: { tip: 2 } },
    toms(null, null, { snap: 0.8 }), each(HATS, { bright: 0.7 })) },
  { name: 'Oak', about: 'The wood of the shells speaks.', pieces: kit(
    { kick: { shell: 0.8 }, snare: { ring: 1.4 }, stick: { knock: 1, body: 0.7 } },
    toms(null, null, { shell: 0.8, over: 1.4 })) },
  { name: 'Rimshot', about: 'The stick catches the hoop on every snare hit.', pieces:
    { snare: { rim: 1, snap: 0.7, ring: 1.5 }, stick: { knock: 0.8 } } },
  { name: 'Whisper', about: 'Mostly wires and wash; hardly any stick.', pieces: kit(
    { kick: { click: 0.1, beater: 0.1, punch: 0.2 }, snare: { wires: 1, snap: 0.15, decay: 0.05, wireLen: 0.22 },
      ride: { tip: 0.4, wash: 1.5 }, crash: { wash: 1.5, bloom: 1.5 } },
    each(HATS, { bright: 0.3 }), toms(null, null, { snap: 0.15 })) },

  // ---------- the snare ----------
  { name: 'Piccolo', about: 'A small, high snare that cracks.', pieces:
    { snare: { tune: 277, decay: 0.06, wireLen: 0.1, wireTone: 0.8, snap: 0.7, ring: 1.3, rim: 0.3 } } },
  { name: 'Fat snare', about: 'A deep snare, tuned low and damped, with long dark wires.', pieces:
    { snare: { tune: 147, decay: 0.14, wires: 0.8, wireLen: 0.3, wireTone: 0.3, ring: 0.6, bend: 0.12 } } },
  { name: 'Snares off', about: 'The wires are lifted: the snare is a small, ringing drum.', pieces:
    { snare: { wires: 0, ring: 2, decay: 0.16 }, stick: { wires: 0 } } },

  // ---------- the toms ----------
  { name: 'Timpani', about: 'Long, pitched drums that sing.', pieces: kit(
    { kick: { decay: 0.35, boom: 0.5, beater: 0.2, click: 0.15 } },
    toms(null, [0.6, 0.55, 0.5], { ring: 2, over: 1.5, punch: 0.2, snap: 0.25, dropT: 0.15 })) },
  { name: 'Swoop', about: 'Every drum falls in pitch as it sounds.', pieces: kit(
    { kick: { punch: 1, dropT: 0.05 }, snare: { bend: 0.25 } },
    toms(null, [0.4, 0.36, 0.32], { punch: 1, dropT: 0.18 })) },
  { name: 'Roto', about: 'High, short toms with a hard stick.', pieces:
    toms([130.8, 196, 293.7], [0.16, 0.14, 0.12], { snap: 0.7, ring: 1.4, over: 1.3, punch: 0.7 }) },

  // ---------- size ----------
  { name: 'Paper', about: 'Thin and light: little low end anywhere.', pieces: kit(
    { kick: { tune: 62, decay: 0.12, punch: 0.25, click: 0.5, tone: 0.1 }, snare: { tune: 240, decay: 0.05, wires: 0.75, wireTone: 0.7 },
      hatC: { thin: 2, decay: 0.02 }, hatO: { thin: 2, decay: 0.2 }, crash: { thin: 2, tune: 1.2, decay: 0.6 }, ride: { thin: 1.8, bell: 0.5 } },
    toms(null, [0.15, 0.14, 0.12], { over: 0.6 })) },
  { name: 'Giant', about: 'The whole kit tuned down and left to ring. Fifths from D.', pieces: kit(
    { kick: { tune: 36.7, decay: 0.35, boom: 0.3 }, snare: { tune: 146.8, decay: 0.13, wireLen: 0.25, wireTone: 0.35 },
      crash: { tune: 0.7, decay: 1.6, thin: 0.7 }, ride: { tune: 0.75, decay: 2 } },
    each(HATS, { tune: 0.75 }), toms([55, 82.4, 123.5], [0.5, 0.45, 0.4])) },
  { name: 'Toy', about: 'The whole kit tuned up and cut short. Fifths from a high D.', pieces: kit(
    { kick: { tune: 73.4, decay: 0.1, click: 0.6 }, snare: { tune: 293.7, decay: 0.05, wireLen: 0.08, wireTone: 0.8 },
      hatC: { tune: 1.4, decay: 0.02 }, hatO: { tune: 1.4, decay: 0.18 }, crash: { tune: 1.5, decay: 0.5 }, ride: { tune: 1.4, decay: 0.8 } },
    toms([110, 164.8, 246.9], [0.14, 0.12, 0.1])) },

  // ---------- the metal ----------
  { name: 'Glass', about: 'Bright, shimmering metal that blooms after the strike.', pieces: kit(
    each(CYMS, { tune: 1.25, bright: 0.9, shimmer: 1, bloom: 1.5, thin: 1.5 }), each(HATS, { bright: 0.85, shimmer: 1 }),
    { ride: { tip: 1.6 } }) },
  { name: 'Dark', about: 'Low, dull metal and dark wires.', pieces: kit(
    each(CYMS, { tune: 0.75, bright: 0.15, shimmer: 0.3 }), each(HATS, { tune: 0.8, bright: 0.2 }),
    { snare: { wireTone: 0.2 }, kick: { click: 0.3, tone: 0.2 } }) },
  { name: 'Bells', about: 'The metal rings in separate tones, like bells.', pieces: kit(
    each(METAL, { clang: 0, shimmer: 0.2 }), { ride: { bell: 5 } }) },
  { name: 'Trash', about: 'The metal is driven hard: dense and dirty.', pieces: kit(
    each(METAL, { clang: 2 }), each(CYMS, { wash: 2, thin: 0.6 })) },
  { name: 'Gong', about: 'The crash is a low, slow gong, and the ride a big bell.', pieces:
    { crash: { tune: 0.5, decay: 1.3, thin: 0.5, wash: 2, bloom: 2, bright: 0.2 }, ride: { tune: 0.6, decay: 2, bell: 4 } } },

  // ---------- tunings: the drums spell a chord ----------
  { name: 'Sharp four', about: 'The drums spell the diminished chord on the sharp fourth of G: C sharp, E, G, B flat.', pieces: kit(
    { kick: { tune: 49 }, snare: { tune: 196 } }, toms([69.3, 82.4, 116.5])) },
  { name: 'Three', about: 'A kick on G, and toms and snare that spell its III chord: B, D sharp, F sharp.', pieces: kit(
    { kick: { tune: 49 }, snare: { tune: 246.9 } }, toms([61.7, 77.8, 92.5])) },
  { name: 'Fourths', about: 'Tuned in fourths from G: G, C, F, B flat, E flat.', pieces: kit(
    { kick: { tune: 49 }, snare: { tune: 155.6 } }, toms([65.4, 87.3, 116.5])) },
];

if (typeof module !== 'undefined' && module.exports) module.exports = PRESETS;
else root.PRESETS = PRESETS;
})(typeof self !== 'undefined' ? self : this);
