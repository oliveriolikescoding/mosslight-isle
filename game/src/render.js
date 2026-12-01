// Pixel drawing only: the world's state and the current screen in,
// pixels out. Everything is painted onto a 640x360 offscreen canvas
// (the 1280x720 field at half scale) and then upscaled with
// nearest-neighbour sampling, so every sprite and bar lands on chunky
// pixel blocks. All sprites are built from plain fillRect blocks — no
// arcs, ellipses or gradients. Text is the exception: it is collected
// during the frame and replayed last, straight onto the display canvas
// at full resolution (see text()). Rasterising text into the half-res
// buffer made every glyph a 6 px smudge blown up 3x, which is why the
// 1920x1080 desktop view looked blurry while the blocks stayed crisp.
// Palette stays the calm Japanese/Korean paper palette, with flatter,
// higher-contrast blocks. Juice lives here too: particles, screen
// shake, hit flash, day/night crossfade, walk bounce and a 3-frame
// pixel flame.

import { FIELD, FONT, PALETTE, PIXEL, PLAYER } from './config.js';
import { KIND_BUSH, KIND_ROCK, KIND_TREE, dayClock, isNight } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Canvas buttons in logical 1280x720 coordinates (also used for clicks). */
export const BUTTONS = {
  fire: { x: 440, y: 664, w: 150, h: 40, label: 'B · Campfire' },
  wall: { x: 600, y: 664, w: 130, h: 40, label: 'N · Wall' },
  eat: { x: 740, y: 664, w: 140, h: 40, label: 'Q · Eat berry' },
};

/** Mute toggle, top-right of the HUD. Click it or press M. */
export const MUTE_BUTTON = { x: 1214, y: 9, w: 60, h: 38 };
/** Music toggle, left of the mute toggle. Click it or press G. */
export const MUSIC_BUTTON = { x: 1148, y: 9, w: 62, h: 38 };

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return `rgb(${Math.round(lerp(a[0], b[0], t))}, ${Math.round(lerp(a[1], b[1], t))}, ${Math.round(lerp(a[2], b[2], t))})`;
}

/** 0 in full daylight, 1 in deep night, from the time of day. */
function nightFactor(timeOfDay) {
  if (timeOfDay < 0.55) return 0;
  if (timeOfDay < 0.66) return (timeOfDay - 0.55) / 0.11;
  if (timeOfDay < 0.90) return 1;
  if (timeOfDay < 0.98) return 1 - (timeOfDay - 0.90) / 0.08;
  return 0;
}

