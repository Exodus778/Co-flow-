/**
 * prefs.js, the shape, defaults and validator for user preferences.
 *
 * Everything here is a *default*: a preference never overrides something you
 * are actively adjusting in the room (the theme switcher, the volume sliders).
 * That keeps one rule: settings decides how the app starts, the room decides
 * what happens right now.
 *
 * Stored as a single validated object under `coflow.v1:prefs`. One key means
 * one parse, one failure mode, and an unknown/corrupt payload degrades to
 * defaults instead of poisoning hydration the way five independent keys would.
 */

import { isPlainObject } from './storage.js';

export const BREAK_RULES = Object.freeze(['auto', 'fixed']);

export const DEFAULT_PREFS = Object.freeze({
  /** Warm triad when a sprint hits zero. */
  chimeSession: true,
  /** Two-note blip when a micro-goal is checked off. */
  chimeGoal: true,
  /** Quiet cues for starting, pausing, knocking and someone arriving. */
  chimeInterface: true,
  /**
   * 'auto' , a break is a fifth of the focus block, clamped to 3 to 15 min.
   * 'fixed', you pick the break length and it never moves underneath you.
   */
  breakRule: 'auto',
  /** Roll straight into the break when a focus block ends. */
  autoStartBreaks: false,
  /** Honour a "less motion" choice on top of the OS setting. */
  reduceMotion: false,
  /**
   * Keep ambience running while CoFlow sits in another tab or window.
   *
   * Off by default: sound from a page nobody is looking at reads as a bug, and
   * a hidden tab that hums is not what most people expect when they switch away
   * from a focus timer. When it is on, the tab stops being the boundary and the
   * mute button becomes the only one.
   */
  keepPlaying: false,
});

const clampMinutes = (value, min, max, fallback) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
};

/** Break length implied by a focus block when `breakRule` is 'auto'. */
export const derivedBreakMinutes = (focusMinutes) =>
  clampMinutes(Math.round(Number(focusMinutes) * 0.2), 3, 15, 5);

/**
 * Read any unknown value back into a complete, safe prefs object.
 * Unknown keys are dropped; booleans and enums are coerced, never trusted.
 */
export function validatePrefs(value) {
  if (!isPlainObject(value)) return { ...DEFAULT_PREFS };

  const bool = (key) => (typeof value[key] === 'boolean' ? value[key] : DEFAULT_PREFS[key]);

  return {
    chimeSession: bool('chimeSession'),
    chimeGoal: bool('chimeGoal'),
    chimeInterface: bool('chimeInterface'),
    breakRule: BREAK_RULES.includes(value.breakRule) ? value.breakRule : DEFAULT_PREFS.breakRule,
    autoStartBreaks: bool('autoStartBreaks'),
    reduceMotion: bool('reduceMotion'),
    keepPlaying: bool('keepPlaying'),
  };
}

/** Locked-down defaults for one section, for "Reset" buttons. */
export const PREF_SECTIONS = Object.freeze({
  sound: ['chimeSession', 'chimeGoal', 'chimeInterface', 'keepPlaying'],
  sprint: ['breakRule', 'autoStartBreaks'],
  appearance: ['reduceMotion'],
});

export const resetPrefs = (current, section) => {
  const keys = PREF_SECTIONS[section] ?? Object.keys(DEFAULT_PREFS);
  const next = { ...current };
  keys.forEach((key) => {
    next[key] = DEFAULT_PREFS[key];
  });
  return next;
};

export { clampMinutes };
