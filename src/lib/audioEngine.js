/**
 * audioEngine.js — the procedural Web Audio layer.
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
});

const EXP_CURVE = 1.5; // perceptual feel: quiet movements stay quiet

const volumeToGain = (channel, volume) =>
  Math.pow(Math.min(100, Math.max(0, volume)) / 100, EXP_CURVE) * CHANNEL_TRIM[channel];

/**
 * Build the full ambient graph.
 * @param {AudioContext} ctx
 * @param {Record<string, number>} volumes initial 0–100 values per channel
 * @returns {{ master: GainNode, setVolume: Function, setMuted: Function, setMaster: Function, dispose: Function }}
 */
export function createAmbientGraph(ctx, volumes = {}) {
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

  /* --------------------------- 4. Binaural 40Hz focus ------------------------ */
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

  const channelGains = {
    brown: brownGain,
    rain: rainGain,
    cafe: cafeGain,
    binaural: binauralGain,
  };

  return {
    master,

    /** @param {'brown'|'rain'|'cafe'|'binaural'} id @param {number} volume 0–100 */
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
      if (cafeSweepTimer !== null) {
        window.clearTimeout(cafeSweepTimer);
        cafeSweepTimer = null;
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
