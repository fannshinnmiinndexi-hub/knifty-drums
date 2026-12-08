// The kit's engine: ../../drums.js ported line by line. The kit's own sound only; the recordings
// behind the page's Real slider are not here yet.
//
// The rule of this kit: there is no noise anywhere. Every click, wire and cymbal is a crowd of
// pure tones, and each tone has a fixed pitch that belongs to this kit. No reverb, no effects.
//
// To give the same samples as the JS, three things are kept exactly as they are there:
// - the order in which the random sources are asked (JS evaluates arguments left to right, C++ in
//   no fixed order, so every random number is taken into a local first);
// - the sums: all math is in double, and only the stores into a buffer are float, as with a Float32Array;
// - the order of the operations inside each line.
// test/port_test.* checks it. When drums.js changes, port the change here and run that test.
#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

#include "kit_table.h"

namespace knifty {

typedef std::vector<float> Buf;
static const double PI = 3.141592653589793, TAU = PI * 2;

// ---------- small tools ----------

static inline double jsRound (double x) { return std::floor (x + 0.5); } // Math.round: halves go up

struct Rng { // mulberry32: a seeded random source, so every take is repeatable
	uint32_t a;
	explicit Rng (uint32_t seed) : a (seed) {}
	double operator() ()
	{
		a += 0x6D2B79F5u;
		uint32_t t = a;
		t = (t ^ (t >> 15)) * (t | 1u);
		t ^= t + (t ^ (t >> 7)) * (t | 61u);
		return (double)(t ^ (t >> 14)) / 4294967296.0;
	}
};

static inline uint32_t hashStr (const std::string& s)
{
	uint32_t h = 2166136261u;
	for (unsigned char c : s) { h ^= c; h *= 16777619u; }
	return h;
}

static inline double jit (Rng& r, double amt) { return 1 + (r () - 0.5) * 2 * amt; }

// Vary: how far a take may stray. u is a random level around 1; vary 1 leaves it as it is.
static inline double loose (double u, double vary) { return vary == 1 ? u : std::max (0.0, 1 + (u - 1) * vary); }

static inline double peak (const Buf& x)
{
	double p = 0;
	for (float s : x) { const double a = std::fabs ((double)s); if (a > p) p = a; }
	return p;
}

// Loudness of a hit: the level of its first 80 ms.
static inline double loud (const Buf& x, double sr)
{
	const long n = (long)jsRound (sr * 0.08);
	double s = 0;
	for (long i = 0; i < std::min (n, (long)x.size ()); i++) s += (double)x[i] * x[i];
	return std::sqrt (s / n);
}

// Level of a wire rattle that lasts about wt seconds. Steadier than its peak, which jumps from take to take.
static inline double wireLevel (const Buf& w, double wt, double sr)
{
	double s = 0;
	for (float y : w) s += (double)y * y;
	const double l = std::sqrt (s / (wt * sr));
	return l != 0 && l == l ? l : 1;
}

// Biquad, in place. A linear filter only changes how loud each tone is, so the rule still holds.
static inline void filt (Buf& x, bool lowpass, double f, double q, double sr)
{
	const double w = TAU * std::min (f, sr * 0.45) / sr, c = std::cos (w), al = std::sin (w) / (2 * q);
	const double a0 = 1 + al, a1 = -2 * c / a0, a2 = (1 - al) / a0;
	double b0, b1;
	if (lowpass) { b1 = (1 - c) / a0; b0 = b1 / 2; }
	else { b1 = -(1 + c) / a0; b0 = -b1 / 2; }
	double z1 = 0, z2 = 0;
	for (float& xi : x) {
		const double s = xi, y = b0 * s + z1;
		z1 = b1 * s - a1 * y + z2;
		z2 = b0 * s - a2 * y;
		xi = (float)y;
	}
}

// One decaying pure tone, added into out from sample `start`. Two multiplies per sample.
static inline void ring (Buf& out, double sr, double f, double tau, double amp, double ph, long start = 0)
{
	if (f >= sr * 0.47 || amp <= 1e-5) return;
	const double w = TAU * f / sr, d = std::exp (-1 / (tau * sr)), k = 2 * d * std::cos (w), d2 = d * d;
	double y1 = amp * std::sin (ph - w) / d, y2 = amp * std::sin (ph - 2 * w) / d2;
	const long end = (long)std::min ((double)out.size (), start + std::ceil (tau * sr * std::log (amp / 1e-5)));
	for (long i = start; i < end; i++) {
		const double y = k * y1 - d2 * y2;
		out[i] = (float)(out[i] + y); y2 = y1; y1 = y;
	}
}

// A decaying tone whose pitch bends at the start (a drum skin under tension).
static inline void sweep (Buf& out, double sr, double f0, double bend, double bendTau, double tau, double amp, double ph)
{
	const long n = (long)std::min ((double)out.size (), std::ceil (tau * sr * 12));
	const double dE = std::exp (-1 / (tau * sr)), dB = std::exp (-1 / (bendTau * sr));
	double e = amp, b = bend;
	for (long i = 0; i < n; i++) {
		out[i] = (float)(out[i] + e * std::sin (ph));
		ph += TAU * f0 * (1 + b) / sr;
		e *= dE; b *= dB;
	}
}

// A click without noise: a cluster of very short tones.
// Their pitches belong to the kit (kr), their levels and phases to the take (r).
static inline void splash (Buf& out, double sr, Rng& r, Rng& kr, int count, double fLo, double fHi, double tau, double amp,
                           double spread, double vary)
{
	for (int i = 0; i < count; i++) {
		const double u = (i + kr ()) / count, f = fLo * std::pow (fHi / fLo, u);
		// Scatter: the high tones land first and the low ones a few milliseconds later, like a crack in ice.
		const double t = tau * (0.6 + 0.8 * kr ());
		const double a = amp * loose (0.4 + 1.2 * r (), vary) / std::sqrt ((double)count);
		const double ph = r () * TAU;
		ring (out, sr, f, t, a, ph, (long)jsRound (spread * (1 - u) * sr));
	}
}

// What a drum needs to know about the rest of the kit, and the extras' own random sources:
// xr for the take, kx for the kit, one per extra, so turning one on never moves anything else.
struct Ctx {
	const Params* all = nullptr; // every piece's slider values
	std::string seed, take, inst;
	Rng xr (const char* name) const { return Rng (hashStr (take + "|" + name)); }
	Rng kx (const char* name) const { return Rng (hashStr (inst + "|" + name)); }
};

// The shell: a few tones of the wood itself, between the body and the click. A harder hit wakes them more.
static inline void shell (Buf& out, double sr, double f0, double amt, double v, const Ctx& K)
{
	if (!(amt > 0)) return;
	Rng kx = K.kx ("shell"), xr = K.xr ("shell");
	for (int k = 0; k < 5; k++) {
		const double f = f0 * (3.1 + 1.8 * k + kx ()), tau = 0.018 + 0.03 * kx ();
		const double a = amt * 0.4 * std::pow (v, 1.2) * (0.6 + 0.8 * xr ()) / (1 + 0.4 * k);
		const double ph = xr () * 0.5;
		ring (out, sr, f, tau, a, ph);
	}
}

// Rimshot: the stick catches the metal hoop as it lands on the head.
static inline void rim (Buf& out, double sr, double f0, double amt, double v, const Ctx& K)
{
	if (!(amt > 0)) return;
	Rng kx = K.kx ("rim"), xr = K.xr ("rim");
	for (int k = 0; k < 7; k++) {
		const double f = f0 * (2.4 + 1.45 * k + kx ()), tau = 0.02 + 0.06 * kx ();
		const double a = amt * 0.45 * std::pow (v, 1.5) * (0.6 + 0.8 * xr ()) / std::sqrt (1.0 + k);
		const double ph = xr () * 0.5;
		ring (out, sr, f, tau, a, ph);
	}
}

// Sets a take's level, cuts the silence off its end and fades both ends.
// The last quarter fades out (half a second at most); the first fifth of a millisecond fades in.
static inline void finish (Buf& x, double lvl, double sr)
{
	long end = (long)x.size () - 1;
	while (end > 0 && std::fabs ((double)x[end]) * lvl < 3e-5) end--;
	end = std::min ((long)x.size (), end + (long)jsRound (sr * 0.01));
	x.resize (end);
	const long fade = std::min ((long)jsRound (sr * 0.5), end >> 2), fin = (long)jsRound (sr * 0.0002);
	for (long i = 0; i < end; i++) {
		double g = lvl;
		if (i >= end - fade) g *= (double)(end - i) / fade;
		if (i < fin) g *= 0.5 - 0.5 * std::cos (PI * (i + 1) / (fin + 1));
		x[i] = (float)(x[i] * g);
	}
}

// Wire tone: one slider on the snare moves every strand's pitch, dark to bright. 1 in the middle.
static inline double wireTone (const Params& sn) { return std::pow (3.0, sn.wireTone - 0.5); }

// Membrane mode ratios of an ideal drum head.
static const double HEAD[] = {1, 1.593, 2.136, 2.296, 2.653, 2.918};
// No real head is ideal: the seed bends each overtone a little, so every seed has its own drums.
static inline double skew (Rng& kr, int k) { return HEAD[k] * (k ? 1 + (kr () - 0.5) * 0.06 : 1); }
static const int DRUMS[] = {kP_kick, kP_snare, kP_tomL, kP_tomM, kP_tomH};

// Snare wires: 36 strands, each with its own pitch. A strand bounces about once per cycle of the
// snare head and rings for a few milliseconds each time it lands. It lands harder while the drum
// that was hit (head) is pushing toward it, so the rattle follows that drum.
static inline void wires (Buf& w, const Buf& head, double hp, double period, double wt, Rng& r, double sr,
                          const std::string& seed, double tone)
{
	Rng wr (hashStr (seed + "|wires"));
	const long delay = (long)jsRound (0.0012 * sr);
	const double tEnd = std::min (wt * 6, w.size () / sr - 0.005);
	for (int s = 0; s < 36; s++) {
		const double fs = 1800 * tone * std::pow (5.5, wr ()), gt = 0.0012 + 0.003 * wr ();
		double t = 0.0012 + r () * period;
		while (t < tEnd) {
			const long i = (long)std::floor (t * sr);
			const double a = std::exp (-t / wt) * std::max (0.0, 0.45 + 1.1 * head[std::max (0L, i - delay)] / hp);
			if (a > 1e-3) {
				const double f = fs * jit (r, 0.03);
				const double amp = a * (0.5 + r ());
				const double ph = r () * TAU;
				ring (w, sr, f, gt, amp, ph, i);
			}
			t += period * (0.5 + r ());
		}
	}
}

// Sympathy: the kit is one object. Hit one drum and the others hum at their own pitches,
// and the snare wires buzz along.
static inline void sympathy (Buf& out, int me, double amt, double v, Rng& r, double sr, const Ctx& K)
{
	if (!(amt > 0)) return;
	const long start = (long)jsRound (0.004 * sr);
	for (int id : DRUMS) if (id != me) {
		const double f = K.all[id].tune * jit (r, 0.003);
		ring (out, sr, f, 0.25, amt * 0.12 * v, 0, start);
	}
	if (me == kP_snare) return;
	const Params& sn = K.all[kP_snare];
	Buf w (out.size ());
	const double wt = sn.wireLen * 0.8, tone = wireTone (sn);
	const double pk = peak (out);
	wires (w, out, pk != 0 ? pk : 1, 1 / sn.tune, wt, r, sr, K.seed, tone);
	filt (w, true, (7000 + 7000 * v) * std::max (1.0, tone), 0.7, sr);
	const double g = amt * 0.047 * v * sn.wires / wireLevel (w, wt, sr);
	for (size_t i = 0; i < out.size (); i++) out[i] = (float)(out[i] + w[i] * g);
}

// ---------- the drums ----------
// p = slider values, v = velocity 0..1, r = random source for this take,
// kr = random source fixed by the seed (the instrument itself).

static inline Buf kick (const Params& p, double v, Rng& r, Rng& kr, double sr, const Ctx& K)
{
	const double vy = p.vary;
	const double tau = p.decay * (0.7 + 0.3 * v) * jit (r, 0.05 * vy);
	// Boom: part of the body keeps ringing after the rest has gone. It is the same tone, so the two never fight.
	const double boom = 0.5 * p.boom * (0.5 + 0.5 * v), tauB = tau * 2.5;
	const long n = (long)std::ceil (sr * (boom > 0 ? std::min (4.0, tauB * 8 + 0.1) : std::min (2.5, tau * 8 + 0.1)));
	Buf out (n);
	const double f0 = p.tune * jit (r, 0.006 * vy);
	// A harder hit stretches the head more, so the pitch starts higher and falls further.
	double b1 = p.punch * (1.2 + 3.3 * v), b2 = 0.12 * v;
	const double d1 = std::exp (-1 / (p.dropT * sr)), d2 = std::exp (-1 / (0.11 * sr)), dE = std::exp (-1 / (tau * sr));
	const double dB = std::exp (-1 / (tauB * sr));
	const double h3 = 0.25 * p.tone * v, h5 = 0.12 * p.tone * v; // odd harmonics: the edge of a hard hit
	double ph = r () * 0.4, e = 1, eb = boom;
	for (long i = 0; i < n; i++) {
		const double e2 = e * e; // the harmonics die sooner than the body, so the tail is clean
		double s = e * (std::sin (ph) + h3 * e2 * std::sin (3 * ph) + h5 * e2 * e2 * std::sin (5 * ph));
		if (eb != 0) s += eb * std::sin (ph);
		out[i] = (float)s;
		ph += TAU * f0 * (1 + b1 + b2) / sr; e *= dE; b1 *= d1; b2 *= d2; eb *= dB;
	}
	const double sk = skew (kr, 1);
	sweep (out, sr, f0 * sk, 0.3 * v, 0.02, 0.05, 0.18 * v, 0); // skin overtone
	const double ph1 = r () * TAU;
	ring (out, sr, f0 * 2.3, 0.012, 0.3 * v, ph1); // felt thud
	const double ph2 = r () * TAU;
	ring (out, sr, f0 * 3.6, 0.009, 0.2 * v, ph2);
	const double bf = std::pow (4.0, p.beater - 0.5); // the beater: soft felt at one end, hard plastic at the other
	const double amp = p.click * (0.15 + 0.85 * v * v) * 0.6 * jit (r, 0.2 * vy);
	splash (out, sr, r, kr, 20, 1800 * bf, 6500 * bf, 0.0025 / std::sqrt (bf), amp, p.scatter * 0.012, vy);
	shell (out, sr, f0, p.shell, v, K);
	filt (out, true, 900 + 12000 * std::pow (v, 1.5), 0.7, sr);
	sympathy (out, kP_kick, p.symp, v, r, sr, K);
	return out;
}

static inline Buf snare (const Params& p, double v, Rng& r, Rng& kr, double sr, const Ctx& K)
{
	const double vy = p.vary, tone = wireTone (p);
	const double wt = p.wireLen * (0.55 + 0.45 * v) * jit (r, 0.06 * vy);
	const long n = (long)std::ceil (sr * std::min (2.0, std::max (p.decay * std::max (1.0, 0.65 * p.ring), wt) * 8 + 0.05));
	Buf head (n);
	const double f0 = p.tune * jit (r, 0.005 * vy);
	static const double A[] = {1, 0.6, 0.32, 0.28, 0.18, 0.14}, T[] = {1, 0.65, 0.5, 0.45, 0.35, 0.3};
	for (int k = 0; k < 6; k++) { // harder hits wake the upper modes; Ring lets them last
		const double f = f0 * skew (kr, k);
		const double tau = p.decay * T[k] * (k ? p.ring : 1) * jit (r, 0.1 * vy);
		const double amp = A[k] * std::pow (v, k * 0.35) * jit (r, 0.3 * vy);
		const double ph = r () * 0.5;
		sweep (head, sr, f, p.bend * v, 0.025, tau, amp, ph);
	}
	const double hp0 = peak (head), hp = hp0 != 0 ? hp0 : 1;
	Buf w (n);
	wires (w, head, hp, 1 / f0, wt, r, sr, K.seed, tone);
	filt (w, true, (7000 + 7000 * v) * std::max (1.0, tone), 0.7, sr);
	const double wa = p.wires * (1 - 0.35 * v) * 0.172 / wireLevel (w, wt, sr); // soft hits are mostly wire, hard hits mostly crack
	Buf out (n);
	for (long i = 0; i < n; i++) out[i] = (float)(head[i] / hp * 0.9 + w[i] * wa);
	splash (out, sr, r, kr, 24, 2500, 12000, 0.0015, p.snap * (0.2 + 0.8 * v * v) * 0.8 * (1 + 0.6 * p.rim),
	        p.scatter * 0.008, vy); // stick; a rimshot cracks harder
	rim (out, sr, f0, p.rim, v, K);
	filt (out, true, 3000 + 15000 * std::pow (v, 1.3), 0.7, sr);
	sympathy (out, kP_snare, p.symp, v, r, sr, K);
	return out;
}

// Side stick: the same snare, played thin. The stick lies on the head and its shaft hits the rim.
// The damped head keeps only its upper tones, and briefly. The rest is the snare's own stick click,
// a short knock from the wood, and a little wire. It follows the snare's tuning, wires and seed.
static inline Buf stick (const Params& p, double v, Rng& r, Rng& kr, double sr, const Ctx& K)
{
	const Params& sn = K.all[kP_snare];
	const double vy = p.vary, tone = wireTone (sn), f0 = sn.tune * jit (r, 0.005 * vy);
	const double wt = sn.wireLen * 0.4 * (0.55 + 0.45 * v) * jit (r, 0.06 * vy);
	const long n = (long)std::ceil (sr * std::min (1.0, std::max (p.decay, wt) * 8 + 0.05));
	Buf head (n);
	static const double A[] = {0.2, 0.7, 1, 0.9, 0.7, 0.6}, T[] = {0.5, 1, 0.9, 0.85, 0.75, 0.7}; // the lowest tone is nearly gone
	for (int k = 0; k < 6; k++) {
		const double f = f0 * skew (kr, k);
		const double tau = p.decay * T[k] * jit (r, 0.1 * vy);
		const double amp = A[k] * std::pow (v, k * 0.2) * jit (r, 0.25 * vy);
		const double ph = r () * 0.5;
		sweep (head, sr, f, 0.03 * v, 0.02, tau, amp, ph);
	}
	const double hp0 = peak (head), hp = hp0 != 0 ? hp0 : 1;
	Buf w (n);
	wires (w, head, hp, 1 / f0, wt, r, sr, K.seed, tone);
	filt (w, true, (7000 + 7000 * v) * std::max (1.0, tone), 0.7, sr);
	const double wa = p.wires * (1 - 0.35 * v) * 0.172 / wireLevel (w, wt, sr);
	Buf out (n);
	for (long i = 0; i < n; i++) out[i] = (float)(head[i] / hp * 0.9 * p.body + w[i] * wa);
	// Same call as the snare's stick click, so it lands on the same pitches.
	splash (out, sr, r, kr, 24, 2500, 12000, 0.0015, p.click * (0.2 + 0.8 * v * v) * 0.8, sn.scatter * 0.008, vy);
	splash (out, sr, r, kr, 8, 900, 2600, 0.005, p.knock * (0.3 + 0.7 * v) * 0.7, 0, vy); // the wood
	filt (out, false, 250, 0.7, sr); // thin: nothing below the head's upper tones
	filt (out, true, 3000 + 15000 * std::pow (v, 1.3), 0.7, sr);
	return out;
}

static inline Buf tom (const Params& p, double v, Rng& r, Rng& kr, double sr, const Ctx& K, int id)
{
	const double vy = p.vary;
	const double tau = p.decay * (0.75 + 0.25 * v);
	const long n = (long)std::ceil (sr * std::min (3.0, tau * 8 + 0.05));
	Buf out (n);
	const double f0 = p.tune * jit (r, 0.005 * vy);
	static const double A[] = {1, 0.4, 0.2, 0.15}, T[] = {1, 0.5, 0.35, 0.3};
	for (int k = 0; k < 4; k++) { // Ring and Overtones act on the tones above the lowest
		const double f = f0 * skew (kr, k);
		const double t = tau * T[k] * (k ? p.ring : 1) * jit (r, 0.08 * vy);
		const double amp = A[k] * (k ? p.over : 1) * std::pow (v, k * 0.4) * jit (r, 0.25 * vy);
		const double ph = r () * 0.4;
		sweep (out, sr, f, p.punch * 0.35 * v, p.dropT, t, amp, ph);
	}
	splash (out, sr, r, kr, 16, 800, 5000, 0.004, p.snap * (0.15 + 0.85 * v * v) * 0.7, p.scatter * 0.012, vy);
	shell (out, sr, f0, p.shell, v, K);
	filt (out, true, 1200 + 13000 * std::pow (v, 1.4), 0.7, sr);
	sympathy (out, id, p.symp, v, r, sr, K);
	return out;
}

// Cymbals and hats: a crowd of inharmonic tones.
// Shimmer comes from pairs of tones a few Hz apart, which beat against each other.
// The strike squares the sum, which fills the gaps between tones the way a real cymbal's metal does.
// Wash (crash, ride): the tones are split into groups and each group's level wobbles on its own,
// fast and deep right after the strike, slow later. That smears each tone into a narrow band,
// so the crowd reads as a wash and not as a chord. The wobble is itself made of sines.
struct Metal { int n; double fLo, fHi, pow, peak, rise, tilt, damp, split, bloom, bloomT, im, wash, tick, hp, bell, bellAmp, maxLen; };
//                          n    fLo   fHi    pow  peak  rise tilt damp  split bloom bloomT im    wash tick  hp    bell bellAmp maxLen
static const Metal HATC  = {110, 1800, 15500, 1,   0,    0,   0.3, 0.4,  6000, 0,    0.01,  0.5,  0,   0.3,  3500, 0,   0,      0.8};
static const Metal HATO  = {110, 1800, 15500, 1,   0,    0,   0.3, 0.4,  6000, 0,    0.01,  0.5,  0,   0.3,  3000, 0,   0,      2.5};
// Crash and ride are loudest in the upper middle and thin below it; too much low end makes a gong.
static const Metal CRASH = {260, 300,  15000, 1,   5000, 0.7, 0.9, 0.35, 3000, 0.65, 0.045, 0.6,  0.8, 0.15, 350,  0,   0,      4};
static const Metal RIDE  = {180, 350,  13000, 1.1, 3500, 0.5, 1.0, 0.3,  3500, 0.2,  0.03,  0.25, 0.3, 0.5,  300,  392, 0.5,    4.5};

static inline Buf metal (const Metal& S, const Params& p, double v, Rng& r, Rng& kr, double sr)
{
	const int G = S.wash != 0 ? 8 : 1;
	// Extras. Wash, Bloom, Bell and Stick tip exist only on the cymbals that have them.
	auto opt = [] (double x) { return x != x ? 1.0 : x; };
	const double vy = p.vary, wash = opt (p.wash), bell = opt (p.bell), tip = opt (p.tip), bl = opt (p.bloom);
	// Bloom slider: 0 = the highs are there at once, 1 = this cymbal's own bloom, 2 = they start from nothing.
	const double bloom = bl <= 1 ? S.bloom * bl : S.bloom + (1 - S.bloom) * (bl - 1);
	const double dec = p.decay * (0.6 + 0.4 * v) * jit (r, 0.05 * vy);
	const long n = (long)std::ceil (sr * std::min (S.maxLen, dec * 7 + 0.05));
	std::vector<Buf> bufs (2 * G, Buf (n)); // G low groups, then G high groups
	const double tilt = S.tilt - 0.5 * p.bright - 0.45 * v; // harder and brighter = flatter spectrum
	const double pk = S.peak != 0 ? S.peak * p.tune * (0.6 + 0.4 * v) : 0; // where the cymbal is loudest
	for (int i = 0; i < S.n; i++) {
		// Pitches belong to the instrument (kr); levels and phases to the take (r),
		// like hitting the same cymbal in a slightly different spot.
		const double f = (S.fLo + (S.fHi - S.fLo) * std::pow ((i + kr ()) / S.n, S.pow)) * p.tune;
		const double twinD = 0.0015 + kr () * 0.005;
		const bool twin = kr () < 0.5;
		const double tau = dec * std::pow (f / (S.fLo * p.tune), -S.damp) * (0.75 + 0.5 * kr ());
		const double shape = pk != 0 ? (f < pk ? std::pow (f / pk, S.rise) : std::pow (f / pk, -tilt)) : std::pow (f / 1000, -tilt);
		const double a = shape * loose (0.5 + r (), vy);
		Buf& buf = bufs[(f > S.split * p.tune ? G : 0) + i % G];
		const double ph = r () * TAU;
		ring (buf, sr, f, tau, a, ph);
		if (twin) { const double ph2 = r () * TAU; ring (buf, sr, f * (1 + twinD), tau, a * p.shimmer, ph2); }
	}
	if (S.bell != 0) {
		static const double B[] = {1, 1.48, 2.02, 2.71, 3.43};
		for (int k = 0; k < 5; k++) {
			const double a = S.bellAmp * bell * jit (r, 0.2 * vy) / (k + 1);
			const double ph = r () * TAU;
			ring (bufs[0], sr, S.bell * p.tune * B[k], dec * 0.9, a, ph);
		}
	}
	// Mix the groups. Bloom: the highs arrive a moment after the strike, as energy climbs up the metal.
	Buf s (n);
	const double bt = S.bloomT * (0.5 + v), depth = S.wash * wash * (0.3 + 0.7 * v), dt = dec * 0.5;
	for (int g = 0; g < 2 * G; g++) {
		const Buf& b = bufs[g];
		const bool high = g >= G;
		const double slow = TAU * (0.7 + 5 * kr ()), f1 = TAU * (20 + 60 * kr ()), f2 = TAU * (20 + 60 * kr ());
		const double p0 = r () * TAU, p1 = r () * TAU, p2 = r () * TAU;
		auto mod = [&] (double t) {
			return (1 + depth * (0.5 * std::sin (slow * t + p0) +
				0.55 * std::exp (-t / dt) * (std::sin (f1 * t + p1) + std::sin (f2 * t + p2)))) *
				(high ? 1 - bloom * std::exp (-t / bt) : 1);
		};
		double m0 = mod (0);
		for (long i0 = 0; i0 < n; i0 += 64) {
			const double m1 = mod ((i0 + 64) / sr), dm = (m1 - m0) / 64;
			const long end = std::min (n, i0 + 64);
			double m = m0;
			for (long i = i0; i < end; i++) { s[i] = (float)(s[i] + b[i] * m); m += dm; }
			m0 = m1;
		}
	}
	const double pk00 = peak (s), pk0 = pk00 != 0 ? pk00 : 1;
	Buf& q = bufs[0]; // reuse
	for (long i = 0; i < n; i++) { s[i] = (float)(s[i] / pk0); q[i] = (float)((double)s[i] * s[i]); }
	filt (q, false, 2500, 0.7, sr);
	const double pq = peak (q);
	const double im = S.im * p.clang * (0.25 + 0.75 * v) / (pq != 0 ? pq : 1);
	for (long i = 0; i < n; i++) s[i] = (float)(s[i] + q[i] * im);
	splash (s, sr, r, kr, 16, 6000, 16000, 0.0008, S.tick * tip * v, 0, vy); // stick tip
	filt (s, false, S.hp * p.tune * p.thin, 0.7, sr);
	filt (s, true, std::min (20000.0, 6000 + 14000 * v), 0.7, sr);
	return s;
}

// ---------- the kit ----------

struct Take { Buf x; double lvl = 0; };

class Kit {
public:
	double sr;
	std::string seed; // the seed decides every fixed pitch in the kit
	Params params[kNumPieces];

