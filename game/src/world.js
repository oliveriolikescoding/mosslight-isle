// The game's rules and state, with no drawing and no browser in it:
// the forager, the island's trees / rocks / berry bushes, campfires and
// walls, hunger and health, the day-night cycle, and the night wolves.
// step() advances one fixed step and returns what happened as bit
// flags, so the caller can react without the world knowing about
// screens or sound. Nothing here allocates after createWorld returns
// (the pools are reused).

import { COST, DAY_LENGTH, FIELD, PLAYER, WOLF } from './config.js';
import { createRandom } from './random.js';

export const KIND_TREE = 0;
export const KIND_ROCK = 1;
export const KIND_BUSH = 2;

export const EVENT_GATHER = 1;
export const EVENT_BUILD = 2;
export const EVENT_EAT = 4;
export const EVENT_HIT = 8;
export const EVENT_OVER = 16;
export const EVENT_BUILD_FIRE = 32;
export const EVENT_BUILD_WALL = 64;
export const EVENT_NIGHT = 128;
export const EVENT_DAY = 256;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Wolves on the night of `day`: 3 on night 1, +1 each night, capped at 5. */
export function wolvesTonight(day) {
  return Math.min(3 + (day - 1), 5);
}

export function isNight(timeOfDay) {
  // timeOfDay 0..1 across one 120 s day: day 0..0.58, dusk, night 0.62..0.92.
  return timeOfDay >= 0.62 && timeOfDay < 0.94;
}

