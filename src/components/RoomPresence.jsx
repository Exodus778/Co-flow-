/**
 * RoomPresence — the "someone else is working too" bar.
 *
 * Renders real Supabase presence peers when the room is live, or the local
 * simulated cast as a fallback. Remote data has already been sanitised and
 * normalised by `useRealtimeRoom`, so this component only has to be pretty.
 */

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { UserPlus } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { RoomIllustration } from './illustrations.jsx';
import { PEER_STATE_META } from '../data/rooms.js';

gsap.registerPlugin(useGSAP);

export default function RoomPresence({ peers, pulse, onInvite }) {
  const scopeRef = useRef(null);

  /* Animate whichever simulated peer just changed status. */
  useGSAP(
    () => {
      if (!pulse?.id) return;
      const node = scopeRef.current?.querySelector(`[data-peer="${pulse.id}"]`);
      if (!node) return;

      gsap.fromTo(
        node,
        { borderColor: 'rgb(var(--c-accent) / 0.75)', y: -2 },
        {
          borderColor: 'rgb(var(--c-line) / 0.7)',
          y: 0,
          duration: 1.6,
          ease: 'power2.out',
          clearProps: 'borderColor,transform',
        },
      );
      const text = node.querySelector('[data-peer-task]');
      if (text) {
        gsap.fromTo(
          text,
          { opacity: 0.15, y: 4 },
          { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out' },
        );
      }
    },
    { dependencies: [pulse?.at, pulse?.id], scope: scopeRef },
  );

  if (!peers || peers.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line/80 px-4 py-5 text-center">
        <RoomIllustration />
        <div>
          <p className="text-[0.8rem] font-medium text-ink">Nobody else here yet</p>
          <p className="mx-auto mt-1 max-w-[21rem] text-[0.72rem] leading-relaxed text-muted">
            Send an invite — quiet company is what makes a block stick.
          </p>
        </div>
        <button
          type="button"
          onClick={onInvite}
          className="flex h-11 items-center justify-center gap-2 rounded-full border border-line/80 px-4 text-[0.76rem] font-semibold text-ink transition-colors hover:border-accent/50"
        >
          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          Invite someone
        </button>
      </div>
    );
  }

  return (
    <ul
      ref={scopeRef}
      className="fade-x no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible"
      aria-label="People focusing in this room"
    >
      {peers.map((peer) => {
        const meta = PEER_STATE_META[peer.state] ?? PEER_STATE_META.focusing;
        return (
          <li
            key={peer.id}
            data-peer={peer.id}
            className={`flex shrink-0 items-center gap-2.5 rounded-full border py-1.5 pl-1.5 pr-3.5 theme-tween ${
              peer.isSelf
                ? 'border-accent/45 bg-accent/[0.08]'
                : 'border-line/70 bg-elevated/50'
            }`}
            title={`${peer.name} — ${meta.label}`}
          >
            <Avatar
              id={peer.id}
              name={peer.name}
              initials={peer.initials}
              size="sm"
              state={peer.state}
              isSelf={peer.isSelf}
            />

            <span className="flex flex-col leading-tight">
              <span className="flex items-center gap-1.5 text-[0.73rem] font-medium text-ink">
                <span className="max-w-[7rem] truncate">{peer.name}</span>
                {peer.isSelf ? (
                  <span className="rounded-full bg-accent/15 px-1.5 py-px text-[0.55rem] font-semibold uppercase tracking-[0.1em] text-accent">
                    you
                  </span>
                ) : null}
                <span className="sr-only">{meta.label}</span>
              </span>
              <span
                data-peer-task
                className="max-w-[9.5rem] truncate text-[0.66rem] text-muted sm:max-w-[11rem]"
              >
                {peer.task}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