	explicit Kit (double sampleRate, const std::string& seed_ = "Claude") : sr (sampleRate), seed (seed_)
	{
		for (int p = 0; p < kNumPieces; p++)
			for (int i = 0; i < kPieces[p].numRows; i++) { const RowDef& row = kRows[kPieces[p].firstRow + i]; params[p].*row.field = row.def; }
	}

	// The piece's own sound for one take, before its level is set.
	Buf synth (int piece, int layer, int rr) const
	{
		const PieceDef& P = kPieces[piece];
		Ctx K;
		K.all = params; K.seed = seed;
		K.take = std::string (P.id) + "|" + std::to_string (layer) + "|" + std::to_string (rr);
		K.inst = seed + "|" + P.group;
		Rng r (hashStr (K.take)), kr (hashStr (K.inst));
		const Params& p = params[piece];
		const double v = kLayers[layer];
		switch (P.synth) {
			case kKick: return kick (p, v, r, kr, sr, K);
			case kSnare: return snare (p, v, r, kr, sr, K);
			case kStick: return stick (p, v, r, kr, sr, K);
			case kHatC: return metal (HATC, p, v, r, kr, sr);
			case kHatO: return metal (HATO, p, v, r, kr, sr);
			case kTom: return tom (p, v, r, kr, sr, K, piece);
			case kCrash: return metal (CRASH, p, v, r, kr, sr);
			default: return metal (RIDE, p, v, r, kr, sr);
		}
	}

