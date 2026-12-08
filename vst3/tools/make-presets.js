// Writes the presets of ../../presets.js as .vstpreset files that Cubase lists for the plugin.
// usage: node tools/make-presets.js OUT_FOLDER
// A preset file holds every parameter, so in the plugin a preset also puts Level, Volume, Seed,
// Round-robin and Velocity layers back to their built-in values (on the page it leaves Level and the seed alone).
const fs = require('fs'), path = require('path');
const D = require(path.join(__dirname, '..', '..', 'drums.js')), PRESETS = require(path.join(__dirname, '..', '..', 'presets.js'));
const CLASS_ID = '6B6E696674794472756D73314B697431'; // kClassId in plugin.cpp
const STATE_VERSION = 1, SKIP = ['real', 'rec'];
const GLOBALS = [[1000, 0.8 / 1.5], [1001, 0], [1002, 1], [1003, 1]]; // Volume, Seed, Round-robin, Velocity layers

function state(pr) { // as Plugin::getState writes it: version, count, then (id, value 0..1) pairs
  const pairs = [];
  D.PIECES.forEach((P, pi) => P.rows.forEach((row, ri) => {
    if (SKIP.includes(row[0])) return;
    const mine = pr.pieces[P.id] || {}, v = row[0] in mine ? mine[row[0]] : row[4];
    pairs.push([pi * 64 + ri, (v - row[2]) / (row[3] - row[2])]);
  }));
  pairs.push(...GLOBALS);
  const b = Buffer.alloc(8 + 12 * pairs.length);
  b.writeInt32LE(STATE_VERSION, 0); b.writeInt32LE(pairs.length, 4);
  pairs.forEach(([id, v], i) => { b.writeInt32LE(id, 8 + 12 * i); b.writeDoubleLE(v, 12 + 12 * i); });
  return b;
}
function vstpreset(comp) {
  const headerSize = 4 + 4 + 32 + 8, header = Buffer.alloc(headerSize), list = Buffer.alloc(4 + 4 + 4 + 8 + 8);
  header.write('VST3', 0, 'ascii'); header.writeInt32LE(1, 4); header.write(CLASS_ID, 8, 'ascii'); header.writeBigInt64LE(BigInt(headerSize + comp.length), 40);
  list.write('List', 0, 'ascii'); list.writeInt32LE(1, 4); list.write('Comp', 8, 'ascii'); list.writeBigInt64LE(BigInt(headerSize), 12); list.writeBigInt64LE(BigInt(comp.length), 20);
  return Buffer.concat([header, comp, list]);
}
const folder = process.argv[2];
if (!folder) { console.error('usage: node tools/make-presets.js OUT_FOLDER'); process.exit(1); }
fs.mkdirSync(folder, { recursive: true });
for (const pr of PRESETS) fs.writeFileSync(path.join(folder, pr.name + '.vstpreset'), vstpreset(state(pr)));
console.log('wrote ' + PRESETS.length + ' presets to ' + folder);
