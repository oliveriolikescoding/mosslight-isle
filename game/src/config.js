// All tuning numbers and colours live here. The field is a fixed
// 1280x720 logical space and the renderer scales it to the window, so
// none of the rules below depend on the screen size. The palette is a
// calm Japanese/Korean paper palette: warm cream, soft mint grass,
// coral and indigo night.

export const FIELD = { width: 1280, height: 720 };

/** Pixel buffer for the whole scene, upscaled 2x with nearest-neighbour
 * sampling. 320x180 was weighed first: at that size the HUD numbers
 * (health 100, inventory counts) smear into unreadable blobs in a
 * 1280x720 screenshot, so 640x360 keeps 2x2 pixel blocks and a
 * readable HUD. */
export const PIXEL = { width: 640, height: 360, scale: 0.5 };

/** The simulation's fixed step: 60 updates a second. */
export const STEP = 1 / 60;

/** One full day plus night lasts 120 seconds of play. */
export const DAY_LENGTH = 120;

export const PLAYER = {
  radius: 20,
  speed: 235,
  invulnerable: 1.0,
  gatherRange: 62,
  gatherCooldown: 0.45,
};

export const COST = {
  campfireWood: 3,
  campfireStone: 2,
  wallWood: 2,
  berryHunger: 30,
};

export const WOLF = {
  radius: 15,
  speed: 132,
  nightSpeed: 158,
  damage: 12,
  attackCooldown: 1.1,
  fireKeepAway: 150,
};

export const PALETTE = {
  // Day
  skyDay: '#BFE8DE',
  grassDay: '#A9D6A0',
  grassDarkDay: '#8FC48A',
  // Night
  skyNight: '#23264E',
  grassNight: '#4A5A6E',
  grassDarkNight: '#3D4C60',
  // Shared
  sandDay: '#E8D9A8',
  sandNight: '#6E6A80',
  pond: '#7FC4D6',
  pondNight: '#3A5A8A',
  trunk: '#8A6B4F',
  leaf: '#5FA86E',
  leafLight: '#7CC184',
  rock: '#9AA3AD',
  rockDark: '#7C8590',
  berry: '#E86A7A',
  berryLeaf: '#4E9A5F',
  playerCoat: '#F2E6C9',
  playerHood: '#E86A5A',
  playerScarf: '#E86A5A',
  wolf: '#3B3355',
  wolfEye: '#FFD166',
  fire: '#FF9F43',
  fireCore: '#FFD166',
  wall: '#C9A876',
  hud: '#FFFDF4',
  hudBorder: '#E5DCC3',
  text: '#2E2A26',
  muted: '#7A736A',
  hp: '#E86A5A',
  hpBack: '#F1D9D3',
  hunger: '#F2A93B',
  hungerBack: '#F5E6C8',
  nightOverlay: 'rgba(24, 26, 64, 0.42)',
};

export const FONT = '"Courier New", ui-monospace, Menlo, monospace';