	// Every take of one piece, at index layer * kRR + rr. If `stop` turns true, it returns early with nothing.
	// Every layer sits on one loudness curve, so crossing from one layer to the next is smooth: the
	// loudest take sets the piece's level, and take 0 of a layer sets that layer's level. Takes within
	// a layer keep a third of their natural difference in level (more or less with Vary).
	std::vector<Take> renderPiece (int piece, const std::atomic<bool>* stop = nullptr) const
	{
		const PieceDef& P = kPieces[piece];
		std::vector<Take> out (kTakes);
		double e[kTakes], pk[kTakes];
		for (int l = 0; l < kNumLayers; l++) for (int rr = 0; rr < kRR; rr++) {
			if (stop && stop->load ()) return {};
			const int i = l * kRR + rr;
			out[i].x = synth (piece, l, rr);
			const double e0 = loud (out[i].x, sr), p0 = peak (out[i].x);
			e[i] = e0 != 0 && e0 == e0 ? e0 : 1e-9;
			pk[i] = p0 != 0 ? p0 : 1;
		}
		const int top = (kNumLayers - 1) * kRR;
		const double ref = e[top] * 0.7 / pk[top];
		for (int l = 0; l < kNumLayers; l++) for (int rr = 0; rr < kRR; rr++) {
			const int i = l * kRR + rr;
			double lvl = ref * std::pow (kLayers[l], P.dyn) * std::pow (e[i] / e[l * kRR], std::min (1.0, 0.3 * params[piece].vary)) / e[i];
			lvl = std::min (lvl, 0.97 / pk[i]); // a take may never clip
			finish (out[i].x, lvl, sr);
			out[i].lvl = lvl;
		}
		return out;
	}
};

} // namespace knifty
