/**
 * RoomHeader — room identity, connection state, presence and the way in.
 *
 * The room gets a duotone cover and its own emblem, so switching rooms feels
 * like walking into a different place rather than renaming a tab.
 */

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { CheckCheck, Clock3, Link2, Users } from 'lucide-react';
import RoomPresence from './RoomPresence.jsx';
import IdentityChip from './IdentityChip.jsx';
import { ClockGlyph, RoomGlyph, ShieldCheckMark } from './icons/index.jsx';

gsap.registerPlugin(useGSAP);

const DOT_TONE = {
  live: 'bg-accent',
  connecting: 'bg-accent2',
  error: 'bg-accent2',
  local: 'bg-muted',
};

/** Room-specific wash, so each cover reads differently at a glance. */
const COVER_TONE = {
  'late-night-code': 'from-accent/35 via-accent/10 to-accent2/15',
  'rainy-library': 'from-accent/25 via-transparent to-accent/20',
  'quiet-cafe': 'from-accent2/30 via-accent/10 to-accent/10',
  'design-sprint': 'from-accent/30 via-accent2/15 to-transparent',
};

export default function RoomHeader({ room, presence }) {
  const {
    peers,
    pulse,
    focusedCount,
    isSimulated,
    isLive,
    status,
    lastEvent,
    name,
    onRename,
    onOpenSession,
    minutes,
    isPrivate,
  } = presence;

  const dotRef = useRef(null);

  /* Slow "someone is here" breathing dot. */
  useGSAP(
    () => {
      if (!dotRef.current) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
      gsap.to(dotRef.current, {
        scale: 1.55,
        opacity: 0.35,
        duration: 2.4,
        ease: 'sine.inOut',
        repeat: -1,
        yoyo: true,
        transformOrigin: '50% 50%',
      });
    },
    { scope: dotRef },
  );

  const statusLabel = (() => {
    if (isLive) return isPrivate ? 'Invite-only room' : isSimulated ? 'Live channel · demo peers' : 'Live room';
    if (status === 'connecting') return 'Connecting…';
    if (status === 'error') return 'Offline · demo peers';
    return 'Demo room';
  })();

  return (
    <section
      className="card overflow-hidden theme-tween"
      aria-label={`${room.name} room`}
    >
      {/* ------------------------------- cover ------------------------------- */}
      <div className={`relative h-[92px] bg-gradient-to-br ${COVER_TONE[room.id] ?? COVER_TONE['late-night-code']}`}>
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.55]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 18% 120%, rgb(var(--c-accent) / 0.45), transparent 55%), radial-gradient(circle at 82% -10%, rgb(var(--c-accent2) / 0.35), transparent 52%)',
          }}
        />
        <div className="absolute right-4 top-4 flex flex-wrap items-center justify-end gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/70 px-2.5 py-1 text-[0.64rem] font-semibold uppercase tracking-[0.1em] text-muted backdrop-blur-sm">
            <span className="relative grid h-2 w-2 place-items-center">
              <span
                ref={dotRef}
                className={`absolute h-2 w-2 rounded-full ${DOT_TONE[status] ?? DOT_TONE.local}`}
                aria-hidden="true"
              />
              <span
                className={`h-2 w-2 rounded-full ${DOT_TONE[status] ?? DOT_TONE.local}`}
                aria-hidden="true"
              />
            </span>
            {statusLabel}
          </span>
          {isPrivate ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/45 bg-accent/15 px-2.5 py-1 text-[0.64rem] font-semibold text-ink backdrop-blur-sm">
              <ShieldCheckMark className="h-3 w-3 text-accent" />
              private
            </span>
          ) : null}
        </div>

        <span className="absolute -bottom-6 left-5 grid h-[3.4rem] w-[3.4rem] place-items-center rounded-2xl border border-line/80 bg-surface text-ink shadow-lift">
          <RoomGlyph roomId={room.id} className="h-7 w-7" />
        </span>
      </div>

      {/* -------------------------------- body ------------------------------- */}
      <div className="px-5 pb-5 pt-7 sm:px-6 sm:pb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[1.55rem] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-3xl">
              {room.name}
            </h1>
            <p className="mt-1 max-w-md text-balance text-sm leading-relaxed text-muted">
              {room.tagline}
            </p>
          </div>

          <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <IdentityChip name={name} onRename={onRename} />
              <button
                type="button"
                onClick={onOpenSession}
                className="pill h-11 gap-1.5 pr-2.5 transition-colors duration-200 hover:border-accent/40 hover:text-ink sm:h-9"
                aria-label="Invite — open session settings, sprints and links"
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                <span className="text-ink">Invite</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenSession}
                className="pill h-11 gap-1.5 tabular-nums transition-colors hover:border-accent/40 hover:text-ink sm:h-9"
                title="Session length — change it here"
              >
                <ClockGlyph className="h-3.5 w-3.5" />
                <span className="text-ink">{minutes ?? 25} min</span>
              </button>
              <span className="pill tabular-nums" title="Room local time">
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                {room.clock}
              </span>
              <span className="pill tabular-nums" title="People in this room">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {peers.length} of {room.capacity}
              </span>
            </div>
          </div>
        </div>

        <p className="mt-4 text-[0.68rem] tabular-nums text-muted">
          {focusedCount}/{peers.length} focusing
        </p>

        <div className="mt-4">
          <RoomPresence peers={peers} pulse={isSimulated ? pulse : null} onInvite={onOpenSession} />
        </div>

        {/* Shared momentum: the last remote check-off, or an honest hint. */}
        {lastEvent ? (
          <p className="mt-2 flex items-center gap-1.5 text-[0.68rem] text-muted" role="status">
            <CheckCheck className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
            <span className="truncate">
              <span className="font-medium text-ink">{lastEvent.name}</span> just checked off a goal
            </span>
          </p>
        ) : isLive && isSimulated ? (
          <p className="mt-2 text-[0.68rem] text-muted">
            Channel connected — these are demo peers until someone else opens the invite link.
          </p>
        ) : null}
      </div>
    </section>
  );
}
