// Pixel BGM, synthesized with the Web Audio API only: no audio files,
// no network, works offline. A small chiptune loop — square-wave lead,
// triangle bass, light noise hat — 8 bars of 16th notes, quiet enough
// to sit under the sound effects (lead ~0.05, bass ~0.055, hat ~0.012).
//
// Two versions of the same loop: day is C major at 126 BPM, bright and
// busy; night is A minor at 92 BPM, sparser and lower. Switching modes
// waits for the next bar line, so the tune never cuts off mid-bar.
// Pause ducks the bus instead of stopping the scheduler, so resuming
// is seamless. Music state survives reloads through localStorage where
// it exists; a missing or blocked storage is ignored.
//
// The AudioContext is created only after the player's first gesture
// (unlock), so the browser's autoplay rules never throw. Before that,
// every call is a silent no-op.

const NOTE = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Lead melodies: 8 bars x 16 sixteenth-note steps, 0 = rest.
// Day: C major, cheerful. Night: A minor, sparse.
const DAY_LEAD = [
  72, 0, 76, 0, 79, 0, 76, 0, 81, 0, 79, 0, 76, 0, 72, 0,
  74, 0, 76, 0, 77, 0, 76, 0, 74, 0, 72, 0, 74, 0, 0, 0,
  76, 0, 79, 0, 81, 0, 79, 0, 76, 0, 74, 0, 76, 0, 0, 0,
  72, 0, 76, 0, 79, 0, 84, 0, 79, 0, 76, 0, 72, 0, 0, 0,
  81, 0, 79, 0, 81, 0, 84, 0, 81, 0, 79, 0, 76, 0, 74, 0,
  76, 0, 74, 0, 76, 0, 79, 0, 76, 0, 74, 0, 72, 0, 0, 0,
  74, 0, 77, 0, 81, 0, 77, 0, 79, 0, 76, 0, 74, 0, 72, 0,
  72, 0, 0, 0, 76, 0, 0, 0, 79, 0, 0, 0, 84, 0, 0, 0,
];
const NIGHT_LEAD = [
  69, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 74, 0, 0, 0,
  72, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  65, 0, 0, 0, 69, 0, 0, 0, 72, 0, 0, 0, 69, 0, 0, 0,
  67, 0, 0, 0, 71, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0,
  69, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 76, 0, 0, 0,
  74, 0, 0, 0, 72, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0,
  65, 0, 0, 0, 67, 0, 0, 0, 69, 0, 0, 0, 72, 0, 0, 0,
  69, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
];

// Bass roots, one per bar. The bass plays root notes on the quarter
// notes (day) or half notes (night), with the fifth on the third beat.
const DAY_BASS = [48, 43, 45, 41, 48, 43, 41, 48];
const NIGHT_BASS = [45, 45, 41, 43, 45, 41, 48, 43];

const PATTERNS = {
  day: { bpm: 126, lead: DAY_LEAD, bassRoots: DAY_BASS, bassSteps: [0, 4, 8, 12], hatEvery: 4, hatOffset: 2 },
  night: { bpm: 92, lead: NIGHT_LEAD, bassRoots: NIGHT_BASS, bassSteps: [0, 8], hatEvery: 8, hatOffset: 4 },
};

export function createBgm() {
  let ctx = null;
  let bus = null;
  let noiseBuf = null;
  let timer = null;
  let musicOn = true;
  let paused = false;
  let mode = 'day';
  let pendingMode = null;
  let step = 0;
  let nextTime = 0;
  let scheduled = 0;
  try {
    musicOn = window.localStorage.getItem('mosslight-music') !== '0';
  } catch (err) { /* storage unavailable: music stays on */ }

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      bus = ctx.createGain();
      bus.gain.value = musicOn && !paused ? 0.5 : 0;
      bus.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 0.05);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function applyBusLevel() {
    if (!ctx || !bus) return;
    const target = !musicOn ? 0 : paused ? 0.06 : 0.5;
    try {
      bus.gain.setTargetAtTime(target, ctx.currentTime, 0.15);
    } catch (err) { /* a failed ramp must never break the game loop */ }
  }

  function tone(freq, at, dur, type, vol) {
    if (!ctx || !bus) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(vol, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(at);
      osc.stop(at + dur + 0.02);
      scheduled += 1;
    } catch (err) { /* see tone() in sfx.js */ }
  }

  function hat(at) {
    if (!ctx || !bus || !noiseBuf) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 6000;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.012, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.start(at);
      scheduled += 1;
    } catch (err) { /* see tone() */ }
  }

  function playStep(s, at, stepDur) {
    if (!musicOn) return;
    const pat = PATTERNS[mode];
    const lead = pat.lead[s];
    if (lead) tone(NOTE(lead), at, stepDur * 0.95, 'square', 0.05);
    if (pat.bassSteps.includes(s % 16)) {
      const bar = Math.floor(s / 16);
      const root = pat.bassRoots[bar];
      const fifth = s % 16 === 8;
      tone(NOTE(fifth ? root + 7 : root), at, stepDur * 3.2, 'triangle', 0.055);
    }
    if (s % pat.hatEvery === pat.hatOffset) hat(at);
  }

  function schedule() {
    if (!ctx) return;
    try {
      while (nextTime < ctx.currentTime + 0.18) {
        // Mode changes wait for the next bar line, never mid-bar.
        if (step % 16 === 0 && pendingMode) {
          mode = pendingMode;
          pendingMode = null;
        }
        const stepDur = 60 / PATTERNS[mode].bpm / 4;
        playStep(step, nextTime, stepDur);
        nextTime += stepDur;
        step = (step + 1) % 128;
      }
    } catch (err) { /* a failed tick must never break the game loop */ }
  }

  return {
    unlock,
    /** Start the loop (after the first gesture). Safe to call twice. */
    start() {
      const c = ensure();
      if (!c || timer) return;
      unlock();
      step = 0;
      nextTime = c.currentTime + 0.1;
      timer = setInterval(schedule, 40);
    },
    isMusicOn() { return musicOn; },
    toggleMusic() {
      musicOn = !musicOn;
      try { window.localStorage.setItem('mosslight-music', musicOn ? '1' : '0'); } catch (err) {}
      applyBusLevel();
      return musicOn;
    },
    /** 'day' or 'night'; the switch lands on the next bar line. */
    setMode(m) {
      if (m !== 'day' && m !== 'night') return;
      if (m === mode) { pendingMode = null; return; }
      pendingMode = m;
    },
    getMode() { return mode; },
    /** Pause ducks the music to a whisper; resume brings it back. */
    setPaused(p) {
      paused = !!p;
      applyBusLevel();
    },
    /** Read-only debug state for the test harness. */
    debug() {
      return {
        running: timer !== null,
        ctxState: ctx ? ctx.state : 'none',
        mode,
        pendingMode,
        step,
        scheduled,
        musicOn,
        paused,
      };
    },
  };
}
