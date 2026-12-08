// Writes source/kit_table.h: the pieces and sliders of ../../drums.js as C++ tables, so the plugin
// and the page always have the same sliders, ranges and built-in values.
// Run after drums.js changes: node tools/make-table.js
const fs = require('fs'), path = require('path');
const D = require(path.join(__dirname, '..', '..', 'drums.js'));
const SKIP = ['real', 'rec']; // the plugin has no recordings yet
const SYNTH = { kick: 'kKick', snare: 'kSnare', stick: 'kStick', hatC: 'kHatC', hatO: 'kHatO', tomL: 'kTom', tomM: 'kTom', tomH: 'kTom', crash: 'kCrash', ride: 'kRide' };
const keys = [];
for (const P of D.PIECES) for (const r of P.rows) if (!SKIP.includes(r[0]) && !keys.includes(r[0])) keys.push(r[0]);
const num = x => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };
const rows = [], pieces = [];
D.PIECES.forEach((P, pi) => {
  const first = rows.length;
  P.rows.forEach((r, ri) => {
    if (SKIP.includes(r[0])) return;
    const m = r[1].match(/^(.*?)\s*\((.*)\)$/), title = m ? m[1] : r[1], units = m ? m[2] : '';
    // the id of a slider never changes: 64 per piece, in the page's own order (so Real and Recording keep their places)
    rows.push(`\t{${pi * 64 + ri}, &Params::${r[0]}, "${r[0]}", "${title}", "${units}", ${num(r[2])}, ${num(r[3])}, ${num(r[4])}},`);
  });
  pieces.push(`\t{"${P.id}", "${P.name}", "${P.group || P.id}", ${SYNTH[P.id]}, {${P.notes[0]}, ${P.notes[1] === undefined ? -1 : P.notes[1]}}, ${num(P.pan)}, ${num(P.dyn)}, ${first}, ${rows.length - first}},`);
});
const out = `// Made by tools/make-table.js from ../../drums.js. Do not edit: change drums.js and run the tool again.
#pragma once
#include <cmath>

namespace knifty {

// Every slider a piece can have. A piece that lacks one leaves it at NaN ("not there").
struct Params {
${keys.map(k => `\tdouble ${k} = NAN;`).join('\n')}
};

enum SynthKind { kKick, kSnare, kStick, kHatC, kHatO, kTom, kCrash, kRide };

struct RowDef { int id; double Params::* field; const char* key; const char* title; const char* units; double lo, hi, def; };
struct PieceDef { const char* id; const char* name; const char* group; SynthKind synth; int notes[2]; double pan, dyn; int firstRow, numRows; };

static const RowDef kRows[] = {
${rows.join('\n')}
};
static const PieceDef kPieces[] = {
${pieces.join('\n')}
};
static constexpr int kNumRows = ${rows.length};
static constexpr int kNumPieces = ${pieces.length};
static const double kLayers[] = {${D.LAYERS.map(num).join(', ')}}; // velocity layers
static constexpr int kNumLayers = ${D.LAYERS.length};
static constexpr int kRR = ${D.RR}; // round-robin takes per layer
static constexpr int kTakes = kNumLayers * kRR;
enum { ${D.PIECES.map((P, i) => 'kP_' + P.id + ' = ' + i).join(', ')} };

} // namespace knifty
`;
fs.writeFileSync(path.join(__dirname, '..', 'source', 'kit_table.h'), out);
console.log('wrote source/kit_table.h:', pieces.length, 'pieces,', rows.length, 'sliders,', keys.length, 'kinds of slider');
