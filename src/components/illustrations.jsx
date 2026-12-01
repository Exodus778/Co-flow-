/**
 * illustrations — the empty-state drawings.
 *
 * Same vocabulary as the icon layer: one stroke weight, dashed means "waiting
 * for you", solid means "done". They read as diagrams, not pictures, so they
 * can't fight the rest of the interface.
 */

const Frame = ({ children, width = 92, height = 68 }) => (
  <svg
    viewBox="0 0 92 68"
    width={width}
    height={height}
    fill="none"
    stroke="rgb(var(--c-muted) / 0.55)"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

/** A queue that is empty: two finished rows and one still waiting. */
export function GoalsIllustration() {
  return (
    <Frame>
      <rect x="10" y="10" width="72" height="13" rx="6" opacity="0.55" />
      <rect x="10" y="29" width="72" height="13" rx="6" opacity="0.55" />
      <rect x="10" y="48" width="42" height="10" rx="5" strokeDasharray="5 5" />
      <path d="M23 16.5l3 3 5-5.5" stroke="rgb(var(--c-accent))" />
    </Frame>
  );
}

/** Nobody else here yet: one filled puck, one waiting for a guest. */
export function RoomIllustration() {
  return (
    <Frame>
      <circle cx="33" cy="34" r="15" />
      <circle cx="33" cy="34" r="15" stroke="rgb(var(--c-accent))" strokeOpacity="0.5" />
      <circle cx="63" cy="34" r="15" strokeDasharray="4 5" />
      <path d="M63 28.5v11M57.5 34h11" strokeLinecap="round" />
    </Frame>
  );
}

/** Nothing logged yet: a horizon with one finished block and two to come. */
export function LoggedIllustration() {
  return (
    <Frame>
      <path d="M12 50h68" />
      <circle cx="28" cy="50" r="6" fill="rgb(var(--c-accent))" stroke="none" />
      <circle cx="46" cy="50" r="6" />
      <circle cx="64" cy="50" r="6" strokeDasharray="3 4" />
      <path d="M24 30V19l12 5-12 5Z" stroke="rgb(var(--c-accent2))" />
    </Frame>
  );
}

/** Offline: the rain cloud with a slash through it. */
export function OfflineIllustration() {
  return (
    <svg
      viewBox="0 0 92 68"
      width="92"
      height="68"
      fill="none"
      stroke="rgb(var(--c-muted) / 0.6)"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M27 44h39a11 11 0 0 0 1-21.9A17 17 0 0 0 36.6 19" />
      <path d="M22 26a11 11 0 0 0 4 18" />
      <path d="M16 14 76 58" />
    </svg>
  );
}
