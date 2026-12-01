/**
 * ActiveGoalSpotlight, the single thing the user is doing right now.
 *
 * Completing from here plays the same celebration as the queue, then increments
 * the streak. The streak number itself gets its own GSAP pop whenever it grows.
 */

import { useMemo, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Check, X } from 'lucide-react';
import { FocusGlyph, StreakGlyph } from './icons/index.jsx';

gsap.registerPlugin(useGSAP);

export default function ActiveGoalSpotlight({
  activeGoal,
  streakCount,
  completedToday,
  openCount,
  log = [],
  onComplete,
  onUnpin,
}) {
  const scopeRef = useRef(null);
  const burstRef = useRef(null);
  const streakRef = useRef(null);
  const previousStreak = useRef(streakCount);

  /* Pop the streak counter when it grows. */
  useGSAP(
    () => {
      if (streakCount <= previousStreak.current) {
        previousStreak.current = streakCount;
        return;
      }
      previousStreak.current = streakCount;

      if (streakRef.current) {
        gsap.fromTo(
          streakRef.current,
          { scale: 0.75, y: 4 },
          { scale: 1, y: 0, duration: 0.6, ease: 'elastic.out(1, 0.45)' },
        );
      }
      if (burstRef.current) {
        gsap.fromTo(
          burstRef.current,
          { opacity: 0.55, scale: 0.96 },
          { opacity: 0, scale: 1.02, duration: 0.9, ease: 'power2.out' },
        );
      }
    },
    { dependencies: [streakCount], scope: scopeRef },
  );

  /*
   * Seven days of check-offs, oldest first. The streak says "how long", which is
   * a claim; this says "how it has actually gone", which is information. Local
   * midnight is the boundary, the same one the streak uses.
   */
  const week = useMemo(() => {
    const days = [];
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    for (let offset = 6; offset >= 0; offset -= 1) {
      const day = new Date(start);
      day.setDate(day.getDate() - offset);
      const end = new Date(day);
      end.setDate(end.getDate() + 1);
      const count = log.filter((entry) => {
        const at = new Date(entry.completedAt);
        return at >= day && at < end;
      }).length;
      days.push({
        key: day.toISOString().slice(0, 10),
        initial: day.toLocaleDateString(undefined, { weekday: 'narrow' }),
        label: day.toLocaleDateString(undefined, { weekday: 'long' }),
        count,
      });
    }
    return days;
  }, [log]);

  const weekTotal = week.reduce((sum, day) => sum + day.count, 0);
  const peak = Math.max(1, ...week.map((day) => day.count));

  /* One-shot celebration when the user completes from the spotlight. */
  const celebrate = () => {
    if (!scopeRef.current) return;
    gsap.fromTo(
      scopeRef.current,
      { scale: 1 },
      { scale: 1.012, duration: 0.16, ease: 'power2.out', yoyo: true, repeat: 1 },
    );
  };

  return (
    <section
      ref={scopeRef}
      className="card relative overflow-hidden p-5 theme-tween sm:p-7"
      aria-label="Active focus goal"
    >
      <div
        ref={burstRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl2 bg-accent/20 opacity-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 bottom-[-4rem] h-40 w-40 rounded-full bg-accent/10 blur-3xl"
      />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FocusGlyph className="h-3.5 w-3.5 text-accent2" />
            <span className="label-caps">Current focus</span>
          </div>

          {activeGoal ? (
            <p className="mt-2 max-w-[26rem] text-balance text-[1.1rem] font-semibold leading-snug tracking-[-0.01em] text-ink sm:text-[1.2rem]">
              {activeGoal.text}
            </p>
          ) : (
            <p className="mt-2 max-w-[26rem] text-[0.86rem] leading-relaxed text-muted">
              No focus pinned. Add a micro goal below, then tap the target beside it to keep it
              here while you work.
            </p>
          )}
        </div>

        {/* Daily streak */}
        <div className="flex shrink-0 items-center gap-2.5 self-end sm:self-auto">
          <span
            className="grid h-10 w-10 place-items-center rounded-xl border border-accent2/40 bg-accent2/10 text-accent2"
            aria-hidden="true"
          >
            <StreakGlyph className="h-[1.15rem] w-[1.15rem]" />
          </span>
          <div ref={streakRef} className="origin-center">
            <p className="text-xl font-semibold leading-none tabular-nums text-ink">{streakCount}</p>
            <p className="mt-1 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-muted">
              Day streak
            </p>
          </div>
        </div>
      </div>

      <div className="relative mt-5 flex items-end gap-2.5 border-t border-line/60 pt-4">
        <span className="mb-0.5 shrink-0 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-muted">
          This week
        </span>
        <div
          className="flex flex-1 items-end justify-between gap-1.5"
          role="img"
          aria-label={`Last seven days: ${week
            .map((day) => `${day.label} ${day.count}`)
            .join(', ')}. ${weekTotal} in total.`}
        >
          {week.map((day) => (
            <span key={day.key} className="flex flex-1 flex-col items-center gap-1">
              <span
                aria-hidden="true"
                className={`w-full rounded-t-[3px] transition-all duration-300 ${
                  day.count > 0 ? 'bg-accent/70' : 'bg-line/70'
                }`}
                style={{ height: `${6 + (day.count / peak) * 22}px` }}
              />
              <span
                aria-hidden="true"
                className={`text-[0.58rem] font-semibold uppercase ${
                  day.count > 0 ? 'text-ink' : 'text-muted/70'
                }`}
              >
                {day.initial}
              </span>
            </span>
          ))}
        </div>
        <span className="mb-0.5 shrink-0 text-[0.66rem] tabular-nums text-muted">
          <span className="text-ink">{weekTotal}</span> done
        </span>
      </div>

      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-3.5">
        <p className="text-[0.7rem] text-muted">
          <span className="tabular-nums text-ink">{completedToday}</span> done today
          <span className="mx-1.5 text-line">·</span>
          <span className="tabular-nums text-ink">{openCount}</span> in queue
        </p>

        {activeGoal ? (
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onUnpin}
              className="grid h-11 w-11 place-items-center rounded-full text-muted transition-colors duration-200 hover:text-ink sm:h-9 sm:w-9"
              aria-label="Unpin active goal"
              title="Unpin"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                celebrate();
                onComplete(activeGoal.id);
              }}
              className="flex h-11 items-center gap-2 rounded-full border border-accent/45 bg-accent/12 px-4 text-[0.8rem] font-semibold text-accent transition-all duration-200 hover:bg-accent/20 active:scale-[0.98] sm:h-9"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
              Mark done
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
