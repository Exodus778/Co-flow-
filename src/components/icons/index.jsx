/**
 * icons/index.jsx — CoFlow's custom glyph layer.
 *
 * Everything here is drawn on the same grid as Lucide (24 × 24, 1.75 stroke,
 * round caps, `currentColor`) so the two sets are interchangeable on a row.
 * Lucide stays for utility actions; these carry meaning the generic set can't:
 * which room you're in, which channel is playing, what someone is doing.
 *
 * All glyphs are decorative — the accessible name always comes from adjacent
 * text, so every `<svg>` is aria-hidden.
 */

const Svg = ({ children, className = 'h-4 w-4', viewBox = '0 0 24 24', ...rest }) => (
  <svg
    viewBox={viewBox}
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    {children}
  </svg>
);

/* ---------------------------------- brand --------------------------------- */

/**
 * Two flow lines crossing, with the amber node marking the moment they meet.
 * The node uses the accent2 token so it survives every theme.
 */
export function BrandMark({ className = 'h-5 w-5' }) {
  return (
    <Svg className={className}>
      <path d="M3.2 15.6c4.1 0 4.1-7.2 8.2-7.2s4.1 7.2 8.2 7.2" opacity="0.5" />
      <path d="M4.6 17.9c3.4 0 3.4-5.6 6.8-5.6s3.4 5.6 6.8 5.6" />
      <circle cx="19.4" cy="7.2" r="2.05" fill="rgb(var(--c-accent2))" stroke="none" />
    </Svg>
  );
}

/* ---------------------------------- rooms --------------------------------- */

const ROOM_ART = {
  'late-night-code': (
    <>
      <path d="M11.4 5.2a6.8 6.8 0 1 0 0 13.6 7.6 7.6 0 0 1 0-13.6Z" />
      <path d="M17.4 8.2 20.2 11.4l-2.8 3.2" />
      <path d="M17.4 16.4h3.2" />
    </>
  ),
  'rainy-library': (
    <>
      <g transform="translate(3.2 4.6) scale(0.78)">
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2Z" vectorEffect="non-scaling-stroke" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7Z" vectorEffect="non-scaling-stroke" />
      </g>
      <g strokeWidth="1.5">
        <path d="M8.8 2.6 7.8 5.6" />
        <path d="M12 2 11 5" />
        <path d="M15.2 2.6 14.2 5.6" />
      </g>
    </>
  ),
  'quiet-cafe': (
    <>
      <path d="M5.6 10.4h9.2v3.9a4.1 4.1 0 0 1-4.1 4.1h-1a4.1 4.1 0 0 1-4.1-4.1Z" />
      <path d="M14.8 11.4h1.4a2.4 2.4 0 0 1 0 4.8h-1.4" />
      <path d="M4.4 20.7h11.6" />
      <path d="M8.5 3.6c-.9 1.2.9 2 0 3.2" />
      <path d="M12.1 3.6c-.9 1.2.9 2 0 3.2" />
    </>
  ),
  'design-sprint': (
    <>
      <path d="M12 3.4 5.9 14.2 9.6 20.4 12 17.2 14.4 20.4 18.1 14.2Z" />
      <circle cx="12" cy="10.3" r="1.7" />
    </>
  ),
};

/** Room emblem. Unknown ids fall back to the first room rather than nothing. */
export function RoomGlyph({ roomId, className = 'h-4 w-4' }) {
  const art = ROOM_ART[roomId] ?? ROOM_ART['late-night-code'];
  return <Svg className={className}>{art}</Svg>;
}

/* ---------------------------------- audio --------------------------------- */

