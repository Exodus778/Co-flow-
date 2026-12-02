/**
 * audioEngine.js, the procedural Web Audio layer.
 *
 * There are no audio files in this project. Every sound is synthesised:
 *   • noise beds are generated into AudioBuffers once and looped
 *     (the modern, glitch-free alternative to a deprecated ScriptProcessorNode),
 *   • filters, LFOs and oscillators shape them into rain / café / brown noise,
 *   • the binaural channel uses a ChannelMergerNode for true ear separation.
 *
 * A single AudioContext is shared by the mixer and the completion chime, and it
 * is only ever created inside a user gesture (see `resumeAudio`).
 */

let sharedContext = null;

/**
 * What the engine last decided to do with the clock. Exposed because "did the
 * tab keep playing?" is otherwise unanswerable from outside, and because the
 * browser suite deserves a straight answer rather than a proxy for one.
 */
function markState(state) {
  try {
    window.__coflowAudio = state;
  } catch {
    /* no window, no matter */
  }
}

export function isAudioSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.AudioContext || window.webkitAudioContext);
}

/** Lazily create (or revive) the shared AudioContext. Does not resume it. */
export function getAudioContext() {
  if (!isAudioSupported()) return null;
  if (!sharedContext || sharedContext.state === 'closed') {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    try {
      sharedContext = new AudioCtor({ latencyHint: 'playback' });
    } catch {
      return null;
    }
  }
  return sharedContext;
}

/**
 * Must be called from a user gesture (click / pointerdown / keydown handler).
 * Creates the context if needed and resumes it if the browser suspended it.
 */
/**
 * Let the machine rest. Called when the tab is hidden: every oscillator, both
 * wind LFOs and the crackle scheduler would otherwise keep running for a page
 * nobody is looking at. Suspending the shared context stops all of it without
 * tearing the graph down, so coming back is instant and in time.
 */
export function suspendAudio() {
  const ctx = sharedContext;
  if (!ctx || ctx.state !== 'running') return;
  try {
    ctx.suspend();
    markState('suspended');
  } catch {
    /* a browser that refuses just keeps playing */
  }
}

/** Coming back into view: only resume if the graph is still alive. */
export function wakeAudio() {
  const ctx = sharedContext;
  if (!ctx || ctx.state !== 'suspended') return;
  try {
    ctx.resume();
    markState('running');
  } catch {
    /* the next gesture will do it */
  }
}

export async function resumeAudio() {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      /* Some browsers refuse outside a gesture; the next gesture will retry. */
    }
  }
  return ctx;
}

/* -------------------------------------------------------------------------- */
/* Noise generation                                                           */
/* -------------------------------------------------------------------------- */

const NOISE_SECONDS = 6; // long enough that the loop point is imperceptible

function createNoiseBuffer(ctx, kind) {
  const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  if (kind === 'brown') {
    // Leaky integrator over white noise => -6dB/octave "brown" spectrum.
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.4;
    }
    return buffer;
  }

  if (kind === 'pink') {
    // Paul Kellet's refined pink-noise approximation (-3dB/octave).
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * 0.55;
  }
  return buffer;
}

function createLoopingNoise(ctx, kind) {
  const source = ctx.createBufferSource();
  source.buffer = createNoiseBuffer(ctx, kind);
  source.loop = true;
  return source;
}

/** Per-channel gain trim so every slider position feels similarly loud. */
const CHANNEL_TRIM = Object.freeze({
  brown: 0.55,
  rain: 0.5,
  cafe: 0.55,
  binaural: 0.8,
  fire: 0.62,
  wind: 0.5,
});

const EXP_CURVE = 1.5; // perceptual feel: quiet movements stay quiet

const volumeToGain = (channel, volume) =>
  Math.pow(Math.min(100, Math.max(0, volume)) / 100, EXP_CURVE) * CHANNEL_TRIM[channel];

/**
 * Build the full ambient graph.
 * @param {AudioContext} ctx
 * @param {Record<string, number>} volumes initial 0 to 100 values per channel
 * @returns {{ master: GainNode, setVolume: Function, setMuted: Function, setMaster: Function, dispose: Function }}
 */
