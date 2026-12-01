// Keyboard and mouse input only: movement keys, one-shot action keys,
// and clicks on the canvas buttons the renderer draws. No game rules
// live here — this module just reports what the player pressed.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_MUSIC = 8;

const MOVE_KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};
const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
// One-shot game keys: gather / build fire / build wall / eat berry.
const GAME_KEYS = { KeyE: 'gather', KeyB: 'buildFire', KeyN: 'buildWall', KeyQ: 'eat' };

export function createInput(target) {
  const held = { up: false, down: false, left: false, right: false };
  const pressed = { gather: false, buildFire: false, buildWall: false, eat: false };
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    const dir = MOVE_KEYS[event.code];
    if (dir) {
      held[dir] = true;
    } else if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (GAME_KEYS[event.code]) {
      if (!event.repeat) pressed[GAME_KEYS[event.code]] = true;
    } else if (event.code === 'KeyM') {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (event.code === 'KeyG') {
      if (!event.repeat) actions |= ACTION_MUSIC;
    } else {
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    const dir = MOVE_KEYS[event.code];
    if (dir) held[dir] = false;
  });
  window.addEventListener('blur', () => {
    held.up = false;
    held.down = false;
    held.left = false;
    held.right = false;
  });

  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    click = {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
    actions |= ACTION_CONFIRM;
  });

  return {
    /** -1 / 0 / 1 on each axis. */
    direction() {
      return {
        dx: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        dy: (held.down ? 1 : 0) - (held.up ? 1 : 0),
      };
    },
    /** One-shot presses since the last call, as flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** One-shot gather / build / eat presses since the last call. */
    takeGameActions() {
      const taken = { ...pressed };
      pressed.gather = false;
      pressed.buildFire = false;
      pressed.buildWall = false;
      pressed.eat = false;
      return taken;
    },
    /** The last canvas click in logical 1280x720 coordinates, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
