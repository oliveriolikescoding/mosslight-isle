// Pixel sound effects, synthesized with the Web Audio API only: no
// audio files, no network, works offline. Square / triangle waves for
// the 8-bit feel, one short noise burst for the wolf bite.
//
// The AudioContext is created only after the player's first gesture
// (unlock), so the browser's autoplay rules never throw. Before that,
// every play call is a silent no-op. Mute state survives reloads
// through localStorage where it exists; a missing or blocked storage
// is ignored.

export function createSfx() {
  let ctx = null;
  let master = null;
  let muted = false;
  /** Last effect played, for the debug hook (name + audio time). */
  let lastPlayed = null;

  function note(name) {
    lastPlayed = { name, at: ctx ? ctx.currentTime : 0 };
  }

  try {
    muted = window.localStorage.getItem('mosslight-muted') === '1';
  } catch (err) { /* storage unavailable (file://, private mode): stay unmuted */ }

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, delay, slide) {
    if (muted || !ctx || !master) return;
    try {
      const t = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t);
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slide), t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch (err) { /* a failed blip must never break the game loop */ }
  }

  function noise(dur, vol, delay, cutoff) {
    if (muted || !ctx || !master) return;
    try {
      const t = ctx.currentTime + (delay || 0);
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff || 800;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol || 0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t);
    } catch (err) { /* see tone() */ }
  }

  return {
    unlock,
    isMuted() { return muted; },
    /** Debug hook: last effect played and the context state. */
    debug() { return { muted, last: lastPlayed, ctxState: ctx ? ctx.state : 'none' }; },
    toggleMute() {
      muted = !muted;
      try { window.localStorage.setItem('mosslight-muted', muted ? '1' : '0'); } catch (err) {}
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    /** Two-note start jingle. */
    start() { note('start'); tone(523, 0.08, 'square', 0.18); tone(784, 0.12, 'square', 0.18, 0.08); },
    /** Chop wood: low woody knock — lowpass noise body + a low square
     * thud sliding down. Nothing like the stone clink or berry pop. */
    chopWood() {
      note('chop');
      noise(0.09, 0.28, 0, 320);
      tone(150, 0.1, 'square', 0.22, 0, 70);
    },
    /** Chip stone: bright metallic clink — two high triangle partials,
     * fast decay. The highest, shortest gather sound. */
    chipStone() {
      note('chip');
      tone(1568, 0.07, 'triangle', 0.22);
      tone(2349, 0.05, 'triangle', 0.12, 0.03);
    },
    /** Pick a berry: soft rising sine pop, like a berry going "bop". */
    pickBerry() {
      note('pick');
      tone(880, 0.09, 'sine', 0.22, 0, 1320);
    },
    /** Campfire: three rising square notes. */
    buildFire() {
      note('buildFire');
      tone(392, 0.09, 'square', 0.2);
      tone(523, 0.09, 'square', 0.2, 0.09);
      tone(659, 0.14, 'square', 0.2, 0.18);
    },
    /** Wall: two woody knocks. */
    buildWall() {
      note('buildWall');
      tone(330, 0.08, 'square', 0.2);
      tone(440, 0.1, 'square', 0.2, 0.08);
    },
    /** Eat a berry: two rising triangle notes. */
    eat() {
      note('eat');
      tone(660, 0.08, 'triangle', 0.22);
      tone(990, 0.12, 'triangle', 0.22, 0.08);
    },
    /** Wolf bite + hurt, one event, two layers so they stay separable:
     * a bright teeth snap, then the hurt itself — a low thud sliding
     * down under a growl-ish sawtooth. It fires together with the
     * screen shake and the red flash, and sounds nothing like the
     * gather / build / eat effects. */
    hit() {
      note('hit');
      noise(0.06, 0.22, 0, 1800);
      tone(100, 0.22, 'sine', 0.3, 0, 45);
      tone(90, 0.2, 'sawtooth', 0.18, 0.02, 50);
    },
    /** Night falls: three descending triangle notes. */
    night() {
      note('night');
      tone(392, 0.15, 'triangle', 0.2);
      tone(311, 0.15, 'triangle', 0.2, 0.15);
      tone(233, 0.25, 'triangle', 0.2, 0.3);
    },
    /** Dawn — the survived-the-night victory jingle: four rising
     * triangle notes, lower and longer than the eat pop, so the +10
     * moment sounds like a small fanfare. */
    day() {
      note('day');
      tone(262, 0.1, 'triangle', 0.2);
      tone(330, 0.1, 'triangle', 0.2, 0.1);
      tone(392, 0.12, 'triangle', 0.2, 0.2);
      tone(523, 0.18, 'triangle', 0.2, 0.3);
    },
    /** Game over: four descending square notes, the victory in reverse. */
    over() {
      note('over');
      tone(392, 0.15, 'square', 0.2);
      tone(330, 0.15, 'square', 0.2, 0.15);
      tone(262, 0.2, 'square', 0.2, 0.3);
      tone(196, 0.35, 'square', 0.2, 0.45);
    },
  };
}
