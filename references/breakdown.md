# Breakdown of the reference genre

event-reel was made after studying one 3-minute vertical reel frame by frame: a 3D re-telling of a 1978 airliner takeoff emergency, where a fully loaded jumbo jet loses an engine and crosses a city at rooftop height before it can climb. The reference itself is not part of this repo, and nothing from it (frames, audio, script, characters, livery, logos) is reused. These notes describe the genre's grammar so the skill can do its own version.

Measured on the 1080x1920, 30 fps file: 178.7 s, 56 shots (ffmpeg scene detection at 0.22 plus manual checks), 453 spoken words, -14.1 LUFS integrated, loudness range 3.2 LU.

## Story shape

| time | beat | what the viewer learns |
|---|---|---|
| 0-15 s | hook | a question with the stakes in it ("how do you save a full jet that can't climb, over a city?"), a number (people on board) and a promise (the captain is about to break the one rule he was trained never to break) |
| 15-34 s | setup | date, place, temperature, the vehicle and its load, and the one technical idea the story depends on (here: water sprayed into the engines for extra thrust), explained with a cutaway before it matters |
| 34-41 s | the person | the captain's name and years of experience, with a period photo |
| 41-49 s | the bang | the failure, the point of no return, the first broken rule |
| 49-75 s | complications | each one gets a number and a cutaway: drag from the gear doors, a light misread by the flight engineer, the boost switched off on the good engines |
| 75-112 s | obstacles | a hill cleared by a few feet (the gap is turned into a human unit: "one and a half people"), then speed falling below the safe number, and the counter-intuitive fix (nose down over the city) |
| 112-138 s | the city | neighbourhood names on a map, rooftop details snapping off, people in offices looking up, passengers taking photos, silence in the cockpit, a place picked to crash |
| 138-164 s | the turn | throttles forward, a headwind, speed climbing number by number, a slow turn out to sea, fuel dump, landing, "all of them are alive" |
| 164-179 s | coda | the simulator tried it again and crashed every time; the man who broke the rule flew another jet that evening |

Words per second: 2.5 overall, about 2.8 inside sentences. Long silences are used twice, 4.2 s before the city sequence and 3.1 s before the turn, and once for 1.1 s before a "but".

## Shot list (start time, type, camera)

| # | start | type | camera / content |
|---|---|---|---|
| 1 | 0.0 | danger highlight | jet shown as a glowing red silhouette over rooftops, birds |
| 2 | 2.5 | vehicle chase | low under the wing, burning engine, trees streaking past |
| 3 | 4.5 | vehicle over city | high oblique, jet banking low over white rooftops |
| 4 | 6.5 | cockpit POV | windshield filled by the city |
| 5 | 8.5 | x-ray studio | glass fuselage on a blue gradient, passengers as tiny figures, a scanning ring |
| 6 | 10.8 | prop close-up | the flight manual on the panel |
| 7 | 15.0 | archive full frame | period photo of the city |
| 8 | 17.0 | map | satellite map, city label, data pill with temperature |
| 9 | 20.3 | vehicle on ground | low angle by the wheels |
| 10 | 22.6 | x-ray studio | glowing liquid column (water tank) inside the ghost jet, pill with weight |
| 11 | 26.6 | x-ray studio | lines from tank to engines |
| 12 | 29.6 | cutaway | engine cross-section, glowing spray |
| 13 | 33.8 | archive print | the captain's portrait as a tilted print over the darkened cockpit |
| 14 | 38.0 | vehicle | takeoff roll with motion blur |
| 15 | 41.6 | failure | engine explodes, fire and sparks |
| 16 | 44.7 | vehicle | low angle at liftoff, gear starts up, pill altitude |
| 17 | 47.0 | hand close-up | hand on the gear lever |
| 18 | 49.6 | cutaway | gear doors open under the belly, orange airflow lines |
| 19 | 56.5 | archive print | interview clip inside the print, quote caption |
| 20 | 59.3 | instrument | warning lights and a gauge on a grey panel |
| 21-22 | 62.3 | x-ray studio | tanks highlighted, a red line to the dead engine |
| 23 | 68.0 | hand close-up | a finger flips two pump switches |
| 24 | 71.3 | x-ray studio | top view, exhaust plumes fade on the good engines |
| 25-27 | 75.0 | vehicle + POV | wide over the airport, chase over the town, cockpit view of the hill, pill altitude |
| 28 | 82.4 | measurement | flight recorder print, then a red heat-map with a measured gap ("9 FT / 2.7 M") |
| 29-31 | 89.5 | instrument | airspeed dial, yellow bug at the safe speed, needle falling, pill speed |
| 32 | 98.0 | danger highlight | a red ghost of the jet shows what would happen if he pulled up |
| 33-35 | 101.3 | cockpit + chase | yokes, then the jet nosing down over the city |
| 36 | 109.3 | archive print | interview clip, quote |
| 37 | 112.8 | map flyover | oblique satellite map, yellow track drawing behind a plane icon, neighbourhood labels |
| 38 | 114.8 | onlookers | a woman on a rooftop with laundry and water tanks, the jet passing overhead |
| 39-41 | 119.0 | onlookers | office workers look up, a jet fills the window, a passenger takes a photo |
| 42-43 | 127.9 | cockpit | crew from behind, silence; POV of the mountain |
| 44 | 133.2 | map | dashed line to the mountain with its label |
| 45 | 135.6 | archive print | interview clip |
| 46 | 138.1 | hand close-up | throttles shoved forward |
| 47 | 141.0 | airflow | blue lines under the wings (headwind) |
| 48 | 143.4 | instrument | airspeed rising |
| 49 | 146.6 | map | track turns away from the mountain |
| 50-51 | 150.3 | vehicle | banking left, then over the sea dumping fuel, pill altitude |
| 52 | 155.0 | map | loop back to the airport label |
| 53 | 156.9 | archive print | newspaper front page of the next day |
| 54 | 162.1 | hologram | teal wireframe city, red jet crashing in the simulator, orange impact ring; then a gold wireframe jet on black ("survived once") |
| 55 | 171.0 | archive print | period clip of the captain walking to a jet |
| 56 | 174.2 | ending | sunset, the jet flying away over the city |

