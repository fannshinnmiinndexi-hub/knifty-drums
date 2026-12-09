# Knifty Drums

English | [中文](README.zh.md)

<p>
  <a href="https://github.com/fannshinnmiinndexi-hub/knifty-drums/releases/latest"><img alt="Version 1.1.0" src="https://img.shields.io/badge/version-1.1.0-d97757?style=flat-square"></a>
  <img alt="VST3, Windows x64" src="https://img.shields.io/badge/VST3-Windows%20x64-3b82c4?style=flat-square">
  <img alt="Plays in the browser" src="https://img.shields.io/badge/browser-one%20page-3a9f6b?style=flat-square">
  <img alt="Synthesized, royalty-free" src="https://img.shields.io/badge/sound-synthesized%2C%20royalty--free-3a9f6b?style=flat-square">
  <a href="https://claude.com/claude-code"><img alt="Built with Claude Code" src="https://img.shields.io/badge/built%20with-Claude%20Code-d97757?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-7a7870?style=flat-square"></a>
</p>

A drum kit where every sound is made from sliders and a seed, not from recordings: kick, snare, side stick, closed and open hat, three toms, crash and ride. For the browser and for Cubase, on one engine. Sister of [Knifty Guitar](https://github.com/fannshinnmiinndexi-hub/knifty-guitar) and [Knifty Harmonies](https://github.com/fannshinnmiinndexi-hub/knifty-harmonies).

<img alt="The page: ten pads, the 16-step sequencer playing the Pocket pattern, and the Kick's sliders: Level, Tune, Decay, Punch, Click, Edge, Scatter, Sympathy" src="docs/images/page.png">

## Listen

Click to play in the browser. Four of the built-in patterns, four bars each, with the built-in kit and seed: the kit's own synthesized sound (the plugin's sound), no recordings, rendered offline by `drums.js` itself.

| Pattern | |
|---|---|
| Pocket, 96 BPM | [pocket.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/pocket.mp3) |
| Four on the floor, 122 BPM | [four-on-the-floor.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/four-on-the-floor.mp3) |
| Half-time shuffle, 88 BPM | [half-time-shuffle.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/half-time-shuffle.mp3) |
| Bossa, 126 BPM | [bossa.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/bossa.mp3) |

## What it does

- **Every piece is a synth** with its own sliders (the Kick has Tune, Decay, Punch, Click, Edge, Scatter, Sympathy and more under More), 107 in all. The **seed** decides every fixed pitch in the kit; **Dice** tries another.
- **Round-robin** plays a different take on each repeat, and **Velocity layers** give soft hits their own softer sound, as sampled kits do. Turn them off to hear what they add.
- **35 presets** set the whole kit at once. **Roll** nudges a piece at random and **Back** undoes it.
- **Real** (under More, on the page) puts a recorded hit under a piece's own sound, from one of three free kits. The plugin has no recordings.
- **A 16-step sequencer** with 12 patterns, tempo and swing; pads by mouse (high is hard, low is soft), keys A S D F G H J K L ; or a MIDI keyboard.

## In the browser

Open `index.html`. Click a pad, or press Space to start the pattern.

## In Cubase

Download `KniftyDrums-v1.1.0-win64.zip` from [the latest release](https://github.com/fannshinnmiinndexi-hub/knifty-drums/releases/latest), unzip, and put `KniftyDrums.vst3` in `%LOCALAPPDATA%\Programs\Common\VST3` (no admin needed) or `C:\Program Files\Common Files\VST3`. Add an instrument track with **Knifty Drums** (vendor Knifty, category Drum). The pieces are on the General MIDI drum notes (kick 36, snare 38, closed hat 42, open hat 46, and so on). The window is the page itself; every slider is a plugin parameter. Building it, the note map and the presets: [`vst3/README.md`](vst3/README.md).

## Files

- `index.html`, `app.js`: the page. `drums.js`: the kit, the engine both the page and the plugin use. `patterns.js`, `presets.js`: the patterns and presets
- `packs/`: the recorded hits for the Real slider, one small script per piece and kit, made by `make-packs.js` from `samples/`
- `samples/`: the licences of the three recorded kits and `MANIFEST.md`, the URL of every file. The recordings themselves (180 MB) are not in the repository; download them from those URLs to rebuild `packs/`
- `vst3/`: the plugin. `source/drums.h` is `drums.js` ported line by line (largest difference 3e-8); `test/` the checks

## Licence

The code is under the MIT licence, in `LICENSE`. The plugin's sounds are synthesized, so music made with Knifty Drums is yours and nothing is owed.

The recorded kits behind the page's Real slider, in `packs/`:

- **Big Rusty Drums** and **Virtuosity Drums** ([sfzinstruments](https://github.com/sfzinstruments)): CC0 1.0, licence files in `samples/`.
- **The Open Source Drum Kit**: public domain by its maker's word, in a [2010 KVR forum post](http://www.kvraudio.com/forum/viewtopic.php?t=277132). It has no licence file, which is weaker than one.

The build uses Steinberg's VST3 SDK (MIT) and Microsoft's WebView2 SDK (BSD), which are not included. VST is a registered trademark of Steinberg Media Technologies GmbH.
