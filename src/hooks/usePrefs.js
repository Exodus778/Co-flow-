/**
 * usePrefs, persisted preferences plus the side effects they own.
 *
 * Two of these cannot be expressed as props: the reduce-motion flag has to
 * reach CSS (an attribute on <html>) and GSAP (a global time scale), and the
 * chime flags have to reach two hooks that don't know about settings. Both are
 * applied here, once, in effects, so no component has to know prefs exist.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import gsap from 'gsap';
import { STORAGE_KEYS, readStorage, writeStorage } from '../lib/storage.js';
import { DEFAULT_PREFS, resetPrefs, validatePrefs } from '../lib/prefs.js';
import { configureChimes } from '../lib/chime.js';

export function usePrefs() {
  const [prefs, setPrefs] = useState(() => {
    const stored = readStorage(STORAGE_KEYS.prefs, validatePrefs, DEFAULT_PREFS);
    return validatePrefs(stored);
  });

  /* Persist on every change; a failed write is silent (private mode, quota). */
  useEffect(() => {
    writeStorage(STORAGE_KEYS.prefs, prefs);
  }, [prefs]);

  /* Cues: one call, both hooks honour it. */
  useEffect(() => {
    configureChimes({
      session: prefs.chimeSession,
      goal: prefs.chimeGoal,
      interface: prefs.chimeInterface,
    });
  }, [prefs.chimeSession, prefs.chimeGoal, prefs.chimeInterface]);

  /*
   * "Less motion", belt and braces. The CSS rules in index.css zero out
   * transitions and animations, and GSAP's global timeline is sped up so a
   * tween that is mid-flight finishes immediately rather than being stranded
   * half-applied. Restored to real time when switched back off.
   */
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false';
    try {
      gsap.globalTimeline.timeScale(prefs.reduceMotion ? 100 : 1);
    } catch {
      /* GSAP is always present, but never let a tweak break the render */
    }
  }, [prefs.reduceMotion]);

  const setPref = useCallback((key, value) => {
    setPrefs((current) => {
      const next = validatePrefs({ ...current, [key]: value });
      // No-op changes shouldn't churn storage or re-render the tree.
      return Object.keys(next).every((name) => next[name] === current[name]) ? current : next;
    });
  }, []);

  const togglePref = useCallback((key) => {
    setPrefs((current) => validatePrefs({ ...current, [key]: !current[key] }));
  }, []);

  const resetSection = useCallback((section) => {
    setPrefs((current) => resetPrefs(current, section));
  }, []);

  /* While the OS asks for reduced motion, the app is already calm, expose that
     so settings can explain why the toggle appears to do nothing extra. */
  const systemReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const isDefault = useMemo(
    () => Object.keys(DEFAULT_PREFS).every((key) => prefs[key] === DEFAULT_PREFS[key]),
    [prefs],
  );

  return { prefs, setPref, togglePref, resetSection, isDefault, systemReducedMotion };
}
