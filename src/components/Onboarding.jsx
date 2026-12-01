/**
 * Onboarding — three steps, shown once.
 *
 * Name → room → length, defaulted so "Continue" always works, skippable at any
 * point, and re-openable later from the identity chip. The point is that nobody
 * lands on a busy dashboard wondering what to click.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowLeft, ArrowRight, Check, Minus, Plus } from 'lucide-react';
import { BrandMark, RoomGlyph } from './icons/index.jsx';
import { ROOMS } from '../data/rooms.js';
import { MAX_MINUTES, MIN_MINUTES } from '../hooks/usePomodoro.js';
import { sanitizeDisplayName } from '../lib/sanitize.js';

gsap.registerPlugin(useGSAP);

const PRESETS = [15, 25, 50];
const STEP_COUNT = 3;

export default function Onboarding({ open, initialName, initialRoomId, initialMinutes, onComplete, onSkip }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName ?? '');
  const [roomId, setRoomId] = useState(initialRoomId ?? ROOMS[0].id);
  const [minutes, setMinutes] = useState(initialMinutes ?? 25);

  const panelRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setName(initialName ?? '');
    setRoomId(initialRoomId ?? ROOMS[0].id);
    setMinutes(initialMinutes ?? 25);
  }, [open, initialName, initialRoomId, initialMinutes]);

  useGSAP(
    () => {
      if (!open || !panelRef.current) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
      gsap.fromTo(
        panelRef.current.querySelectorAll('[data-step-body]'),
        { y: 12, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out', stagger: 0.05 },
      );
    },
    { dependencies: [step, open], scope: panelRef },
  );

  useEffect(() => {
    if (!open || step !== 0) return;
    const timeout = window.setTimeout(() => inputRef.current?.focus?.(), 120);
    return () => window.clearTimeout(timeout);
  }, [open, step]);

  const cleanName = useMemo(() => sanitizeDisplayName(name), [name]);
  const canContinue = step !== 0 || cleanName.length > 0;

  if (!open) return null;

  const finish = () =>
    onComplete({
      name: cleanName || initialName || 'Guest',
      roomId,
      minutes,
    });

  const next = () => {
    if (step === STEP_COUNT - 1) finish();
    else setStep((current) => current + 1);
  };

  return (
    <div className="fixed inset-0 z-[58] flex items-center justify-center bg-canvas/94 px-4 py-6 backdrop-blur-xl">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Set up CoFlow"
        className="w-full max-w-md"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-line/80 bg-gradient-to-br from-accent/25 via-surface to-accent2/20">
              <BrandMark className="h-[1.15rem] w-[1.15rem] text-ink" />
            </span>
            <span className="text-[0.95rem] font-semibold tracking-tight text-ink">CoFlow</span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="h-9 rounded-full px-3 text-[0.72rem] font-medium text-muted transition-colors hover:text-ink"
          >
            Skip setup
          </button>
        </div>

        <div className="card overflow-hidden p-5 sm:p-6">
          <div className="flex gap-1.5" aria-hidden="true">
            {Array.from({ length: STEP_COUNT }, (_, index) => (
              <span
                key={index}
                className={`h-[3px] flex-1 rounded-full transition-colors duration-300 ${
                  index <= step ? 'bg-accent' : 'bg-line'
                }`}
              />
            ))}
          </div>

          <p className="mt-3 text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-accent2">
            Step {step + 1} of {STEP_COUNT}
          </p>

          {step === 0 ? (
            <div>
              <h1 data-step-body className="mt-1 text-[1.45rem] font-semibold leading-tight tracking-[-0.025em] text-ink">
                What should people call you?
              </h1>
              <p data-step-body className="mt-1.5 text-[0.84rem] leading-relaxed text-muted">
                It shows on your presence pill. Plain text only, 18 characters, stored on this device.
              </p>
              <label htmlFor="onboarding-name" className="sr-only">
                Your display name
              </label>
              <input
                id="onboarding-name"
                ref={inputRef}
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && canContinue) next();
                }}
                maxLength={18}
                autoComplete="nickname"
                placeholder="Ada"
                className="mt-4 h-12 w-full rounded-xl border border-line/80 bg-elevated/60 px-4 text-[0.95rem] text-ink placeholder:text-muted/60 focus:border-accent/60 focus:outline-none"
              />
            </div>
          ) : null}

          {step === 1 ? (
            <div>
              <h1 data-step-body className="mt-1 text-[1.45rem] font-semibold leading-tight tracking-[-0.025em] text-ink">
                Pick a room
              </h1>
              <p data-step-body className="mt-1.5 text-[0.84rem] leading-relaxed text-muted">
                You can switch any time — your sprint carries over.
              </p>
              <div className="mt-3.5 grid gap-2">
                {ROOMS.map((room) => {
                  const active = room.id === roomId;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setRoomId(room.id)}
                      aria-pressed={active}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-accent/55 bg-accent/10'
                          : 'border-line/80 bg-elevated/40 hover:border-line'
                      }`}
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line/70 bg-surface text-ink">
                        <RoomGlyph roomId={room.id} className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.85rem] font-semibold text-ink">{room.name}</span>
                        <span className="block truncate text-[0.7rem] text-muted">{room.tagline}</span>
                      </span>
                      {active ? <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div>
              <h1 data-step-body className="mt-1 text-[1.45rem] font-semibold leading-tight tracking-[-0.025em] text-ink">
                How long is a block?
              </h1>
              <p data-step-body className="mt-1.5 text-[0.84rem] leading-relaxed text-muted">
                Start with something you&rsquo;ll actually finish. You can change this per sprint later.
              </p>

              <div className="mt-3.5 flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMinutes(preset)}
                    aria-pressed={minutes === preset}
                    className={`h-11 min-w-[4rem] rounded-full border px-4 text-[0.85rem] font-semibold tabular-nums transition-colors ${
                      minutes === preset
                        ? 'border-accent/55 bg-accent/12 text-ink'
                        : 'border-line/80 bg-elevated/50 text-muted hover:text-ink'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between rounded-xl border border-line/80 bg-elevated/50 p-1.5">
                <button
                  type="button"
                  onClick={() => setMinutes((value) => Math.max(MIN_MINUTES, value - 5))}
                  disabled={minutes <= MIN_MINUTES}
                  className="grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-40"
                  aria-label="Five minutes shorter"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="text-[1.05rem] font-semibold tabular-nums text-ink">{minutes} min</span>
                <button
                  type="button"
                  onClick={() => setMinutes((value) => Math.min(MAX_MINUTES, value + 5))}
                  disabled={minutes >= MAX_MINUTES}
                  className="grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-40"
                  aria-label="Five minutes longer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          <p className="mt-4 text-center text-[0.68rem] leading-relaxed text-muted">
            Everything here can be changed later in Settings — the gear in the header.
          </p>

          <div className="mt-3 flex items-center gap-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((current) => Math.max(0, current - 1))}
                className="flex h-11 items-center gap-1.5 rounded-full border border-line/80 px-4 text-[0.8rem] font-semibold text-muted transition-colors hover:text-ink"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
            ) : null}

            <button
              type="button"
              onClick={next}
              disabled={!canContinue}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-accent text-[0.85rem] font-semibold text-onaccent transition-[filter] hover:brightness-110 disabled:opacity-50"
            >
              {step === STEP_COUNT - 1 ? 'Start focusing' : 'Continue'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
