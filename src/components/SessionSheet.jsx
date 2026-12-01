/**
 * SessionSheet, session length, live sprints to follow, and the invite door.
 *
 * This is the one surface that changes the length of a sprint: the timer card
 * keeps its own design untouched, and every "choose a timer" decision lives
 * here (and in onboarding), so there is exactly one place to look.
 */

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Minus, Plus, RefreshCw, ShieldCheck, UserCheck, Users, X } from 'lucide-react';
import Avatar from './Avatar.jsx';
import BottomSheet from './BottomSheet.jsx';
import { ClockGlyph, DoorGlyph, KeyGlyph } from './icons/index.jsx';
import { DURATION_PRESETS, MAX_MINUTES, MIN_MINUTES } from '../hooks/usePomodoro.js';
import { formatDuration } from '../lib/time.js';

const EXPIRY_OPTIONS = [
  { id: 15 * 60 * 1000, label: '15 min' },
  { id: 60 * 60 * 1000, label: '1 hour' },
];

function Token({ children }) {
  return (
    <span className="rounded-full border border-line/70 bg-elevated/60 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-[0.1em] text-muted">
      {children}
    </span>
  );
}

export default function SessionSheet({
  open,
  onClose,
  timer,
  room,
  realtime,
  door,
  displayName,
  onFollowSprint,
  onNotice,
}) {
  const [ttl, setTtl] = useState(EXPIRY_OPTIONS[1].id);
  const [copied, setCopied] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  /* Only ticks while the sheet is open, no background timers for closed UI. */
  useEffect(() => {
    if (!open) return undefined;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [open]);

  useEffect(() => {
    if (!copied) return undefined;
    const timeout = window.setTimeout(() => setCopied(false), 2400);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  const modeMinutes = timer.mode.minutes;

  const setLength = useCallback(
    (minutes) => {
      timer.setMinutes(minutes, timer.modeId);
    },
    [timer],
  );

  const nudge = (delta) => {
    const step = Math.round(modeMinutes / 5) * 5 || 5;
    setLength(Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, modeMinutes + delta * step)));
  };

  const copy = async (value, message) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      onNotice?.(message);
    } catch {
      onNotice?.({ title: 'Copy failed', body: 'Select the link and copy it manually.' });
    }
  };

  const createInvite = async () => {
    setWorking(true);
    const minted = await door.create({ minutes: modeMinutes, ttlMs: ttl });
    setWorking(false);
    if (minted) onNotice?.({ title: 'Invite ready', body: 'Anyone with the link can knock, and you decide who comes in.' });
    else onNotice?.({ title: 'Could not create a link', body: 'Realtime is unavailable in this browser.' });
  };

  const rotate = async () => {
    setWorking(true);
    const next = await door.rotate();
    setWorking(false);
    if (next && next.url) await copy(next.url, { title: 'New link copied', body: 'Old links stopped working; everyone inside stayed in.' });
  };

  const expiryLeft = door.invite ? Math.max(0, door.invite.expiresAt - now) : 0;
  const sprintHosts = realtime?.liveSprints ?? [];
  const isPrivate = Boolean(door.invite);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      id="session-sheet"
      title="Session"
      subtitle={isPrivate ? 'Invite only. Nobody joins without your say so.' : 'Choose a length, follow someone, or open the door.'}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-11 w-full rounded-full bg-accent text-[0.85rem] font-semibold text-onaccent transition-[filter] hover:brightness-110"
        >
          Done
        </button>
      }
    >
      {/* -------------------------------- length -------------------------------- */}
      <section aria-labelledby="length-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="length-heading" className="text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-muted">
            Length
          </h3>
          <span className="text-[0.7rem] text-muted">
            {timer.mode.label} · <span className="tabular-nums text-ink">{modeMinutes} min</span>
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {DURATION_PRESETS.map((preset) => {
            const active = modeMinutes === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setLength(preset)}
                aria-pressed={active}
                className={`h-11 min-w-[3.25rem] rounded-full border px-4 text-[0.82rem] font-semibold tabular-nums transition-all duration-200 ${
                  active
                    ? 'border-accent/55 bg-accent/12 text-ink'
                    : 'border-line/80 bg-elevated/50 text-muted hover:text-ink'
                }`}
              >
                {preset}
              </button>
            );
          })}

          <div className="ml-auto flex items-center gap-1 rounded-full border border-line/80 bg-elevated/50 p-1">
            <button
              type="button"
              onClick={() => nudge(-1)}
              className="grid h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-40"
              aria-label="Five minutes shorter"
              disabled={modeMinutes <= MIN_MINUTES}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[4.6rem] text-center text-[0.78rem] font-semibold tabular-nums text-ink">
              {modeMinutes} min
            </span>
            <button
              type="button"
              onClick={() => nudge(1)}
              className="grid h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-40"
              aria-label="Five minutes longer"
              disabled={modeMinutes >= MAX_MINUTES}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
          Applies to the mode you&rsquo;re on ({timer.mode.label}). A break scales to a fifth of your focus
          block, so long sprints get a real reset.
        </p>
      </section>

      <div className="my-4 h-px bg-line/60" aria-hidden="true" />

      {/* ------------------------------ live sprints ----------------------------- */}
      <section aria-labelledby="sprints-heading">
        <div className="flex items-center justify-between gap-2">
          <h3 id="sprints-heading" className="text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-muted">
            Live in {room.name}
          </h3>
          <span className="inline-flex items-center gap-1.5 text-[0.68rem] text-muted">
            <Users className="h-3 w-3" aria-hidden="true" />
            {realtime?.peers?.length ?? 1} here
          </span>
        </div>

        {sprintHosts.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-line/70 px-3.5 py-3 text-[0.74rem] leading-relaxed text-muted">
            Nobody is sprinting right now. Start one and everyone in the room will see your clock.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {sprintHosts.map((sprint) => (
              <li
                key={sprint.id}
                className="flex items-center gap-3 rounded-xl border border-line/70 bg-elevated/45 p-2.5"
              >
                <Avatar id={sprint.id} name={sprint.hostName} size="md" state="focusing" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.8rem] font-semibold text-ink">{sprint.hostName}</p>
                  <p className="text-[0.68rem] text-muted">
                    {sprint.minutes} min ·{' '}
                    <span className="tabular-nums">{formatDuration(Math.max(0, sprint.endsAt - now))}</span>{' '}
                    left
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onFollowSprint(sprint);
                    onClose();
                  }}
                  className="h-9 shrink-0 rounded-full border border-accent/45 bg-accent/12 px-3.5 text-[0.74rem] font-semibold text-ink transition-colors hover:bg-accent/20"
                >
                  Follow
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="my-4 h-px bg-line/60" aria-hidden="true" />

      {/* --------------------------------- door --------------------------------- */}
      <section aria-labelledby="invite-heading">
        <div className="flex items-center gap-2">
          <DoorGlyph className="h-4 w-4 text-accent" />
          <h3 id="invite-heading" className="text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-muted">
            Invite people
          </h3>
        </div>

        {!isPrivate ? (
          <>
            <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
              A signed link with an expiry. Guests knock, you decide who comes in, and nobody can
              edit the length or the start time on the way.
            </p>

            <div className="mt-3 flex items-center gap-2">
              <span className="text-[0.68rem] uppercase tracking-[0.12em] text-muted">Expires in</span>
              <div className="flex gap-1.5">
                {EXPIRY_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTtl(option.id)}
                    aria-pressed={ttl === option.id}
                    className={`h-9 rounded-full border px-3 text-[0.72rem] font-medium transition-colors ${
                      ttl === option.id
                        ? 'border-accent/55 bg-accent/12 text-ink'
                        : 'border-line/80 text-muted hover:text-ink'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={createInvite}
              disabled={working}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-accent text-[0.82rem] font-semibold text-onaccent transition-[filter] hover:brightness-110 disabled:opacity-60"
            >
              <KeyGlyph className="h-4 w-4" />
              {working ? 'Minting…' : 'Create invite link'}
            </button>
          </>
        ) : (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[0.66rem] font-semibold text-ink">
                <ShieldCheck className="h-3 w-3 text-accent" aria-hidden="true" />
                Private room
              </span>
              <Token>{door.invite.minutes} min</Token>
              <span className="inline-flex items-center gap-1 text-[0.66rem] text-muted tabular-nums">
                <ClockGlyph className="h-3 w-3" aria-hidden="true" />
                expires in {formatDuration(expiryLeft)}
              </span>
            </div>

            <p className="mt-2.5 break-all rounded-xl border border-line/70 bg-elevated/50 p-2.5 font-mono text-[0.66rem] leading-relaxed text-muted">
              {door.invite.url}
            </p>

            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copy(door.invite.url, { title: 'Link copied', body: 'Send it to whoever you want in this room.' })}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-accent px-4 text-[0.8rem] font-semibold text-onaccent transition-[filter] hover:brightness-110"
              >
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button
                type="button"
                onClick={rotate}
                disabled={working}
                className="flex h-11 items-center justify-center gap-2 rounded-full border border-line/80 px-4 text-[0.8rem] font-semibold text-muted transition-colors hover:text-ink disabled:opacity-60"
                title="Mint a new link and re-key the room; old links stop working"
              >
                <RefreshCw className={`h-4 w-4 ${working ? 'animate-spin' : ''}`} aria-hidden="true" />
                Rotate
              </button>
              <button
                type="button"
                onClick={door.close}
                className="flex h-11 items-center justify-center gap-2 rounded-full border border-line/80 px-4 text-[0.8rem] font-semibold text-muted transition-colors hover:text-ink"
                title="Back to the public room"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                End
              </button>
            </div>

            <p className="mt-2 text-[0.66rem] leading-relaxed text-muted">
              Rotating mints a new link and a new room secret; everyone already inside is re-admitted
              automatically, everyone else is out.
            </p>
          </>
        )}

        {door.knocks.length > 0 ? (
          <ul className="mt-3 space-y-2" aria-live="polite">
            {door.knocks.map((knock) => (
              <li key={knock.id} className="flex items-center gap-2.5 rounded-xl border border-line/70 bg-elevated/45 p-2.5">
                <Avatar id={knock.id} name={knock.name} size="md" />
                <span className="min-w-0 flex-1 truncate text-[0.78rem] font-medium text-ink">
                  {knock.name} wants in
                </span>
                <button
                  type="button"
                  onClick={() => door.accept(knock.id)}
                  className="h-9 rounded-full bg-accent px-3 text-[0.72rem] font-semibold text-onaccent"
                >
                  Let in
                </button>
                <button
                  type="button"
                  onClick={() => door.decline(knock.id)}
                  className="h-9 rounded-full border border-line/80 px-3 text-[0.72rem] font-semibold text-muted"
                >
                  No
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {displayName ? (
          <p className="mt-3 flex items-center gap-1.5 text-[0.66rem] text-muted">
            <UserCheck className="h-3 w-3" aria-hidden="true" />
            Guests see you as <span className="font-medium text-ink">{displayName}</span>
          </p>
        ) : null}
      </section>
    </BottomSheet>
  );
}
