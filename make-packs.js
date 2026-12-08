// Makes the packs for the Real slider: recorded takes from samples/, one small script per piece and
// per recorded kit, in packs/<kit>/<piece>.js.
// A pack is a script, not a sound file, because a page opened from a folder may load scripts but not fetch files.
// Run: node make-packs.js   (needs ffmpeg on the PATH)
//
// Each take is made mono, trimmed so the hit starts at the very beginning, cut to the longest the
// piece itself can ring, brought to the same peak, and stored as 16-bit FLAC in base64.
// The level of a take does not matter: the engine matches it to the kit's own take.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const SAMPLES = path.join(__dirname, 'samples'), OUT = path.join(__dirname, 'packs');

// Longest length of each piece in seconds (the same limits as in drums.js).
const CAP = { kick: 4, snare: 2, stick: 1, hatC: 0.8, hatO: 2.5, tomL: 3, tomM: 3, tomH: 3, crash: 4, ride: 4.5 };

// The recorded kits, in the order of the Recording slider (REC in drums.js).
// A piece: [folder, pattern, pitch]. The pattern's first group is the velocity number, its second
// the take number (may be empty). pitch plays the recording faster, for a kit that lacks a drum.
const KITS = [
  { id: 'rusty', from: 'Big Rusty Drums by Karoryfer Samples (CC0)', root: 'big-rusty-drums/Samples', rate: 44100, map: {
    kick: ['kick_24/kick/kick', /_vl(\d+)_rr(\d+)\.flac$/], snare: ['snare_14/center/top', /_vl(\d+)_rr(\d+)\.flac$/],
    stick: ['snare_14/sidestick/top', /_vl(\d+)_rr(\d+)\.flac$/], hatC: ['hihat_14/cl/cl', /_vl(\d+)_rr(\d+)\.flac$/],
    hatO: ['hihat_14/open/cl', /_vl(\d+)_rr(\d+)\.flac$/], tomL: ['tom_22/center/cl', /_vl(\d+)_rr(\d+)\.flac$/],
    tomM: ['tom_15/center/cl', /_vl(\d+)_rr(\d+)\.flac$/], tomH: ['tom_14/center/cl', /_vl(\d+)_rr(\d+)\.flac$/],
    crash: ['crash_17/cr/cl', /_vl(\d+)_rr(\d+)\.flac$/], ride: ['ride_22/rd/cl', /_vl(\d+)_rr(\d+)\.flac$/] } },
  // The "mid" microphone stood back from the kit, so these takes carry some of the room.
  // The kit has two toms; the high tom is the upper one played a fifth higher.
  { id: 'virt', from: 'Virtuosity Drums by Versilian Studios and Karoryfer Samples (CC0), mid microphone', root: 'virtuosity-drums/Samples/mid', rate: 48000, map: {
    kick: ['kick', /kick_snon_vl(\d+)_rr(\d+)\.flac$/], snare: ['snare', /snare_center_vl(\d+)()\.flac$/],
    stick: ['snare', /snare_crossstick_vl(\d+)()\.flac$/], hatC: ['hh', /hh_closed_vl(\d+)_rr(\d+)\.flac$/],
    hatO: ['hh', /hh_open_vl(\d+)_rr(\d+)\.flac$/], tomL: ['ltom', /ltom_center_vl(\d+)()\.flac$/],
    tomM: ['htom', /htom_center_vl(\d+)()\.flac$/], tomH: ['htom', /htom_center_vl(\d+)()\.flac$/, 1.5],
    crash: ['crash', /crash_crash_vl(\d+)_rr(\d+)\.flac$/], ride: ['ride', /ride_ride_vl(\d+)_rr(\d+)\.flac$/] } },
  // No licence file: its maker declared it public domain in a forum post (see samples/open-source-drumkit/README.md).
  // It has no open hat here; the half-open one stands in.
  { id: 'open', from: 'The Open Source Drum Kit by Real Music Media (public domain by its maker\'s word)', root: 'open-source-drumkit', rate: 48000, map: {
    kick: ['kick', /^kick(\d+)()\.wav$/], snare: ['snare', /^snare-top(\d+)()\.wav$/], stick: ['sidestick', /^sidestick(\d+)()\.wav$/],
    hatC: ['hihat/closed-hihat', /^chh(\d+)()\.wav$/], hatO: ['hihat/half-open-hihat', /^hohh(\d+)()\.wav$/],
    tomL: ['toms', /^large-tom(\d+)()\.wav$/], tomM: ['toms', /^medium-tom(\d+)()\.wav$/], tomH: ['toms', /^small-tom(\d+)()\.wav$/],
    crash: ['crash', /^crash(\d+)()\.wav$/], ride: ['ride', /^ride-mid-in(\d+)()\.wav$/] } },
];

