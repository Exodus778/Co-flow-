/**
 * chime.js — procedural notification tones.
 *
 * A warm harmonic chime (sine fundamental + soft triangle overtone, exponential
 * gain decay) for finishing a sprint, and a crisp two-note blip for completing a
 * micro-goal. No assets, no libraries, no `new Audio()`.
 */

import { resumeAudio } from './audioEngine.js';

/**
 * Which cues are allowed to make a sound. Kept as module state rather than a
 * prop because two unrelated hooks (the sprint engine and the goal queue) ring
 * these, and threading a preference through both would couple them to settings.
 * Defaults are permissive so audio still works before prefs have hydrated.
 */
const cuePreferences = { session: true, goal: true };

export function configureChimes(next) {
  if (!next || typeof next !== 'object') return;
  if (typeof next.session === 'boolean') cuePreferences.session = next.session;
  if (typeof next.goal === 'boolean') cuePreferences.goal = next.goal;
}

export const chimesEnabled = (kind = 'session') => cuePreferences[kind] !== false;

const CHIME_VOICES = {
  /* Warm, resolving major triad — "you finished, well done". */
  session: {
    peak: 0.22,
    decay: 2.4,
    notes: [
      { frequency: 523.25, at: 0, decay: 2.4 }, // C5
      { frequency: 659.25, at: 0.18, decay: 2.2 }, // E5
      { frequency: 783.99, at: 0.36, decay: 2.6 }, // G5
      { frequency: 1046.5, at: 0.54, decay: 1.8 }, // C6 sparkle
    ],
  },
  /* Short, bright, satisfying — used for goal check-offs. */
  goal: {
    peak: 0.16,
    decay: 0.85,
    notes: [
      { frequency: 659.25, at: 0, decay: 0.5 },
      { frequency: 987.77, at: 0.085, decay: 0.7 },
    ],
  },
};

/**
 * Play a chime. Safe to call from any handler: it no-ops when audio is
 * unsupported or blocked, and never throws.
 * @param {'session'|'goal'} kind
 */
export async function playChime(kind = 'session') {
  if (!chimesEnabled(kind)) return;
  const voice = CHIME_VOICES[kind] ?? CHIME_VOICES.session;
  const ctx = await resumeAudio();
  if (!ctx) return;

  try {
    const start = ctx.currentTime + 0.02;

    // A soft low-pass keeps the whole gesture rounded rather than piercing.
    const toneShaper = ctx.createBiquadFilter();
    toneShaper.type = 'lowpass';
    toneShaper.frequency.value = kind === 'session' ? 4200 : 6200;
    toneShaper.Q.value = 0.4;

    const out = ctx.createGain();
    out.gain.value = 1;
    toneShaper.connect(out).connect(ctx.destination);

    voice.notes.forEach(({ frequency, at, decay }) => {
      const noteStart = start + at;
      const noteDuration = Math.max(0.12, decay);

      const noteGain = ctx.createGain();
      noteGain.gain.setValueAtTime(0.0001, noteStart);
      noteGain.gain.exponentialRampToValueAtTime(voice.peak, noteStart + 0.03);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + noteDuration);
      noteGain.connect(toneShaper);

      const fundamental = ctx.createOscillator();
      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(frequency, noteStart);

      const overtone = ctx.createOscillator();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(frequency * 2, noteStart);
      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = 0.22;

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
          /* no-op */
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
        /* no-op */
      }
    }, longest * 1000);
  } catch {
    /* Never let audio break a user flow. */
  }
}
