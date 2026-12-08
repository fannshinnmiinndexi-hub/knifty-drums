// Knifty Drums as a VST3 instrument.
// Send a MIDI track to it and it plays the kit: ten pieces on the General MIDI drum notes, each with
// four velocity layers and three takes, as on the page. Every slider of the page is a parameter.
//
// The kit is not computed while it plays. A helper thread renders every take of a piece whenever
// a slider of that piece moves (a few tenths of a second), and the audio thread only plays the
// finished takes. Until a piece's new takes are ready it keeps playing the old ones.
//
#define NOMINMAX // keep windows.h from replacing std::min and std::max
// vstsinglecomponenteffect.h must come before any other SDK header
#include "public.sdk/source/vst/vstsinglecomponenteffect.h"
#include "public.sdk/source/main/pluginfactory.h"
#include "public.sdk/source/vst/vstparameters.h"
#include "pluginterfaces/base/ibstream.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstparameterchanges.h"
#include "base/source/fstreamer.h"
#include "base/source/fobject.h"
#include "pluginterfaces/gui/iplugview.h"
#include "pluginterfaces/gui/iplugviewcontentscalesupport.h"

#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include <windows.h>

#include "drums.h"
#include "webpanel.h"
#include "json.h"

using namespace Steinberg;
using namespace Steinberg::Vst;

namespace knifty {

// Parameters. The sliders of the pieces keep the ids in kit_table.h; these four belong to the plugin.
enum { kVolume = 1000, kSeed = 1001, kRoundRobin = 1002, kVelLayers = 1003 };
enum { sVolume = kNumRows, sSeed, sRoundRobin, sVelLayers, kNumSlots }; // where each one is stored
static constexpr double kVolumeMax = 1.5, kVolumeDef = 0.8; // 0.8 is the page's own output level
static constexpr int kSeedMax = 99;                         // seed 0 is the page's "Claude"; 1..99 are the page's seeds "1".."99"
static constexpr int kVoices = 64;
static constexpr int32 kStateVersion = 1;
static const FUID kClassId (0x6B6E6966, 0x74794472, 0x756D7331, 0x4B697431);

static std::basic_string<TChar> wide (const std::string& s) { return std::basic_string<TChar> (s.begin (), s.end ()); }

// The plugin's Contents/Resources folder.
static std::filesystem::path resources ()
{
	HMODULE mod = nullptr;
	wchar_t buf[2048];
	if (!GetModuleHandleExW (GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCWSTR)&resources, &mod)) return {};
	const DWORD n = GetModuleFileNameW (mod, buf, 2048);
	if (!n || n >= 2048) return {};
	return std::filesystem::path (buf).parent_path ().parent_path () / "Resources";
}
static bool readFile (const std::filesystem::path& f, std::string& out)
{
	std::ifstream in (f, std::ios::binary);
	if (!in) return false;
	out.assign (std::istreambuf_iterator<char> (in), std::istreambuf_iterator<char> ());
	return true;
}
static std::string jsonText (const std::string& t)
{
	std::string o = "\"";
	for (unsigned char c : t) {
		if (c == '"' || c == '\\') { o += '\\'; o += (char)c; }
		else if (c < 0x20) { char b[8]; std::snprintf (b, sizeof b, "\\u%04x", c); o += b; }
		else o += (char)c;
	}
	return o + "\"";
}
static constexpr int32 kSeedTag = 0x44454553; // "SEED": the seed as text, after the parameters in the state

class Editor;

// Every take of one piece, ready to play.
struct Bank { std::vector<Take> takes; };
typedef std::shared_ptr<const Bank> BankPtr;

class Plugin : public SingleComponentEffect {
public:
	static FUnknown* createInstance (void*) { return (IAudioProcessor*)new Plugin; }

