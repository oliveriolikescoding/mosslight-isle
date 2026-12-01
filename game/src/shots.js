// The screenshot scenes behind ?shot=gather|night|build|hungry. Each
// one drives the real game forward from a fresh world — walking the
// forager to real trees / rocks / bushes and pressing the real gather /
// build rules — so the frame is what a short game really looks like,
// and the same seed always gives the same frame. The hungry scene
// additionally sets the real hunger value low and the real inventory
// full, then renders one frame.

import { STEP } from './config.js';
import { SCREEN_PLAY } from './render.js';

const SAMPLE = STEP;

/** Steer the player toward (x, y) for one step; returns the input. */
function steerTo(state, x, y) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const len = Math.hypot(dx, dy) || 1;
  if (len < 24) return { dx: 0, dy: 0, gather: false, buildFire: false, buildWall: false, eat: false };
  return { dx: dx / len, dy: dy / len, gather: false, buildFire: false, buildWall: false, eat: false };
}

function walkTo(world, x, y, maxSteps) {
  for (let i = 0; i < maxSteps; i += 1) {
    const input = steerTo(world.state, x, y);
    world.step(SAMPLE, input);
    if (Math.hypot(x - world.state.player.x, y - world.state.player.y) < 24) return;
  }
}

function nearestOfKind(state, kind) {
  let best = null;
  let bestDist = Infinity;
  for (const r of state.resources) {
    if (!r.active || r.kind !== kind) continue;
    const d = Math.hypot(r.x - state.player.x, r.y - state.player.y);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

function nearestAny(state) {
  let best = null;
  let bestDist = Infinity;
  for (const r of state.resources) {
    if (!r.active) continue;
    const d = Math.hypot(r.x - state.player.x, r.y - state.player.y);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

/** Walk to a resource of `kind` and gather it until it is spent. */
function gatherOne(world, kind, maxSteps) {
  for (let i = 0; i < maxSteps; i += 1) {
    const target = nearestOfKind(world.state, kind);
    if (target === null) return;
    const input = steerTo(world.state, target.x, target.y);
    const near = Math.hypot(target.x - world.state.player.x, target.y - world.state.player.y) < 58;
    world.step(SAMPLE, { ...input, gather: near, buildFire: false, buildWall: false, eat: false });
    if (!target.active) return;
    if (world.state.gameOver) return;
  }
}

function idle(world, seconds) {
  for (let i = 0; i < 60 * seconds; i += 1) {
    world.step(SAMPLE, { dx: 0, dy: 0, gather: false, buildFire: false, buildWall: false, eat: false });
    if (world.state.gameOver) return;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * gather: bright day, forager beside a tree with wood + stone already held.
 * night: deep night, wolves close to the forager beside a lit campfire.
 * build: day, a fresh campfire and a wall beside the forager.
 * hungry: day, inventory full, hunger low, a wolf watching from afar.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'night') {
    gatherOne(world, 0, 60 * 12);
    gatherOne(world, 1, 60 * 12);
    world.step(STEP, { dx: 0, dy: 0, gather: false, buildFire: true, buildWall: false, eat: false });
    // Jump to night, then let the wolves close in for a few seconds.
    state.timeOfDay = 0.72;
    state.nightSpawned = false;
    idle(world, 4);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'night2') {
    // Verification-only scene (not in shots.json): jump to the end of
    // day 1, then into night 2, so the wolf count for later nights can
    // be checked: night 2 must spawn 4 wolves.
    gatherOne(world, 0, 60 * 12);
    gatherOne(world, 1, 60 * 12);
    world.step(STEP, { dx: 0, dy: 0, gather: false, buildFire: true, buildWall: false, eat: false });
    state.timeOfDay = 0.985;
    for (let i = 0; i < 60 * 80; i += 1) {
      world.step(SAMPLE, { dx: 0, dy: 0, gather: false, buildFire: false, buildWall: false, eat: false });
      if (state.day === 2 && state.nightSpawned) break;
      if (state.gameOver) break;
    }
    idle(world, 4);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'build') {
    gatherOne(world, 0, 60 * 14);
    gatherOne(world, 0, 60 * 14);
    gatherOne(world, 1, 60 * 14);
    walkTo(world, 640, 420, 60 * 6);
    world.step(STEP, { dx: 0, dy: 0, gather: false, buildFire: false, buildWall: true, eat: false });
    world.step(STEP, { dx: 0, dy: 0, gather: false, buildFire: true, buildWall: false, eat: false });
    idle(world, 2);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'hungry') {
    gatherOne(world, 0, 60 * 10);
    gatherOne(world, 1, 60 * 10);
    gatherOne(world, 2, 60 * 10);
    state.inventory.wood = 9;
    state.inventory.stone = 7;
    state.inventory.berry = 6;
    state.player.hunger = 18;
    state.player.hp = 64;
    state.timeOfDay = 0.30;
    walkTo(world, 700, 430, 60 * 3);
    idle(world, 2);
    return { screen: SCREEN_PLAY };
  }
  // Default: gather — bright morning, forager near the centre with wood
  // and stone already held, in play (no title panel, so the HUD, the
  // tree and the inventory all read in the shot). Ends beside a live
  // resource, so the nearest-resource highlight and the floating E read
  // too: the frame must show at a glance what is gatherable and what
  // is decor.
  gatherOne(world, 0, 60 * 10);
  gatherOne(world, 1, 60 * 8);
  walkTo(world, 640, 430, 60 * 6);
  const near = nearestAny(world.state);
  if (near) walkTo(world, near.x + 34, near.y, 60 * 6);
  idle(world, 1);
  return { screen: SCREEN_PLAY };
}
