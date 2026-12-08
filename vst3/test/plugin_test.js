// Plays notes through the built plugin with offline_host and checks the sound against the JS engine:
// the right take, at the right time, level and place, for each way the plugin can be used.
// usage: node test/plugin_test.js <offline_host.exe> <KniftyDrums.vst3> <scratch folder>
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const D = require(path.join(__dirname, '..', '..', 'drums.js')), PRESETS = require(path.join(__dirname, '..', '..', 'presets.js'));
const [host, plugin, tmp] = process.argv.slice(2);
const outFile = path.join(tmp, 'plugin_test.f32'), presetDir = path.join(tmp, 'presets');
spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'make-presets.js'), presetDir]);

const fails = []; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) fails.push(what); };
const byId = Object.fromEntries(D.PIECES.map(p => [p.id, p]));
const idOf = (piece, key) => D.PIECES.findIndex(p => p.id === piece) * 64 + byId[piece].rows.findIndex(r => r[0] === key);
const normOf = (piece, key, v) => { const r = byId[piece].rows.find(r => r[0] === key); return (v - r[2]) / (r[3] - r[2]); };

function play(sr, mode, seconds, notes, params, changes) {
  const r = spawnSync(host, [plugin, outFile, String(sr), mode, String(seconds), notes, params || '-', changes || '-'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('offline_host failed: ' + r.stderr);
  const b = fs.readFileSync(outFile), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = x.length / 2, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = x[2 * i]; R[i] = x[2 * i + 1]; }
  return { L, R, info: r.stderr.trim().split('\n'), time: +(r.stderr.match(/in ([\d.]+) s/) || [])[1] };
}
// What the plugin should give for one hit: the JS take, at the plugin's gain and place.
function expected(kit, piece, vel, layers, rr, volume) {
  const P = byId[piece], v = Math.max(0.05, Math.min(1, Math.fround(vel)));
  let layer = kit.layers.length - 1;
  if (layers) for (let i = 0, best = Infinity; i < kit.layers.length; i++) { const d = Math.abs(v - kit.layers[i]); if (d < best) { best = d; layer = i; } }
  const g = Math.pow(v / kit.layers[layer], P.dyn) * kit.params[piece].level * (volume === undefined ? 0.8 : volume), x = (P.pan + 1) / 2;
  return { x: kit.hit(piece, layer, rr).x, gl: Math.fround(g * Math.cos(x * Math.PI / 2)), gr: Math.fround(g * Math.sin(x * Math.PI / 2)), layer };
}
// Largest difference between the output from `at` on and the sum of the hits given as [start, expected, choke from sample]
function diff(out, hits, from, to) {
  let w = 0;
  for (let i = from; i < to; i++) { let l = 0, r = 0;
    for (const h of hits) { const k = i - h.at; if (k < 0 || k >= h.e.x.length) continue; const c = h.chokeAt !== undefined && i >= h.chokeAt ? Math.pow(h.chokeMul, i - h.chokeAt) : 1; l += h.e.x[k] * h.e.gl * c; r += h.e.x[k] * h.e.gr * c; }
    w = Math.max(w, Math.abs(out.L[i] - l), Math.abs(out.R[i] - r)); }
  return w;
}
const SR = 48000, RR_OFF = '1002=0', TOL = 2e-6;

{ // 1. hard, soft and panned hits, at times that do not fall on a block edge
  const kit = new D.Kit(SR), o = play(SR, 'offline', 3, '36@0:1,38@0.5123:0.3,51@1.0007:0.75', RR_OFF);
  console.log('     ' + o.info.slice(0, 2).join(' | '));
  const hits = [{ at: 0, e: expected(kit, 'kick', 1, true, 0) }, { at: Math.trunc(0.5123 * SR), e: expected(kit, 'snare', 0.3, true, 0) }, { at: Math.trunc(1.0007 * SR), e: expected(kit, 'ride', 0.75, true, 0) }];
  const d = diff(o, hits, 0, o.L.length);
  ok(d < TOL, 'a hard kick, a soft snare (its soft layer) and a ride on the right: each is the page\'s take, on the sample, at the page\'s level and place (largest difference ' + d.toExponential(1) + ')');
  ok(hits[1].e.layer === 0 && hits[2].e.gr > hits[2].e.gl * 1.5, 'the soft snare used the softest layer and the ride sits right of the middle');
  console.log('     the plugin rendered the kit and played 3 s in ' + o.time + ' s (48,000 Hz)');
}
{ // 2. a hat hit closes the open hat
  const kit = new D.Kit(SR), o = play(SR, 'offline', 2, '46@0:1,42@0.2:1', RR_OFF), at = Math.trunc(0.2 * SR);
  const open = { at: 0, e: expected(kit, 'hatO', 1, true, 0), chokeAt: at, chokeMul: Math.fround(Math.exp(-1 / (0.008 * SR))) };
  const d = diff(o, [open, { at, e: expected(kit, 'hatC', 1, true, 0) }], 0, o.L.length);
  ok(d < 2e-5, 'a closed hat closes the ringing open hat: it fades with a time of 8 ms, as on the page, so after 50 ms it is ' + (20 * Math.log10(Math.pow(open.chokeMul, 0.05 * SR))).toFixed(0) + ' dB down (largest difference from that ' + d.toExponential(1) + ')');
}
{ // 3. round-robin: three hits, never the same take twice running
  const kit = new D.Kit(SR), o = play(SR, 'offline', 12, '38@0:1,38@2:1,38@4:1,38@6:1,38@8:1,38@10:1'), used = [];
  for (let h = 0; h < 6; h++) { let best = -1, bd = 1; for (let r = 0; r < 3; r++) { const d = diff(o, [{ at: 2 * h * SR, e: expected(kit, 'snare', 1, true, r) }], 2 * h * SR, 2 * h * SR + 2 * SR); if (d < bd) { bd = d; best = r; } } used.push(bd < TOL ? best : '?'); }
  ok(!used.includes('?') && used.every((u, i) => !i || u !== used[i - 1]) && new Set(used).size === 3, 'round-robin plays the page\'s takes and never the same one twice running; six hits used all three takes (' + used.join(', ') + ')');
}
{ // 4. velocity layers off: a soft hit is the hard take, turned down
  const kit = new D.Kit(SR), o = play(SR, 'offline', 2, '36@0:0.3', RR_OFF + ',1003=0');
  const d = diff(o, [{ at: 0, e: expected(kit, 'kick', 0.3, false, 0) }], 0, o.L.length);
  ok(d < TOL, 'with Velocity layers off, a soft kick is the hard take played quietly (' + d.toExponential(1) + ')');
}
{ // 5. a slider moved while it plays: the next hit has the new sound
  const kit = new D.Kit(SR), kit2 = new D.Kit(SR); kit2.params.kick.tune = 60;
  const o = play(SR, 'offline', 3, '36@0:1,36@1.5:1', RR_OFF, idOf('kick', 'tune') + '=' + normOf('kick', 'tune', 60) + '@0.5');
  const d1 = diff(o, [{ at: 0, e: expected(kit, 'kick', 1, true, 0) }], 0, SR), d2 = diff(o, [{ at: 0, e: expected(kit, 'kick', 1, true, 0) }, { at: 1.5 * SR, e: expected(kit2, 'kick', 1, true, 0) }], SR * 1.5, o.L.length);
  ok(d1 < TOL && d2 < TOL, 'Kick Tune moved to 60 Hz between two hits: the first is the old kick, the second the new one (' + d1.toExponential(1) + ', ' + d2.toExponential(1) + ')');
}
{ // 6. Level, Volume and Seed
  const kit = new D.Kit(SR, '7'); kit.params.snare.level = 0.45;
  const o = play(SR, 'offline', 2, '38@0:1', [RR_OFF, '1001=' + 7 / 99, '1000=' + 1.2 / 1.5, idOf('snare', 'level') + '=' + normOf('snare', 'level', 0.45)].join(','));
  const d = diff(o, [{ at: 0, e: expected(kit, 'snare', 1, true, 0, 1.2) }], 0, o.L.length);
  ok(d < TOL, 'Seed 7 gives the page\'s kit for the seed "7", and Level and Volume set the gain (' + d.toExponential(1) + ')');
}
{ // 7. every preset file: the kick and snare, crash and low tom are the page's for that preset
  let worst = 0, bad = [];
  for (const pr of PRESETS) {
    const kit = new D.Kit(SR); for (const id in pr.pieces) Object.assign(kit.params[id], pr.pieces[id]);
    const o = play(SR, 'offline', 4, '36@0:1,38@0.5:0.5,41@1:0.75,49@1.5:1', path.join(presetDir, pr.name + '.vstpreset'), RR_OFF + '@0');
    const d = diff(o, [['kick', 0, 1], ['snare', 0.5, 0.5], ['tomL', 1, 0.75], ['crash', 1.5, 1]].map(([p, t, v]) => ({ at: t * SR, e: expected(kit, p, v, true, 0) })), 0, o.L.length);
    worst = Math.max(worst, d); if (!(d < TOL)) bad.push(pr.name + ' ' + d.toExponential(1));
  }
  ok(!bad.length, 'all ' + PRESETS.length + ' preset files load, and each gives the page\'s kick, snare, low tom and crash for that preset (largest difference ' + worst.toExponential(1) + ')' + (bad.length ? ': ' + bad.join(', ') : ''));
}
{ // 8. as a host runs it in real time: the kit gets ready in the background
  const kit = new D.Kit(SR), o = play(SR, 'realtime:6', 2, '36@0:1', RR_OFF);
  const d = diff(o, [{ at: 0, e: expected(kit, 'kick', 1, true, 0) }], 0, o.L.length);
  ok(d < TOL, 'in real time, after the kit has had six seconds to get ready, the kick is the page\'s kick (' + d.toExponential(1) + ')');
}
{ // 9. her sound device's rate
  const sr = 176400, kit = new D.Kit(sr), o = play(sr, 'offline', 2, '36@0:1,42@0.5:1', RR_OFF);
  const d = diff(o, [{ at: 0, e: expected(kit, 'kick', 1, true, 0) }, { at: 0.5 * sr, e: expected(kit, 'hatC', 1, true, 0) }], 0, o.L.length);
  ok(d < TOL, 'at 176,400 Hz the kick and hat are the page\'s at that rate (' + d.toExponential(1) + '); the plugin rendered the kit and played 2 s in ' + o.time + ' s');
}
console.log(fails.length ? '\n' + fails.length + ' FAILED' : '\nall passed');
process.exit(fails.length ? 1 : 0);