	tresult PLUGIN_API initialize (FUnknown* context) SMTG_OVERRIDE
	{
		tresult r = SingleComponentEffect::initialize (context);
		if (r != kResultOk) return r;
		addAudioOutput (STR16 ("Out"), SpeakerArr::kStereo);
		addEventInput (STR16 ("Notes"), 16);

		for (int& s : slotOf) s = -1;
		for (int& n : pieceOfNote) n = -1;
		addUnit (new Unit (STR16 ("Kit"), kRootUnitId, kNoParentUnitId)); // each piece's sliders are grouped under its name
		for (int p = 0; p < kNumPieces; p++) {
			const PieceDef& P = kPieces[p];
			addUnit (new Unit (wide (P.name).c_str (), p + 1, kRootUnitId));
			for (int n : P.notes) if (n >= 0 && n < 128) pieceOfNote[n] = p;
			for (int i = 0; i < P.numRows; i++) {
				const int slot = P.firstRow + i;
				const RowDef& row = kRows[slot];
				auto* prm = new RangeParameter (wide (std::string (P.name) + " " + row.title).c_str (), row.id,
				                                row.units[0] ? wide (row.units).c_str () : nullptr, row.lo, row.hi, row.def, 0,
				                                ParameterInfo::kCanAutomate, p + 1);
				prm->setPrecision (row.hi - row.lo < 0.5 ? 3 : row.hi > 20 ? 1 : 2);
				parameters.addParameter (prm);
				slotOf[row.id] = slot;
				norm[slot] = (row.def - row.lo) / (row.hi - row.lo);
				if (row.field == &Params::level) levelSlot[p] = slot;
			}
		}
		auto* vol = new RangeParameter (STR16 ("Volume"), kVolume, nullptr, 0, kVolumeMax, kVolumeDef);
		vol->setPrecision (2);
		parameters.addParameter (vol);
		parameters.addParameter (new RangeParameter (STR16 ("Seed"), kSeed, nullptr, 0, kSeedMax, 0, kSeedMax));
		parameters.addParameter (STR16 ("Round-robin"), nullptr, 1, 1, ParameterInfo::kCanAutomate, kRoundRobin);
		parameters.addParameter (STR16 ("Velocity layers"), nullptr, 1, 1, ParameterInfo::kCanAutomate, kVelLayers);
		slotOf[kVolume] = sVolume; slotOf[kSeed] = sSeed; slotOf[kRoundRobin] = sRoundRobin; slotOf[kVelLayers] = sVelLayers;
		norm[sVolume] = kVolumeDef / kVolumeMax; norm[sSeed] = 0; norm[sRoundRobin] = 1; norm[sVelLayers] = 1;

		quit = false;
		worker = std::thread ([this] { work (); });
		return kResultOk;
	}

	tresult PLUGIN_API terminate () SMTG_OVERRIDE
	{
		quit = true;
		if (worker.joinable ()) worker.join ();
		for (Voice& v : voices) v = Voice ();
		for (BankPtr& b : cur) b.reset ();
		for (BankPtr& b : pending) b.reset ();
		made.clear ();
		return SingleComponentEffect::terminate ();
	}

	tresult PLUGIN_API setActive (TBool state) SMTG_OVERRIDE
	{
		if (state) {
			sampleRate = processSetup.sampleRate > 0 ? processSetup.sampleRate : 48000;
			chokeMul = (float)std::exp (-1 / (0.008 * sampleRate));
			targetSr = sampleRate; // the helper renders the kit at this rate
			epoch++;
		}
		for (Voice& v : voices) v = Voice ();
		return SingleComponentEffect::setActive (state);
	}

	tresult PLUGIN_API canProcessSampleSize (int32 size) SMTG_OVERRIDE
	{
		return size == kSample32 ? kResultTrue : kResultFalse;
	}

	// No input; mono or stereo out.
	tresult PLUGIN_API setBusArrangements (SpeakerArrangement* inputs, int32 numIns,
	                                       SpeakerArrangement* outputs, int32 numOuts) SMTG_OVERRIDE
	{
		if (numIns != 0 || numOuts != 1) return kResultFalse;
		const int co = SpeakerArr::getChannelCount (outputs[0]);
		if (co < 1 || co > 2) return kResultFalse;
		if (auto* b = FCast<AudioBus> (audioOutputs.at (0))) b->setArrangement (outputs[0]);
		return kResultTrue;
	}

