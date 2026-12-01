/**
 * usePomodoro, drift-free sprint engine with selectable durations.
 *
 * The single source of truth is an absolute `endsAt` timestamp. Every tick (and
 * every tab-visibility change) recomputes `remaining = endsAt - Date.now()`, so
 * throttled background tabs, sleeping laptops and dropped frames can never
 * desynchronise the countdown the way a naive `setInterval` decrement would.
 *
 * Durations are data, not constants: every mode carries its own length, the
 * user can change it (5 to 180 min), and a sprint adopted from another person
 * carries its own length too, a 90-minute block travels intact.
 *
 * The running sprint is persisted, so reloading the tab resumes the same clock
 * instead of silently losing a 50-minute block.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playChime } from '../lib/chime.js';
import { STORAGE_KEYS, readStorage, writeStorage } from '../lib/storage.js';

export const POMODORO_MODES = [
  { id: 'focus', label: 'Focus Sprint', shortLabel: 'Focus', minutes: 25, hint: '25 min deep block' },
  { id: 'short', label: 'Short Break', shortLabel: 'Break', minutes: 5, hint: '5 min reset' },
  { id: 'deep', label: 'Deep Work', shortLabel: 'Deep', minutes: 50, hint: '50 min flow state' },
];

export const STATUS = Object.freeze({
  idle: 'idle',
  running: 'running',
  paused: 'paused',
  complete: 'complete',
});

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 180;
export const DURATION_PRESETS = Object.freeze([15, 25, 50]);

const TICK_MS = 200;
const MODE_IDS = new Set(POMODORO_MODES.map((mode) => mode.id));

const clampMinutes = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(numeric)));
};

const defaultDurations = () =>
  POMODORO_MODES.reduce((accumulator, mode) => {
    accumulator[mode.id] = mode.minutes;
    return accumulator;
  }, {});

const getModeMeta = (id) => POMODORO_MODES.find((mode) => mode.id === id) ?? POMODORO_MODES[0];

/** Validator for the persisted timer blob; anything odd collapses to defaults. */
function validateTimer(value) {
  if (typeof value !== 'object' || value === null) return undefined;

  const durations = defaultDurations();
  const rawDurations = value.durations;
  if (rawDurations && typeof rawDurations === 'object') {
    Object.keys(durations).forEach((id) => {
      const next = clampMinutes(rawDurations[id]);
      if (next !== null) durations[id] = next;
    });
  }

  const session = value.session;
  let persistedSession = null;
  if (session && typeof session === 'object' && MODE_IDS.has(session.modeId)) {
    const endsAt = Number(session.endsAt);
    const remaining = Number(session.remaining);
    persistedSession = {
      modeId: session.modeId,
      endsAt: Number.isFinite(endsAt) && endsAt > 0 ? endsAt : 0,
      remaining: Number.isFinite(remaining) && remaining >= 0 ? remaining : 0,
      status: typeof session.status === 'string' ? session.status : STATUS.idle,
    };
  }

  return { durations, session: persistedSession };
}

/**
 * @param {{
 *   onComplete?: (mode: { id: string, label: string, minutes: number }) => void,
 *   prefs?: { breakRule?: 'auto'|'fixed', autoStartBreaks?: boolean },
 * }} options
 */