/** Three pixel-flame frames: [dx, dy, w, h, color] per block. */
const FLAMES = [
  [[-8, -26, 16, 26, '#FF9F43'], [-5, -20, 10, 20, '#FFB347'], [-3, -12, 6, 12, '#FFD166']],
  [[-7, -30, 14, 30, '#FF9F43'], [-4, -22, 8, 22, '#FFB347'], [-2, -14, 4, 14, '#FFD166']],
  [[-9, -22, 18, 22, '#FF9F43'], [-5, -16, 10, 16, '#FFB347'], [-3, -10, 6, 10, '#FFD166']],
];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  off.width = PIXEL.width;
  off.height = PIXEL.height;
  const px = off.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let muted = false;
  let musicOn = true;
  /** Labels collected during the frame, replayed last at full resolution. */
  const labels = [];
  let lastScore = 0;

  // Juice state (render-only: never touches the simulation).
  const particles = [];
  for (let i = 0; i < 64; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, color: '#FFFFFF', size: 5, grav: 0 });
  }
  let smoothNight = 0;
  let lastNow = 0;
  let shakeUntil = 0;
  let flashUntil = 0;
  let flashColor = '#E86A5A';
  let lastHitAt = -1000;
  let prevX = 0;
  let prevY = 0;
  let walkPhase = 0;
  let scorePopUntil = 0;
  // Heart flash: the heart that just lost health flashes white briefly.
  let lastHp = 100;
  let heartFlashUntil = 0;
  let heartFlashIdx = -1;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    // Setting canvas.width resets the context: smoothing must be off
    // again here (draw() also sets it every frame, belt and braces).
    ctx.imageSmoothingEnabled = false;
    view.scale = Math.min(width / PIXEL.width, height / PIXEL.height);
    view.x = (width - PIXEL.width * view.scale) / 2;
    view.y = (height - PIXEL.height * view.scale) / 2;
  }

  /** One pixel block, in logical 1280x720 coordinates. */
  function R(x, y, w, h, color) {
    px.fillStyle = color;
    px.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  // Text is collected, not painted: every label is replayed at the end
  // of draw() straight onto the display canvas at full resolution (see
  // the replay block there). The old way rasterised text into the
  // 640x360 half-res buffer — a 12 px label became a 6 px smudge — and
  // then magnified it 2-3x, which is why the 1920x1080 desktop view
  // looked blurry while the chunky world blocks stayed crisp. The world
  // keeps its pixel look; only the letters get full resolution. px.font
  // is still set directly where a width is measured (message pill, help
  // bar), never for drawing.
  function text(value, x, y, size, color, align, weight, alpha) {
    labels.push({
      value, x, y, size, color,
      align: align || 'left', weight: weight || '',
      alpha: alpha === undefined ? 1 : alpha,
    });
  }

  /** Chunky bordered bar: dark border, back, then the fill. */
  function drawBar(x, y, w, h, fraction, fill, back) {
    R(x - 2, y - 2, w + 4, h + 4, '#2E2A26');
    R(x, y, w, h, back);
    if (fraction > 0) R(x, y, Math.max(4, w * fraction), h, fill);
  }

  /** Stepped pixel circle: rows of blocks, no arcs, edges stay chunky. */
  function pixelCircle(cx, cy, radius, color) {
    for (let dy = -radius; dy < radius; dy += 4) {
      const half = Math.floor(Math.sqrt(radius * radius - dy * dy) / 2) * 2;
      if (half <= 0) continue;
      R(cx - half, cy + dy, half * 2, 4, color);
    }
  }

  function drawTree(r, night) {
    // Deeper, more saturated greens than the decoration tufts (which use
    // the same old leaf colours with no outline — that was why a tree
    // read as background). Every leaf block is painted once in dark
    // outline colour, offset down-right, then in leaf colour.
    const leaf = night > 0.5 ? '#2E7A44' : '#2E8A44';
    const leafLight = night > 0.5 ? '#4E8A5C' : '#79C98A';
    // Ground shadow: interactables sit ON the grass, decor does not.
    R(r.x - 18, r.y + 20, 36, 5, 'rgba(46,42,38,0.22)');
    function leafBlock(x, y, w, h, color) {
      R(x + 2, y + 2, w, h, '#1F4D2B');
      R(x, y, w, h, color);
    }
    const v = r.variant || 0;
    R(r.x - 5, r.y - 6, 10, 26, '#2E2A26');
    if (v === 0) {
      // Tall and slim.
      R(r.x - 3, r.y - 6, 6, 26, PALETTE.trunk);
      leafBlock(r.x - 10, r.y - 50, 20, 10, leafLight);
      leafBlock(r.x - 14, r.y - 40, 28, 12, leaf);
      leafBlock(r.x - 10, r.y - 28, 20, 10, leafLight);
    } else if (v === 1) {
      // Short and fat.
      R(r.x - 4, r.y - 6, 8, 26, PALETTE.trunk);
      leafBlock(r.x - 12, r.y - 46, 24, 10, leafLight);
      leafBlock(r.x - 20, r.y - 36, 40, 12, leaf);
      leafBlock(r.x - 16, r.y - 24, 32, 10, leafLight);
      leafBlock(r.x - 16, r.y - 36, 8, 6, leaf);
    } else {
      // Double crown.
      R(r.x - 4, r.y - 6, 8, 26, PALETTE.trunk);
      leafBlock(r.x - 22, r.y - 42, 20, 14, leaf);
      leafBlock(r.x + 2, r.y - 46, 20, 14, leafLight);
      leafBlock(r.x - 12, r.y - 32, 24, 10, leaf);
    }
    if (r.hits < r.maxHits) text(`${r.hits}/${r.maxHits}`, r.x, r.y + 36, 14, '#FFFFFF', 'center', '700');
  }

  function drawRock(r) {
    const v = r.variant || 0;
    R(r.x - 20, r.y + 12, 40, 5, 'rgba(46,42,38,0.22)');
    function rockBlock(x, y, w, h, color) {
      R(x + 2, y + 2, w, h, '#4A4F57');
      R(x, y, w, h, color);
    }
    if (v === 0) {
      // Flat.
      rockBlock(r.x - 18, r.y - 2, 36, 12, PALETTE.rockDark);
      rockBlock(r.x - 14, r.y - 10, 28, 10, PALETTE.rock);
      R(r.x - 10, r.y - 8, 10, 3, '#E8EDF2');
    } else if (v === 1) {
      // Spiky.
      rockBlock(r.x - 16, r.y - 2, 32, 12, PALETTE.rockDark);
      rockBlock(r.x - 10, r.y - 18, 20, 18, PALETTE.rock);
      rockBlock(r.x - 4, r.y - 24, 8, 8, PALETTE.rock);
      R(r.x - 8, r.y - 14, 6, 3, '#E8EDF2');
    } else {
      // Double stack.
      rockBlock(r.x - 20, r.y - 2, 40, 12, PALETTE.rockDark);
      rockBlock(r.x - 16, r.y - 12, 24, 12, PALETTE.rock);
      rockBlock(r.x + 2, r.y - 20, 16, 10, PALETTE.rockDark);
      R(r.x - 12, r.y - 10, 8, 3, '#E8EDF2');
    }
    if (r.hits < r.maxHits) text(`${r.hits}/${r.maxHits}`, r.x, r.y + 30, 14, '#FFFFFF', 'center', '700');
  }

  /** A spent resource: greyed, shrunken, clearly not gatherable for now.
   * It comes back when it regrows. Drawn instead of the live sprite. */
  function drawSpent(r) {
    R(r.x - 14, r.y + 12, 28, 4, 'rgba(46,42,38,0.18)');
    if (r.kind === KIND_TREE) {
      R(r.x - 5, r.y - 6, 10, 14, '#8A7A66');
      R(r.x - 3, r.y - 10, 6, 4, '#7A8A7A');
      R(r.x - 8, r.y - 4, 4, 4, '#7A8A7A');
    } else if (r.kind === KIND_ROCK) {
      R(r.x - 12, r.y - 2, 24, 7, '#8A8F96');
      R(r.x - 8, r.y - 6, 12, 5, '#9AA0A8');
    } else {
      R(r.x - 10, r.y - 8, 3, 14, '#6B5A44');
      R(r.x + 2, r.y - 10, 3, 16, '#6B5A44');
      R(r.x - 12, r.y - 2, 24, 3, '#6B5A44');
    }
  }

  /** Pure decoration: flowers, grass tufts, mushrooms, shells, starfish.
   * Small pixel blocks only; the night overlay dims them like the grass. */
  function drawDecor(d) {
    if (d.kind === 'tuft') {
      R(d.x - 6, d.y - 8, 3, 8, '#3F9E58');
      R(d.x - 1, d.y - 12, 3, 12, '#7CC184');
      R(d.x + 4, d.y - 7, 3, 7, '#3F9E58');
    } else if (d.kind === 'flower') {
      const petal = ['#E86A7A', '#FFD166', '#FFFDF4'][d.tone] || '#E86A7A';
      R(d.x - 1, d.y - 6, 2, 6, '#4E9A5F');
      R(d.x - 5, d.y - 12, 4, 4, petal);
      R(d.x + 1, d.y - 12, 4, 4, petal);
      R(d.x - 2, d.y - 14, 4, 4, petal);
      R(d.x - 1, d.y - 11, 3, 3, '#F2A93B');
    } else if (d.kind === 'mushroom') {
      R(d.x - 2, d.y - 4, 4, 4, '#FFFDF4');
      R(d.x - 6, d.y - 10, 12, 6, '#E86A5A');
      R(d.x - 4, d.y - 9, 2, 2, '#FFFDF4');
      R(d.x + 2, d.y - 9, 2, 2, '#FFFDF4');
    } else if (d.kind === 'shell') {
      R(d.x - 6, d.y - 4, 12, 5, '#F7E8D8');
      R(d.x - 4, d.y - 7, 8, 3, '#E8B4A0');
      R(d.x - 2, d.y - 9, 4, 2, '#E8B4A0');
    } else {
      // Starfish.
      R(d.x - 2, d.y - 10, 4, 5, '#F2A93B');
      R(d.x - 7, d.y - 6, 14, 4, '#F2A93B');
      R(d.x - 5, d.y - 2, 4, 5, '#E87A3B');
      R(d.x + 1, d.y - 2, 4, 5, '#E87A3B');
    }
  }

  function drawBush(r) {
    // Bigger than before, on a dark backing with a ground shadow, and
    // berries that are larger, brighter and glinted — a bush must read
    // as food at a glance, not as another grass tuft.
    R(r.x - 22, r.y + 10, 44, 5, 'rgba(46,42,38,0.22)');
    R(r.x - 22, r.y - 20, 44, 24, '#234D2E');
    R(r.x - 20, r.y - 18, 40, 20, PALETTE.berryLeaf);
    R(r.x - 14, r.y - 24, 28, 10, '#5FBF6E');
    for (let i = 0; i < r.hits; i += 1) {
      const bx = r.x - 14 + i * 12;
      R(bx, r.y - 8, 8, 8, '#F2546A');
      R(bx + 1, r.y - 7, 2, 2, '#FFFDF4');
    }
  }

  /** One pixel heart, 7x7 cells of 3 px: full red, left-half red for a
   * half heart, pale for empty. A dark drop-shadow behind lifts it off
   * the cream HUD. */
  const HEART_BITS = [0b0110110, 0b1111111, 0b1111111, 0b1111111, 0b0111110, 0b0011100, 0b0001000];
  function drawHeartBits(x, y, color, part) {
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 7; col += 1) {
        if (!(HEART_BITS[row] & (1 << (6 - col)))) continue;
        if (part === 'left' && col > 3) continue;
        R(x + col * 3, y + row * 3, 3, 3, color);
      }
    }
  }
  function drawHeart(x, y, idx, hp, flashing) {
    const v = hp - idx * 20;
    drawHeartBits(x + 2, y + 2, '#2E2A26', 'full');
    if (flashing) drawHeartBits(x, y, '#FFFFFF', 'full');
    else if (v >= 20) drawHeartBits(x, y, '#E86A5A', 'full');
    else if (v > 0) {
      drawHeartBits(x, y, '#F1D9D3', 'full');
      drawHeartBits(x, y, '#E86A5A', 'left');
    } else drawHeartBits(x, y, '#E8DCC8', 'full');
  }

  function drawFire(s, time, elapsed) {
    // Round pixel glow: three stepped circles, no square blocks, radius a
    // touch smaller than before so it stops washing out the forager.
    px.globalAlpha = 0.10;
    pixelCircle(s.x, s.y, 46, '#FF9F43');
    px.globalAlpha = 0.12;
    pixelCircle(s.x, s.y, 32, '#FFB347');
    px.globalAlpha = 0.16;
    pixelCircle(s.x, s.y, 18, '#FFD166');
    px.globalAlpha = 1;
    // Pop-in scale for the first 0.3 s after being built.
    const age = elapsed - (s.born || 0);
    const pop = age < 0.3 ? 1 + 0.4 * (1 - age / 0.3) : 1;
    px.save();
    px.translate(s.x, s.y);
    px.scale(pop, pop);
    px.translate(-s.x, -s.y);
    R(s.x - 14, s.y + 6, 28, 6, '#6B4E33');
    R(s.x - 10, s.y + 2, 20, 4, '#8A6B4F');
    const frame = FLAMES[Math.floor(time * 8) % 3];
    for (const [dx, dy, w, h, color] of frame) R(s.x + dx, s.y + dy, w, h, color);
    px.restore();
  }

  function drawWall(s, elapsed) {
    const age = elapsed - (s.born || 0);
    const pop = age < 0.3 ? 1 + 0.4 * (1 - age / 0.3) : 1;
    px.save();
    px.translate(s.x, s.y);
    px.scale(pop, pop);
    px.translate(-s.x, -s.y);
    // A standing fence, not a plank lying on the grass: a ground shadow,
    // a dark backing, one horizontal rail, and five pointed stakes in
    // alternating shades. The stakes rise 30 px above the ground line.
    R(s.x - 22, s.y + 10, 44, 5, 'rgba(46,42,38,0.25)');
    R(s.x - 23, s.y - 29, 46, 40, '#6B4E33');
    R(s.x - 22, s.y - 6, 44, 5, '#A98F66');
    const shades = ['#C9A876', '#B39468'];
    for (let i = 0; i < 5; i += 1) {
      const dx = s.x - 20 + i * 9;
      const c = shades[i % 2];
      R(dx + 2, s.y - 30, 3, 7, c);
      R(dx, s.y - 24, 7, 35, c);
    }
    px.restore();
  }

  function drawWolf(wolf, time) {
    const bob = Math.sin(time * 8 + wolf.phase) * 2;
    const y = wolf.y + bob;
    R(wolf.x - 24, y - 8, 8, 5, PALETTE.wolf);
    R(wolf.x - 18, y - 4, 36, 12, PALETTE.wolf);
    R(wolf.x + 12, y - 12, 14, 12, PALETTE.wolf);
    R(wolf.x + 14, y - 18, 4, 6, PALETTE.wolf);
    R(wolf.x + 20, y - 18, 4, 6, PALETTE.wolf);
    R(wolf.x - 12, y + 8, 5, 6, PALETTE.wolf);
    R(wolf.x + 8, y + 8, 5, 6, PALETTE.wolf);
    R(wolf.x + 21, y - 9, 3, 3, PALETTE.wolfEye);
    text('WOLF', wolf.x, y - 24, 12, '#FFD166', 'center', '700');
  }

  function drawPlayer(player, time, now) {
    // Walk bounce: 2 px hop while moving, flat while standing.
    const moved = Math.abs(player.x - prevX) + Math.abs(player.y - prevY) > 0.5;
    if (moved) walkPhase += 0.22;
    prevX = player.x;
    prevY = player.y;
    const bounce = moved && Math.sin(walkPhase) > 0 ? -2 : 0;
    const y = player.y + bounce;
    const flashWhite = now - lastHitAt < 150;
    const coat = flashWhite ? '#FFFFFF' : PALETTE.playerCoat;
    const hood = flashWhite ? '#FFFFFF' : PALETTE.playerHood;
    const outline = '#2E2A26';
    R(player.x - 18, player.y + 19, 36, 6, 'rgba(46,42,38,0.25)');
    // 1.25x the old sprite, with a dark outline block behind coat and hood
    // so the forager reads against pale grass and fire glow alike.
    R(player.x - 16, y - 4, 32, 24, outline);
    R(player.x - 14, y - 2, 28, 20, coat);
    R(player.x - 13, y - 17, 26, 16, outline);
    R(player.x - 11, y - 15, 22, 12, hood);
    R(player.x - 14, y + 3, 28, 5, flashWhite ? '#FFFFFF' : PALETTE.playerScarf);
    if (!flashWhite) {
      R(player.x - 6, y - 9, 3, 3, '#2E2A26');
      R(player.x + 4, y - 9, 3, 3, '#2E2A26');
    }
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 10) % 2 === 0) {
      R(player.x - 18, y - 18, 36, 2, 'rgba(255,255,255,0.9)');
      R(player.x - 18, y + 18, 36, 2, 'rgba(255,255,255,0.9)');
    }
    // Dark pill behind the label, drawn after the fire, so YOU never sits
    // on bare glow.
    R(player.x - 16, y - 38, 32, 14, 'rgba(46,42,38,0.55)');
    text('YOU', player.x, y - 27, 12, '#FFFFFF', 'center', '700');
  }

  function drawHud(state, now) {
    const night = isNight(state.timeOfDay);
    const clock = dayClock(state.timeOfDay);
    R(0, 0, FIELD.width, 64, PALETTE.hud);
    R(0, 64, FIELD.width, 2, PALETTE.hudBorder);
    text('MOSSLIGHT ISLE', 20, 28, 20, PALETTE.text, 'left', '800');
    // Day, clock and score share the second row: the day is bold and
    // coloured, and the score pops a size up for 250 ms when it changes.
    text(`DAY ${state.day}`, 20, 52, 15, night ? '#4A4E8A' : '#C47A1A', 'left', '800');
    text(clock, 88, 52, 15, PALETTE.muted, 'left', '600');
    text('SCORE', 150, 52, 13, PALETTE.muted, 'left', '700');
    const pop = performance.now() < scorePopUntil;
    text(String(state.score), 204, 52, pop ? 19 : 16, PALETTE.text, 'left', '800');
    text('HEALTH', 300, 26, 13, PALETTE.muted, 'left', '700');
    // Five pixel hearts, one per 20 HP: full / half / empty. The number
    // stays beside them, so the life readout reads at a glance.
    const hp = Math.max(0, Math.round(state.player.hp));
    for (let i = 0; i < 5; i += 1) {
      drawHeart(296 + i * 27, 30, i, hp, now < heartFlashUntil && i === heartFlashIdx);
    }
    text(`${hp}/100`, 432, 46, 14, PALETTE.text, 'left', '700');
    text('HUNGER', 500, 26, 13, PALETTE.muted, 'left', '700');
    drawBar(500, 32, 150, 16, state.player.hunger / 100, PALETTE.hunger, PALETTE.hungerBack);
    text(`${Math.round(state.player.hunger)}`, 658, 46, 15, PALETTE.text, 'left', '700');
    const chips = [
      ['WOOD', state.inventory.wood, '#8A6B4F'],
      ['STONE', state.inventory.stone, '#7C8590'],
      ['BERRY', state.inventory.berry, '#E86A7A'],
    ];
    let cx = 720;
    for (const [label, count, color] of chips) {
      R(cx - 1, 13, 110, 38, '#2E2A26');
      R(cx, 14, 108, 36, '#F7F1DE');
      R(cx + 10, 26, 12, 12, color);
      text(label, cx + 30, 30, 12, PALETTE.muted, 'left', '700');
      text(String(count), cx + 30, 46, 16, PALETTE.text, 'left', '800');
      cx += 118;
    }
    // Built count: the word, then a small square icon + count per kind.
    // (Emoji / unicode glyphs blur into boxes in the pixel font, so the
    // icons are plain coloured squares.)
    text('BUILT', 1074, 30, 13, PALETTE.text, 'left', '700');
    R(1074, 40, 12, 12, '#FF9F43');
    text(String(state.built.campfires), 1090, 54, 14, PALETTE.text, 'left', '800');
    R(1112, 40, 12, 12, '#C9A876');
    text(String(state.built.walls), 1128, 54, 14, PALETTE.text, 'left', '800');
    // Music + mute toggles, top-right. Short labels so both fit next
    // to BUILT: MUS for music, SFX for sound effects (the help line
    // below spells out the keys).
    R(MUSIC_BUTTON.x - 1, MUSIC_BUTTON.y - 1, MUSIC_BUTTON.w + 2, MUSIC_BUTTON.h + 2, '#2E2A26');
    R(MUSIC_BUTTON.x, MUSIC_BUTTON.y, MUSIC_BUTTON.w, MUSIC_BUTTON.h, musicOn ? '#FFFDF4' : '#B9B2A6');
    text(musicOn ? 'MUS ON' : 'MUS OFF', MUSIC_BUTTON.x + MUSIC_BUTTON.w / 2, MUSIC_BUTTON.y + 24, 12, PALETTE.text, 'center', '700');
    R(MUTE_BUTTON.x - 1, MUTE_BUTTON.y - 1, MUTE_BUTTON.w + 2, MUTE_BUTTON.h + 2, '#2E2A26');
    R(MUTE_BUTTON.x, MUTE_BUTTON.y, MUTE_BUTTON.w, MUTE_BUTTON.h, muted ? '#B9B2A6' : '#FFFDF4');
    text(muted ? 'SFX OFF' : 'SFX ON', MUTE_BUTTON.x + MUTE_BUTTON.w / 2, MUTE_BUTTON.y + 24, 12, PALETTE.text, 'center', '700');
  }

  function drawButtons(state) {
    const defs = [BUTTONS.fire, BUTTONS.wall, BUTTONS.eat];
    for (const button of defs) {
      const affordable =
        button === BUTTONS.fire
          ? state.inventory.wood >= 3 && state.inventory.stone >= 2
          : button === BUTTONS.wall
            ? state.inventory.wood >= 2
            : state.inventory.berry >= 1;
      R(button.x - 2, button.y - 2, button.w + 4, button.h + 4, '#1E1B18');
      // Unaffordable buttons used to be pale grey with white text —
      // unreadable. Darker grey keeps the label legible.
      R(button.x, button.y, button.w, button.h, affordable ? '#2E2A26' : '#8A8378');
      R(button.x, button.y + button.h - 5, button.w, 5, 'rgba(0,0,0,0.25)');
      text(button.label, button.x + button.w / 2, button.y + 26, 14, '#FFFDF4', 'center', '700');
    }
    px.font = `600 13px ${FONT}`;
    const help = 'WASD move  E gather  B fire  N wall blocks wolves  Q eat  P pause  M sfx  G music';
    const helpW = px.measureText(help).width + 32;
    R(640 - helpW / 2, 638, helpW, 24, 'rgba(46,42,38,0.55)');
    text(help, 640, 656, 13, 'rgba(255,253,244,0.9)', 'center', '600');
  }

  /** The nearest live resource within gather reach, or null. Same rule
   * as the world's nearestResource, computed here from state alone so
   * the renderer never reaches into the simulation. */
  function nearestGatherable(state) {
    let best = null;
    let bestDist = PLAYER.gatherRange;
    for (const r of state.resources) {
      if (!r.active) continue;
      const d = Math.hypot(state.player.x - r.x, state.player.y - r.y);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  /** Gold pulsing corner brackets + ground bar + floating E over the
   * nearest gatherable resource, so the player knows what E does
   * without reading the hint line. Follows the player: walk away and
   * it jumps to the next nearest resource. */
  function drawHighlight(r, elapsed) {
    const pulse = 0.6 + 0.4 * Math.sin(elapsed * 5);
    const gold = '#FFD166';
    let box;
    if (r.kind === KIND_TREE) box = [r.x - 28, r.y - 58, 56, 76];
    else if (r.kind === KIND_ROCK) box = [r.x - 26, r.y - 30, 52, 44];
    else box = [r.x - 26, r.y - 28, 52, 42];
    const bx = box[0];
    const by = box[1];
    const bw = box[2];
    const bh = box[3];
    const L = 10;
    const T = 3;
    px.globalAlpha = pulse;
    R(bx, by, L, T, gold);
    R(bx, by, T, L, gold);
    R(bx + bw - L, by, L, T, gold);
    R(bx + bw - T, by, T, L, gold);
    R(bx, by + bh - T, L, T, gold);
    R(bx, by + bh - L, T, L, gold);
    R(bx + bw - L, by + bh - T, L, T, gold);
    R(bx + bw - T, by + bh - L, T, L, gold);
    R(r.x - 18, by + bh + 4, 36, 3, gold);
    px.globalAlpha = 1;
    const bob = Math.sin(elapsed * 4) * 3;
    R(r.x - 11, by - 24 + bob, 22, 18, 'rgba(46,42,38,0.55)');
    text('E', r.x, by - 10 + bob, 14, '#FFD166', 'center', '800');
  }

  function drawField(state, now, screen) {
    const night = smoothNight;
    const sky = mix(PALETTE.skyDay, PALETTE.skyNight, night);
    const grass = mix(PALETTE.grassDay, PALETTE.grassNight, night);
    const grassDark = mix(PALETTE.grassDarkDay, PALETTE.grassDarkNight, night);
    R(0, 0, FIELD.width, FIELD.height, sky);
    R(0, 64, FIELD.width, FIELD.height - 64, grass);
    R(180, 300, 120, 46, grassDark);
    R(520, 180, 150, 52, grassDark);
    R(900, 420, 170, 54, grassDark);
    R(1080, 180, 130, 44, grassDark);
    R(420, 560, 180, 50, grassDark);
    R(760, 300, 120, 42, grassDark);
    // Beach: a sand band with jagged teeth along the island's edges, so
    // the frame reads as an island at a glance. Under the HUD, above
    // the buttons; the night overlay dims it like the grass.
    const sand = mix(PALETTE.sandDay, PALETTE.sandNight, night);
    const foam = mix('#FFFFFF', '#8A90B0', night);
    R(0, 64, FIELD.width, 22, sand);
    R(0, 698, FIELD.width, 22, sand);
    R(0, 64, 22, FIELD.height - 64, sand);
    R(FIELD.width - 22, 64, 22, FIELD.height - 64, sand);
    for (let y = 108; y < 680; y += 52) {
      R(22, y, 10, 14, sand);
      R(FIELD.width - 32, y + 26, 10, 14, sand);
    }
    for (let x = 60; x < 1240; x += 72) {
      R(x, 86, 14, 8, sand);
      R(x + 36, 690, 14, 8, sand);
    }
    for (let y = 120; y < 680; y += 104) {
      R(4, y, 6, 4, foam);
      R(FIELD.width - 10, y + 52, 6, 4, foam);
    }
    // Pure decoration: flowers, tufts, mushrooms, shells, starfish.
    for (const d of state.decorations || []) drawDecor(d);
    // Pond, top-left: stepped pixel blocks.
    R(90, 120, 180, 50, night > 0.5 ? PALETTE.pondNight : PALETTE.pond);
    R(110, 108, 140, 74, night > 0.5 ? PALETTE.pondNight : PALETTE.pond);
    R(120, 118, 60, 10, 'rgba(255,255,255,0.35)');
    text('POND', 180, 152, 12, 'rgba(255,255,255,0.85)', 'center', '700');

    for (const s of state.structures) {
      if (s.kind === 'wall') drawWall(s, state.elapsed);
    }
    for (const r of state.resources) {
      if (!r.active) { drawSpent(r); continue; }
      if (r.kind === KIND_TREE) drawTree(r, night);
      else if (r.kind === KIND_ROCK) drawRock(r);
      else drawBush(r);
    }
    for (const s of state.structures) {
      if (s.kind === 'fire') drawFire(s, state.elapsed, state.elapsed);
    }
    for (const wolf of state.wolves) {
      if (wolf.active) drawWolf(wolf, state.elapsed);
    }
    drawPlayer(state.player, state.elapsed, now);

    if (night > 0) {
      px.globalAlpha = 0.38 * night;
      R(0, 64, FIELD.width, FIELD.height - 64, '#181A40');
      px.globalAlpha = 1;
    }
    // Nearest gatherable resource: gold pulsing corner brackets, a
    // ground bar and a floating E, drawn after the night overlay so it
    // stays bright at night too. Only while actually playing — never
    // on the title, pause or game-over panels.
    if (screen === SCREEN_PLAY && !state.gameOver) {
      const near = nearestGatherable(state);
      if (near) drawHighlight(near, state.elapsed);
    }
    // Floating +1 texts: dark offset copy + white, as labels so they
    // stay crisp; the fade is carried in the label alpha.
    for (const f of state.floats) {
      if (!f.active) continue;
      const a = Math.min(1, f.life);
      text(f.text, f.x + 2, f.y + 2, 16, '#2E2A26', 'center', '800', a);
      text(f.text, f.x, f.y, 16, '#FFFFFF', 'center', '800', a);
    }
    if (state.message) {
      px.font = `600 15px ${FONT}`;
      const w = px.measureText(state.message).width + 32;
      R(640 - w / 2, 76, w, 30, 'rgba(46,42,38,0.85)');
      text(state.message, 640, 96, 15, '#FFFDF4', 'center', '600');
    }
    if (!state.gameOver) {
      // A dark pill behind the hint line, so white text reads on pale
      // daylight grass without painting over the whole field.
      const hint = 'E - Gather when close to a tree, rock or berry bush';
      px.font = `600 13px ${FONT}`;
      const hw = px.measureText(hint).width + 32;
      R(640 - hw / 2, 606, hw, 26, 'rgba(46,42,38,0.55)');
      text(hint, 640, 624, 13, 'rgba(255,255,255,0.85)', 'center', '600');
    }
  }

  function drawParticles() {
    for (const p of particles) {
      if (!p.active) continue;
      px.globalAlpha = Math.max(0, p.life / p.max);
      R(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }
    px.globalAlpha = 1;
  }

  function drawPanel(title, lines, prompt) {
    px.globalAlpha = 0.45;
    R(0, 64, FIELD.width, FIELD.height - 64, '#2E2A26');
    px.globalAlpha = 1;
    const width = 640;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    R(x - 3, y - 3, width + 6, height + 6, '#2E2A26');
    R(x, y, width, height, PALETTE.hud);
    text(title, FIELD.width / 2, y + 62, 40, PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 104 + i * 32, 18, PALETTE.muted, 'center', '600');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 18, '#C47A1A', 'center', '700');
  }

  function spawnBurst(x, y, colors, n, speed, grav, size) {
    let spawned = 0;
    for (const p of particles) {
      if (spawned >= n) break;
      if (p.active) continue;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.5 + Math.random() * 0.8);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v - speed * 0.4;
      p.max = 0.5 + Math.random() * 0.3;
      p.life = p.max;
      p.color = colors[Math.floor(Math.random() * colors.length)];
      p.size = size || 5;
      p.grav = grav === undefined ? 260 : grav;
      spawned += 1;
    }
  }

  /** Paint one frame: field + particles + flash, then HUD, buttons, panel. */
  function draw(state, screen, best, opts) {
    const now = performance.now();
    labels.length = 0;
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0.016;
    lastNow = now;
    if (opts) muted = !!opts.muted;
    if (opts && opts.musicOn !== undefined) musicOn = !!opts.musicOn;
    // Day/night crossfade: ~1 s to the new light, snapped for screenshots.
    const target = nightFactor(state.timeOfDay);
    if (opts && opts.snap) smoothNight = target;
    else if (smoothNight < target) smoothNight = Math.min(target, smoothNight + dt);
    else if (smoothNight > target) smoothNight = Math.max(target, smoothNight - dt);
    // Score pop: a bigger score number for 250 ms after it changes.
    if (state.score !== lastScore) {
      if (state.score > lastScore) scorePopUntil = now + 250;
      lastScore = state.score;
    }
    // Heart flash: the heart that just lost health flashes white for
    // 300 ms. A heal (reset) never flashes.
    const hpNow = Math.round(state.player.hp);
    if (hpNow < lastHp) {
      heartFlashUntil = now + 300;
      heartFlashIdx = Math.max(0, Math.min(4, Math.floor(hpNow / 20)));
    }
    lastHp = hpNow;
    // Particles.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    // Shake.
    let sx = 0;
    let sy = 0;
    if (now < shakeUntil) {
      sx = (Math.random() * 2 - 1) * 5;
      sy = (Math.random() * 2 - 1) * 5;
    }
    // Draw everything to the low-res buffer.
    px.setTransform(1, 0, 0, 1, 0, 0);
    px.imageSmoothingEnabled = false;
    R(0, 0, PIXEL.width, PIXEL.height, '#F7F1DE');
    px.setTransform(PIXEL.scale, 0, 0, PIXEL.scale, sx * PIXEL.scale, sy * PIXEL.scale);
    drawField(state, now, screen);
    drawParticles();
    if (now < flashUntil) {
      px.globalAlpha = 0.28;
      R(0, 64, FIELD.width, FIELD.height - 64, flashColor);
      px.globalAlpha = 1;
    }
    drawHud(state, now);
    drawButtons(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('Mosslight Isle', [
        'A tiny island. One forager. One long night.',
        'Gather wood, stone and berries by day.',
        'Build a campfire before dark - wolves fear its light.',
        `Best score ${best}  ·  Survive, gather, build, eat.`,
      ], 'Press Space or click to start');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The island will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawPanel('Night took you...', [
        `You survived ${state.day} day${state.day === 1 ? '' : 's'} · Score ${state.score}`,
        `Gathered ${state.gathered} · Built ${state.built.campfires} fires, ${state.built.walls} walls`,
      ], 'Press Space or click to try again');
    }
    // Upscale nearest-neighbour onto the real canvas.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#F7F1DE';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(off, view.x, view.y, PIXEL.width * view.scale, PIXEL.height * view.scale);
    // Text last, at full display resolution: one logical unit is
    // PIXEL.scale * view.scale device pixels, so a 14 px label is
    // rasterised at 14 px on a 1280 screen and 21 px on a 1920 screen —
    // never as a 7 px smudge in the half-res buffer. The shake offset
    // is applied in the same units so world labels stay glued to their
    // sprites while the screen shakes.
    const s = view.scale * PIXEL.scale;
    ctx.setTransform(s, 0, 0, s, view.x + sx * s, view.y + sy * s);
    ctx.textBaseline = 'alphabetic';
    for (const l of labels) {
      ctx.font = `${l.weight} ${l.size}px ${FONT}`.trim();
      ctx.fillStyle = l.color;
      ctx.textAlign = l.align;
      ctx.globalAlpha = l.alpha;
      ctx.fillText(l.value, l.x, l.y);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Square-particle burst at logical (x, y). */
    burst(x, y, colors, n, speed, grav, size) {
      spawnBurst(x, y, colors, n || 7, speed || 120, grav, size);
    },
    /** Screen shake for ms milliseconds. */
    shake(ms) { shakeUntil = performance.now() + (ms || 150); },
    /** Full-field colour flash. */
    flash(color) {
      flashColor = color || '#E86A5A';
      flashUntil = performance.now() + 150;
    },
    /** Mark the player as just-hit so it flashes white. */
    hitFlash() { lastHitAt = performance.now(); },
  };
}
