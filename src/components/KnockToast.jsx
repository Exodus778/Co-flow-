/**
 * KnockToast — the host's door bell.
 *
 * Rendered as a fixed stack so a knock is never missed, even if the session
 * sheet is closed. Fully keyboard reachable, announced politely, and dismissible
 * by declining.
 */

import Avatar from './Avatar.jsx';
import { DoorGlyph } from './icons/index.jsx';

export default function KnockToast({ knocks, onAccept, onDecline }) {
  if (!knocks || knocks.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-[4.6rem] z-[55] flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:top-[5.4rem] sm:w-[26rem]"
      aria-live="polite"
      aria-label="Join requests"
    >
      {knocks.map((knock) => (
        <div
          key={knock.id}
          className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-accent/35 bg-surface/95 p-2.5 shadow-lift backdrop-blur-xl theme-tween"
        >
          <Avatar id={knock.id} name={knock.name} size="md" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[0.8rem] font-semibold text-ink">
              <DoorGlyph className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate">{knock.name} wants to join</span>
            </p>
            <p className="text-[0.68rem] text-muted">Invite verified</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => onAccept(knock.id)}
              className="h-9 rounded-full bg-accent px-3 text-[0.72rem] font-semibold text-onaccent"
            >
              Let in
            </button>
            <button
              type="button"
              onClick={() => onDecline(knock.id)}
              className="h-9 rounded-full border border-line/80 px-3 text-[0.72rem] font-semibold text-muted transition-colors hover:text-ink"
            >
              No
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