const AUDIO_ART = {
  brown: (
    <>
      <path d="M3.6 10.8v2.4" />
      <path d="M7 8.6v6.8" />
      <path d="M10.4 10.2v3.6" />
      <path d="M13.8 9.2v5.6" />
      <path d="M17.2 10.9v2.2" />
      <path d="M20.4 9.8v4.4" />
    </>
  ),
  rain: (
    <>
      <path d="M6.6 16.4h10.9a4 4 0 0 0 .3-8 6 6 0 0 0-11.5-1.2 4.8 4.8 0 0 0 .3 9.2Z" />
      <g strokeWidth="1.6">
        <path d="M7.8 18 7 20.8" />
        <path d="M12 18 11.2 20.8" />
        <path d="M16.2 18 15.4 20.8" />
      </g>
    </>
  ),
  cafe: (
    <>
      <path d="M5.6 11.2h6.8v3.4a3.4 3.4 0 0 1-3.4 3.4 3.4 3.4 0 0 1-3.4-3.4Z" />
      <path d="M4.4 20.4h9.2" />
      <path d="M15.8 10.6a5 5 0 0 1 0 7.2" />
      <path d="M19 8.8a8.4 8.4 0 0 1 0 10.8" />
    </>
  ),
  binaural: (
    <>
      <path d="M6.4 7.4a7.2 7.2 0 0 0 0 9.2" />
      <path d="M17.6 7.4a7.2 7.2 0 0 1 0 9.2" />
      <path d="M8.8 12c1.1-2.3 2.3-2.3 3.4 0s2.3 2.3 3.4 0" />
    </>
  ),
};

export function AudioGlyph({ channelId, className = 'h-4 w-4' }) {
  const art = AUDIO_ART[channelId] ?? AUDIO_ART.brown;
  return <Svg className={className}>{art}</Svg>;
}

/* ---------------------------------- state --------------------------------- */

const STATE_ART = {
  focusing: (
    <>
      <circle cx="12" cy="12" r="6.2" opacity="0.4" />
      <circle cx="12" cy="12" r="2.3" fill="currentColor" stroke="none" />
    </>
  ),
  break: (
    <>
      <path d="M6.4 10.8h7.2v3.6a3.6 3.6 0 0 1-3.6 3.6 3.6 3.6 0 0 1-3.6-3.6Z" />
      <path d="M13.6 11.8h1.3a2.1 2.1 0 0 1 0 4.2h-1.3" />
      <path d="M5.4 19.8h9.2" />
      <path d="M8.6 6.6c-.7.9.7 1.5 0 2.4" />
      <path d="M11.4 6.6c-.7.9.7 1.5 0 2.4" />
    </>
  ),
  checked: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M8.3 12.2 10.8 14.8 15.8 9.4" />
    </>
  ),
  connecting: (
    <>
      <circle cx="6.4" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" opacity="0.65" />
      <circle cx="17.6" cy="12" r="1.5" fill="currentColor" stroke="none" opacity="0.35" />
    </>
  ),
  offline: (
    <>
      <path d="M7.4 17.4h9.9a3.9 3.9 0 0 0 .3-7.8 5.9 5.9 0 0 0-11.3-1.2 4.7 4.7 0 0 0 .1 9Z" />
      <path d="M3.4 3.4 20.6 20.6" />
    </>
  ),
};

export function StateGlyph({ state, className = 'h-4 w-4' }) {
  const art = STATE_ART[state] ?? STATE_ART.focusing;
  return <Svg className={className}>{art}</Svg>;
}

/* --------------------------------- session -------------------------------- */

export function ClockGlyph({ className = 'h-4 w-4' }) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.6V12l3 1.9" />
    </Svg>
  );
}

export function DoorGlyph({ className = 'h-4 w-4' }) {
  return (
    <Svg className={className}>
      <path d="M14.6 3.4H18a1.6 1.6 0 0 1 1.6 1.6v14a1.6 1.6 0 0 1-1.6 1.6h-3.4" />
      <path d="M4 12h9.4" />
      <path d="M10.6 8.6 14 12l-3.4 3.4" />
    </Svg>
  );
}

export function ShieldCheckMark({ className = 'h-4 w-4' }) {
  return (
    <Svg className={className}>
      <path d="M12 3.2 5.4 5.8v5.4c0 4 2.7 7.6 6.6 9.1 3.9-1.5 6.6-5.1 6.6-9.1V5.8Z" />
      <path d="M9.4 11.9l1.9 1.9 3.5-3.8" />
    </Svg>
  );
}

export function KeyGlyph({ className = 'h-4 w-4' }) {
  return (
    <Svg className={className}>
      <circle cx="8.2" cy="15.8" r="3.6" />
      <path d="M10.9 13.1 19.4 4.6" />
      <path d="M16.4 7.6 18.6 9.8" />
      <path d="M14.2 9.8 16.4 12" />
    </Svg>
  );
}
