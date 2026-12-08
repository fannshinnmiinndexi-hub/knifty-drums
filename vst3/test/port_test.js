// Checks the C++ engine (source/drums.h) against the JS one (../../drums.js): both render every take
// of the kit at several sample rates and settings, and the samples are compared.
// usage: node port_test.js <port_test.exe> [scratch folder]
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const D = require(path.join(__dirname, '..', '..', 'drums.js')), PRESETS = require(path.join(__dirname, '..', '..', 'presets.js'));
const exe = process.argv[2], tmp = process.argv[3] || os.tmpdir(), out = path.join(tmp, 'port_test.bin');

function js(sr, seed, set) {
  const kit = new D.Kit(sr, seed), takes = [];
  for (const s of set) { const m = s.match(/^(\w+)\.(\w+)=(.*)$/); kit.params[m[1]][m[2]] = +m[3]; }
  for (const P of D.PIECES) for (let l = 0; l < kit.layers.length; l++) for (let r = 0; r < kit.rr; r++) takes.push(kit.hit(P.id, l, r).x);
  return takes;
}
function cpp(sr, seed, set) {
  const r = spawnSync(exe, [String(sr), seed, out].concat(set), { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('port_test failed: ' + r.stderr);
  const b = fs.readFileSync(out), takes = [];
  for (let o = 0; o < b.length;) { const n = b.readInt32LE(o); o += 4; takes.push(new Float32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + 4 * n))); o += 4 * n; }
  return { takes, time: (r.stderr.match(/in ([\d.]+) s/) || [])[1] };
}
const presetSet = pr => Object.keys(pr.pieces).flatMap(id => Object.keys(pr.pieces[id]).map(k => id + '.' + k + '=' + pr.pieces[id][k]));
function randomSet() { // every slider somewhere in its range
  const set = [];
  for (const P of D.PIECES) for (const row of P.rows) if (!['level', 'real', 'rec'].includes(row[0])) set.push(P.id + '.' + row[0] + '=' + (row[2] + Math.random() * (row[3] - row[2])));
  return set;
}

const cases = [['built-in, 48000 Hz', 48000, 'Claude', []], ['built-in, 44100 Hz', 44100, 'Claude', []], ['built-in, 176400 Hz', 176400, 'Claude', []],
  ['built-in, 96000 Hz, seed 7', 96000, '7', []]]
  .concat(PRESETS.slice(1).map(pr => ['preset ' + pr.name, 48000, 'Claude', presetSet(pr)]))
  .concat([1, 2, 3, 4].map(i => ['every slider at random ' + i, 48000, 'seed' + i, randomSet()]));

let worstAll = 0, bad = 0;
for (const [name, sr, seed, set] of cases) {
  const t0 = Date.now(), a = js(sr, seed, set), tj = (Date.now() - t0) / 1000, c = cpp(sr, seed, set), b = c.takes;
  let worst = 0, same = 0, total = 0, lenDiff = 0, exact = 0;
  if (a.length !== b.length) { console.log('FAIL ' + name + ': ' + a.length + ' takes in JS, ' + b.length + ' in C++'); bad++; continue; }
  for (let t = 0; t < a.length; t++) {
    if (a[t].length !== b[t].length) lenDiff++;
    const n = Math.min(a[t].length, b[t].length); let w = 0;
    for (let i = 0; i < n; i++) { const d = Math.abs(a[t][i] - b[t][i]); if (d > w) w = d; if (d === 0) same++; }
    total += n; if (w === 0 && a[t].length === b[t].length) exact++; worst = Math.max(worst, w);
  }
  worstAll = Math.max(worstAll, worst);
  const ok = worst < 1e-4 && lenDiff === 0; if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name.padEnd(30) + ' largest difference ' + worst.toExponential(1) + ' | ' + exact + ' of ' + a.length + ' takes identical to the bit | ' +
    (100 * same / total).toFixed(2) + '% of samples identical' + (lenDiff ? ' | ' + lenDiff + ' takes differ in length' : '') + ' | JS ' + tj.toFixed(1) + ' s, C++ ' + c.time + ' s');
}
console.log(bad ? '\n' + bad + ' FAILED' : '\nall ' + cases.length + ' cases agree; largest difference anywhere ' + worstAll.toExponential(1) + ' (full scale is 1)');
process.exit(bad ? 1 : 0);