export function usePomodoro({ onComplete, prefs } = {}) {
  const initial = useMemo(
    () => readStorage(STORAGE_KEYS.timer, validateTimer, null) ?? { durations: defaultDurations(), session: null },
    [],
  );

  const [durations, setDurations] = useState(initial.durations);
  const [modeId, setModeId] = useState(() => {
    const persisted = initial.session;
    return persisted && persisted.endsAt > Date.now() ? persisted.modeId : POMODORO_MODES[0].id;
  });
  const [status, setStatus] = useState(STATUS.idle);
  const [remainingMs, setRemainingMs] = useState(() => {
    const persisted = initial.session;
    const persistingMode = persisted && persisted.endsAt > Date.now() ? persisted.modeId : POMODORO_MODES[0].id;
    return (initial.durations[persistingMode] ?? 25) * 60 * 1000;
  });
  const [sessionsCompleted, setSessionsCompleted] = useState(0);

  const endsAtRef = useRef(0);
  const intervalRef = useRef(null);
  const statusRef = useRef(STATUS.idle);
  const remainingRef = useRef(remainingMs);
  const modeRef = useRef(modeId);
  const durationsRef = useRef(durations);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  /* Preferences are read inside stable callbacks, so they live in a ref rather
     than the dependency arrays (which would rebuild the ticker on every toggle). */
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  durationsRef.current = durations;

  const durationMs = useMemo(
    () => (durations[modeId] ?? 25) * 60 * 1000,
    [durations, modeId],
  );

  const commitStatus = useCallback((next) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const commitRemaining = useCallback((next) => {
    remainingRef.current = next;
    setRemainingMs(next);
  }, []);

  const clearTicker = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  /** Recompute from the clock, the only place remaining time is derived. */
  const sync = useCallback(() => {
    if (endsAtRef.current === 0) return remainingRef.current;
    return Math.max(0, endsAtRef.current - Date.now());
  }, []);

  /* ------------------------------ transitions ------------------------------ */

  const finish = useCallback(() => {
    clearTicker();
    endsAtRef.current = 0;
    commitRemaining(0);
    commitStatus(STATUS.complete);
    setSessionsCompleted((count) => count + 1);
    playChime('session');

    const finished = getModeMeta(modeRef.current);
    onCompleteRef.current?.({
      ...finished,
      minutes: durationsRef.current[modeRef.current] ?? 25,
    });

    /*
     * Optionally roll straight into the break. Deferred by a beat so the
     * completion toast and the finished ring are seen first, and guarded on
     * the status, so pressing start or switching mode in that beat wins.
     */
    const isFocusBlock = finished.id === 'focus' || finished.id === 'deep';
    if (prefsRef.current?.autoStartBreaks && isFocusBlock) {
      window.setTimeout(() => {
        if (statusRef.current !== STATUS.complete) return;
        const breakMinutes = durationsRef.current.short ?? 5;
        modeRef.current = 'short';
        endsAtRef.current = Date.now() + breakMinutes * 60 * 1000;
        setModeId('short');
        commitRemaining(breakMinutes * 60 * 1000);
        commitStatus(STATUS.running);
      }, 1400);
    }
  }, [clearTicker, commitRemaining, commitStatus]);

  const start = useCallback(() => {
    if (statusRef.current === STATUS.running) return;
    // Restarting after a completed sprint begins a fresh interval.
    const base =
      statusRef.current === STATUS.complete
        ? (durationsRef.current[modeRef.current] ?? 25) * 60 * 1000
        : remainingRef.current;
    endsAtRef.current = Date.now() + Math.max(base, 0);
    const wasPaused = statusRef.current === STATUS.paused;
    commitRemaining(Math.max(base, 0));
    commitStatus(STATUS.running);
    playChime(wasPaused ? 'resume' : 'start');
  }, [commitRemaining, commitStatus]);

  const pause = useCallback(() => {
    if (statusRef.current !== STATUS.running) return;
    const nextRemaining = sync();
    endsAtRef.current = 0;
    commitRemaining(nextRemaining);
    commitStatus(STATUS.paused);
    playChime('pause');
  }, [commitRemaining, commitStatus, sync]);

  const toggle = useCallback(() => {
    if (statusRef.current === STATUS.running) pause();
    else start();
  }, [pause, start]);

  const reset = useCallback(
    (nextModeId) => {
      const targetMode = MODE_IDS.has(nextModeId) ? nextModeId : modeRef.current;
      clearTicker();
      endsAtRef.current = 0;
      modeRef.current = targetMode;
      setModeId(targetMode);
      commitRemaining((durationsRef.current[targetMode] ?? 25) * 60 * 1000);
      commitStatus(STATUS.idle);
    },
    [clearTicker, commitRemaining, commitStatus],
  );

  const setMode = useCallback(
    (nextModeId) => {
      if (!MODE_IDS.has(nextModeId)) return;
      clearTicker();
      endsAtRef.current = 0;
      modeRef.current = nextModeId;
      setModeId(nextModeId);
      commitRemaining((durationsRef.current[nextModeId] ?? 25) * 60 * 1000);
      commitStatus(STATUS.idle);
    },
    [clearTicker, commitRemaining, commitStatus],
  );

  /**
   * Choose a length for one mode (defaults to the active one).
   * A custom focus block scales the break to a fifth of it, so a 90-minute
   * sprint is never followed by a five-minute "reset".
   */
  const setMinutes = useCallback(
    (minutes, targetModeId) => {
      const target = MODE_IDS.has(targetModeId) ? targetModeId : modeRef.current;
      const next = clampMinutes(minutes);
      if (next === null) return false;

      setDurations((current) => {
        const updated = { ...current, [target]: next };
        // A break is a fifth of the block, unless the user pinned one.
        if ((target === 'focus' || target === 'deep') && prefsRef.current?.breakRule !== 'fixed') {
          updated.short = Math.min(15, Math.max(3, Math.round(next * 0.2)));
        }
        durationsRef.current = updated;
        return updated;
      });

      // Changing the length of the mode you're sitting on re-arms the clock.
      if (target === modeRef.current && statusRef.current !== STATUS.running) {
        commitRemaining(next * 60 * 1000);
        if (statusRef.current === STATUS.complete) commitStatus(STATUS.idle);
      }
      return true;
    },
    [commitRemaining, commitStatus],
  );

  /**
   * Join someone else's sprint: adopt their mode, their length and their
   * absolute end time, so both clocks hit zero together. Ignores anything not
   * plausibly a real sprint (already over, or further out than the length).
   */
  const adoptSprint = useCallback(
    (nextModeId, nextEndsAt, nextMinutes) => {
      if (!MODE_IDS.has(nextModeId)) return false;
      if (!Number.isFinite(nextEndsAt)) return false;

      const minutes = clampMinutes(nextMinutes) ?? durationsRef.current[nextModeId] ?? 25;
      const now = Date.now();
      const latest = now + minutes * 60 * 1000;
      // Clamp: never accept a clock that is already over, or absurdly far away.
      const safeEndsAt = Math.min(nextEndsAt, latest);
      if (safeEndsAt <= now + 1000) return false;

      setDurations((current) => {
        const updated = { ...current, [nextModeId]: minutes };
        durationsRef.current = updated;
        return updated;
      });

      clearTicker();
      modeRef.current = nextModeId;
      setModeId(nextModeId);
      endsAtRef.current = safeEndsAt;
      commitRemaining(safeEndsAt - now);
      commitStatus(STATUS.running);
      return true;
    },
    [clearTicker, commitRemaining, commitStatus],
  );

  /**
   * Schedule a sprint that starts at a shared timestamp (invite links carry one).
   * Returns false when the start is implausible, more than a minute in the past
   * or absurdly far in the future.
   */
  const scheduleSprint = useCallback(
    (nextModeId, startsAt, nextMinutes) => {
      if (!MODE_IDS.has(nextModeId)) return false;
      const minutes = clampMinutes(nextMinutes);
      if (minutes === null || !Number.isFinite(startsAt)) return false;

      const now = Date.now();
      if (startsAt < now - 60000) return false;
      if (startsAt > now + 12 * 60 * 60 * 1000) return false;

      const endsAt = startsAt + minutes * 60 * 1000;
      return adoptSprint(nextModeId, Math.max(endsAt, now + 1000), minutes);
    },
    [adoptSprint],
  );

  /** Skip ahead: land on a completed state without a chime. */
  const skip = useCallback(() => {
    clearTicker();
    endsAtRef.current = 0;
    commitRemaining(0);
    commitStatus(STATUS.complete);
  }, [clearTicker, commitRemaining, commitStatus]);

  /* --------------------------------- resume -------------------------------- */

  useEffect(() => {
    const persisted = initial.session;
    if (!persisted || persisted.endsAt <= 0) return;

    const now = Date.now();
    if (persisted.endsAt > now + 1000) {
      modeRef.current = persisted.modeId;
      endsAtRef.current = persisted.endsAt;
      commitRemaining(persisted.endsAt - now);
      commitStatus(STATUS.running);
      return;
    }

    // It elapsed while the tab was closed: show the finished state, no chime.
    modeRef.current = persisted.modeId;
    setModeId(persisted.modeId);
    commitRemaining(0);
    commitStatus(STATUS.complete);
  }, [initial.session, commitRemaining, commitStatus]);

  /* ------------------------------- persistence ----------------------------- */

  useEffect(() => {
    const session =
      status === STATUS.running && endsAtRef.current > 0
        ? { modeId, endsAt: endsAtRef.current, remaining: remainingMs, status }
        : status === STATUS.paused
          ? { modeId, endsAt: 0, remaining: remainingMs, status }
          : null;
    writeStorage(STORAGE_KEYS.timer, { durations, session });
  }, [durations, modeId, status, remainingMs]);

  /* --------------------------------- ticker -------------------------------- */

  useEffect(() => {
    if (status !== STATUS.running) {
      clearTicker();
      return undefined;
    }

    const tick = () => {
      const next = sync();
      commitRemaining(next);
      if (next <= 0) finish();
    };

    tick();
    intervalRef.current = window.setInterval(tick, TICK_MS);

    // Browsers throttle intervals in background tabs; resync the instant we return.
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTicker();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [status, sync, finish, clearTicker, commitRemaining]);

  /* Keep the tab title useful while a sprint runs. */
  useEffect(() => {
    const minutes = Math.floor(remainingMs / 60000);
    const seconds = `${Math.floor((remainingMs % 60000) / 1000)}`.padStart(2, '0');
    if (status === STATUS.running) {
      document.title = `${minutes}:${seconds} · ${getModeMeta(modeId).shortLabel} · CoFlow`;
    } else if (status === STATUS.complete) {
      document.title = 'Sprint complete · CoFlow';
    } else {
      document.title = 'CoFlow: quiet rooms for calm momentum';
    }
  }, [remainingMs, status, modeId]);

  useEffect(() => clearTicker, [clearTicker]);

  const modeMinutes = durations[modeId] ?? 25;
  const totalMs = Math.max(durationMs, 1);
  const elapsedRatio = totalMs > 0 ? 1 - Math.min(1, remainingMs / totalMs) : 0;

  return {
    mode: { ...getModeMeta(modeId), minutes: modeMinutes },
    modeId,
    modes: POMODORO_MODES.map((entry) => ({ ...entry, minutes: durations[entry.id] ?? entry.minutes })),
    durations,
    status,
    isRunning: status === STATUS.running,
    isComplete: status === STATUS.complete,
    remainingMs,
    durationMs,
    /** 0 → 1, how much of the sprint has been spent. */
    elapsedRatio,
    /** 0 → 1, how much of the ring should stay lit. */
    remainingRatio: 1 - elapsedRatio,
    sessionsCompleted,
    /** Absolute end timestamp of the running sprint (0 when not running). */
    endsAt: status === STATUS.running ? endsAtRef.current : 0,
    start,
    pause,
    toggle,
    reset,
    skip,
    setMode,
    setMinutes,
    adoptSprint,
    scheduleSprint,
  };
}
