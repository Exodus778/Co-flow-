/**
 * RoomSelector — horizontal, thumb-scrollable room tabs.
 *
 * Each room carries its own emblem, so the four rooms are distinguishable before
 * you read a single word. Scrolls on mobile (no page overflow), wraps on desktop.
 */

import { ROOMS } from '../data/rooms.js';
import { RoomGlyph } from './icons/index.jsx';

export default function RoomSelector({ roomId, onSelect }) {
  return (
    <div
      role="tablist"
      aria-label="Focus rooms"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar fade-x sm:flex-wrap sm:overflow-visible"
    >
      {ROOMS.map((room) => {
        const isActive = room.id === roomId;
        return (
          <button
            key={room.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(room.id)}
            className={`flex h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[0.8rem] font-medium transition-all duration-200 theme-tween ${
              isActive
                ? 'border-accent/50 bg-accent/12 text-ink shadow-[0_10px_30px_-18px_rgb(var(--c-accent))]'
                : 'border-line/80 bg-elevated/40 text-muted hover:border-line hover:text-ink'
            }`}
          >
            <RoomGlyph
              roomId={room.id}
              className={`h-[1.15rem] w-[1.15rem] ${isActive ? 'text-accent' : 'text-muted/80'}`}
            />
            {room.name}
          </button>
        );
      })}
    </div>
  );
}
