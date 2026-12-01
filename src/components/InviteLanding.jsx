/**
 * InviteLanding — the guest's side of the door.
 *
 * Shown while an `?i=` invite is in the URL and nothing has been admitted yet.
 * The guest can read the room, the length and the start time, but never sees
 * presence, members or the room topic until the host lets them in.
 */

import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Clock3, DoorOpen, Loader2, ShieldQuestion } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { BrandMark, RoomGlyph } from './icons/index.jsx';
import { INVITE_REASON_COPY } from '../lib/inviteCode.js';
import { formatDuration } from '../lib/time.js';

const COPY = {
  idle: { title: 'Ask to join', body: 'They will see your name and let you in.' },
  knocking: { title: 'Knocking…', body: 'Waiting for them to open the door.' },
  denied: { title: 'Not this time', body: 'They declined the knock. Ask for a fresh link.' },
  timeout: { title: 'No answer', body: 'They may have stepped away. Try again in a moment.' },
  error: { title: 'Could not reach the room', body: 'Realtime is unavailable in this browser.' },
};

export default function InviteLanding({ parsed, state, onRequest, onDismiss, displayName }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const payload = parsed.ok ? parsed.payload : null;
  const startsAt = payload?.s ?? 0;
  const minutes = payload?.d ?? 25;
  const countdown = startsAt > now ? startsAt - now : 0;
  const copy = COPY[state] ?? COPY.idle;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-canvas/92 px-4 py-8 backdrop-blur-xl">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-line/80 bg-gradient-to-br from-accent/25 via-surface to-accent2/20">
            <BrandMark className="h-5 w-5 text-ink" />
          </span>
          <span className="text-[1.05rem] font-semibold tracking-tight text-ink">CoFlow</span>
        </div>

        <div className="card p-5 sm:p-6">
          {!payload ? (
            <>
              <p className="flex items-center gap-2 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-accent2">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Invite unusable
              </p>
              <h1 className="mt-2 text-[1.35rem] font-semibold leading-snug tracking-[-0.02em] text-ink">
                {INVITE_REASON_COPY[parsed.reason] ?? 'That invite could not be read.'}
              </h1>
              <p className="mt-2 text-[0.84rem] leading-relaxed text-muted">
                Links carry an expiry and can be replaced by the host. Ask whoever invited you for a
                current one.
              </p>
              <button
                type="button"
                onClick={onDismiss}
                className="mt-5 h-11 w-full rounded-full bg-accent text-[0.86rem] font-semibold text-onaccent"
              >
                Browse rooms instead
              </button>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-line/80 bg-elevated text-ink">
                  <RoomGlyph roomId={payload.r} className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-accent2">
                    You&rsquo;re invited
                  </p>
                  <h1 className="mt-1 truncate text-[1.3rem] font-semibold leading-tight tracking-[-0.02em] text-ink">
                    {payload.rn || 'A focus room'}
                  </h1>
                  <p className="mt-0.5 text-[0.8rem] text-muted">
                    by <span className="font-medium text-ink">{payload.hn || 'someone'}</span>
                  </p>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-line/70 bg-elevated/50 p-3">
                  <dt className="flex items-center gap-1.5 text-[0.64rem] uppercase tracking-[0.12em] text-muted">
                    <Clock3 className="h-3 w-3" aria-hidden="true" />
                    Length
                  </dt>
                  <dd className="mt-1 text-[0.95rem] font-semibold tabular-nums text-ink">
                    {minutes} min
                  </dd>
                </div>
                <div className="rounded-xl border border-line/70 bg-elevated/50 p-3">
                  <dt className="flex items-center gap-1.5 text-[0.64rem] uppercase tracking-[0.12em] text-muted">
                    <DoorOpen className="h-3 w-3" aria-hidden="true" />
                    Starts
                  </dt>
                  <dd className="mt-1 text-[0.95rem] font-semibold tabular-nums text-ink">
                    {countdown > 0 ? `in ${formatDuration(countdown)}` : 'when you join'}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-line/70 bg-elevated/40 p-2.5">
                <Avatar id={payload.h} name={payload.hn || 'Host'} size="md" />
                <p className="text-[0.74rem] leading-relaxed text-muted">
                  You&rsquo;ll go in as{' '}
                  <span className="font-medium text-ink">{displayName}</span> — no account, nothing
                  stored.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onRequest(payload)}
                disabled={state === 'knocking'}
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent text-[0.88rem] font-semibold text-onaccent transition-[filter] hover:brightness-110 disabled:opacity-70"
              >
                {state === 'knocking' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )}
                {copy.title}
              </button>

              <p className="mt-2 text-center text-[0.72rem] leading-relaxed text-muted" role="status">
                {copy.body}
              </p>

              <button
                type="button"
                onClick={onDismiss}
                className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-[0.74rem] font-medium text-muted transition-colors hover:text-ink"
              >
                <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                Not now — browse rooms instead
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