	tresult PLUGIN_API process (ProcessData& data) SMTG_OVERRIDE
	{
		if (IParameterChanges* pc = data.inputParameterChanges) {
			bool any = false;
			for (int32 i = 0; i < pc->getParameterCount (); i++) {
				IParamValueQueue* q = pc->getParameterData (i);
				const int32 n = q ? q->getPointCount () : 0;
				int32 offset; ParamValue v;
				if (n > 0 && q->getPoint (n - 1, offset, v) == kResultOk) {
					const ParamID id = q->getParameterId ();
					if (id < kMaxId && slotOf[id] >= 0) {
						if (id == kSeed && v != norm[sSeed].load ()) seedFromParam = true;
						norm[slotOf[id]] = v; any = true;
					}
				}
			}
			if (any) epoch++;
		}

		// Take over the takes the helper has finished. When a mixdown runs faster than real time, wait for them,
		// so the file never holds a hit that was made with the old sliders.
		if (data.processMode == kOffline) {
			rush = true;
			while (synced.load () != epoch.load () && !quit) std::this_thread::sleep_for (std::chrono::milliseconds (1));
			rush = false;
			std::lock_guard<std::mutex> lock (mtx);
			takeOver ();
		} else if (hasPending.load () && mtx.try_lock ()) {
			takeOver ();
			mtx.unlock ();
		}

		IEventList* events = data.inputEvents;
		const int32 numEvents = events ? events->getEventCount () : 0;
		int32 ei = 0;
		const int32 n = data.numSamples;
		if (n <= 0 || data.numOutputs < 1 || !data.outputs[0].channelBuffers32 || data.outputs[0].numChannels < 1) {
			for (; ei < numEvents; ei++) { Event e; if (events->getEvent (ei, e) == kResultOk) handle (e); }
			return kResultOk;
		}
		AudioBusBuffers& out = data.outputs[0];
		float* out0 = out.channelBuffers32[0];
		float* out1 = out.numChannels > 1 ? out.channelBuffers32[1] : nullptr;
		std::memset (out0, 0, n * sizeof (float));
		if (out1) std::memset (out1, 0, n * sizeof (float));

		// the window's hits that fall in this block, at their own sample
		int nDue = 0;
		{
			Hit h;
			while (nSched < kSched && winHits.pop (h)) sched[nSched++] = h;
			const auto now = std::chrono::steady_clock::now ().time_since_epoch ().count ();
			int keep = 0;
			for (int i = 0; i < nSched; i++) {
				const double off = data.processMode == kOffline ? 0 : (double)(sched[i].due - now) * 1e-9 * sampleRate;
				if (off < n && nDue < kSched) { due[nDue] = sched[i]; due[nDue].off = std::max (0, (int)off); nDue++; }
				else sched[keep++] = sched[i];
			}
			nSched = keep;
			std::sort (due, due + nDue, [] (const Hit& a, const Hit& b) { return a.off < b.off; });
		}
		int di = 0;

		int32 pos = 0;
		bool sounded = false;
		while (pos < n) {
			int32 end = n;
			for (; ei < numEvents; ei++) {
				Event e;
				if (events->getEvent (ei, e) != kResultOk) continue;
				if (e.sampleOffset > pos) { end = std::min (end, e.sampleOffset); break; }
				handle (e);
			}
			for (; di < nDue && due[di].off <= pos; di++) hitPiece (due[di].piece, due[di].vel);
			if (di < nDue) end = std::min (end, (int32)due[di].off);
			sounded |= render (out0, out1, pos, end - pos);
			pos = end;
		}
		for (; di < nDue; di++) hitPiece (due[di].piece, due[di].vel);
		for (; ei < numEvents; ei++) { Event e; if (events->getEvent (ei, e) == kResultOk) handle (e); }
		out.silenceFlags = sounded ? 0 : (out1 ? 3 : 1);
		return kResultOk;
	}

	// ---------- the window (its thread) ----------

	IPlugView* PLUGIN_API createView (FIDString name) SMTG_OVERRIDE;
	void editorGone (Editor* e) { if (editor == e) editor = nullptr; }

	// A parameter changed from outside the window (automation, a preset, the project): the window follows.
	tresult PLUGIN_API setParamNormalized (ParamID id, ParamValue v) SMTG_OVERRIDE
	{
		const tresult r = SingleComponentEffect::setParamNormalized (id, v);
		if (!fromEditor && id < kMaxId && slotOf[id] >= 0) tellWindow (id, v);
		return r;
	}
	void tellWindow (ParamID id, ParamValue v);

	// The seed as the page writes it: "Claude" for Seed 0, "1" to "99" for the others, or any words set in the window.
	std::string seedText ()
	{
		{ std::lock_guard<std::mutex> l (seedMtx); if (!seedWords.empty ()) return seedWords; }
		const int sn = (int)jsRound (norm[sSeed] * kSeedMax);
		return sn == 0 ? "Claude" : std::to_string (sn);
	}

