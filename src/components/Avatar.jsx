/**
 * Avatar — a deterministic identity puck.
 *
 * No photos, no uploads, no external images: the gradient comes from a hash of
 * the peer id (see lib/identityColor.js), the initials from the display name,
 * and the ink colour is contrast-checked against the gradient itself.
 */

import { identityColor } from '../lib/identityColor.js';
import { initialsOf } from '../lib/realtime.js';

const SIZES = {
  sm: 'h-8 w-8 text-[0.62rem]',
  md: 'h-9 w-9 text-[0.66rem]',
  lg: 'h-11 w-11 text-[0.78rem]',
  xl: 'h-14 w-14 text-[0.95rem]',
};

const STATE_DOT = {
  focusing: 'bg-accent',
  break: 'bg-accent2',
  checked: 'bg-muted',
};

export default function Avatar({
  id,
  name = '',
  initials,
  size = 'sm',
  state,
  isSelf = false,
  className = '',
  dotClassName = 'h-2.5 w-2.5',
}) {
  const tone = identityColor(id || name || 'guest');
  const label = initials || initialsOf(name);

  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-full font-semibold uppercase tracking-[0.04em] theme-tween ${
        SIZES[size] ?? SIZES.sm
      } ${
        isSelf
          ? 'ring-2 ring-accent/70 ring-offset-2 ring-offset-[rgb(var(--c-elevated))]'
          : ''
      } ${className}`}
      style={{ background: tone.background, color: tone.color }}
      aria-hidden="true"
    >
      {label}
      {state ? (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-[rgb(var(--c-elevated))] ${
            STATE_DOT[state] ?? STATE_DOT.focusing
          } ${dotClassName}`}
        />
      ) : null}
    </span>
  );
}