export function dayClock(timeOfDay) {
  // 06:00 at dawn, 24 h mapped across one cycle, for the HUD clock.
  const hour = (6 + timeOfDay * 24) % 24;
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createWorld(random) {
  const player = { x: 640, y: 380, hp: 100, hunger: 100, invulnerable: 0, facing: 1 };
  const inventory = { wood: 0, stone: 0, berry: 0 };
  const built = { campfires: 0, walls: 0 };
  const resources = [];
  const structures = [];
  const wolves = [];
  const floats = [];
  const decorations = [];

  for (let i = 0; i < 10; i += 1) {
    resources.push({ kind: KIND_TREE, x: 0, y: 0, hits: 3, maxHits: 3, regrow: 0, active: true, variant: 0 });
  }
  for (let i = 0; i < 7; i += 1) {
    resources.push({ kind: KIND_ROCK, x: 0, y: 0, hits: 3, maxHits: 3, regrow: 0, active: true, variant: 0 });
  }
  for (let i = 0; i < 6; i += 1) {
    resources.push({ kind: KIND_BUSH, x: 0, y: 0, hits: 3, maxHits: 3, regrow: 0, active: true, variant: 0 });
  }
  for (let i = 0; i < 5; i += 1) {
    wolves.push({ active: false, x: 0, y: 0, cooldown: 0, phase: random() * Math.PI * 2 });
  }
  for (let i = 0; i < 12; i += 1) {
    floats.push({ active: false, x: 0, y: 0, text: '', life: 0 });
  }

  const state = {
    player, inventory, built, resources, structures, wolves, floats, decorations,
    day: 1, timeOfDay: 0.08, elapsed: 0, gathered: 0, score: 0,
    gatherCooldown: 0, message: '', nightSpawned: false, gameOver: false,
    // Last event spots, for the renderer's particles / pop effects.
    lastGather: null, lastBuild: null, lastEat: null,
  };

  function scatterResources() {
    // Fixed seeded layout: a pond top-left, trees on the left, rocks on
    // the right, berry bushes along the south path. Nothing spawns on
    // the pond.
    const spots = [
      [150, 210], [220, 320], [300, 180], [180, 470], [330, 420], [430, 240],
      [260, 560], [120, 590], [480, 520], [380, 620],
      [980, 200], [1080, 300], [1010, 430], [1150, 480], [900, 540], [1120, 610], [860, 330],
      [560, 600], [700, 620], [830, 600], [620, 180], [760, 150], [950, 600],
    ];
    for (let i = 0; i < resources.length; i += 1) {
      const spot = spots[i % spots.length];
      resources[i].x = spot[0] + (random() - 0.5) * 36;
      resources[i].y = spot[1] + (random() - 0.5) * 30;
      resources[i].hits = resources[i].maxHits;
      resources[i].active = true;
      resources[i].regrow = 0;
    }
    // One of 3 looks per kind, round-robin so every look appears at
    // least twice: 10 trees -> 4/3/3, 7 rocks -> 3/2/2. Looks only,
    // the rules never change.
    const kindSeen = [0, 0, 0];
    for (const r of resources) {
      r.variant = kindSeen[r.kind] % 3;
      kindSeen[r.kind] += 1;
    }
  }

  function scatterDecor() {
    // Pure decoration: flowers, grass tufts, mushrooms, shells,
    // starfish. A fresh RNG from a fixed seed, so every reset paints
    // the same island and every screenshot run is repeatable. Never on
    // the pond, a resource, the spawn point or the bottom button strip;
    // never interactive, never in the way.
    const decorRandom = createRandom(20261130);
    decorations.length = 0;
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < 26; tries += 1) {
      const x = 44 + decorRandom() * 1192;
      const y = 100 + decorRandom() * 490;
      if (x < 330 && y < 220) continue; // pond, top-left
      if (Math.hypot(x - 640, y - 380) < 90) continue; // spawn point
      let clear = true;
      for (const r of resources) {
        if (Math.hypot(x - r.x, y - r.y) < 46) { clear = false; break; }
      }
      if (!clear) continue;
      const roll = decorRandom();
      const kind = roll < 0.34 ? 'tuft' : roll < 0.58 ? 'flower' : roll < 0.74 ? 'mushroom' : roll < 0.88 ? 'shell' : 'star';
      decorations.push({ kind, x: Math.round(x), y: Math.round(y), tone: Math.floor(decorRandom() * 3) });
      placed += 1;
    }
  }

  function reset() {
    player.x = 640;
    player.y = 380;
    player.hp = 100;
    player.hunger = 100;
    player.invulnerable = 0;
    player.facing = 1;
    inventory.wood = 0;
    inventory.stone = 0;
    inventory.berry = 0;
    built.campfires = 0;
    built.walls = 0;
    structures.length = 0;
    for (const wolf of wolves) wolf.active = false;
    for (const f of floats) f.active = false;
    state.day = 1;
    state.timeOfDay = 0.08;
    state.elapsed = 0;
    state.gathered = 0;
    state.score = 0;
    state.gatherCooldown = 0;
    state.message = '';
    state.nightSpawned = false;
    state.gameOver = false;
    state.lastGather = null;
    state.lastBuild = null;
    state.lastEat = null;
    scatterResources();
    scatterDecor();
  }

  function addFloat(x, y, text) {
    for (const f of floats) {
      if (f.active) continue;
      f.active = true;
      f.x = x;
      f.y = y;
      f.text = text;
      f.life = 1.1;
      return;
    }
  }

  /** The nearest gatherable resource within reach, or null. */
  function nearestResource() {
    let best = null;
    let bestDist = PLAYER.gatherRange;
    for (const r of resources) {
      if (!r.active) continue;
      const d = dist(player.x, player.y, r.x, r.y);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  function gather() {
    if (state.gatherCooldown > 0 || state.gameOver) return 0;
    const target = nearestResource();
    if (target === null) {
      state.message = 'Move close to a tree, rock or berry bush, then press E.';
      return 0;
    }
    state.gatherCooldown = PLAYER.gatherCooldown;
    target.hits -= 1;
    let gained = '';
    if (target.kind === KIND_TREE) {
      inventory.wood += 1;
      gained = '+1 Wood';
    } else if (target.kind === KIND_ROCK) {
      inventory.stone += 1;
      gained = '+1 Stone';
    } else {
      inventory.berry += 1;
      gained = '+1 Berry';
    }
    state.gathered += 1;
    state.score += 1;
    state.lastGather = { x: target.x, y: target.y, kind: target.kind };
    addFloat(target.x, target.y - 26, gained);
    if (target.hits <= 0) {
      target.active = false;
      target.regrow = 28;
      state.message = 'It is spent for now — it will grow back.';
    } else {
      state.message = '';
    }
    return EVENT_GATHER;
  }

  function buildCampfire() {
    if (state.gameOver) return 0;
    if (inventory.wood < COST.campfireWood || inventory.stone < COST.campfireStone) {
      state.message = `Campfire needs ${COST.campfireWood} wood + ${COST.campfireStone} stone.`;
      return 0;
    }
    inventory.wood -= COST.campfireWood;
    inventory.stone -= COST.campfireStone;
    const fx = player.x + player.facing * 44;
    const fy = player.y + 26;
    structures.push({ kind: 'fire', x: fx, y: fy, born: state.elapsed });
    built.campfires += 1;
    state.score += 5;
    state.lastBuild = { x: fx, y: fy, kind: 'fire' };
    addFloat(player.x, player.y - 30, 'Campfire built!');
    state.message = 'Campfire lit — wolves keep their distance from its light.';
    return EVENT_BUILD | EVENT_BUILD_FIRE;
  }

  function buildWall() {
    if (state.gameOver) return 0;
    if (inventory.wood < COST.wallWood) {
      state.message = `A wooden wall needs ${COST.wallWood} wood.`;
      return 0;
    }
    inventory.wood -= COST.wallWood;
    const wx = player.x - player.facing * 44;
    const wy = player.y + 26;
    structures.push({ kind: 'wall', x: wx, y: wy, born: state.elapsed });
    built.walls += 1;
    state.score += 3;
    state.lastBuild = { x: wx, y: wy, kind: 'wall' };
    addFloat(player.x, player.y - 30, 'Wall built!');
    state.message = 'Wall built — wolves cannot pass it.';
    return EVENT_BUILD | EVENT_BUILD_WALL;
  }

  function eatBerry() {
    if (state.gameOver) return 0;
    if (inventory.berry <= 0) {
      state.message = 'No berries — gather some from the pink bushes.';
      return 0;
    }
    if (player.hunger >= 100) {
      state.message = 'Already full.';
      return 0;
    }
    inventory.berry -= 1;
    player.hunger = Math.min(100, player.hunger + COST.berryHunger);
    state.lastEat = { x: player.x, y: player.y };
    addFloat(player.x, player.y - 30, '+30 Hunger');
    state.message = '';
    return EVENT_EAT;
  }

  function nearestFire(x, y) {
    let best = Infinity;
    for (const s of structures) {
      if (s.kind !== 'fire') continue;
      best = Math.min(best, dist(x, y, s.x, s.y));
    }
    return best;
  }

  /**
   * One fixed step. `input` is { dx, dy, gather, buildFire, buildWall, eat }
   * with one-shot flags already edge-detected by the caller.
   */
  function step(dt, input) {
    let events = 0;
    if (state.gameOver) return events;
    state.elapsed += dt;

    // Day / night.
    const before = state.timeOfDay;
    state.timeOfDay += dt / DAY_LENGTH;
    if (state.timeOfDay >= 1) {
      state.timeOfDay -= 1;
      state.day += 1;
      state.nightSpawned = false;
      state.score += 10;
      const tonight = wolvesTonight(state.day);
      state.message = tonight > 3
        ? `Day ${state.day} — you survived the night. Tonight ${tonight} wolves are coming — be careful!`
        : `Day ${state.day} — you survived the night.`;
      events |= EVENT_DAY;
    }
    if (isNight(state.timeOfDay) && !state.nightSpawned) {
      state.nightSpawned = true;
      const count = wolvesTonight(state.day);
      // Fixed spawn slots: both edges, and one near the forager. Night 1
      // uses the first 3, later nights fill the rest, capped at 5.
      const slots = [[60, 140], [1220, 320], null, [60, 520], [1220, 560]];
      let spawned = 0;
      for (const wolf of wolves) {
        if (spawned >= count) break;
        wolf.active = true;
        wolf.cooldown = 0;
        if (spawned === 2) {
          wolf.x = clamp(player.x + 260, 40, 1240);
          wolf.y = 120;
        } else {
          wolf.x = slots[spawned][0];
          wolf.y = slots[spawned][1];
        }
        spawned += 1;
      }
      state.message = 'Night falls — shadow wolves are coming. Stay near your fire!';
      events |= EVENT_NIGHT;
    }
    if (!isNight(state.timeOfDay) && before >= 0.94) {
      for (const wolf of wolves) wolf.active = false;
    }

    // Movement.
    const len = Math.hypot(input.dx, input.dy) || 1;
    const moving = input.dx || input.dy ? 1 : 0;
    player.x = clamp(player.x + (input.dx / len) * PLAYER.speed * dt * moving, 36, 1244);
    player.y = clamp(player.y + (input.dy / len) * PLAYER.speed * dt * moving, 108, 684);
    if (input.dx !== 0) player.facing = input.dx > 0 ? 1 : -1;
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (state.gatherCooldown > 0) state.gatherCooldown -= dt;

    if (input.gather) events |= gather();
    if (input.buildFire) events |= buildCampfire();
    if (input.buildWall) events |= buildWall();
    if (input.eat) events |= eatBerry();

    // Hunger drains; starving drains health.
    player.hunger = Math.max(0, player.hunger - (100 / 180) * dt);
    if (player.hunger <= 0) {
      player.hp -= 2.5 * dt;
      if (player.hp <= 0) {
        player.hp = 0;
        state.gameOver = true;
        return events | EVENT_OVER;
      }
    }

    // Regrowth.
    for (const r of resources) {
      if (r.active) continue;
      r.regrow -= dt;
      if (r.regrow <= 0) {
        r.active = true;
        r.hits = r.maxHits;
      }
    }

    // Wolves chase the player, but keep away from campfire light.
    for (const wolf of wolves) {
      if (!wolf.active) continue;
      if (wolf.cooldown > 0) wolf.cooldown -= dt;
      const fireDist = nearestFire(wolf.x, wolf.y);
      let tx = player.x;
      let ty = player.y;
      if (fireDist < WOLF.fireKeepAway) {
        // Back away from the fire instead of closing in.
        tx = wolf.x + (wolf.x - player.x);
        ty = wolf.y + (wolf.y - player.y);
      }
      const wd = Math.hypot(tx - wolf.x, ty - wolf.y) || 1;
      const speed = isNight(state.timeOfDay) ? WOLF.nightSpeed : WOLF.speed;
      wolf.x += ((tx - wolf.x) / wd) * speed * dt;
      wolf.y += ((ty - wolf.y) / wd) * speed * dt;
      wolf.x = clamp(wolf.x, 30, 1250);
      wolf.y = clamp(wolf.y, 110, 690);
      // Walls block wolves (not the player, who climbs the low fence):
      // each wall is a solid post, so a wolf pressed against one is
      // pushed back out along the normal. The tangential part of its
      // motion survives, so wolves slide along a wall instead of passing
      // through it — and a closed ring keeps wolves out, or in.
      for (const s of structures) {
        if (s.kind !== 'wall') continue;
        const wdx = wolf.x - s.x;
        const wdy = wolf.y - s.y;
        const minD = 34;
        const wd2 = wdx * wdx + wdy * wdy;
        if (wd2 < minD * minD) {
          if (wd2 > 0.0001) {
            const wdist = Math.sqrt(wd2);
            wolf.x = s.x + (wdx / wdist) * minD;
            wolf.y = s.y + (wdy / wdist) * minD;
          } else {
            wolf.x = s.x + minD;
          }
        }
      }
      // Bite range is measured after the wall push-out, so a wolf held
      // off by a fence can never bite through it.
      const biteD = dist(wolf.x, wolf.y, player.x, player.y);
      if (biteD < 30 && wolf.cooldown <= 0 && player.invulnerable === 0) {
        wolf.cooldown = WOLF.attackCooldown;
        player.hp -= WOLF.damage;
        player.invulnerable = PLAYER.invulnerable;
        addFloat(player.x, player.y - 30, `-${WOLF.damage} HP`);
        events |= EVENT_HIT;
        if (player.hp <= 0) {
          player.hp = 0;
          state.gameOver = true;
          return events | EVENT_OVER;
        }
      }
    }

    for (const f of floats) {
      if (!f.active) continue;
      f.life -= dt;
      f.y -= 22 * dt;
      if (f.life <= 0) f.active = false;
    }
    return events;
  }

  reset();
  return { state, reset, step, gather, buildCampfire, buildWall, eatBerry, nearestResource };
}