	void editParam (int id, double v)
	{
		fromEditor = true;
		beginEdit (id); SingleComponentEffect::setParamNormalized (id, v); performEdit (id, v); endEdit (id);
		fromEditor = false;
	}

	// A message from the page (see ui/host.js).
	void fromPage (const std::string& text, web::Panel& panel)
	{
		json::Value m;
		if (!json::Parser (text).parse (m)) return;
		const std::string t = m["t"].str;
		if (t == "hello") { panel.post (stateJson ()); lastLive.clear (); }
		else if (t == "edit") {
			const int id = (int)m["id"].number (-1);
			const double v = std::min (1.0, std::max (0.0, m["v"].number ()));
			if (id < 0 || id >= kMaxId || slotOf[id] < 0 || id == kSeed) return;
			editParam (id, v);
		} else if (t == "hit") {
			Hit h;
			h.piece = (int)m["p"].number (-1);
			h.vel = m["v"].number (0.85);
			h.due = std::chrono::steady_clock::now ().time_since_epoch ().count () + (int64_t)(std::min (1000.0, std::max (0.0, m["in"].number ())) * 1e6);
			if (h.piece >= 0 && h.piece < kNumPieces) winHits.push (h);
		} else if (t == "seed") {
			// Claude and 1..99 are what the Seed parameter says; other words are kept as text
			std::string w = m["text"].str;
			if (w.size () > 200) w.resize (200);
			int sn = -1;
			if (w == "Claude") sn = 0;
			else if (!w.empty () && w.size () <= 2 && w.find_first_not_of ("0123456789") == std::string::npos && w[0] != '0') sn = std::stoi (w);
			{ std::lock_guard<std::mutex> l (seedMtx); seedWords = sn >= 0 ? std::string () : w; }
			if (sn >= 0) editParam (kSeed, (double)sn / kSeedMax);
			else if (componentHandler) componentHandler->restartComponent (kParamValuesChanged); // the project has changed
			epoch++;
		}
	}
	std::string stateJson ()
	{
		std::string out = "{\"t\":\"state\",\"norm\":[";
		char b[64];
		bool first = true;
		for (int32 id = 0; id < kMaxId; id++) if (slotOf[id] >= 0) {
			std::snprintf (b, sizeof b, "%s[%d,%.17g]", first ? "" : ",", (int)id, getParamNormalized (id));
			out += b; first = false;
		}
		return out + "],\"seed\":" + jsonText (seedText ()) + "}";
	}
	// Whether the kit is ready, how many hits each pad has had, and the seed, when any of it changes.
	std::string liveJson ()
	{
		std::string out = std::string ("{\"t\":\"live\",\"ready\":") + (synced.load () == epoch.load () ? "true" : "false") + ",\"hits\":[";
		char b[24];
		for (int p = 0; p < kNumPieces; p++) { std::snprintf (b, sizeof b, "%s%u", p ? "," : "", hits[p].load (std::memory_order_relaxed)); out += b; }
		out += "],\"seed\":" + jsonText (seedText ()) + "}";
		if (out == lastLive) return {};
		lastLive = out;
		return out;
	}
	// The page's files from Resources/ui, with ui/host.js loaded right after drums.js.
	bool serve (const std::string& path, std::string& body, std::string& type)
	{
		if (path.find ("..") != std::string::npos || path.find (':') != std::string::npos) return false;
		const std::string name = path.empty () ? "index.html" : path;
		if (!readFile (resources () / "ui" / std::filesystem::u8path (name), body)) return false;
		if (name == "index.html") {
			const std::string tag = "<script src=\"drums.js\"></script>";
			const size_t at = body.find (tag);
			if (at != std::string::npos) body.insert (at + tag.size (), "\n<script src=\"host.js\"></script>");
		}
		type = web::typeOf (name);
		return true;
	}

	// The state is a list of (parameter id, value 0..1), so a later version may add sliders.
	tresult PLUGIN_API getState (IBStream* state) SMTG_OVERRIDE
	{
		IBStreamer s (state, kLittleEndian);
		s.writeInt32 (kStateVersion);
		s.writeInt32 (kNumSlots);
		for (int32 id = 0; id < kMaxId; id++) if (slotOf[id] >= 0) { s.writeInt32 (id); s.writeDouble (norm[slotOf[id]]); }
		// then the seed as text, when it is one the Seed parameter cannot say (an older version stops reading before it)
		const std::string t = seedText ();
		s.writeInt32 (kSeedTag);
		s.writeInt32 ((int32)t.size ());
		for (char c : t) s.writeInt8 ((int8)c);
		return kResultOk;
	}

