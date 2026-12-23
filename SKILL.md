---
name: "event-reel"
description: "Make a narrated 3D re-telling of a real event (a near-disaster, a rescue, a first flight, a launch) with real archive photos and film dropped in as tilted prints, a live data pill with both unit systems, instrument close-ups, cutaways, a map flyover, hologram scenes and word-synced captions. It researches the event from primary sources, pulls public-domain and free-licence media from NASA, Wikimedia Commons, the Library of Congress, the US National Archives and the Internet Archive (with credits), voices the script with Phonon or Kokoro, and renders 9:16 and 16:9 with three.js, whisper.cpp and ffmpeg. Free and local, no paid APIs or keys. Use when the user wants an event story video, a 'the day X almost went wrong' short, an aviation or space incident told in 3D, or this archive-plus-3D documentary style."
argument-hint: "[event] [9:16 | 16:9]"
---

# event-reel

You make 60-180 s videos that re-tell one real event. Most shots are small 3D sets built in code (the vehicle, the place, the instruments, a cutaway, a hologram, a map), and the real pictures from the time appear as tilted prints with their credit typed on the print. A data pill under the caption shows the number the story turns on, in both unit systems. The voice is the clock: one shot per spoken line, more if you split a line on a word.

Everything runs through `bin/event-reel.mjs` in this skill folder. Call it `ER="node <this skill dir>/bin/event-reel.mjs"`. Pieces live in the user's project, e.g. `<project>/pieces/<name>/`. Read `references/breakdown.md` once (the genre's grammar) and look at `examples/apollo13/story.js` before writing a story.

## 0. Setup check
`$ER doctor` checks Node, ffmpeg, Playwright + Chromium, three.js, whisper-cli + model, the narrator, the archive APIs and whether WebGL runs on the GPU. No Phonon yet? `$ER voice --setup` installs it once (free, Python 3.9 or newer). The older Kokoro voices are optional: set `KOKORO_PY` to a Python that has `kokoro-onnx` and `soundfile` if `python` on PATH doesn't.

## 1. Research (facts first)
- `$ER new <project>/pieces/<name>` copies the starter (`--from apollo13` copies the full example).
- `$ER research <piece> "<event>"` writes `facts.md`: an encyclopedia summary as a lead (not a source), the article's own reference links sorted into primary-looking (agency, board, archive, museum) and secondary, and empty claim tables.
- Read the primary source yourself (official report, agency history, transcript, museum page) and two reliable sources (encyclopedia, museum, university, newspaper of record). Fill the claims table: every line of the script maps to a claim with three sources. When sources disagree, use the safer number or cut the claim. Check whether a record still stands (dates move on).

## 2. Archive media (public domain and free licence only)
- `$ER archive <piece> "<event>" --list` searches NASA Image and Video Library, Wikimedia Commons, the Library of Congress, the US National Archives and the Internet Archive (`--sources` to pick; `--video` adds film; `--years 1969-1971` narrows). Flickr Commons needs a free `FLICKR_API_KEY` and is skipped without one.
- It keeps only public domain, CC0, CC BY and CC BY-SA, and drops anything credited to news agencies, broadcasters or stock libraries. `--get 3,7,12` (or `--get nasa:S70-36485`) downloads, resizes to 1600 px and records title, author, licence, source URL and download URL in `media/credits.json`.
- Film stays online: `--scan <id> --every 15` makes a contact sheet with timestamps, `--clip <id> <start> <seconds> --name <id>` cuts a few seconds into frames (ffmpeg reads only those seconds from the remote file). Look at the sheet: skip anything with TV network overlays, logos or lower-thirds, press-conference TV feeds and other creators' work. Agency camera footage is fine.
- `$ER basemap <piece> lon0,lat0,lon1,lat1 --layer relief|bluemarble|modis --name <id>` saves a NASA satellite crop for a map shot.
- `$ER credits <piece>` prints the description credit block. If nothing usable exists, say so in the description and use drawn stand-ins: `S.clipping` with your own text, 3D sets.
- Never use TV news footage, agency photos (AP, Reuters, Getty, AFP, UPI), other creators' videos, or newspaper scans still under copyright. These cause Content ID claims.