function ff(args, input) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin'].concat(args), { input, maxBuffer: 1 << 28 });
  if (r.status !== 0 || !r.stdout.length) throw new Error('ffmpeg failed: ' + r.stderr);
  return r.stdout;
}
const peakOf = x => { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; };
const onsetOf = (x, pk) => { let i = 0; while (i < x.length && Math.abs(x[i]) < 0.03 * pk) i++; return i; };

let total = 0;
for (const kit of KITS) {
  fs.mkdirSync(path.join(OUT, kit.id), { recursive: true });
  for (const piece in kit.map) {
    const [dir, re, pitch] = kit.map[piece], folder = path.join(SAMPLES, kit.root, dir), found = [];
    for (const f of fs.readdirSync(folder)) {
      const m = f.match(re);
      if (!m) continue;
      const b = ff(['-i', path.join(folder, f), '-f', 'f32le', '-ac', '1', '-ar', String(kit.rate), '-']);
      const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), pk = peakOf(x);
      found.push({ layer: +m[1], take: +(m[2] || 1), x, pk, on: onsetOf(x, pk) });
    }
    // Where the hit starts. A microphone that stands back hears every hit late by the same amount, and in a
    // soft take the room's noise can hide the start. So the hardest takes say where it is, and a take
    // that disagrees by more than 3 ms is given their answer.
    const hardest = Math.max(...found.map(t => t.layer)), ons = found.filter(t => t.layer === hardest).map(t => t.on).sort((a, b) => a - b);
    const ref = ons[ons.length >> 1], tol = Math.round(0.003 * kit.rate), lead = Math.round(0.0003 * kit.rate), n = Math.round(CAP[piece] * kit.rate);
    const layers = {};
    for (const t of found) {
      const start = Math.max(0, (Math.abs(t.on - ref) > tol ? ref : t.on) - lead);
      const y = Float32Array.from(t.x.subarray(start, start + n)), g = 0.9 / (peakOf(y) || 1);
      const fade = t.x.length - start > n ? Math.round(n * 0.15) : 0; // a take cut short at the limit ends in a fade
      for (let i = 0; i < y.length; i++) y[i] *= g * (i >= y.length - fade ? (y.length - i) / fade : 1);
      const flac = ff(['-f', 'f32le', '-ar', String(kit.rate), '-ac', '1', '-i', '-', '-c:a', 'flac', '-sample_fmt', 's16', '-compression_level', '8', '-f', 'flac', '-'],
        Buffer.from(y.buffer, y.byteOffset, y.byteLength));
      (layers[t.layer] = layers[t.layer] || [])[t.take - 1] = flac.toString('base64');
    }
    const takes = Object.keys(layers).map(Number).sort((a, b) => a - b).map(l => layers[l].filter(Boolean)); // soft to hard
    const js = '// Recorded takes for the Real slider. Made by make-packs.js; do not edit.\n(function (root) {\n' +
      'const pack = ' + JSON.stringify({ piece, kit: kit.id, from: kit.from, pitch: pitch || 1, takes }) + ';\n' +
      "if (typeof module !== 'undefined' && module.exports) module.exports = pack;\n" +
      'else { const all = root.DrumPacks = root.DrumPacks || {}; (all[pack.kit] = all[pack.kit] || {})[pack.piece] = pack; }\n' +
      "})(typeof self !== 'undefined' ? self : this);\n";
    fs.writeFileSync(path.join(OUT, kit.id, piece + '.js'), js);
    total += js.length;
    console.log(kit.id.padEnd(6), piece.padEnd(6), (takes.length + ' layers x ' + takes[0].length + ' takes').padEnd(20), (js.length / 1e6).toFixed(1) + ' MB',
      '| hit found at ' + (ref / kit.rate * 1000).toFixed(1) + ' ms, ' + found.filter(t => Math.abs(t.on - ref) > tol).length + ' of ' + found.length + ' takes corrected');
  }
}
console.log('total', (total / 1e6).toFixed(1) + ' MB in', OUT);
