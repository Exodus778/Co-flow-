/**
 * MobileControlBar — thumb-reachable transport that appears once the hero timer
 * card scrolls out of view. Desktop never sees it.
 */

import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { formatDuration } from '../lib/time.js';

export default function MobileControlBar({ timer }) {
  const { remainingMs, mode, isRunning, toggle, reset } = timer;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById('timer-panel');
    if (!target || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      { threshold: 0.35 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className={`fixed inset-x-3 z-40 transition-all duration-300 ease-silk md:hidden ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-[130%] opacity-0'
      }`}
      style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      aria-hidden={!visible}
      inert={visible ? undefined : ''}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-line/80 bg-surface/90 p-2 pl-4 shadow-lift backdrop-blur-xl theme-tween">
        <div className="min-w-0 flex-1">
          <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted">
            {mode.shortLabel}
          </p>
          <p className="font-mono text-lg font-semibold leading-tight tabular-nums text-ink">
            {formatDuration(remainingMs)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => reset()}
          className="grid h-11 w-11 place-items-center rounded-full border border-line/80 bg-elevated/60 text-muted transition-colors hover:text-ink"
          aria-label="Reset timer"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={toggle}
          className="flex h-11 min-w-[6.5rem] items-center justify-center gap-2 rounded-full bg-accent px-4 text-[0.82rem] font-semibold text-onaccent active:scale-[0.98]"
          aria-label={isRunning ? 'Pause sprint' : 'Start sprint'}
        >
          {isRunning ? (
            <Pause className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
          )}
          {isRunning ? 'Pause' : 'Start'}
        </button>
      </div>
    </div>
  );
}
