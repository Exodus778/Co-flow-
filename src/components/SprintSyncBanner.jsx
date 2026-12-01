/**
 * SprintSyncBanner — "someone in this room just started a sprint, want to join?"
 *
 * Joining adopts their mode and their absolute end timestamp, so both clocks
 * finish at the same second. This is the actual body-doubling moment.
 */

import { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { POMODORO_MODES } from '../hooks/usePomodoro.js';
import { formatDuration } from '../lib/time.js';

export default function SprintSyncBanner({ sprint, onJoin }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, sprint.endsAt - Date.now()));

  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, sprint.endsAt - Date.now()));
    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [sprint.endsAt]);

  if (remaining <= 0) return null;

  const mode = POMODORO_MODES.find((option) => option.id === sprint.modeId) ?? POMODORO_MODES[0];

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 theme-tween"
    >
      <span className="relative grid h-2 w-2 shrink-0 place-items-center" aria-hidden="true">
        <span className="absolute h-2 w-2 animate-ping rounded-full bg-accent/60" />
        <span className="h-2 w-2 rounded-full bg-accent" />
      </span>

      <p className="min-w-0 flex-1 text-[0.78rem] leading-snug text-ink">
        <span className="font-semibold">{sprint.hostName}</span> started a {mode.minutes}-minute
        sprint
        <span className="ml-1.5 tabular-nums text-muted">{formatDuration(remaining)} left</span>
      </p>

      <button
        type="button"
        onClick={onJoin}
        className="flex h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-[0.78rem] font-semibold text-onaccent transition-transform duration-200 hover:brightness-110 active:scale-95 sm:h-9"
      >
        <Zap className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden="true" />
        Join sprint
      </button>
    </div>
  );
}
