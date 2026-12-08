# Knifty Drums, VST3

The page's kit as a VST3 instrument for Cubase. `source/drums.h` is the engine of `drums.js`, ported line by line; with the same sliders, seed and sample rate it gives the same takes as the JS (largest difference 3e-8, checked with `test/port_test.*`).

## In Cubase

1. Add an instrument track with **Knifty Drums** (vendor Knifty, category Drum).
2. Play or draw notes. The pieces are on the General MIDI drum notes:

   - Kick 36 (C1), also 35
   - Side stick 37
   - Snare 38, also 40
   - Closed hat 42, also 44
   - Open hat 46
   - Low tom 41 and 43, mid tom 45 and 47, high tom 48 and 50
   - Crash 49, also 57
   - Ride 51, also 59

A closed hat stops the ringing open hat, as on the page.

Every slider of the page is a parameter, named by its piece ("Snare Wires"), 107 in all. Four more belong to the plugin: **Volume**, **Seed** (0 is the page's built-in seed "Claude"; 1 to 99 are the page's seeds "1" to "99"), **Round-robin** and **Velocity layers**.

The 35 page presets are in Cubase's preset browser for the plugin. They live in `Documents\VST3 Presets\Knifty\Knifty Drums`. A preset file holds every parameter, so in the plugin a preset also puts Level, Volume, Seed, Round-robin and Velocity layers back to their built-in values. On the page a preset leaves Level and the seed alone.

## How it plays

The kit is not computed while it plays. A helper thread renders every take when the plugin loads and again when a slider moves; the audio thread only plays finished takes. The whole kit takes about 1.5 s at 48,000 Hz and about 5.5 s at 176,400 Hz. Until then, a freshly loaded plugin is silent, and after a slider move it plays the old sound until the new one is ready. Moving one drum's slider renders all the drums again, because they hum in each other's hits.

In a mixdown the plugin waits for the takes, so the file never holds a hit made with old sliders.

The sound depends a little on the sample rate, most in the closed hat (about 1 to 2 dB quieter at 176,400 Hz than at 48,000 Hz). The plugin matches the page at the same rate.

## The window

Since 1.1.0 the plugin's window is the page itself, in WebView2 (as Knifty Guitar's; see [its `vst3/README.md`](https://github.com/fannshinnmiinndexi-hub/knifty-guitar/blob/main/vst3/README.md) for the WebView2 SDK). The page's files are copied in unchanged; `ui/host.js` is loaded after `drums.js` and takes the page's sound away: the page's kit only holds the sliders, which become the plugin's parameters, and every hit from a pad, a key or the pattern is sent to the plugin with the time it is due, so the pattern keeps its swing. Web Audio gets stand-ins that make no sound. The pads also light up for the MIDI track's hits, and the status says when the plugin is still making the kit.

The seed can be any words, as on the page. "Claude" and "1" to "99" are what the Seed parameter says; other words are saved with the project as text. Moving the Seed parameter puts the words aside.

What the window leaves out: Real, Recording and their two buttons (no recordings in the plugin), and Connect MIDI. What is played in the window is not recorded.

`editor_host plugin.vst3 seconds [midi]` opens the window outside Cubase and prints how loud the kit is each second.

## What is not in it

- The recordings (Real, Recording). The plugin is the kit's own sound only.
- Separate outputs per piece: there is one stereo output.

## Building

Needs CMake, Ninja, MinGW-w64 g++ and Steinberg's VST3 SDK (MIT licence). Its path is set in `CMakeLists.txt`; with MinGW it needs the one fix described in [Knifty Harmonies' `vst3/README.md`](https://github.com/fannshinnmiinndexi-hub/knifty-harmonies/blob/main/vst3/README.md).

```
node tools/make-table.js
cmake -S . -B ../../drum-kit-build/out -G Ninja -DCMAKE_BUILD_TYPE=Release
ninja -C ../../drum-kit-build/out
```

`tools/make-table.js` writes `source/kit_table.h` (the pieces and sliders) from `drums.js`; run it when a slider is added or changed. The build runs Steinberg's validator on the plugin. The result is `../../drum-kit-build/out/VST3/Release/KniftyDrums.vst3`.

To install, copy that folder to `%LOCALAPPDATA%\Programs\Common\VST3` (your own VST3 folder, no admin needed) or to `C:\Program Files\Common Files\VST3` (needs admin). Keep it in one of the two, not both. Then write the presets into your Documents folder:

```
node tools/make-presets.js "%USERPROFILE%/Documents/VST3 Presets/Knifty/Knifty Drums"
```

Two notes for MinGW, both handled in `CMakeLists.txt`: Steinberg's validator needs `-municode`, and the SDK's tools are linked `-static` so they don't pick up another program's MinGW runtime DLLs. The engine is compiled with `-ffp-contract=off` so it adds and multiplies exactly as the JS does.

## Testing

```
node test/port_test.js ../../drum-kit-build/out/bin/port_test.exe
node test/plugin_test.js ../../drum-kit-build/out/bin/offline_host.exe ../../drum-kit-build/out/VST3/Release/KniftyDrums.vst3 SCRATCH_FOLDER
```

`port_test` renders every take in C++ and in JS and compares them, for the built-in kit, every preset and some random settings. `plugin_test` plays notes through the built plugin with `offline_host`, the way a host does, and checks the sound against the JS engine: level, place, timing, the hat choke, round-robin, layers, a slider moved while playing, the seed, every preset file, real time, and 176,400 Hz.
