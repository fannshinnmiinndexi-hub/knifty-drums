// Made by tools/make-table.js from ../../drums.js. Do not edit: change drums.js and run the tool again.
#pragma once
#include <cmath>

namespace knifty {

// Every slider a piece can have. A piece that lacks one leaves it at NaN ("not there").
struct Params {
	double level = NAN;
	double tune = NAN;
	double decay = NAN;
	double punch = NAN;
	double click = NAN;
	double tone = NAN;
	double scatter = NAN;
	double symp = NAN;
	double beater = NAN;
	double dropT = NAN;
	double boom = NAN;
	double shell = NAN;
	double vary = NAN;
	double wires = NAN;
	double wireLen = NAN;
	double snap = NAN;
	double ring = NAN;
	double bend = NAN;
	double rim = NAN;
	double wireTone = NAN;
	double body = NAN;
	double knock = NAN;
	double bright = NAN;
	double shimmer = NAN;
	double clang = NAN;
	double thin = NAN;
	double over = NAN;
	double wash = NAN;
	double bloom = NAN;
	double bell = NAN;
	double tip = NAN;
};

enum SynthKind { kKick, kSnare, kStick, kHatC, kHatO, kTom, kCrash, kRide };

struct RowDef { int id; double Params::* field; const char* key; const char* title; const char* units; double lo, hi, def; };
struct PieceDef { const char* id; const char* name; const char* group; SynthKind synth; int notes[2]; double pan, dyn; int firstRow, numRows; };

static const RowDef kRows[] = {
	{0, &Params::level, "level", "Level", "", 0.0, 1.5, 1.0},
	{1, &Params::tune, "tune", "Tune", "Hz", 30.0, 90.0, 49.0},
	{2, &Params::decay, "decay", "Decay", "", 0.05, 0.8, 0.2},
	{3, &Params::punch, "punch", "Punch", "", 0.0, 1.0, 0.5},
	{4, &Params::click, "click", "Click", "", 0.0, 1.0, 0.45},
	{5, &Params::tone, "tone", "Edge", "", 0.0, 1.0, 0.35},
	{6, &Params::scatter, "scatter", "Scatter", "", 0.0, 1.0, 0.3},
	{7, &Params::symp, "symp", "Sympathy", "", 0.0, 1.0, 0.3},
	{8, &Params::beater, "beater", "Beater", "", 0.0, 1.0, 0.5},
	{9, &Params::dropT, "dropT", "Drop time", "", 0.004, 0.064, 0.016},
	{10, &Params::boom, "boom", "Boom", "", 0.0, 1.0, 0.0},
	{11, &Params::shell, "shell", "Shell", "", 0.0, 1.0, 0.0},
	{12, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{64, &Params::level, "level", "Level", "", 0.0, 1.5, 0.9},
	{65, &Params::tune, "tune", "Tune", "Hz", 120.0, 300.0, 196.0},
	{66, &Params::decay, "decay", "Head decay", "", 0.03, 0.4, 0.085},
	{67, &Params::wires, "wires", "Wires", "", 0.0, 1.0, 0.6},
	{68, &Params::wireLen, "wireLen", "Wire length", "", 0.03, 0.5, 0.14},
	{69, &Params::snap, "snap", "Snap", "", 0.0, 1.0, 0.5},
	{70, &Params::scatter, "scatter", "Scatter", "", 0.0, 1.0, 0.3},
	{71, &Params::symp, "symp", "Sympathy", "", 0.0, 1.0, 0.3},
	{72, &Params::ring, "ring", "Ring", "", 0.2, 2.2, 1.0},
	{73, &Params::bend, "bend", "Pitch drop", "", 0.0, 0.28, 0.07},
	{74, &Params::rim, "rim", "Rim", "", 0.0, 1.0, 0.0},
	{75, &Params::wireTone, "wireTone", "Wire tone", "", 0.0, 1.0, 0.5},
	{76, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{128, &Params::level, "level", "Level", "", 0.0, 1.5, 0.7},
	{129, &Params::body, "body", "Head", "", 0.0, 1.0, 0.5},
	{130, &Params::decay, "decay", "Decay", "", 0.01, 0.12, 0.04},
	{131, &Params::knock, "knock", "Knock", "", 0.0, 1.0, 0.5},
	{132, &Params::click, "click", "Click", "", 0.0, 1.0, 0.5},
	{133, &Params::wires, "wires", "Wires", "", 0.0, 1.0, 0.5},
	{134, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{192, &Params::level, "level", "Level", "", 0.0, 1.5, 0.55},
	{193, &Params::tune, "tune", "Tune", "", 0.5, 2.0, 1.0},
	{194, &Params::decay, "decay", "Decay", "", 0.01, 0.2, 0.031},
	{195, &Params::bright, "bright", "Bright", "", 0.0, 1.0, 0.5},
	{196, &Params::shimmer, "shimmer", "Shimmer", "", 0.0, 1.0, 0.5},
	{197, &Params::clang, "clang", "Clang", "", 0.0, 2.0, 1.0},
	{198, &Params::thin, "thin", "Thin", "", 0.5, 2.5, 1.0},
	{199, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{256, &Params::level, "level", "Level", "", 0.0, 1.5, 0.5},
	{257, &Params::tune, "tune", "Tune", "", 0.5, 2.0, 1.0},
	{258, &Params::decay, "decay", "Decay", "", 0.1, 1.2, 0.3},
	{259, &Params::bright, "bright", "Bright", "", 0.0, 1.0, 0.5},
	{260, &Params::shimmer, "shimmer", "Shimmer", "", 0.0, 1.0, 0.5},
	{261, &Params::clang, "clang", "Clang", "", 0.0, 2.0, 1.0},
	{262, &Params::thin, "thin", "Thin", "", 0.5, 2.5, 1.0},
	{263, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{320, &Params::level, "level", "Level", "", 0.0, 1.5, 0.85},
	{321, &Params::tune, "tune", "Tune", "Hz", 50.0, 300.0, 73.4},
	{322, &Params::decay, "decay", "Decay", "", 0.05, 1.0, 0.3},
	{323, &Params::punch, "punch", "Pitch drop", "", 0.0, 1.0, 0.5},
	{324, &Params::snap, "snap", "Stick", "", 0.0, 1.0, 0.4},
	{325, &Params::scatter, "scatter", "Scatter", "", 0.0, 1.0, 0.3},
	{326, &Params::symp, "symp", "Sympathy", "", 0.0, 1.0, 0.3},
	{327, &Params::ring, "ring", "Ring", "", 0.2, 2.2, 1.0},
	{328, &Params::over, "over", "Overtones", "", 0.0, 2.0, 1.0},
	{329, &Params::dropT, "dropT", "Drop time", "", 0.01, 0.21, 0.05},
	{330, &Params::shell, "shell", "Shell", "", 0.0, 1.0, 0.0},
	{331, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{384, &Params::level, "level", "Level", "", 0.0, 1.5, 0.85},
	{385, &Params::tune, "tune", "Tune", "Hz", 50.0, 300.0, 110.0},
	{386, &Params::decay, "decay", "Decay", "", 0.05, 1.0, 0.26},
	{387, &Params::punch, "punch", "Pitch drop", "", 0.0, 1.0, 0.5},
	{388, &Params::snap, "snap", "Stick", "", 0.0, 1.0, 0.4},
	{389, &Params::scatter, "scatter", "Scatter", "", 0.0, 1.0, 0.3},
	{390, &Params::symp, "symp", "Sympathy", "", 0.0, 1.0, 0.3},
	{391, &Params::ring, "ring", "Ring", "", 0.2, 2.2, 1.0},
	{392, &Params::over, "over", "Overtones", "", 0.0, 2.0, 1.0},
	{393, &Params::dropT, "dropT", "Drop time", "", 0.01, 0.21, 0.05},
	{394, &Params::shell, "shell", "Shell", "", 0.0, 1.0, 0.0},
	{395, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{448, &Params::level, "level", "Level", "", 0.0, 1.5, 0.85},
	{449, &Params::tune, "tune", "Tune", "Hz", 50.0, 300.0, 164.8},
	{450, &Params::decay, "decay", "Decay", "", 0.05, 1.0, 0.22},
	{451, &Params::punch, "punch", "Pitch drop", "", 0.0, 1.0, 0.5},
	{452, &Params::snap, "snap", "Stick", "", 0.0, 1.0, 0.4},
	{453, &Params::scatter, "scatter", "Scatter", "", 0.0, 1.0, 0.3},
	{454, &Params::symp, "symp", "Sympathy", "", 0.0, 1.0, 0.3},
	{455, &Params::ring, "ring", "Ring", "", 0.2, 2.2, 1.0},
	{456, &Params::over, "over", "Overtones", "", 0.0, 2.0, 1.0},
	{457, &Params::dropT, "dropT", "Drop time", "", 0.01, 0.21, 0.05},
	{458, &Params::shell, "shell", "Shell", "", 0.0, 1.0, 0.0},
	{459, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{512, &Params::level, "level", "Level", "", 0.0, 1.5, 0.6},
	{513, &Params::tune, "tune", "Tune", "", 0.5, 2.0, 1.0},
	{514, &Params::decay, "decay", "Decay", "", 0.2, 2.5, 0.9},
	{515, &Params::bright, "bright", "Bright", "", 0.0, 1.0, 0.5},
	{516, &Params::shimmer, "shimmer", "Shimmer", "", 0.0, 1.0, 0.5},
	{517, &Params::clang, "clang", "Clang", "", 0.0, 2.0, 1.0},
	{518, &Params::thin, "thin", "Thin", "", 0.5, 2.5, 1.0},
	{519, &Params::wash, "wash", "Wash", "", 0.0, 2.0, 1.0},
	{520, &Params::bloom, "bloom", "Bloom", "", 0.0, 2.0, 1.0},
	{521, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
	{576, &Params::level, "level", "Level", "", 0.0, 1.5, 0.55},
	{577, &Params::tune, "tune", "Tune", "", 0.5, 2.0, 1.0},
	{578, &Params::decay, "decay", "Decay", "", 0.3, 3.0, 1.2},
	{579, &Params::bright, "bright", "Bright", "", 0.0, 1.0, 0.4},
	{580, &Params::shimmer, "shimmer", "Shimmer", "", 0.0, 1.0, 0.5},
	{581, &Params::clang, "clang", "Clang", "", 0.0, 2.0, 1.0},
	{582, &Params::thin, "thin", "Thin", "", 0.5, 2.5, 1.0},
	{583, &Params::wash, "wash", "Wash", "", 0.0, 2.0, 1.0},
	{584, &Params::bloom, "bloom", "Bloom", "", 0.0, 2.0, 1.0},
	{585, &Params::bell, "bell", "Bell", "", 0.0, 8.0, 1.0},
	{586, &Params::tip, "tip", "Stick tip", "", 0.0, 2.0, 1.0},
	{587, &Params::vary, "vary", "Vary", "", 0.0, 2.0, 1.0},
};
static const PieceDef kPieces[] = {
	{"kick", "Kick", "kick", kKick, {36, 35}, 0.0, 0.9, 0, 13},
	{"snare", "Snare", "snare", kSnare, {38, 40}, 0.0, 0.8, 13, 13},
	{"stick", "Side stick", "snare", kStick, {37, -1}, 0.0, 0.9, 26, 7},
	{"hatC", "Closed hat", "hat", kHatC, {42, 44}, -0.3, 1.35, 33, 8},
	{"hatO", "Open hat", "hat", kHatO, {46, -1}, -0.3, 1.35, 41, 8},
	{"tomL", "Low tom", "tomL", kTom, {41, 43}, 0.35, 1.0, 49, 12},
	{"tomM", "Mid tom", "tomM", kTom, {45, 47}, 0.1, 1.0, 61, 12},
	{"tomH", "High tom", "tomH", kTom, {48, 50}, -0.2, 1.0, 73, 12},
	{"crash", "Crash", "crash", kCrash, {49, 57}, -0.35, 1.0, 85, 10},
	{"ride", "Ride", "ride", kRide, {51, 59}, 0.4, 0.95, 95, 12},
};
static constexpr int kNumRows = 107;
static constexpr int kNumPieces = 10;
static const double kLayers[] = {0.25, 0.5, 0.75, 1.0}; // velocity layers
static constexpr int kNumLayers = 4;
static constexpr int kRR = 3; // round-robin takes per layer
static constexpr int kTakes = kNumLayers * kRR;
enum { kP_kick = 0, kP_snare = 1, kP_stick = 2, kP_hatC = 3, kP_hatO = 4, kP_tomL = 5, kP_tomM = 6, kP_tomH = 7, kP_crash = 8, kP_ride = 9 };

} // namespace knifty