## 3. Script
- Hook first: a question with the stakes and a number ("How do you get three men home from 200,000 miles away...?"). Then date and place, the one technical idea the story needs (explain it before it matters), the failure, each complication with a number, the turn, a real ending (what happened to the people, what changed).
- Plain words, short sentences, about 2.6-3 words a second. 60-90 s is 160-230 words; 3 minutes is about 450.
- Write digits in `text` (they show in the captions and the pill) and the spoken form in `say`. Fix names the narrator mispronounces by rewording `say` ("Swygurt", "Luh-vell"); keep `text` exactly what is spoken.
- `voice/script.json`: `{ "lead": 0.3, "tail": 1.4, "lines": [{ "id": "hook", "text": "...", "say": "...", "after": 0.4, "speed": 1.0 }] }`. A line id can't be `voice`.

## 4. Voice + timing
`$ER voice <piece> [--voice Preston] [--speed 1.15]`: one take per line, joined, then whisper.cpp times every word one line at a time. Aim for 95%+ words heard. Re-voice a line that reads faster than ~3.5 words a second at `"speed": 1.0` and redo it with `--only id1,id2`.
- **The narrator** is Phonon, a small voice model that runs on the CPU and reads English only. The default here is `Preston` at speed 1.15: steady and clear, like a documentary. Others: `Miles` (drops low and comes back up: stories, twists, how things work), `Juniper` (a warm woman's voice: gentle and personal stories), `Sterling` (a showman: old newsreels, ads), `Micah` (bright and quick: light, funny videos). Pick one with `--voice`, or put `"voice": "Juniper"` at the top of script.json; a line can have its own `"voice"` and `"speed"`. Phonon reads a year the way people say it (1849 is "eighteen forty-nine"); for a count, write 1,849 with the comma.
- **One line again:** `--only id1` keeps the voice of the lines around it, and `--seed 2` gives another reading. Put `"seed": 2` on that line in script.json to keep that reading when the whole script is read again.
- **Kokoro** still reads when a script or `--voice` names a Kokoro voice (`am_michael`, `af_heart`, `bm_george` ...), with `--engine kokoro`, when a line isn't in English (Kokoro then reads it with English sounds), and when Phonon isn't installed.

## 5. Scenes
Write `story.js` in the piece folder: `scenes.<line id> = (S) => { ... }`. Cut again inside a line with `split(lineId, word, n, newKey)`. Every shot needs a look, a subject that moves or changes, a moving camera, and (when a number is spoken) a pill.

- **Look:** `S.look(name, overrides)`: `day, haze, overcast, sunset, dusk, night, studio` (blue gradient for cutaways), `space` (stars, hard sun), `holo` (near black), `interior`. Override `sun, top, horizon, exposure, sunI, hemi, fog`. `S.ground(kind)`: scrub, sand, grass, tarmac, concrete, dirt, snow, deck, water. `S.ocean({ amp, deep, shallow })`. `S.bloom(strength, radius, threshold)`, `S.exposure(k)`, `S.motionBlur(samples, shutter)` for fast passes.
- **Vehicles:** `S.vehicle(kind, opts)` returns `{ group, parts, pos(), fly({ path, t0, t1, bank, roll, pitch }), slide({ from, to }) }`. Kinds: `jet` (`engines: 2|4`, `gear: 0..1 | t=>k`, `flaps`, generic `livery: { body, belly, stripe, stripe2, tail, name, emblem }`), `rocket` (`fire: 0..1 | t=>k`), `csm` (`damaged`, `inside`), `lm`, `stack` (csm + lm docked), `capsule` (`heat`, `chutes`, `scorched`, `collar`, `beacon`), `ship`. New kinds go in `engine/kit/vehicles.js` (`KINDS.train = (S, o) => ({ root, parts })`).
- **Places:** `S.city({ size, style: 'med'|'us'|'tower'|'old', styleOverride, density, block, street, clear, night, wire })` (instanced buildings with tiled windows, rooftop tanks, solar heaters, aerials, trees, streets), `S.terrain({ size, height, hills, flat })`, `S.runway()`, `S.rooftop()`, `S.building()`, `S.controlRoom({ rows, perRow, wall, act, lights })`.
- **People:** `S.crowd({ count, area | at + radius, lookAt, act: 'look'|'point'|'cheer'|'idle', sit })` (instanced figures), `S.human({ outfit, act })` for one hero figure.
- **Space:** `S.earth({ radius, at, face: [lon, lat], spin })` (NASA Blue Marble), `S.moon()` (NASA LRO), `S.stars()`.
- **Maps:** `S.map({ bbox, image | style: 'atlas', width, brighten, lift, routes: [{ path: [[lon, lat]...], icon: 'plane'|'ship'|'capsule'|'dot', from, to, dashed }], pins, labels })` returns `{ xy(lon, lat, h), view(lon, lat, dist, tilt, heading) }`.
- **Instruments:** `S.panel({ w, h, labels, boxes, details })`, `S.gauge({ style: 'round'|'square'|'tape', min, max, major, minor, numberStep, label, unit, value: [[time|word, v]...], bug, ranges })`, `S.toggle({ flip: word, guard, label })`, `S.light({ text, on, blink })`, `S.hand({ path, t0, t1, aim, push, pose })`, `S.levers({ n, value })`, `S.screen({ image | draw })`.
- **Cutaways and effects:** `S.xray(obj, { keep, glow })`, `S.ring()`, `S.airflow()`, `S.fire()`, `S.smoke()`, `S.sparks()`, `S.burst()`, `S.vent()`, `S.flash()`, `S.fade()`.
- **Hologram:** `S.holo(obj, { color })`, `S.holoGlobe()`, `S.grid()`, `S.trace({ path, from, to })`, `S.city({ wire: { color } })`.
- **Camera:** `S.cam.frame({ center, radius, dir, dirTo, fill, fillTo })` keeps a subject the same size in 9:16 and 16:9; also `set, move, keys, orbit, track, push, pan, path`, `.shake(a, { when })`.
- **Overlays:** `S.photo({ id, note, tilt, zoom, fx, fy, mono, kind: 'full' })` (a print with its credit typed on it, the 3D shot blurred behind), `S.clipping({ masthead, date, head, sub, photo })` (made-up masthead, real headline text), `S.pill({ label, value, conv: 'ft>m'|'mi>km'|'mph>kmh'|'kt>kmh'|'f>c'|'psi>kpa'|..., keys, to, color, cont })`, `S.label(text, { on, sub, pin })`, `S.stamp('April 13, 1970')`, `S.callout()`.
- **Sound:** `S.sfx(name, { at, gain, dur })`: whoosh, boom, hit, thud, click, alarm, quindar, static, rumble, wind, jet, splash, beep, hiss, crowd, cheer, tick, type, riser. Score moods per line in `piece.json`: `"music": { "sections": [{ "at": "hook", "mood": "tension" }, { "at": "turn", "mood": "lift" }] }` (tension, drive, drop, lift, calm).
- **Time:** `S.at('word')`, `S.end('word')`, `S.dur`, `S.every((t) => ...)`, `S.late(...)`. Deterministic: seeded `S.core.RNG(...)`, never `Math.random()`.

## 6. Check, compare, render
- `$ER still <piece> early|late|shots sheet.png --scale 0.2 --cols 10` (15%, 88%, 60% into every shot). Look at every shot in both formats. Put stills next to the reference look and fix what reads cheap: subject too small or cut off, text on the subject, flat lighting, a camera that doesn't move.
- `$ER check <piece>` must say `text: PASS` and `deterministic: true`. It also fails if a shown photo is missing from `media/credits.json` or has a licence other than public domain, CC0, CC BY or CC BY-SA.
- `$ER render <piece> out.mp4 [--format 16:9]`: 1080x1920 (or 1920x1080), 30 fps, H.264 + AAC at -14 LUFS, plus `out.srt` and `out.credits.txt` (only the archive items this video shows). Deletes the frame cache. About 60 ms a frame on an Intel laptop GPU.
- You can't hear the mix. Say so and ask the user to listen once.

## 7. Deliver
The MP4 and SRT paths, the sheet, the check numbers, the weakest shot, `facts.md` (the claim table and sources) and the credit block for the description. Say in the description that the 3D scenes are drawn, and which pictures are real. Never post anywhere without the user's go-ahead.

## Rules that keep it clean
- Generic liveries only: no airline names or logos, no agency logos, no Olympic rings or other trademarks on models.
- Models are procedural (built in code). If you add a downloaded model, it must be CC0 and listed in NOTICE.md.
- Music and sound effects are synthesized at render time. Don't add tracks unless they are CC0 or public domain.
- Never present a 3D shot as footage. Real pictures always carry their credit on the print.