export function createAmbientGraph(ctx, volumes = {}) {
  let disposed = false; // set by dispose(), read by the ash-crackle scheduler
  const disposable = []; // nodes with .stop() (sources, LFOs)
  const disconnectors = []; // everything else
  const register = (node) => {
    if (node && typeof node.stop === 'function') disposable.push(node);
    disconnectors.push(node);
    return node;
  };

  /* Master chain: mix -> gentle compression -> speakers. */
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -16;
  limiter.knee.value = 24;
  limiter.ratio.value = 3;
  limiter.attack.value = 0.008;
  limiter.release.value = 0.3;
  limiter.connect(ctx.destination); // limiter -> output

  const master = ctx.createGain();
  master.gain.value = 1;
  master.connect(limiter); // master -> limiter

  const makeChannelGain = (id) => {
    const gain = ctx.createGain();
    gain.gain.value = volumeToGain(id, volumes[id] ?? 0);
    gain.connect(master);
    register(gain);
    return gain;
  };

  /* ------------------------------ 1. Brown noise ------------------------------ */
  const brownGain = makeChannelGain('brown');
  const brownSource = createLoopingNoise(ctx, 'brown');
  const brownLowpass = ctx.createBiquadFilter();
  brownLowpass.type = 'lowpass';
  brownLowpass.frequency.value = 400;
  brownLowpass.Q.value = 0.7;
  brownSource.connect(brownLowpass).connect(brownGain);
  register(brownSource);
  register(brownLowpass);
  brownSource.start();

  /* -------------------------------- 2. Soft rain ------------------------------ */
  const rainGain = makeChannelGain('rain');

  // Body: pink noise through a wide band-pass.
  const rainBand = ctx.createBiquadFilter();
  rainBand.type = 'bandpass';
  rainBand.frequency.value = 1000;
  rainBand.Q.value = 0.55;

  // Slow amplitude modulation so the rain "breathes" like real weather.
  const rainAM = ctx.createGain();
  rainAM.gain.value = 0.85;
  const rainLFO = ctx.createOscillator();
  rainLFO.type = 'sine';
  rainLFO.frequency.value = 0.11;
  const rainLFODepth = ctx.createGain();
  rainLFODepth.gain.value = 0.14;
  rainLFO.connect(rainLFODepth).connect(rainAM.gain);
  rainLFO.start();
  register(rainLFO);
  register(rainLFODepth);

  const pinkSource = createLoopingNoise(ctx, 'pink');
  pinkSource.connect(rainBand).connect(rainAM).connect(rainGain);
  pinkSource.start();
  register(pinkSource);
  register(rainBand);
  register(rainAM);

  // Hiss: a whisper of high-passed white noise gives the droplets their sparkle.
  const rainHiss = createLoopingNoise(ctx, 'white');
  const rainHighpass = ctx.createBiquadFilter();
  rainHighpass.type = 'highpass';
  rainHighpass.frequency.value = 3800;
  const rainHissGain = ctx.createGain();
  rainHissGain.gain.value = 0.16;
  rainHiss.connect(rainHighpass).connect(rainHissGain).connect(rainGain);
  rainHiss.start();
  register(rainHiss);
  register(rainHighpass);
  register(rainHissGain);

  /* -------------------------------- 3. Café hum ------------------------------- */
  const cafeGain = makeChannelGain('cafe');

  // Room rumble: heavily low-passed brown noise.
  const cafeRumble = createLoopingNoise(ctx, 'brown');
  const cafeLowpass = ctx.createBiquadFilter();
  cafeLowpass.type = 'lowpass';
  cafeLowpass.frequency.value = 220;
  cafeLowpass.Q.value = 0.9;
  const cafeRumbleGain = ctx.createGain();
  cafeRumbleGain.gain.value = 0.85;
  cafeRumble.connect(cafeLowpass).connect(cafeRumbleGain).connect(cafeGain);
  cafeRumble.start();
  register(cafeRumble);
  register(cafeLowpass);
  register(cafeRumbleGain);

  // Distant conversation: a resonant band-pass slowly sweeping the mid-range.
  const cafeResonance = createLoopingNoise(ctx, 'brown');
  const cafeBandpass = ctx.createBiquadFilter();
  cafeBandpass.type = 'bandpass';
  cafeBandpass.frequency.value = 650;
  cafeBandpass.Q.value = 9;
  const cafeBandGain = ctx.createGain();
  cafeBandGain.gain.value = 0.5;
  const cafeLFO = ctx.createOscillator();
  cafeLFO.type = 'sine';
  cafeLFO.frequency.value = 0.055;
  const cafeLFODepth = ctx.createGain();
  cafeLFODepth.gain.value = 260;
  cafeLFO.connect(cafeLFODepth).connect(cafeBandpass.frequency);
  cafeLFO.start();
  cafeResonance.connect(cafeBandpass).connect(cafeBandGain).connect(cafeGain);
  cafeResonance.start();
  register(cafeResonance);
  register(cafeBandpass);
  register(cafeBandGain);
  register(cafeLFO);
  register(cafeLFODepth);

  /* ------------------------------- 4. Fireplace ------------------------------ */
  const fireGain = makeChannelGain('fire');

  // Body: brown noise, low and warm, like a room with a stove in it.
  const fireBody = createLoopingNoise(ctx, 'brown');
  const fireLowpass = ctx.createBiquadFilter();
  fireLowpass.type = 'lowpass';
  fireLowpass.frequency.value = 240;
  fireLowpass.Q.value = 0.6;
  const fireBodyGain = ctx.createGain();
  fireBodyGain.gain.value = 0.8;
  fireBody.connect(fireLowpass).connect(fireBodyGain).connect(fireGain);
  fireBody.start();
  register(fireBody);
  register(fireLowpass);
  register(fireBodyGain);

  // Crackle: short band-passed bursts at irregular intervals. Each one is its own
  // source with a 40 to 90 ms envelope, so nothing loops and nothing repeats.
  const crackleBuffer = createNoiseBuffer(ctx, 'white');
  let fireTimer = null;

  /*
   * Crackles are queued on the audio clock, not fired whenever a timer happens
   * to run. A hidden tab has its timers clamped to about a second, and the old
   * version of this turned into a metronome the moment CoFlow went into the
   * background. Queuing a second and a half ahead keeps the rhythm irregular
   * even when the timer is late, which is what makes background ambience
   * sound like a fire rather than a clock.
   */
  let crackleAt = 0;

  const playCrackleAt = (at) => {
    try {
      const burst = ctx.createBufferSource();
      burst.buffer = crackleBuffer;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900 + Math.random() * 2600;
      band.Q.value = 1.4 + Math.random() * 3;
      const envelope = ctx.createGain();
      const length = 0.04 + Math.random() * 0.05;
      const peak = 0.05 + Math.random() * 0.16;
      envelope.gain.setValueAtTime(0.0001, at);
      envelope.gain.exponentialRampToValueAtTime(peak, at + 0.006);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
      burst.connect(band).connect(envelope).connect(fireGain);
      burst.start(at, Math.random() * 4);
      burst.stop(at + length + 0.02);
      burst.onended = () => {
        try {
          burst.disconnect();
          band.disconnect();
          envelope.disconnect();
        } catch {
          /* noop */
        }
      };
    } catch {
      /* context may be closing */
    }
  };

  /* Fill the next window, then come back for more. */
  const scheduleCrackle = () => {
    if (disposed) return;
    const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    if (crackleAt < now) crackleAt = now;
    const horizon = now + 1.5;
    while (crackleAt < horizon) {
      crackleAt += 0.12 + Math.random() * 0.9;
      playCrackleAt(crackleAt);
    }
    fireTimer = window.setTimeout(scheduleCrackle, 700);
  };
  scheduleCrackle();

  /* ------------------------------- 5. Night wind ----------------------------- */
  const windGain = makeChannelGain('wind');

  // Gusts: pink noise through a low-pass whose corner wanders, which reads as air
  // moving past a window rather than as static.
  const windSource = createLoopingNoise(ctx, 'pink');
  const windLowpass = ctx.createBiquadFilter();
  windLowpass.type = 'lowpass';
  windLowpass.frequency.value = 520;
  windLowpass.Q.value = 0.9;
  const windSweepLFO = ctx.createOscillator();
  windSweepLFO.type = 'sine';
  windSweepLFO.frequency.value = 0.045;
  const windSweepDepth = ctx.createGain();
  windSweepDepth.gain.value = 260;
  windSweepLFO.connect(windSweepDepth).connect(windLowpass.frequency);
  windSweepLFO.start();
  register(windSweepLFO);
  register(windSweepDepth);

  // Breathing: a second, slower LFO on amplitude. Two rates that never align
  // exactly are what stop a loop from being audible.
  const windBody = ctx.createGain();
  windBody.gain.value = 0.72;
  const windBreathLFO = ctx.createOscillator();
  windBreathLFO.type = 'sine';
  windBreathLFO.frequency.value = 0.07;
  const windBreathDepth = ctx.createGain();
  windBreathDepth.gain.value = 0.22;
  windBreathLFO.connect(windBreathDepth).connect(windBody.gain);
  windBreathLFO.start();
  register(windBreathLFO);
  register(windBreathDepth);

  windSource.connect(windLowpass).connect(windBody).connect(windGain);
  windSource.start();
  register(windSource);
  register(windLowpass);
  register(windBody);

  /* --------------------------- 6. Binaural 40Hz focus ------------------------ */
  const binauralGain = makeChannelGain('binaural');

  const merger = ctx.createChannelMerger(2);
  const binauralMix = ctx.createGain();
  binauralMix.gain.value = 0.5;
  merger.connect(binauralMix).connect(binauralGain);

  // 240 - 200 = 40Hz beat frequency (gamma band) perceived inside the head.
  const leftOsc = ctx.createOscillator();
  leftOsc.type = 'sine';
  leftOsc.frequency.value = 200;
  const rightOsc = ctx.createOscillator();
  rightOsc.type = 'sine';
  rightOsc.frequency.value = 240;

  // A touch of triangle adds warmth without breaking the binaural illusion.
  const leftWarm = ctx.createOscillator();
  leftWarm.type = 'triangle';
  leftWarm.frequency.value = 200;
  const rightWarm = ctx.createOscillator();
  rightWarm.type = 'triangle';
  rightWarm.frequency.value = 240;
  const warmTrim = ctx.createGain();
  warmTrim.gain.value = 0.08;

  const leftBus = ctx.createGain();
  const rightBus = ctx.createGain();
  leftOsc.connect(leftBus);
  leftWarm.connect(warmTrim).connect(leftBus);
  rightOsc.connect(rightBus);
  rightWarm.connect(warmTrim).connect(rightBus);
  leftBus.connect(merger, 0, 0);
  rightBus.connect(merger, 0, 1);

  leftOsc.start();
  rightOsc.start();
  leftWarm.start();
  rightWarm.start();
  [leftOsc, rightOsc, leftWarm, rightWarm, leftBus, rightBus, merger, binauralMix, warmTrim].forEach(
    register,
  );

  // Sub-audible glide keeps the two oscillators perceptually fresh over long sessions.
  const driftLFO = ctx.createOscillator();
  driftLFO.type = 'sine';
  driftLFO.frequency.value = 0.03;
  const driftDepth = ctx.createGain();
  driftDepth.gain.value = 0.6;
  driftLFO.connect(driftDepth).connect(rightOsc.detune);
  driftLFO.start();
  register(driftLFO);
  register(driftDepth);

  /* Randomised re-targeting makes the café murmur feel organic rather than cyclic. */
  let cafeSweepTimer = null;
  const scheduleCafeSweep = () => {
    const delay = 6000 + Math.random() * 5000;
    cafeSweepTimer = window.setTimeout(() => {
      try {
        const now = ctx.currentTime;
        cafeBandpass.frequency.setTargetAtTime(380 + Math.random() * 720, now, 2.2);
        cafeBandpass.Q.setTargetAtTime(6 + Math.random() * 8, now, 2.2);
      } catch {
        /* context may be closing */
      }
      scheduleCafeSweep();
    }, delay);
  };
  scheduleCafeSweep();

  /* ---------------------------------- API ----------------------------------- */

  /* From here on there is a live graph, and that is worth being able to see. */
  markState('running');

  const channelGains = {
    brown: brownGain,
    rain: rainGain,
    cafe: cafeGain,
    fire: fireGain,
    wind: windGain,
    binaural: binauralGain,
  };

  return {
    master,

    /** What the clock is doing right now, for tests and for `?debug=1`. */
    state: () => {
      try {
        return ctx.state;
      } catch {
        return 'closed';
      }
    },

    /** @param {'brown'|'rain'|'cafe'|'fire'|'wind'|'binaural'} id @param {number} volume 0 to 100 */
    setVolume(id, volume) {
      const gain = channelGains[id];
      if (!gain) return;
      const target = volumeToGain(id, volume);
      const now = ctx.currentTime;
      // setTargetAtTime gives click-free moves and survives rapid slider drags.
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(target, now, 0.06);
    },

    setMaster(level) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(Math.min(1, Math.max(0, level)), now, 0.05);
    },

    dispose() {
      disposed = true;
      if (cafeSweepTimer !== null) {
        window.clearTimeout(cafeSweepTimer);
        cafeSweepTimer = null;
      }
      if (fireTimer !== null) {
        window.clearTimeout(fireTimer);
        fireTimer = null;
      }
      disposable.forEach((node) => {
        try {
          node.stop();
        } catch {
          /* already stopped */
        }
      });
      disconnectors.forEach((node) => {
        try {
          node.disconnect();
        } catch {
          /* no-op */
        }
      });
      try {
        limiter.disconnect();
      } catch {
        /* no-op */
      }
      markState('closed');
    },
  };
}

/** Fully tear down the shared context (used on unmount of the audio hook). */
export async function closeAudioContext() {
  if (!sharedContext) return;
  const ctx = sharedContext;
  sharedContext = null;
  try {
    await ctx.close();
  } catch {
    /* already closed */
  }
}