	tresult PLUGIN_API setState (IBStream* state) SMTG_OVERRIDE
	{
		IBStreamer s (state, kLittleEndian);
		int32 version = 0, count = 0;
		if (!s.readInt32 (version) || !s.readInt32 (count) || version != kStateVersion) return kResultFalse;
		for (int i = 0; i < count; i++) {
			int32 id; double v;
			if (!s.readInt32 (id) || !s.readDouble (v)) return kResultFalse;
			if (id >= 0 && id < kMaxId && slotOf[id] >= 0) {
				v = std::min (1.0, std::max (0.0, v));
				norm[slotOf[id]] = v;
				SingleComponentEffect::setParamNormalized (id, v);
			}
		}
		std::string t;
		int32 tag = 0, len = 0;
		if (s.readInt32 (tag) && tag == kSeedTag && s.readInt32 (len) && len >= 0 && len < 256)
			for (int32 i = 0; i < len; i++) { int8 c; if (!s.readInt8 (c)) { t.clear (); break; } t += (char)c; }
		{ std::lock_guard<std::mutex> l (seedMtx); seedWords = t; }
		epoch++;
		if (componentHandler) componentHandler->restartComponent (kParamValuesChanged);
		return kResultOk;
	}

private:
	// the window's hits, waiting for the audio thread; due is a steady_clock time
	struct Hit { int piece = 0; double vel = 0; int64_t due = 0; int off = 0; };
	struct HitRing {
		static constexpr int N = 256;
		Hit buf[N];
		std::atomic<int> w {0}, r {0};
		bool push (const Hit& c) { const int i = w.load (std::memory_order_relaxed), nx = (i + 1) % N; if (nx == r.load (std::memory_order_acquire)) return false; buf[i] = c; w.store (nx, std::memory_order_release); return true; }
		bool pop (Hit& c) { const int i = r.load (std::memory_order_relaxed); if (i == w.load (std::memory_order_acquire)) return false; c = buf[i]; r.store ((i + 1) % N, std::memory_order_release); return true; }
	} winHits;
	static constexpr int kSched = 128;
	Hit sched[kSched], due[kSched];
	int nSched = 0;
	std::atomic<unsigned> hits[kNumPieces] {};
	std::mutex seedMtx;
	std::string seedWords;           // the seed as words, or empty when the Seed parameter says it
	std::atomic<bool> seedFromParam {false};
	Editor* editor = nullptr;
	bool fromEditor = false;
	std::string lastLive;

	static constexpr int kMaxId = 1024;
	int slotOf[kMaxId];            // parameter id -> where its value is stored, or -1
	int pieceOfNote[128];          // MIDI note -> piece, or -1
	int levelSlot[kNumPieces] {};
	std::atomic<double> norm[kNumSlots]; // every parameter, 0..1

	// ---------- playing (audio thread) ----------

	struct Voice {
		BankPtr bank;        // keeps the takes alive while this voice plays them
		const float* x = nullptr;
		long n = 0, pos = 0;
		float gl = 0, gr = 0, choke = 1;
		int piece = -1;
		bool choking = false;
		uint64_t born = 0;
	};
	Voice voices[kVoices];
	BankPtr cur[kNumPieces];       // what plays now
	int lastTake[kNumPieces] = {-1, -1, -1, -1, -1, -1, -1, -1, -1, -1};
	Rng pickRng {0x9E3779B9u};
	uint64_t clock = 0;
	double sampleRate = 48000;
	float chokeMul = 1;

	double plain (int slot) const
	{
		const double v = norm[slot];
		if (slot < kNumRows) return kRows[slot].lo + v * (kRows[slot].hi - kRows[slot].lo);
		return slot == sVolume ? v * kVolumeMax : v;
	}

	void takeOver () // called with mtx held
	{
		for (int p = 0; p < kNumPieces; p++) if (pending[p]) cur[p] = std::move (pending[p]);
		hasPending = false;
	}

