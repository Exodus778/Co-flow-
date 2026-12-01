/**
 * GoalQueue, the micro-goal queue with a single pinned "active" focus.
 *
 * All text is sanitised (see lib/sanitize.js) and rendered as JSX text nodes.
 * Checking a goal off runs a short GSAP celebration *before* the state mutation,
 * so the strike-through sweep and the row's exit feel connected.
 */

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Check, ChevronDown, Plus, RotateCcw, Target, Trash2, X } from 'lucide-react';
import { GoalsIllustration } from './illustrations.jsx';
import { GOAL_MAX_LENGTH } from '../lib/sanitize.js';
import { formatClockTime } from '../lib/time.js';

gsap.registerPlugin(useGSAP);

export default function GoalQueue({ queue }) {
  const {
    pendingGoals,
    completedGoals,
    activeId,
    log,
    addGoal,
    completeGoal,
    reopenGoal,
    deleteGoal,
    setActiveGoal,
    clearCompleted,
  } = queue;

  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [showDone, setShowDone] = useState(false);

  const scopeRef = useRef(null);
  const formRef = useRef(null);
  const inputRef = useRef(null);
  const previousCount = useRef(pendingGoals.length);

  /* Entrance for a freshly added goal (newest sits at the top of the list). */
  useGSAP(
    () => {
      if (pendingGoals.length > previousCount.current) {
        const newest = scopeRef.current?.querySelector('[data-goal-id]');
        if (newest) {
          gsap.from(newest, { y: 12, opacity: 0, duration: 0.45, ease: 'power3.out' });
        }
      }
      previousCount.current = pendingGoals.length;
    },
    { dependencies: [pendingGoals.length], scope: scopeRef },
  );

  const shakeForm = () => {
    if (!formRef.current) return;
    gsap.fromTo(
      formRef.current,
      { x: -6 },
      { x: 0, duration: 0.45, ease: 'elastic.out(1, 0.35)' },
    );
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const result = addGoal(draft);
    if (!result.ok) {
      setError('Add at least one visible character.');
      shakeForm();
      inputRef.current?.focus();
      return;
    }
    setError('');
    setDraft('');
    inputRef.current?.focus();
  };

  /** Celebrate, then commit the check-off. */
  const handleComplete = (event, goal) => {
    const row = event.currentTarget.closest('[data-goal-row]');
    if (!row) {
      completeGoal(goal.id);
      return;
    }

    const strike = row.querySelector('[data-strike]');
    const check = row.querySelector('[data-check]');

    const timeline = gsap.timeline({ onComplete: () => completeGoal(goal.id) });

    timeline.to(row, { scale: 1.035, duration: 0.12, ease: 'power2.out' }, 0);
    timeline.to(row, { scale: 1, duration: 0.55, ease: 'elastic.out(1, 0.5)' }, 0.12);

    if (strike) {
      timeline.fromTo(
        strike,
        { scaleX: 0 },
        { scaleX: 1, duration: 0.3, ease: 'power2.inOut' },
        0.05,
      );
    }
    if (check) {
      timeline.fromTo(check, { scale: 0.65 }, { scale: 1, duration: 0.35, ease: 'back.out(2.4)' }, 0);
    }
  };

  const handleDelete = (event, goal) => {
    const row = event.currentTarget.closest('[data-goal-row]');
    if (!row) {
      deleteGoal(goal.id);
      return;
    }
    gsap.to(row, {
      opacity: 0,
      x: 18,
      height: 0,
      marginBottom: 0,
      duration: 0.28,
      ease: 'power2.in',
      onComplete: () => deleteGoal(goal.id),
    });
  };

  return (
    <section
      ref={scopeRef}
      className="card flex flex-col p-5 theme-tween sm:p-7"
      aria-label="Micro-goal queue"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-accent" strokeWidth={2.2} aria-hidden="true" />
            <h2 className="text-[0.95rem] font-semibold tracking-tight text-ink">Micro-goals</h2>
          </div>
          <p className="mt-1 text-[0.72rem] text-muted">One thing at a time. Pin it, finish it.</p>
        </div>
        <span className="pill shrink-0 tabular-nums">
          {pendingGoals.length} open
        </span>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="mt-4">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              ref={inputRef}
              data-goal-input
              type="text"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value.slice(0, GOAL_MAX_LENGTH));
                if (error) setError('');
              }}
              maxLength={GOAL_MAX_LENGTH}
              autoComplete="off"
              spellCheck="true"
              placeholder="Next small win…"
              aria-label="New micro goal"
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby="goal-input-help"
              className="h-11 w-full rounded-full border border-line/80 bg-elevated/50 pl-4 pr-14 text-[0.85rem] text-ink placeholder:text-muted/70 transition-colors duration-200 focus:border-accent/60 focus:outline-none theme-tween"
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[0.62rem] tabular-nums text-muted/80">
              {draft.length}/{GOAL_MAX_LENGTH}
            </span>
          </div>
          <button
            type="submit"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-onaccent transition-transform duration-200 hover:brightness-110 active:scale-95"
            aria-label="Add micro goal"
          >
            <Plus className="h-5 w-5" strokeWidth={2.6} aria-hidden="true" />
          </button>
        </div>
        <p
          id="goal-input-help"
          className={`mt-1.5 pl-4 text-[0.66rem] ${error ? 'text-accent2' : 'text-muted/70'}`}
          role={error ? 'alert' : undefined}
        >
          {error || 'Plain text only · HTML is stripped · 80 characters max'}
        </p>
      </form>

      {/* Pending queue */}
      <ul className="mt-4 space-y-2">
        {pendingGoals.map((goal) => {
          const isActive = goal.id === activeId;
          return (
            <li
              key={goal.id}
              data-goal-row
              data-goal-id={goal.id}
              className={`group relative flex items-center gap-2 rounded-xl border p-1.5 pr-2 transition-colors duration-200 theme-tween ${
                isActive
                  ? 'border-accent/45 bg-accent/[0.08]'
                  : 'border-line/70 bg-elevated/35 hover:border-line'
              }`}
            >
              <button
                type="button"
                onClick={(event) => handleComplete(event, goal)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
                aria-label={`Complete “${goal.text}”`}
                title="Mark complete"
              >
                <span
                  data-check
                  className={`grid h-6 w-6 place-items-center rounded-full border transition-colors duration-200 ${
                    isActive
                      ? 'border-accent/70 text-transparent group-hover:bg-accent group-hover:text-onaccent'
                      : 'border-line text-transparent group-hover:border-accent/60 group-hover:text-accent'
                  }`}
                  aria-hidden="true"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <p className="relative text-[0.83rem] leading-snug text-ink">
                  <span className="relative">
                    {goal.text}
                    <span
                      data-strike
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1/2 h-px w-full origin-left scale-x-0 bg-ink/70"
                    />
                  </span>
                </p>
                {isActive ? (
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-accent">
                    <span className="h-1 w-1 rounded-full bg-accent" aria-hidden="true" />
                    Active focus
                  </span>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => setActiveGoal(isActive ? null : goal.id)}
                  className={`grid h-11 w-11 place-items-center rounded-full transition-colors duration-200 sm:h-9 sm:w-9 ${
                    isActive ? 'text-accent' : 'text-muted/70 hover:text-ink'
                  }`}
                  aria-label={isActive ? `Unpin “${goal.text}”` : `Pin “${goal.text}” as active focus`}
                  aria-pressed={isActive}
                  title={isActive ? 'Unpin active goal' : 'Pin as active goal'}
                >
                  <Target className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(event) => handleDelete(event, goal)}
                  className="grid h-11 w-11 place-items-center rounded-full text-muted/60 transition-colors duration-200 hover:text-accent2 sm:h-9 sm:w-9"
                  aria-label={`Delete “${goal.text}”`}
                  title="Delete goal"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {pendingGoals.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-line/80 px-4 py-5 text-center">
          <GoalsIllustration />
          <p className="text-[0.8rem] font-medium text-ink">Queue is clear.</p>
          <p className="mx-auto max-w-[16rem] text-[0.72rem] leading-relaxed text-muted">
            Add one small, finishable thing. Ten focused minutes beat a perfect plan.
          </p>
        </div>
      ) : null}

      {/* Completed today */}
      {completedGoals.length > 0 ? (
        <div className="mt-4 border-t border-line/60 pt-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowDone((value) => !value)}
              className="flex h-11 items-center gap-1.5 text-[0.72rem] font-medium text-muted transition-colors hover:text-ink"
              aria-expanded={showDone}
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-300 ${showDone ? '' : '-rotate-90'}`}
                aria-hidden="true"
              />
              Done · <span className="tabular-nums">{completedGoals.length}</span>
            </button>
            <button
              type="button"
              onClick={clearCompleted}
              className="flex h-11 items-center gap-1 text-[0.68rem] font-medium text-muted/70 transition-colors hover:text-accent2"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Clear
            </button>
          </div>

          {showDone ? (
            <ul className="mt-1 space-y-1">
              {completedGoals.slice(0, 8).map((goal) => {
                const entry = log.find((item) => item.text === goal.text);
                return (
                  <li
                    key={goal.id}
                    className="flex items-center gap-2 rounded-lg px-1 py-1 text-[0.76rem] text-muted"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={3} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate line-through decoration-muted/50">
                      {goal.text}
                    </span>
                    {entry ? (
                      <span className="shrink-0 text-[0.64rem] tabular-nums text-muted/70">
                        {formatClockTime(entry.completedAt)}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => reopenGoal(goal.id)}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted/70 hover:text-ink"
                      aria-label={`Reopen “${goal.text}”`}
                      title="Reopen"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={(event) => handleDelete(event, goal)}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted/60 hover:text-accent2"
                      aria-label={`Delete “${goal.text}”`}
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
