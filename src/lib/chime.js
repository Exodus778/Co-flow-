/**
 * chime.js, procedural notification tones.
 *
 * Every cue is synthesised from oscillators and an envelope: no assets, no
 * libraries, no `new Audio()`. There are two families. Big moments (a sprint
 * ending, a goal checked off) get a harmonic chime; small movements (starting,
 * pausing, someone knocking at the door) get a short, quiet figure so the app
 * acknowledges what you did without interrupting the room.
 *
 * The palette follows the theme. Midnight is low and warm, Matcha sits a whole
 * tone higher with a rounder filter, Paper is brightest and most bell like. Same
 * gesture, different material, so switching theme changes how the app sounds and
 * not only how it looks.
 */

import { resumeAudio } from './audioEngine.js';

/**
 * Which cues are allowed to make a sound. Module state rather than props,
 * because the sprint engine, the goal queue, the door and the room all ring
 * these, and threading one preference through four hooks would couple them to
 * settings for no reason. Defaults are permissive so audio works before prefs
 * have hydrated.
 */
const cuePreferences = { session: true, goal: true, interface: true };

export function configureChimes(next) {
  if (!next || typeof next !== 'object') return;
  if (typeof next.session === 'boolean') cuePreferences.session = next.session;
  if (typeof next.goal === 'boolean') cuePreferences.goal = next.goal;
  if (typeof next.interface === 'boolean') cuePreferences.interface = next.interface;
}

export const chimesEnabled = (kind = 'session') => cuePreferences[kind] !== false;

/* Which preference each cue answers to. */
const CUE_GROUP = {
  session: 'session',
  goal: 'goal',
  start: 'interface',
  pause: 'interface',
  resume: 'interface',
  knock: 'interface',
  theme: 'interface',
  join: 'interface',
};

const CHIME_VOICES = {
  /* Warm, resolving major triad: you finished, well done. */
  session: {
    peak: 0.22,
    filter: 4200,
    notes: [
      { frequency: 523.25, at: 0, decay: 2.4 }, // C5
      { frequency: 659.25, at: 0.18, decay: 2.2 }, // E5
      { frequency: 783.99, at: 0.36, decay: 2.6 }, // G5
      { frequency: 1046.5, at: 0.54, decay: 1.8 }, // C6
    ],
  },
  /* Short and bright, for a checked-off micro-goal. */
  goal: {
    peak: 0.16,
    filter: 6200,
    notes: [
      { frequency: 659.25, at: 0, decay: 0.5 },
      { frequency: 987.77, at: 0.085, decay: 0.7 },
    ],
  },
  /* A fifth opening upward: the sprint begins. */
  start: {
    peak: 0.13,
    filter: 5200,
    notes: [
      { frequency: 392, at: 0, decay: 0.34 },
      { frequency: 587.33, at: 0.1, decay: 0.6 },
    ],
  },
  /* One soft, low note: the clock is holding, nothing is lost. */
  pause: {
    peak: 0.11,
    filter: 2600,
    notes: [{ frequency: 349.23, at: 0, decay: 0.5 }],
  },
  /* The same fifth, arriving rather than leaving. */
  resume: {
    peak: 0.12,
    filter: 4800,
    notes: [
      { frequency: 349.23, at: 0, decay: 0.3 },
      { frequency: 523.25, at: 0.09, decay: 0.55 },
    ],
  },
  /* Two falling notes at the door: someone would like to come in. */
  knock: {
    peak: 0.14,
    filter: 3400,
    notes: [
      { frequency: 440, at: 0, decay: 0.42 },
      { frequency: 329.63, at: 0.22, decay: 0.7 },
    ],
  },
  /* Picking a theme should be audible: the palette introduces itself. */
  theme: {
    peak: 0.1,
    filter: 5600,
    notes: [
      { frequency: 523.25, at: 0, decay: 0.42 },
      { frequency: 783.99, at: 0.075, decay: 0.7 },
    ],
  },
  /* A single warm note: somebody sat down beside you. */
  join: {
    peak: 0.09,
    filter: 3000,
    notes: [{ frequency: 659.25, at: 0, decay: 0.9 }],
  },
};

/*
 * Theme material. `ratio` transposes the whole figure, `filter` moves the
 * low-pass corner, `overtone` changes how much triangle sits under the sine.
 */
const CHIME_THEMES = {
  midnight: { ratio: 1, filter: 1, overtone: 0.22 },
  matcha: { ratio: 1.0595, filter: 0.78, overtone: 0.15 },
  paper: { ratio: 1.1892, filter: 1.45, overtone: 0.3 },
};

let chimeTheme = 'midnight';

export function setChimeTheme(theme) {
  chimeTheme = Object.prototype.hasOwnProperty.call(CHIME_THEMES, theme) ? theme : 'midnight';
}

export const getChimeTheme = () => chimeTheme;

/**
 * Play a cue. Safe to call from any handler: it no-ops when audio is unsupported
 * or blocked, and never throws.
 * @param {'session'|'goal'|'start'|'pause'|'resume'|'knock'|'join'} kind
 */
export async function playChime(kind = 'session') {
  if (!chimesEnabled(CUE_GROUP[kind] ?? 'session')) return;
  const voice = CHIME_VOICES[kind] ?? CHIME_VOICES.session;
  const material = CHIME_THEMES[chimeTheme] ?? CHIME_THEMES.midnight;
  const ctx = await resumeAudio();
  if (!ctx) return;

  try {
    const start = ctx.currentTime + 0.02;

    // A soft low-pass keeps the whole gesture rounded rather than piercing.
    const toneShaper = ctx.createBiquadFilter();
    toneShaper.type = 'lowpass';
    toneShaper.frequency.value = Math.min(12000, voice.filter * material.filter);
    toneShaper.Q.value = 0.4;

    const out = ctx.createGain();
    out.gain.value = 1;
    toneShaper.connect(out).connect(ctx.destination);

    voice.notes.forEach(({ frequency, at, decay }) => {
      const noteStart = start + at;
      const noteDuration = Math.max(0.12, decay);
      const pitch = frequency * material.ratio;

      const noteGain = ctx.createGain();
      noteGain.gain.setValueAtTime(0.0001, noteStart);
      noteGain.gain.exponentialRampToValueAtTime(voice.peak, noteStart + 0.03);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + noteDuration);
      noteGain.connect(toneShaper);

      const fundamental = ctx.createOscillator();
      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(pitch, noteStart);

      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(pitch * 2, noteStart);
      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = material.overtone;

      fundamental.connect(noteGain);
      overtone.connect(overtoneGain).connect(noteGain);

      fundamental.start(noteStart);
      overtone.start(noteStart);
      fundamental.stop(noteStart + noteDuration + 0.05);
      overtone.stop(noteStart + noteDuration + 0.05);

      overtone.onended = () => {
        try {
          fundamental.disconnect();
          overtone.disconnect();
          overtoneGain.disconnect();
          noteGain.disconnect();
        } catch {
          /* noop */
        }
      };
    });

    // Release the shared shaper once the longest note has decayed.
    const longest = Math.max(...voice.notes.map((note) => note.at + note.decay)) + 0.3;
    window.setTimeout(() => {
      try {
        toneShaper.disconnect();
        out.disconnect();
      } catch {
        /* noop */
      }
    }, longest * 1000);
  } catch {
    /* Never let audio break a user flow. */
  }
}