	void handle (const Event& e)
	{
		if (e.type != Event::kNoteOnEvent || e.noteOn.velocity <= 0) return; // the hits are one-shots: note-off does nothing
		const int pitch = e.noteOn.pitch;
		if (pitch < 0 || pitch > 127 || pieceOfNote[pitch] < 0) return;
		hitPiece (pieceOfNote[pitch], e.noteOn.velocity);
	}

	void hitPiece (int p, double vel)
	{
		if (p < 0 || p >= kNumPieces || !cur[p]) return; // not rendered yet
		hits[p].fetch_add (1, std::memory_order_relaxed);
		// Choose a take for this velocity, as the page does: the nearest layer, and never the same take twice in a row.
		const double v = std::max (0.05, std::min (1.0, vel));
		int layer = kNumLayers - 1;
		if (norm[sVelLayers] >= 0.5) {
			double best = 1e9;
			for (int i = 0; i < kNumLayers; i++) { const double d = std::fabs (v - kLayers[i]); if (d < best) { best = d; layer = i; } }
		}
		int rr = 0;
		if (norm[sRoundRobin] >= 0.5 && kRR > 1) {
			rr = (int)std::floor (pickRng () * (kRR - 1));
			if (lastTake[p] >= 0 && rr >= lastTake[p]) rr++;
			lastTake[p] = rr;
		}
		const Take& take = cur[p]->takes[layer * kRR + rr];
		// the gain covers the gap between the velocity and its layer
		const double g = std::pow (v / kLayers[layer], kPieces[p].dyn) * plain (levelSlot[p]) * plain (sVolume);
		const double x = (kPieces[p].pan + 1) / 2; // the takes are mono; the plugin places them, with equal power
		// A new hat hit closes the ringing open hat.
		if (p == kP_hatC || p == kP_hatO)
			for (Voice& o : voices) if (o.x && o.piece == kP_hatO) o.choking = true;
		Voice* v0 = &voices[0];
		for (Voice& o : voices) { if (!o.x) { v0 = &o; break; } if (o.born < v0->born) v0 = &o; } // a free voice, or the oldest
		v0->bank = cur[p];
		v0->x = take.x.data (); v0->n = (long)take.x.size (); v0->pos = 0;
		v0->gl = (float)(g * std::cos (x * PI / 2)); v0->gr = (float)(g * std::sin (x * PI / 2));
		v0->choke = 1; v0->choking = false; v0->piece = p; v0->born = ++clock;
	}

	bool render (float* out0, float* out1, int32 off, int32 len)
	{
		bool sounded = false;
		for (Voice& v : voices) {
			if (!v.x) continue;
			sounded = true;
			const long n = std::min ((long)len, v.n - v.pos);
			const float* x = v.x + v.pos;
			const float gl = out1 ? v.gl : 0.5f * (v.gl + v.gr), gr = v.gr;
			if (!v.choking) {
				for (long i = 0; i < n; i++) { out0[off + i] += x[i] * gl; if (out1) out1[off + i] += x[i] * gr; }
			} else {
				float c = v.choke;
				for (long i = 0; i < n; i++) { out0[off + i] += x[i] * gl * c; if (out1) out1[off + i] += x[i] * gr * c; c *= chokeMul; }
				v.choke = c;
			}
			v.pos += n;
			if (v.pos >= v.n || v.choke < 1e-4f) { v.x = nullptr; v.bank.reset (); } // the helper holds the takes: nothing is freed here
		}
		return sounded;
	}

	// ---------- rendering (helper thread) ----------

	std::thread worker;
	std::atomic<bool> quit {false}, rush {false}, hasPending {false};
	std::atomic<double> targetSr {0};
	std::atomic<uint64_t> epoch {0}, synced {~0ull}; // epoch counts changes; synced is the last one the helper has fully rendered
	std::mutex mtx;                 // guards pending
	BankPtr pending[kNumPieces];    // finished takes, waiting for the audio thread
	std::vector<BankPtr> made;      // every bank still alive; the helper frees one only when nobody else holds it

	// What a piece was last rendered from.
	struct Done { bool valid = false; double sr = 0; std::string seed; Params all[kNumPieces]; };

	static bool differs (const Params& a, const Params& b, int piece)
	{
		for (int i = 0; i < kPieces[piece].numRows; i++) {
			const RowDef& row = kRows[kPieces[piece].firstRow + i];
			if (row.field != &Params::level && a.*row.field != b.*row.field) return true; // Level is not part of the sound
		}
		return false;
	}

