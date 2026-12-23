# Credits and licences

event-reel is MIT licensed (see LICENSE). This file lists every asset it bundles or downloads, with its licence.

## Open source it uses (not bundled)

- three.js (MIT), installed by `npm install`. The renderer uses its `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`, `RoomEnvironment` and `RoundedBoxGeometry` add-ons.
- Playwright (Apache-2.0), installed by `npm install`, drives headless Chromium.
- Phonon, installed separately, for the voice: the `phonon-31m-en` model and its voices by Gradium (Apache-2.0, https://huggingface.co/gradium/phonon-31m-en and https://huggingface.co/gradium/phonon-voices) and the `ptts` package that runs them (MIT or Apache-2.0, https://github.com/gradium-ai/xn-ptts). Only this English 31m model: Gradium's other sizes are CC BY-NC.
- Kokoro (kokoro-onnx, MIT; Kokoro-82M weights, Apache-2.0), installed separately, optional, for the older voices and lines that aren't in English.
- whisper.cpp (MIT), installed separately, for word timing.
- ffmpeg (LGPL/GPL builds), installed separately, for encoding and film clips.

## Bundled assets

| file | what | licence and credit |
|---|---|---|
| `engine/fonts/Barlow-*.ttf`, `BarlowCondensed-*.ttf` | captions, data pill, labels | SIL Open Font License 1.1, Copyright 2017 The Barlow Project Authors (`engine/fonts/Barlow-OFL.txt`) |
| `engine/fonts/PlayfairDisplay-Variable.ttf` | clipping subheads | SIL Open Font License 1.1, Copyright 2017 The Playfair Display Project Authors (`engine/fonts/Playfair-OFL.txt`) |
| `engine/fonts/UnifrakturMaguntia-Book.ttf` | made-up newspaper mastheads | SIL Open Font License 1.1, Copyright (c) 2010 j. 'mach' wust, (c) 2009 Peter Wiegel (`engine/fonts/Unifraktur-OFL.txt`) |
| `engine/fonts/SpecialElite-Regular.ttf` | typed credit strips on prints | Apache License 2.0, Astigmatic (`engine/fonts/SpecialElite-LICENSE.txt`) |
| `engine/data/land.js`, `lakes.js`, `rivers.js` | drawn atlas maps | Natural Earth 1:50m, public domain (naturalearthdata.com), rounded and thinned |
| `engine/textures/earth-2k.jpg` | Earth | NASA Blue Marble Next Generation (NASA Earth Observatory), served by NASA EOSDIS GIBS. Public domain (NASA imagery is not copyrighted). |
| `engine/textures/moon-2k.jpg` | Moon | NASA Scientific Visualization Studio CGI Moon Kit (LRO LROC colour map), public domain |

## Models, music and sound

- Every 3D model is built in code from primitives: the jet, rocket, spacecraft, capsule, ship, buildings, city, people, panels, gauges, switches and the hand. No downloaded models. If you add one, it must be CC0 (for example Kenney, Quaternius, Poly Pizza items marked CC0, NASA 3D Resources) and listed here.
- Liveries and emblems are made up. No airline, agency or event logos.
- The score and every sound effect are synthesized at render time from oscillators and seeded noise. No samples.

## Code that came from earlier skills

- The runtime, camera, renderer and voice tools started from maker-bench, cel-story and silver-reel (MIT, Haider Farooq): `tools/render.mjs`, `tools/server.mjs`, `tools/align.mjs`, `tools/voice.mjs`, `tools/kokoro_lines.py`, parts of `engine/runtime.js`, `engine/kit/core.js` and `engine/kit/human.js`. `tools/voice.mjs` was adapted from the MIT-licensed animate skill by cth9191 (https://github.com/cth9191/animate), Copyright (c) 2026 cth9191.

## Archive media (downloaded per video, never committed)

`event-reel archive` saves photos and film frames into each piece's `media/` folder and records title, author, licence, source URL and download URL in `media/credits.json`. Only public domain, CC0, CC BY and CC BY-SA are kept. The render writes `<name>.credits.txt` with the items that video shows, for the description.

Sources searched: NASA Image and Video Library (images.nasa.gov), Wikimedia Commons, Library of Congress (loc.gov), US National Archives catalog, Internet Archive, Flickr Commons (needs a free key). Satellite map crops come from NASA GIBS (public domain).

The Apollo 13 example's photos and film are NASA works in the public domain; its `media/credits.json` lists each one with its NASA source page. Its facts and sources are in `examples/apollo13/facts.md`.
