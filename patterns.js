// Patterns for the 16-step grid. One character per step: . = rest, 1 = soft, 2 = medium, 3 = hard.
// To add one, copy a block and change the rows. Rows you leave out stay empty.
(function (root) {
const PATTERNS = [
  { name: 'Pocket', bpm: 96, rows: {
    kick:  '3......1..3.....',
    snare: '....3....1..3..1',
    hatC:  '2.1.2.1.2.1.2...',
    hatO:  '..............2.' } },
  { name: 'Four on the floor', bpm: 122, rows: {
    kick:  '3...3...3...3...',
    snare: '....3.......3...',
    hatC:  '2..12..12..12..1',
    hatO:  '..2...2...2...2.' } },
  { name: 'Ballad', bpm: 72, rows: {
    kick:  '3.....1...3.....',
    stick: '....3.......3...',
    ride:  '2.1.2.1.2.1.2.11' } },
  { name: 'Half-time shuffle', bpm: 88, swing: 0.33, rows: {
    kick:  '3......1..3.....',
    snare: '...1..1.3..1..1.',
    hatC:  '2121212121212121' } },
  { name: 'Break', bpm: 92, rows: {
    kick:  '3.3.......32....',
    snare: '....3..1.1..3..1',
    hatC:  '2.2.2.2.2.2.2.2.' } },
  { name: 'Bossa', bpm: 126, rows: {
    kick:  '3..13..13..13..1',
    stick: '3..3..3...3..3..',
    hatC:  '1.1.1.1.1.1.1.1.' } },
  { name: 'Half-time', bpm: 140, rows: {
    kick:  '3.....3...2.....',
    snare: '........3.......',
    hatC:  '2.2.2.2.2.2.1123',
    hatO:  '......2.........' } },
  { name: 'Toms', bpm: 104, rows: {
    kick:  '3...3...3...3...',
    tomL:  '3..2..2...2.....',
    tomM:  '..1..2..2...2...',
    tomH:  '.......1.....23.',
    stick: '....2.......2...' } },
  { name: 'Ride and bell', bpm: 110, swing: 0.2, rows: {
    kick:  '3.....2.3.......',
    snare: '....3..1....3.1.',
    ride:  '3.123.123.123.12',
    hatC:  '....1.......1...' } },
  { name: 'Fill', bpm: 100, rows: {
    crash: '3...............',
    kick:  '3.....3.........',
    hatC:  '2.2.2.2.........',
    snare: '....3...23......',
    tomH:  '..........23....',
    tomM:  '............23..',
    tomL:  '..............23' } },
  { name: 'Snare roll (round-robin test)', bpm: 100, rows: {
    kick:  '3.......3.......',
    snare: '1112122212223333' } },
  { name: 'Hat dynamics (layer test)', bpm: 100, rows: {
    hatC:  '1231123112311231',
    kick:  '3.......3.......',
    snare: '....3.......3...' } },
];
if (typeof module !== 'undefined' && module.exports) module.exports = PATTERNS;
else root.PATTERNS = PATTERNS;
})(typeof self !== 'undefined' ? self : this);