	void work ()
	{
#ifdef _WIN32
		SetThreadPriority (GetCurrentThread (), THREAD_PRIORITY_BELOW_NORMAL); // never in the way of the audio
#endif
		std::vector<Done> done (kNumPieces);
		Kit kit (48000);
		Params prev[kNumPieces];
		std::string prevSeed;
		int stable = 0;
		while (!quit) {
			if (!rush) std::this_thread::sleep_for (std::chrono::milliseconds (15));
			const uint64_t e = epoch.load ();
			const double sr = targetSr.load ();
			if (sr <= 0) continue;
			// the sliders as they stand now
			for (int p = 0; p < kNumPieces; p++)
				for (int i = 0; i < kPieces[p].numRows; i++) { const int slot = kPieces[p].firstRow + i; kit.params[p].*kRows[slot].field = plain (slot); }
			if (seedFromParam.exchange (false)) { std::lock_guard<std::mutex> l (seedMtx); seedWords.clear (); }
			kit.seed = seedText ();
			kit.sr = sr;
			// which pieces must be rendered again? The drums hum in each other's hits and the side stick
			// is the snare, so a change to one drum redoes all of them.
			std::vector<int> dirty;
			for (int p = 0; p < kNumPieces; p++) {
				const Done& d = done[p];
				bool dy = !d.valid || d.sr != sr || d.seed != kit.seed || differs (d.all[p], kit.params[p], p);
				if (!dy && (p == kP_stick || std::find (std::begin (DRUMS), std::end (DRUMS), p) != std::end (DRUMS)))
					for (int q : DRUMS) if (differs (d.all[q], kit.params[q], q)) dy = true;
				if (dy) dirty.push_back (p);
			}
			if (dirty.empty ()) { synced = e; stable = 0; continue; }
			// while a slider is being dragged, wait until it has stood still for a moment
			bool moved = prevSeed != kit.seed;
			for (int p = 0; p < kNumPieces; p++) if (differs (prev[p], kit.params[p], p)) moved = true;
			for (int p = 0; p < kNumPieces; p++) prev[p] = kit.params[p];
			prevSeed = kit.seed;
			stable = moved ? 0 : stable + 1;
			if (stable < 4 && !rush) continue;
			stable = 0;

			// render the pieces side by side, a few at a time
			std::atomic<int> next {0};
			auto one = [&] {
#ifdef _WIN32
				SetThreadPriority (GetCurrentThread (), THREAD_PRIORITY_BELOW_NORMAL);
#endif
				for (int i; (i = next++) < (int)dirty.size () && !quit;) {
					const int p = dirty[i];
					auto bank = std::make_shared<Bank> ();
					bank->takes = kit.renderPiece (p, &quit);
					if (bank->takes.empty ()) return;
					std::lock_guard<std::mutex> lock (mtx);
					pending[p] = bank;
					made.push_back (bank);
					hasPending = true;
					Done& d = done[p];
					d.valid = true; d.sr = sr; d.seed = kit.seed;
					for (int q = 0; q < kNumPieces; q++) d.all[q] = kit.params[q];
				}
			};
			const int threads = std::max (1, std::min ({4, (int)dirty.size (), (int)std::thread::hardware_concurrency () - 1}));
			std::vector<std::thread> pool;
			for (int t = 1; t < threads; t++) pool.emplace_back (one);
			one ();
			for (std::thread& t : pool) t.join ();

			// free the banks that nothing plays any more
			std::lock_guard<std::mutex> lock (mtx);
			made.erase (std::remove_if (made.begin (), made.end (), [] (const BankPtr& b) { return b.use_count () == 1; }), made.end ());
		}
	}
};

// The plugin's window: the page, in WebView2 (see webpanel.h and ui/host.js).
class Editor : public FObject, public IPlugView, public IPlugViewContentScaleSupport {
public:
	explicit Editor (Plugin* p) : plugin (p) { plugin->addRef (); }
	~Editor () override { panel.close (); plugin->editorGone (this); plugin->release (); }

