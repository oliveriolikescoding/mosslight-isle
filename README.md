# Mosslight Isle

[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/oliveriolikescoding/mosslight-isle/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/oliveriolikescoding/mosslight-isle/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

A tiny original survival game for the make.fun bounty
**Make the best survival game** (`best-survival-game-20261130-2200`,
$100, 50 paid places, entries open 2026-12-01 06:00 CST, close
2026-12-02 06:00 CST).

One forager on a small island. Gather wood, stone and berries by day,
build a campfire before dark — shadow wolves fear its light — and eat
berries to keep hunger up. Survive the night, then do it again.

Pixel-art edition: the whole scene is drawn to a 640x360 pixel buffer
and upscaled with nearest-neighbour sampling, so trees, wolves, fires
and bars all land on chunky pixel blocks. (320x180 was weighed first,
but at that size the HUD numbers became unreadable blobs in a
1280x720 screenshot.) All sprites are plain square blocks — no smooth
circles or gradients. Text is the one exception: every label is drawn
last, straight onto the display canvas at full resolution. Drawing text
into the half-res buffer first made it a blurry smudge on a 1920x1080
desktop (a 12 px label rasterised at 6 px, then blown up 3x); the world
keeps its pixel look, the letters stay sharp. HUD text is bold monospace.
Palette stays the calm Japanese/Korean paper palette, flatter and
higher-contrast.

Juice: gather bursts 6–8 square particles; building pops with a burst
plus a 0.3 s scale bounce; a wolf bite shakes the screen 150 ms, flashes
a red edge and turns the player white; eating a berry floats green and
pink squares upward; day/night crossfades over ~1 s; walking has a 2 px
hop; the campfire cycles 3 pixel-flame frames.

Sound: 8-bit chiptune effects synthesized with the Web Audio API only —
no audio files, no network, works offline. Every interaction sounds
different, so the player hears what just happened: chopping wood is a
low woody knock, chipping stone is a bright high clink, picking a
berry is a soft rising pop; campfire is three rising notes, a wall two
knocks, eating two rising notes; a wolf bite is a teeth snap plus a
low hurt thud sliding down, fired together with the screen shake and
the red flash; surviving the night plays a four-note rising victory
arpeggio with the +10, and game over answers with the same four notes
in reverse, low and slow. Pressing E with nothing in reach plays
nothing at all. Audio starts only after your first click or keypress
(browser autoplay rules), and never throws before that.

Music: a pixel BGM on top of the effects, also synthesized live with
the Web Audio API — no audio files. Square-wave lead, triangle bass
and a light noise hat, 8 bars on a 16th-note grid, kept quiet under
the effects. Day is C major at 126 BPM; night is A minor at 92 BPM,
sparser, switching at the next bar line. G or the MUS button toggles
it (M only mutes the effects); pausing ducks it to a whisper.

The island reads as an island: a sand beach with jagged teeth runs
around all four edges, and the empty middle is filled with seeded
decoration — flowers, grass tufts, mushrooms, shells and starfish —
all pure pixel blocks, fixed by seed so every run paints the same
island. Trees come in 3 shapes (tall slim, short fat, double crown)
and rocks in 3 (flat, spiky, double stack); looks only, the gather
rules never change. The campfire glow is a stepped pixel circle, the
forager is 1.25x bigger with a dark outline and a dark pill behind the
YOU label, so the player never disappears into the firelight. The HUD
shows the score next to a bold DAY counter, and the score number pops
a size up for 250 ms whenever it changes.

The nights get harder: 3 wolves on night 1, 4 on night 2, 5 from
night 3 on (capped at 5). Dawn warns you — "Tonight 4 wolves are
coming — be careful!" — so the maths of the night is part of the
game: how much wood you still hold decides whether you make it.

Gatherables never hide as background. Trees, rocks and berry bushes
are bigger than any decoration, with dark outlines, ground shadows
and deeper, more saturated colours — the decoration tufts and flowers
stay small, pale and flat on purpose. The nearest resource in reach
gets gold pulsing corner brackets, a ground bar and a floating E over
it, so you know what E does without reading the hint line; walk away
and the highlight follows to the next nearest one. A spent resource
shrinks into a grey stump until it regrows (~28 s), so it never
pretends to be gatherable. Campfires and walls are buildings and need
no highlight.

Health is five pixel hearts (20 HP each: full / half / empty), with
the number beside them (`100/100`, `64/100`), so the life readout
reads at a glance. The heart that just lost health flashes white for
300 ms when a wolf bites. The hunger bar is unchanged.

## The maths is in the survival

No separate puzzle: the arithmetic is what you already count while
playing — campfire 3 wood + 2 stone, wall 2 wood, a berry +30 hunger.
Every build is a little sum, and the sum decides whether you make it
through the night.

## How to play

- **Move:** WASD or arrow keys (mouse: click the buttons below the field)
- **Gather:** walk close to a tree, rock or berry bush, press **E**
  (wood / stone / berry, +1 each; a spent resource grows back in ~28 s)
- **Build campfire:** **B** or the button — 3 wood + 2 stone. Wolves keep
  away from its light.
- **Build wall:** **N** or the button — 2 wood. Walls block wolves: a
  standing picket fence that wolves cannot pass (you climb over it
  freely), so a ring of walls keeps the night out — or a wolf in.
- **Eat a berry:** **Q** or the button — +30 hunger.
- **Sound:** **M** or click the SFX ON/OFF button (top-right) to mute
  the sound effects. Mute state is remembered.
- **Music:** **G** or click the MUS ON/OFF button (top-right) for the
  pixel BGM — a chiptune loop, bright C major by day (126 BPM), slow
  A minor at night (92 BPM), switching at the next bar line. Pausing
  ducks it to a whisper. Music state is remembered; M never touches it.
- **Pause:** **P** or Esc. **Restart:** Space on the title / game-over screen.

Hunger drains over ~3 minutes; at 0 hunger, health drains. A wolf bite
costs 12 health. Health at 0 ends the run. One full day + night lasts
120 seconds; surviving a night scores +10, gathering +1, a campfire +5,
a wall +3. Wolves: 3 on night 1, +1 each night, capped at 5.

## Run it locally

```sh
node serve.ts            # game/ is on http://localhost:8080
```

No build step, no network request: `game/index.html` + its ES modules
under `game/src/` are the whole game. Open the file directly in a
desktop browser and it plays.

`playable.html` is a test-only single-file build of the same game
(`bundle-playable.py` inlines the modules, so it also opens straight
from `file://`, which the modular version cannot do because of ES
module CORS). It adds a pixel-styled touch D-pad for phones (skipped
in `?shot=` mode, so screenshots stay pixel-identical to the modular
version). It is NOT the entry — the entry stays the modular `game/`
folder.

## Screenshots (all real renders of the game, seed 7)

| File | Scene (`shots.json`) | What it shows |
| --- | --- | --- |
| `screenshots/1-gather-day.jpg` | `?shot=gather&seed=7` | Day, forager beside a live berry bush with the gold highlight + floating E, 5 full hearts (100/100), wood 3, stone 3, score 6, spent stumps visible |
| `screenshots/2-night-wolves.jpg` | `?shot=night&seed=7` | Night, 3 wolves closing in beside a lit campfire, round glow, 5 full hearts, score 11 |
| `screenshots/3-campfire-built.jpg` | `?shot=build&seed=7` | Day, campfire + standing picket-fence wall (BUILT fire 1, wall 1), forager clear of the glow, score 18 |
| `screenshots/4-hungry-full-pack.jpg` | `?shot=hungry&seed=7` | Day, inventory full, hunger low (16), health 64 — 3 full hearts + 1 half + 1 empty (64/100), score 9 |

The `?shot=` scenes drive the real simulation (walk to real resources,
use the real gather / build rules) and render one frame; the hungry
scene additionally sets the real hunger value low. Same seed, same frame.

## How the entry is handed in

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `/output/dossier.json` with
`buildDossier` from `vendor/makefun-game.ts` (the kit's copy, unchanged).

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Verified locally (2026-12-01, this session's rebuild):
dossier is `makefun/dossier/v1`, text field 83,483 characters (cap
163,840), 10 files in `game/` (9 in `src/` + `index.html`), 4
screenshots (1280×720, 73–82 KB each, cap 256 KiB), no network
references in `game/`, and two runs write byte-identical
`dossier.json` (sha256 `d19d0895…`, both runs). Live play verified in
headless Chromium (23/23 checks: move, gather, build, eat, pause,
BGM start + G/M toggles, night 1 spawns 3 wolves, wolf bite 100 → 88
with the hurt sound, wall push-out to 34 px, 0 console errors,
0 failed requests) on the single-file build — the same modules,
inlined — with the modular version's simulation confirmed identical
in Node (all five shot scenes reproduce the frozen values exactly)
and `serve.ts` returning 200 for `index.html` and every module.
Text stays crisp at 1920×1080 (full-resolution replay) and the mobile
portrait view holds.

## Files

- `game/index.html`, `game/src/config.js` (tuning + palette + pixel
  buffer size), `game/src/random.js` (seeded RNG),
  `game/src/world.js` (rules + state + event flags for juice/SFX;
  wolf count by night, resource variants, seeded decorations),
  `game/src/input.js` (keyboard + mouse, incl. M mute, G music),
  `game/src/sfx.js` (Web Audio 8-bit effects, no audio files: one
  sound per material — chop / chip / pick — plus bite+hurt, victory
  and game-over jingles),
  `game/src/bgm.js` (Web Audio pixel BGM, day/night modes),
  `game/src/render.js` (pixel renderer: 640×360 buffer, block sprites,
  particles, shake, flash, crossfade, beach, score HUD, pixel hearts,
  nearest-resource highlight, spent stumps),
  `game/src/shots.js` (screenshot scenes: gather / night / build / hungry,
  plus a `night2` verification scene not in `shots.json`),
  `game/src/main.js` (loop + event-to-juice wiring)
- `main.ts`, `vendor/makefun-game.ts`, `serve.ts`, `shots.json`
- `playable.html` (single-file test build) + `bundle-playable.py`
  (the script that builds it from `game/`)
- `screenshots/` (4 JPEGs, 1280×720, ~73–82 KB each), `LICENSE` (MIT)

## Status

Built in a session that started after the competition opened
(2026-12-01 06:00 CST), with every file rewritten by hand in that
session. No wallet or key file was created while preparing it — the
entry uses the author's own Solana wallet at login time.