Average shot 3.2 s. The cold open cuts every 2.0 s. No shot is a locked frame: every one dollies, orbits, chases or pushes in, and fast passes have motion blur.

## Shot types (what the skill has to make)

1. Vehicle hero: chase, low-angle pass, orbit, fly-by, wide establishing. Gear, doors, engine fire, smoke, fuel dump.
2. Place: a 3D city or terrain block with rooftop clutter (aerials, water tanks, laundry, solar heaters), trees, roads.
3. Map: oblique satellite-style basemap, white bold uppercase labels with a dark halo, a yellow route drawing behind a small vehicle icon, a red or orange dashed line for "where it was heading".
4. Instrument close-up: a dial with a needle and a yellow speed bug, warning lights, a guarded switch flipped by a finger, levers pushed by a hand.
5. Cutaway / x-ray: glass vehicle on a deep blue studio gradient, glowing internals (tank, engine core), airflow lines, a red highlight for the failed part.
6. Hologram: teal wireframe city on near-black, a red or gold vehicle, glowing impact ring.
7. Onlookers: people on rooftops, in offices, at windows, looking up or taking photos.
8. Archive print: a real period photo or a few seconds of period film inside a white print, tilted 3-5 degrees, over the dimmed, blue-tinted, blurred 3D scene.
9. Data pill: a live number under the caption with both unit systems.
10. Ending: golden sunset, the vehicle leaving.

## Caption and HUD rules

- Captions are sentence fragments of 2-6 words, sentence case, one line, white heavy sans with wide letter spacing and a soft dark shadow, centred at about 70% of the frame height. A new fragment cross-fades in over about 0.12 s and stays until the next one; captions often change on the same frame as the cut.
- Quotes from people are shown in quote marks.
- The data pill sits centred just under the caption (about 77% height). Navy fill, thin light border, a small leading glyph, the value in bold, the unit tiny, a divider, then the same value in the other unit system. It appears only while a number is part of the story and stays across cuts in the same phase; values change on the spoken number.
- Map labels are bold uppercase with a dark halo, placed next to the thing they name.
- Text never sits on top of the subject; the subject sits in the upper 60% of the frame.

## Look

- Daylight shots: neutral-warm sun, strong haze toward the horizon, soft shadows, slight bloom on highlights.
- Studio shots: deep blue vertical gradient, no floor, rim-lit glass materials.
- Danger: saturated red/orange. Simulation: teal lines. Survival: gold.
- Archive prints are the only places with real photos; everything else is 3D.

## Audio

- One male narrator, close and dry, calm but urgent; sentences end on falling pitch; numbers are spoken plainly.
- A continuous low bed (sub drone plus engine rumble) under the whole piece, so the gaps never go silent: the measured level in pauses is -16 to -19 dB RMS.
- Whooshes and low hits on cuts and reveals, wind and engine roar on vehicle shots, room tone in the office and cockpit.
- The bed drops out for the cockpit silence, then comes back under the turn.
- Mastered loud and even: -14 LUFS integrated, about 3 LU of loudness range.

## What event-reel does differently (its own take)

- Its own caption font (Barlow, OFL) and a word-sync caption: the whole fragment sits on screen, and each word lights from dim to full white as it is spoken.
- Its own data pill: a coloured label chip (ALT, SPEED, DIST, TEMP...) on dark glass, numbers that roll when they change, both unit systems.
- Archive prints carry a typed credit strip on the print itself (source, year, licence), so the credit is on screen as well as in the description.
- A newspaper clipping card that is drawn (made-up masthead, real headline text) unless a public-domain scan exists.
- Generic liveries only, procedural models, code-generated score and sound effects.
