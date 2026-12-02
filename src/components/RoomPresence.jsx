/**
 * The row of people in the room. Everything here comes from the live channel and
 * has already been sanitised by useRealtimeRoom, so this only has to look right.
 * Empty means empty: no filler cast.
 */

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { UserPlus } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { RoomIllustration } from './illustrations.jsx';
import { PEER_STATE_META } from '../data/rooms.js';

gsap.registerPlugin(useGSAP);

export default function RoomPresence({ peers, onInvite }) {
  const scopeRef = useRef(null);

  useGSAP(
    () => {
      if (!scopeRef.current) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.fromTo(
        scopeRef.current.querySelectorAll('[data-peer]'),
        { opacity: 0, y: 4 },
        { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.04, clearProps: 'opacity,transform' },
      );
    },
    { dependencies: [peers.length], scope: scopeRef },
  );

  if (!peers || peers.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line/80 px-4 py-5 text-center">
        <RoomIllustration />
        <div>
          <p className="text-[0.8rem] font-medium text-ink">Nobody else here yet</p>
          <p className="mx-auto mt-1 max-w-[21rem] text-[0.72rem] leading-relaxed text-muted">
            Send an invite. Company is what makes a block stick.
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
            title={`${peer.name}, ${meta.label}`}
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
