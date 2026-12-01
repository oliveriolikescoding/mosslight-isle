// Boot and the one loop: input is read every frame, the world advances
// in fixed 1/60 s steps, and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over. World
// events coming back from step() are turned into juice here: pixel sound
// effects (sfx.js, Web Audio only) and renderer particles / shake / flash.
//
// ?seed=N fixes the island. ?shot=gather|night|build|hungry (with
// &seed=N) stages that scene instead of running the loop, paints it a
// few times (so the day/night crossfade settles) and sets
// window.__shotReady for a screenshot.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_BUILD_FIRE,
  EVENT_BUILD_WALL,
  EVENT_DAY,
  EVENT_EAT,
  EVENT_GATHER,
  EVENT_HIT,
  EVENT_NIGHT,
  EVENT_OVER,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUSIC, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import {
  BUTTONS,
  MUTE_BUTTON,
  MUSIC_BUTTON,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  createRenderer,
} from './render.js';
import { stageShot } from './shots.js';
import { createSfx } from './sfx.js';
import { createBgm } from './bgm.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sfx = createSfx();
const bgm = createBgm();

// Test / debug hook (read-only state access; changes nothing in play).
window.__mosslight = { world, bgm, sfx };

// Audio starts only after a real gesture (autoplay rules): any key or
// pointer press unlocks it. Before that every sfx call is a silent no-op.
window.addEventListener('pointerdown', () => { sfx.unlock(); bgm.unlock(); });
window.addEventListener('keydown', () => { sfx.unlock(); bgm.unlock(); });

/** Turn world events into sound + particles. Only called while playing. */
function playFx(events) {
  const state = world.state;
  if (events & EVENT_GATHER) {
    const g = state.lastGather;
    if (g) {
      // One sound per material, so the player hears what they got:
      // wood knocks low, stone clinks high, berries pop soft.
      if (g.kind === 0) sfx.chopWood();
      else if (g.kind === 1) sfx.chipStone();
      else sfx.pickBerry();
      const color = g.kind === 0 ? ['#3F9E58', '#8A6B4F'] : g.kind === 1 ? ['#9AA3AD', '#7C8590'] : ['#E86A7A', '#4E9A5F'];
      renderer.burst(g.x, g.y - 10, color, 7, 130, 260, 5);
    }
  }
  if (events & EVENT_BUILD_FIRE) {
    sfx.buildFire();
    const b = state.lastBuild;
    if (b) renderer.burst(b.x, b.y, ['#FF9F43', '#FFD166', '#FFB347'], 10, 150, 200, 6);
  }
  if (events & EVENT_BUILD_WALL) {
    sfx.buildWall();
    const b = state.lastBuild;
    if (b) renderer.burst(b.x, b.y, ['#C9A876', '#8A6B4F'], 8, 120, 220, 5);
  }
  if (events & EVENT_EAT) {
    sfx.eat();
    const e = state.lastEat;
    if (e) renderer.burst(e.x, e.y - 14, ['#7CC184', '#E86A7A', '#FFD166'], 8, 70, -60, 5);
  }
  if (events & EVENT_HIT) {
    sfx.hit();
    renderer.shake(150);
    renderer.flash('#E86A5A');
    renderer.hitFlash();
  }
  if (events & EVENT_NIGHT) { sfx.night(); bgm.setMode('night'); }
  if (events & EVENT_DAY) { sfx.day(); bgm.setMode('day'); }
  if (events & EVENT_OVER) { sfx.over(); bgm.setMode('night'); }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // Let the screenshot show juice too: a gather burst at the forager
  // and a build burst at the campfire, if the scene built one.
  renderer.burst(world.state.player.x, world.state.player.y - 10, ['#3F9E58', '#8A6B4F'], 7, 130, 260, 5);
  for (const s of world.state.structures) {
    if (s.kind === 'fire') renderer.burst(s.x, s.y, ['#FF9F43', '#FFD166'], 8, 140, 200, 6);
  }
  let painted = 0;
  function paint() {
    // Snap the day/night crossfade so a night shot is actually night.
    const opts = { snap: true, muted: sfx.isMuted(), musicOn: true };
    renderer.draw(world.state, scene.screen, world.state.score, opts);
    painted += 1;
    if (painted < 12) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = 0;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    sfx.unlock();
    sfx.start();
    bgm.unlock();
    bgm.start();
    bgm.setPaused(false);
    bgm.setMode('day');
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Gather by day, build a fire before night.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) best = world.state.score;
    announce(`Game over. Score ${world.state.score}.`);
  }

  function inRect(click, r) {
    return click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h;
  }

  function handleClick(click) {
    if (click === null) return false;
    // Mute / music toggles work on every screen, and swallow the click
    // so it never also starts the game from the title screen.
    if (inRect(click, MUTE_BUTTON)) {
      sfx.toggleMute();
      return true;
    }
    if (inRect(click, MUSIC_BUTTON)) {
      bgm.toggleMusic();
      return true;
    }
    if (screen !== SCREEN_PLAY) return false;
    if (inRect(click, BUTTONS.fire)) {
      const before = world.state.built.campfires;
      world.buildCampfire();
      if (world.state.built.campfires > before) playFx(EVENT_BUILD_FIRE);
    } else if (inRect(click, BUTTONS.wall)) {
      const before = world.state.built.walls;
      world.buildWall();
      if (world.state.built.walls > before) playFx(EVENT_BUILD_WALL);
    } else if (inRect(click, BUTTONS.eat)) {
      const before = world.state.inventory.berry;
      world.eatBerry();
      if (world.state.inventory.berry < before) playFx(EVENT_EAT);
    }
    return false;
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) sfx.toggleMute();
    if (actions & ACTION_MUSIC) bgm.toggleMusic();
    if (handleClick(click)) return;
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      bgm.setPaused(true);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      bgm.setPaused(false);
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { dx: 0, dy: 0, gather: false, buildFire: false, buildWall: false, eat: false });
      return;
    }
    const gameActions = input.takeGameActions();
    const dir = input.direction();
    const events = world.step(STEP, { dx: dir.dx, dy: dir.dy, ...gameActions });
    playFx(events);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) announce(`A wolf bit you. Health ${Math.round(world.state.player.hp)}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, { muted: sfx.isMuted(), musicOn: bgm.isMusicOn() });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      bgm.setPaused(true);
      announce('Paused.');
    }
  });

  announce('Mosslight Isle. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