	tresult PLUGIN_API isPlatformTypeSupported (FIDString type) SMTG_OVERRIDE { return std::strcmp (type, kPlatformTypeHWND) == 0 ? kResultTrue : kResultFalse; }
	tresult PLUGIN_API attached (void* parent, FIDString type) SMTG_OVERRIDE
	{
		if (std::strcmp (type, kPlatformTypeHWND) != 0) return kResultFalse;
		panel.serve = [this] (const std::string& path, std::string& body, std::string& t) { return plugin->serve (path, body, t); };
		panel.onMessage = [this] (const std::string& m) { plugin->fromPage (m, panel); };
		panel.onTimer = [this] { const std::string t = plugin->liveJson (); if (!t.empty ()) panel.post (t); };
		panel.onError = [this] (const std::string& why) { showError (why); };
		panel.open ((HWND)parent, rect.getWidth (), rect.getHeight (), "drums.knifty", "index.html");
		return kResultOk;
	}
	tresult PLUGIN_API removed () SMTG_OVERRIDE { if (note) { DestroyWindow (note); note = nullptr; } panel.close (); return kResultOk; }
	tresult PLUGIN_API onWheel (float) SMTG_OVERRIDE { return kResultFalse; }
	tresult PLUGIN_API onKeyDown (char16, int16, int16) SMTG_OVERRIDE { return kResultFalse; }
	tresult PLUGIN_API onKeyUp (char16, int16, int16) SMTG_OVERRIDE { return kResultFalse; }
	tresult PLUGIN_API getSize (ViewRect* r) SMTG_OVERRIDE { if (!r) return kInvalidArgument; *r = rect; return kResultOk; }
	tresult PLUGIN_API onSize (ViewRect* r) SMTG_OVERRIDE
	{
		if (!r) return kInvalidArgument;
		rect = *r;
		panel.resize (rect.getWidth (), rect.getHeight ());
		return kResultOk;
	}
	tresult PLUGIN_API onFocus (TBool) SMTG_OVERRIDE { return kResultOk; }
	tresult PLUGIN_API setContentScaleFactor (ScaleFactor) SMTG_OVERRIDE { panel.fit (); return kResultOk; }
	tresult PLUGIN_API setFrame (IPlugFrame* f) SMTG_OVERRIDE { frame = f; return kResultOk; }
	tresult PLUGIN_API canResize () SMTG_OVERRIDE { return kResultTrue; }
	tresult PLUGIN_API checkSizeConstraint (ViewRect* r) SMTG_OVERRIDE
	{
		if (!r) return kInvalidArgument;
		if (r->getWidth () < kMinW) r->right = r->left + kMinW;
		if (r->getHeight () < kMinH) r->bottom = r->top + kMinH;
		return kResultOk;
	}

	web::Panel panel;

	OBJ_METHODS (Editor, FObject)
	DEFINE_INTERFACES
		DEF_INTERFACE (IPlugView)
		DEF_INTERFACE (IPlugViewContentScaleSupport)
	END_DEFINE_INTERFACES (FObject)
	REFCOUNT_METHODS (FObject)

private:
	static constexpr int kMinW = 820, kMinH = 520;
	Plugin* plugin;
	IPlugFrame* frame = nullptr;
	ViewRect rect {0, 0, 1120, 780};
	HWND note = nullptr;

	void showError (const std::string& why)
	{
		if (!panel.hwnd || note) return;
		const std::wstring text = web::widen ("Knifty Drums could not show its window: " + why + ". The sound and the parameters work as before.");
		note = CreateWindowExW (0, L"STATIC", text.c_str (), WS_CHILD | WS_VISIBLE | SS_CENTER, 20, 40, rect.getWidth () - 40, 80, panel.hwnd, nullptr, nullptr, nullptr);
	}
};

IPlugView* PLUGIN_API Plugin::createView (FIDString name)
{
	if (!name || std::strcmp (name, ViewType::kEditor) != 0) return nullptr;
	if (editor) return nullptr; // one window at a time
	editor = new Editor (this);
	return editor;
}

void Plugin::tellWindow (ParamID id, ParamValue v)
{
	if (!editor) return;
	char b[96];
	std::snprintf (b, sizeof b, "{\"t\":\"param\",\"id\":%u,\"v\":%.17g}", (unsigned)id, v);
	editor->panel.post (b);
}

} // namespace knifty

BEGIN_FACTORY_DEF ("Knifty", "", "")
	DEF_CLASS2 (INLINE_UID_FROM_FUID (knifty::kClassId), PClassInfo::kManyInstances, kVstAudioEffectClass,
	            "Knifty Drums", 0, "Instrument|Drum", "1.1.0", kVstVersionString,
	            knifty::Plugin::createInstance)
END_FACTORY
