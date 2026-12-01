/**
 * TimerPanel — hero sprint card: mode switch, ring, digits and transport.
 *
 * Purely presentational: all timing logic lives in `usePomodoro`, so this
 * component re-renders cheaply and can never desynchronise the clock.
 */

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import TimerRing from './TimerRing.jsx';
import { STATUS } from '../hooks/usePomodoro.js';
import { formatDuration } from '../lib/time.js';

const STATUS_COPY = {
  [STATUS.idle]: 'Ready when you are',
  [STATUS.running]: 'In flow — stay with it',
  [STATUS.paused]: 'Paused · take your time',
  [STATUS.complete]: 'Sprint complete · nice work',
};

export default function TimerPanel({ timer }) {
  const {
    modes,
    modeId,
    mode,
    status,
    isRunning,
    remainingMs,
    durationMs,
    remainingRatio,
    sessionsCompleted,
    toggle,
    reset,
    skip,
    setMode,
  } = timer;

  const elapsedMinutes = Math.floor((durationMs - remainingMs) / 60000);

  /**
   * Screen-reader announcements, deliberately quiet: only the final five minutes
   * and the finish line are spoken, so the countdown never becomes a metronome.
   */
  const [announcement, setAnnouncement] = useState('');
  const lastMinuteRef = useRef(null);

  useEffect(() => {
    if (!isRunning) {
      lastMinuteRef.current = null;
      return;
    }
    const minutesLeft = Math.ceil(remainingMs / 60000);
    if (lastMinuteRef.current === null) {
      lastMinuteRef.current = minutesLeft;
      return;
    }
    if (minutesLeft !== lastMinuteRef.current) {
      lastMinuteRef.current = minutesLeft;
      if (minutesLeft > 0 && minutesLeft <= 5) {
        setAnnouncement(`${minutesLeft} minute${minutesLeft === 1 ? '' : 's'} remaining`);
      }
    }
  }, [remainingMs, isRunning]);

  useEffect(() => {
    if (status === STATUS.complete) setAnnouncement('Sprint complete');
  }, [status]);

  return (
    <section
      id="timer-panel"
      className="card relative overflow-hidden p-5 theme-tween sm:p-7"
      aria-label="Focus timer"
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      {/* Decorative corner wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-56 w-56 rounded-full bg-accent/10 blur-3xl"
      />

      <div className="relative flex items-center justify-between gap-3">
        <div
          className="flex gap-1 rounded-full border border-line/80 bg-elevated/50 p-1"
          role="tablist"
          aria-label="Timer mode"
        >
          {modes.map((option) => {
            const isActive = option.id === modeId;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setMode(option.id)}
                className={`flex h-9 items-center rounded-full px-3 text-[0.76rem] font-medium transition-all duration-200 sm:px-3.5 ${
                  isActive
                    ? 'bg-surface text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.06)_inset]'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <span className="sm:hidden">{option.shortLabel}</span>
                <span className="hidden sm:inline">{option.label}</span>
              </button>
            );
          })}
        </div>

        <span className="pill hidden shrink-0 tabular-nums sm:inline-flex" title="Sprints completed this session">
          {sessionsCompleted} done
        </span>
      </div>

      <div className="relative mt-4 sm:mt-6">
        <TimerRing remainingRatio={remainingRatio} isRunning={isRunning}>
          <span className="label-caps">{mode.shortLabel}</span>

          <div
            className="mt-1.5 flex items-baseline justify-center digit-shadow"
            role="timer"
            aria-live="off"
            aria-atomic="true"
            aria-label={`${formatDuration(remainingMs)} remaining`}
          >
            <span className="font-mono text-[3.1rem] font-semibold leading-none tracking-[-0.04em] tabular-nums text-ink sm:text-[3.6rem]">
              {formatDuration(remainingMs)}
            </span>
          </div>

          <span
            className={`mt-2.5 text-[0.7rem] font-medium tracking-wide ${
              isRunning ? 'text-accent' : 'text-muted'
            }`}
          >
            {STATUS_COPY[status] ?? STATUS_COPY[STATUS.idle]}
          </span>

          <span className="mt-3 text-[0.64rem] uppercase tracking-[0.18em] text-muted/80 tabular-nums">
            {elapsedMinutes} / {mode.minutes} min
          </span>
        </TimerRing>
      </div>

      {/* Transport */}
      <div className="relative mt-5 flex items-center gap-2.5 sm:mt-6">
        <button
          type="button"
          onClick={toggle}
          className="group flex h-12 flex-1 items-center justify-center gap-2.5 rounded-full bg-accent px-5 text-sm font-semibold text-onaccent shadow-[0_18px_40px_-20px_rgb(var(--c-accent))] transition-all duration-200 hover:brightness-110 active:scale-[0.985] sm:h-[3.25rem] sm:text-[0.95rem]"
          aria-label={
            isRunning ? 'Pause sprint' : status === STATUS.paused ? 'Resume sprint' : 'Start focus sprint'
          }
        >
          {isRunning ? (
            <Pause className="h-[1.1rem] w-[1.1rem]" strokeWidth={2.4} aria-hidden="true" />
          ) : (
            <Play className="h-[1.1rem] w-[1.1rem]" strokeWidth={2.4} aria-hidden="true" />
          )}
          {isRunning ? 'Pause' : status === STATUS.paused ? 'Resume' : 'Start focus'}
        </button>

        <button
          type="button"
          onClick={() => reset()}
          className="icon-btn"
          aria-label="Reset timer"
          title="Reset timer"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={skip}
          className="icon-btn hidden sm:inline-flex"
          aria-label="Skip to next sprint"
          title="Skip"
        >
          <SkipForward className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
