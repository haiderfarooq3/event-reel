# event-reel

Give it a real event and it makes a narrated 3D video about it. It reads the primary sources, pulls real photos and film from free public archives, writes a 60 to 180 second script, voices it, builds the story around the facts in 3D, and renders vertical and wide cuts.

The 3D shots are built in code: the vehicle, the place, the instruments, a cutaway, a hologram, a map. The real pictures from the time drop in as tilted prints with their credit typed on the print. A small data pill under the captions shows the number the story turns on, in both unit systems (248,655 MI | 400,171 KM).

It's a free Claude Code skill. No paid APIs, no API keys, no stock footage. Everything runs on your own computer: three.js builds the shots, headless Chromium renders them, Phonon (a small voice model) speaks the script, whisper.cpp times every word, and ffmpeg makes the MP4. Archive search uses the free public APIs of NASA, Wikimedia Commons, the Library of Congress, the US National Archives and the Internet Archive.

![shots from the example](docs/strip.jpg)

Demo: a 90 s Short about Apollo 13, made with this skill from `examples/apollo13`. The first 22 seconds are in [docs/demo.mp4](docs/demo.mp4).

Demo Short: [Apollo 13](https://youtube.com/shorts/YMtO5agrfVM) (public from December 9, 2026).

Write-up: https://haiderfarooq.dev/blog/event-reel-real-history-stories-in-code

## What you get

- Vertical (1080x1920) and wide (1920x1080) video from the same piece, 30 fps, about -14 LUFS, with an SRT and a credits file
- Archive search with licence filtering: public domain, CC0, CC BY and CC BY-SA only. Every item keeps its title, author, licence and source in `media/credits.json`, and the render writes the credit block for your description. Films stay online; you scan them on a contact sheet and cut the few seconds you need.
- Real photos and film shown as prints with the credit typed on them, over a blurred and dimmed 3D shot
- Vehicles with moving parts: a jet (two or four engines, generic livery, gear, flaps, spinning fans), a three-stage moon rocket with flame, a command and service module (with a damaged variant and the tanks inside), a lunar lander, a re-entry capsule with plasma, parachutes and a flotation collar, a recovery ship
- Places: a procedural city (window-tiled buildings, rooftop tanks, solar heaters, aerials, trees, streets, night windows), terrain and hills, a runway, a rooftop set, a control room with consoles, screens and seated people
- Earth and Moon from NASA imagery, satellite map crops from NASA GIBS, or a drawn atlas from Natural Earth, with routes, moving icons, pins and labels
- Instrument close-ups: round and tape gauges with live needles, panels, guarded toggle switches, warning lamps, a hand that reaches and flips a switch, throttle levers, CRT screens
- Cutaways: x-ray glass, glowing parts, rings, airflow lines, fire, smoke, sparks, explosions and venting gas
- Holograms: teal wireframe cities and planets, traced paths, a gold vehicle
- Word-synced captions (each word lights up as it's spoken), the data pill with 18 unit pairs, date stamps, a drawn newspaper clipping card
- An original score (tension, drive, drop, lift, calm) and sound effects (whooshes, booms, alarms, switch clicks, radio beeps, static, wind, rumble), all synthesized at render time
- A check step for the Shorts safe zone, text overlaps, archive licences and frames that don't render the same twice

## Install

```
git clone https://github.com/haiderfarooq3/event-reel ~/.claude/skills/event-reel
cd ~/.claude/skills/event-reel
npm install
npx playwright install chromium
node bin/event-reel.mjs voice --setup
```

The last line installs the narrator, Phonon, once (free, about 100 MB with its model; it needs Python 3.9 or newer). Then get:

- whisper.cpp: `whisper-cli` on your PATH (or `WHISPER_CLI`) and `ggml-base.en.bin` in `~/.cache/whisper/` (or `WHISPER_MODEL`)
- ffmpeg on your PATH
- Optional, for the older Kokoro voices and lines that aren't in English: `pip install kokoro-onnx soundfile`, and `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases) into `~/.cache/kokoro/models/` and `~/.cache/kokoro/voices/` (or set `KOKORO_DIR`)

Check it all with:

```
node ~/.claude/skills/event-reel/bin/event-reel.mjs doctor
```

## Use

In Claude Code, ask for it: "make an event-reel about the Gemini 8 emergency". Or by hand:

```
ER="node ~/.claude/skills/event-reel/bin/event-reel.mjs"
$ER new pieces/gemini8                              # a 4-shot starter (or --from apollo13)
$ER research pieces/gemini8 "Gemini 8"              # facts.md: summary, primary sources, claim table
$ER archive pieces/gemini8 "Gemini 8" --list        # free photos and film, licence-filtered
$ER archive pieces/gemini8 --get 1,4,9              # download picks + media/credits.json
# write the script in pieces/gemini8/voice/script.json, then:
$ER voice pieces/gemini8                            # Phonon voice + whisper.cpp word times
# write pieces/gemini8/story.js (one scene per line), then:
$ER still pieces/gemini8 late sheet.png --scale 0.2 --cols 10
$ER check pieces/gemini8
$ER render pieces/gemini8 gemini8.mp4               # 9:16
$ER render pieces/gemini8 gemini8-wide.mp4 --format 16:9
```

A scene is a few lines of JavaScript:

```js
scenes.record = (S) => { // "On the far side of the Moon they are 248,655 miles from Earth..."
  S.look('space');
  S.moon({ radius: 220, at: [-30, -240, -330] });
  const v = S.vehicle('stack', { face: -70 });
  v.slide({ from: [-2, 0.4, 1.5], to: [2, -0.3, -1.5] });
  S.cam.frame({ center: () => v.pos(), radius: 11, dir: [0.55, 0.12, 1], fill: 0.62 });
  S.pill({ label: 'Dist', keys: [[0, 235000], [S.end('miles'), 248655]], conv: 'mi>km' });
};

scenes.problem = (S) => { // "Houston, we've had a problem here."
  S.controlRoom({ rows: 4, perRow: 6 });
  S.photo({ id: 'nasa-s70-34902', note: 'MISSION CONTROL, APRIL 14, 1970', mono: true });
  S.sfx('quindar'); S.sfx('static', { dur: 1.6 });
};
```

See [SKILL.md](SKILL.md) for the whole kit, [references/breakdown.md](references/breakdown.md) for the shot-by-shot grammar of the genre, and [examples/apollo13/](examples/apollo13/) for a full 30-shot story with its claim-by-claim fact sheet.

## Archive media: what is allowed

- Only public domain, CC0, CC BY and CC BY-SA. US government works (NASA, NTSB, the military, the Library of Congress items marked "no known restrictions") are ideal.
- Never TV news footage, news agency photos (AP, Reuters, Getty, AFP, UPI), other creators' videos, or newspaper scans still under copyright. They cause Content ID claims. The search drops anything credited to agencies, broadcasters or stock libraries, but look at every film before you cut from it: some government compilations include network TV overlays.
- Credit everything. `event-reel credits <piece>` prints the block for your description; the render writes one with only the items that video shows.
- The example keeps `media/credits.json` but not the files. Run `event-reel archive examples/apollo13 --restore` after copying it to fetch them again.
- If an event has no usable free media, the skill says so and you build the story from drawn stand-ins: 3D sets and a clipping card with a made-up masthead.

## The voice

The narrator is [Phonon](https://huggingface.co/gradium/phonon-31m-en), a small open voice model that runs on your own CPU. It reads English only. The model and its voices are Apache 2.0, so you can use them in paid work too.

- `Miles`: drops low and comes back up. For stories, twists, how things work
- `Preston` (the default here): low, steady, clear. For facts, numbers, news, documentary
- `Juniper`: a warm woman's voice. For gentle and personal stories
- `Sterling`: a showman. For old newsreels, ads
- `Micah`: bright and quick. For light, funny videos

Pick one with `--voice Preston`, or put `"voice": "Preston"` at the top of `voice/script.json`. The older Kokoro voices still work: name one (`--voice am_michael`) or add `--engine kokoro`. A script that already names a Kokoro voice keeps it. A line that isn't in English goes to Kokoro too, which reads it with English sounds.

## Tested on

- Windows 11, Intel Iris Xe, Node 26: about 57 ms a frame on the GPU (ANGLE/D3D11). The 90 s example renders in about 3.5 minutes per format with 3 workers.
- For the Kokoro voices on Windows: if `python` doesn't have kokoro-onnx, point `KOKORO_PY` at one that does. Run the commands from PowerShell; Git Bash is not needed.
- macOS: Chromium uses Metal. Headless WebGL may fall back to software rendering, which is correct but slower. `doctor` tells you which one you got.
- loc.gov sometimes answers scripts with a bot check. The search then skips it and says so; Wikimedia Commons mirrors many of its public-domain photos.

## What it can't do yet

- The 3D is stylized and procedural. It won't look like a game engine with scanned cities and realistic people; free photorealistic city tiles need a paid account, so they are not used.
- People are simple figures. Hands are simple too: fine for a switch flip, not for a close-up of a face.
- Satellite maps come from NASA's global mosaics (500 m per pixel). Street-level detail needs your own drawn map.

## License

MIT. See [CREDITS.md](CREDITS.md) for the fonts, map data, NASA imagery and open source pieces it uses.

Want one made for your product or channel instead? [Pick a style and say what it's for](https://haiderfarooq.dev/content?style=event-reel#start). Or ask for [a style of your own](https://haiderfarooq.dev/content?style=own#start), as finished videos or as a skill like this one.
