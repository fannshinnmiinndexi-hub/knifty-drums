# Knifty Drums

[English](README.md) | 中文

<p>
  <a href="https://github.com/fannshinnmiinndexi-hub/knifty-drums/releases/latest"><img alt="版本 1.1.0" src="https://img.shields.io/badge/version-1.1.0-d97757?style=flat-square"></a>
  <img alt="VST3，Windows x64" src="https://img.shields.io/badge/VST3-Windows%20x64-3b82c4?style=flat-square">
  <img alt="可在浏览器中演奏" src="https://img.shields.io/badge/browser-one%20page-3a9f6b?style=flat-square">
  <img alt="合成音色，免版税" src="https://img.shields.io/badge/sound-synthesized%2C%20royalty--free-3a9f6b?style=flat-square">
  <a href="https://claude.com/claude-code"><img alt="用 Claude Code 构建" src="https://img.shields.io/badge/built%20with-Claude%20Code-d97757?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT 许可" src="https://img.shields.io/badge/license-MIT-7a7870?style=flat-square"></a>
</p>

一套鼓，每个声音都由推子和一个随机种子生成，而不是来自录音：底鼓、军鼓、边击、闭镲、开镲、三个通鼓、吊镲和叮叮镲。浏览器和 Cubase 都能用，共用同一个引擎。姊妹项目：[Knifty Guitar](https://github.com/fannshinnmiinndexi-hub/knifty-guitar) 和 [Knifty Harmonies](https://github.com/fannshinnmiinndexi-hub/knifty-harmonies)。

<img alt="页面：十个打击垫，正在播放 Pocket 节奏型的 16 步音序器，以及底鼓的推子：Level、Tune、Decay、Punch、Click、Edge、Scatter、Sympathy" src="docs/images/page.png">

## 试听

点击即可在浏览器中播放。四个内置节奏型，每个四小节，使用内置鼓组和种子：都是鼓组自己合成的声音（也就是插件的声音），没有录音，由 `drums.js` 自己离线渲染。

| 节奏型 | |
|---|---|
| Pocket，96 BPM | [pocket.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/pocket.mp3) |
| Four on the floor，122 BPM | [four-on-the-floor.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/four-on-the-floor.mp3) |
| Half-time shuffle，88 BPM | [half-time-shuffle.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/half-time-shuffle.mp3) |
| Bossa，126 BPM | [bossa.mp3](https://raw.githubusercontent.com/fannshinnmiinndexi-hub/knifty-drums/main/docs/audio/bossa.mp3) |

## 功能

- **每件鼓都是一个合成器**，有自己的推子（底鼓有 Tune、Decay、Punch、Click、Edge、Scatter、Sympathy，More 里还有更多），一共 107 个。**种子**决定鼓组里每个固定音高；**Dice** 换一个种子试试。
- **Round-robin** 让每次重复敲击都是不同的一次演奏，**Velocity layers** 让轻击有自己更柔和的声音，和采样鼓组一样。关掉它们就能听出它们带来了什么。
- **35 个预设**一次设定整套鼓。**Roll** 随机微调一件鼓，**Back** 撤销。
- **Real**（在页面的 More 里）会在某件鼓自己的声音下面垫一个真实录音，来自三套免费鼓组之一。插件里没有任何录音。
- **16 步音序器**，带 12 个节奏型、速度和摇摆；可以用鼠标敲打击垫（点得越高越重，越低越轻）、键盘 A S D F G H J K L ; 或 MIDI 键盘。

## 在浏览器中

打开 `index.html`。点击打击垫，或按空格键开始播放节奏型。

## 在 Cubase 中

从[最新版本](https://github.com/fannshinnmiinndexi-hub/knifty-drums/releases/latest)下载 `KniftyDrums-v1.1.0-win64.zip`，解压后把 `KniftyDrums.vst3` 放进 `%LOCALAPPDATA%\Programs\Common\VST3`（不需要管理员权限）或 `C:\Program Files\Common Files\VST3`。新建一条乐器轨，选择 **Knifty Drums**（厂商 Knifty，类别 Drum）。各件鼓按 General MIDI 鼓音符排列（底鼓 36、军鼓 38、闭镲 42、开镲 46，以此类推）。插件窗口就是这个页面本身，每个推子都是一个插件参数。构建方法、音符表和预设：见 [`vst3/README.md`](vst3/README.md)（英文）。

## 文件

- `index.html`、`app.js`：页面。`drums.js`：鼓组，也是页面和插件共用的引擎。`patterns.js`、`presets.js`：节奏型和预设
- `packs/`：Real 推子用到的录音，每件鼓、每套鼓组一个小脚本，由 `make-packs.js` 从 `samples/` 生成
- `samples/`：三套录音鼓组的许可文件，以及 `MANIFEST.md`（每个文件的下载地址）。录音本身（180 MB）不在仓库里；要重建 `packs/`，请从这些地址下载
- `vst3/`：插件。`source/drums.h` 是 `drums.js` 的逐行移植（最大差异 3e-8）；`test/` 是检查

## 许可

代码使用 MIT 许可，见 `LICENSE`。插件的声音全部是合成的，所以用 Knifty Drums 做的音乐归你所有，无需支付任何费用。

页面上 Real 推子背后的录音鼓组，在 `packs/` 中：

- **Big Rusty Drums** 和 **Virtuosity Drums**（[sfzinstruments](https://github.com/sfzinstruments)）：CC0 1.0，许可文件在 `samples/` 中。
- **The Open Source Drum Kit**：作者在 [2010 年 KVR 论坛的一个帖子](http://www.kvraudio.com/forum/viewtopic.php?t=277132)里声明放入公有领域。它没有许可文件，这比有许可文件要弱一些。

构建时用到 Steinberg 的 VST3 SDK（MIT）和微软的 WebView2 SDK（BSD），两者不包含在本仓库中。VST 是 Steinberg Media Technologies GmbH 的注册商标。
