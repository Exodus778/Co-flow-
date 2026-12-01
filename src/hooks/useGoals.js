/**
 * useGoals — the micro-goal queue, single active focus and daily streak.
 *
 * Every mutation is pure-ish and happens inside a functional state updater.
 * Persistence is validated on read (see `validateGoalState`) so a tampered or
 * corrupted localStorage payload can never crash or pollute the app.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createId, isSafeId } from '../lib/id.js';
import { clampNumber, sanitizeGoal } from '../lib/sanitize.js';
import { STORAGE_KEYS, isPlainObject, readStorage, writeStorage } from '../lib/storage.js';
import { todayKey } from '../lib/time.js';
import { playChime } from '../lib/chime.js';

const MAX_GOALS = 100;
const MAX_LOG = 40;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const validateGoal = (raw) => {
  if (!isPlainObject(raw)) return null;
  if (!isSafeId(raw.id)) return null;
  const text = sanitizeGoal(raw.text);
  if (!text) return null;
  return {
    id: raw.id,
    text,
    done: raw.done === true,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
  };
};

const validateLogEntry = (raw) => {
  if (!isPlainObject(raw)) return null;
  if (!isSafeId(raw.id)) return null;
  const text = sanitizeGoal(raw.text);
  if (!text) return null;
  return {
    id: raw.id,
    text,
    completedAt: Number.isFinite(raw.completedAt) ? raw.completedAt : Date.now(),
  };
};

const validateGoalState = (raw) => {
  if (!isPlainObject(raw)) return undefined;

  const goals = Array.isArray(raw.goals)
    ? raw.goals.map(validateGoal).filter(Boolean).slice(0, MAX_GOALS)
    : [];
  const log = Array.isArray(raw.log)
    ? raw.log.map(validateLogEntry).filter(Boolean).slice(0, MAX_LOG)
    : [];

  const activeId =
    isSafeId(raw.activeId) && goals.some((goal) => goal.id === raw.activeId && !goal.done)
      ? raw.activeId
      : null;

  const streak = isPlainObject(raw.streak)
    ? {
        count: clampNumber(raw.streak.count, 0, 999, 0),
        date:
          typeof raw.streak.date === 'string' && DATE_PATTERN.test(raw.streak.date)
            ? raw.streak.date
            : todayKey(),
      }
    : { count: 0, date: todayKey() };

  return { goals, log, activeId, streak };
};

const emptyState = () => ({ goals: [], log: [], activeId: null, streak: { count: 0, date: todayKey() } });

const hydrate = () => readStorage(STORAGE_KEYS.goals, validateGoalState, emptyState());

export function useGoals() {
  const [state, setState] = useState(hydrate);

  /* Write-through persistence; failures are swallowed by writeStorage. */
  useEffect(() => {
    writeStorage(STORAGE_KEYS.goals, state);
  }, [state]);

  const addGoal = useCallback((input) => {
    const text = sanitizeGoal(input);
    if (!text) return { ok: false, reason: 'empty' };

    const goal = { id: createId(), text, done: false, createdAt: Date.now() };
    setState((prev) => {
      const goals = [goal, ...prev.goals].slice(0, MAX_GOALS);
      return { ...prev, goals, activeId: prev.activeId ?? goal.id };
    });
    return { ok: true, goal };
  }, []);

  const completeGoal = useCallback((id) => {
    if (!isSafeId(id)) return;

    setState((prev) => {
      const target = prev.goals.find((goal) => goal.id === id);
      if (!target || target.done) return prev;

      const today = todayKey();
      const goals = prev.goals.map((goal) => (goal.id === id ? { ...goal, done: true } : goal));
      const streakBase = prev.streak.date === today ? prev.streak : { count: 0, date: today };
      const streak = { count: Math.min(streakBase.count + 1, 999), date: today };
      const log = [
        { id: createId(), text: target.text, completedAt: Date.now() },
        ...prev.log,
      ].slice(0, MAX_LOG);

      // Promote the next open goal so there is always something to look at.
      const activeId =
        prev.activeId === id ? (goals.find((goal) => !goal.done)?.id ?? null) : prev.activeId;

      return { goals, activeId, streak, log };
    });

    playChime('goal');
  }, []);

  /** Undo a check-off (does not roll the streak back — it is a momentum counter). */
  const reopenGoal = useCallback((id) => {
    if (!isSafeId(id)) return;
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((goal) => (goal.id === id ? { ...goal, done: false } : goal)),
      activeId: prev.activeId ?? id,
    }));
  }, []);

  const deleteGoal = useCallback((id) => {
    if (!isSafeId(id)) return;
    setState((prev) => {
      const goals = prev.goals.filter((goal) => goal.id !== id);
      const activeId =
        prev.activeId === id ? (goals.find((goal) => !goal.done)?.id ?? null) : prev.activeId;
      return { ...prev, goals, activeId };
    });
  }, []);

  const setActiveGoal = useCallback((id) => {
    if (id === null) {
      setState((prev) => ({ ...prev, activeId: null }));
      return;
    }
    if (!isSafeId(id)) return;
    setState((prev) =>
      prev.goals.some((goal) => goal.id === id && !goal.done)
        ? { ...prev, activeId: id }
        : prev,
    );
  }, []);

  const clearCompleted = useCallback(() => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((goal) => !goal.done),
    }));
  }, []);

  const today = todayKey();
  const streakCount = state.streak.date === today ? state.streak.count : 0;

  const derived = useMemo(() => {
    const pending = state.goals.filter((goal) => !goal.done);
    const completed = state.goals.filter((goal) => goal.done);
    const activeGoal = state.goals.find((goal) => goal.id === state.activeId && !goal.done) ?? null;
    const completedToday = state.log.filter((entry) => {
      const date = new Date(entry.completedAt);
      return todayKey(date) === today;
    }).length;

    return { pending, completed, activeGoal, completedToday, total: state.goals.length };
  }, [state.goals, state.activeId, state.log, today]);

  return {
    goals: state.goals,
    log: state.log,
    activeGoal: derived.activeGoal,
    activeId: state.activeId,
    pendingGoals: derived.pending,
    completedGoals: derived.completed,
    completedToday: derived.completedToday,
    totalGoals: derived.total,
    streakCount,
    addGoal,
    completeGoal,
    reopenGoal,
    deleteGoal,
    setActiveGoal,
    clearCompleted,
  };
}
