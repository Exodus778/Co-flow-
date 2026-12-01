/**
 * useTheme — CSS-variable theme engine with a GSAP colour tween.
 *
 * The palettes live in index.css as `R G B` triples. On switch we read the
 * current computed tokens, flip the `data-theme` attribute, then interpolate the
 * old values into the new ones on <html>'s inline custom properties. Every
 * descendant re-paints from those variables, so the entire UI transitions at
 * once — no per-element tween bookkeeping and no flash of unstyled colour.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { DEFAULT_THEME, THEME_IDS, getTheme } from '../themes/themes.js';
import { STORAGE_KEYS, readStorage, writeStorage } from '../lib/storage.js';

/** Tokens that are plain `R G B` triples and therefore interpolatable. */
const COLOR_TOKENS = [
  '--c-canvas',
  '--c-surface',
  '--c-elevated',
  '--c-line',
  '--c-ink',
  '--c-muted',
  '--c-accent',
  '--c-accent2',
];

const parseTriplet = (raw) => {
  const parts = String(raw ?? '')
    .trim()
    .split(/[\s,]+/)
    .slice(0, 3)
    .map((part) => Number.parseFloat(part));
  return parts.length === 3 && parts.every((value) => Number.isFinite(value)) ? parts : null;
};

const readThemeTokens = () => {
  const styles = getComputedStyle(document.documentElement);
  const tokens = {};
  COLOR_TOKENS.forEach((token) => {
    const parsed = parseTriplet(styles.getPropertyValue(token));
    if (parsed) tokens[token] = parsed;
  });
  return tokens;
};

const applyTokens = (tokens) => {
  Object.entries(tokens).forEach(([token, triplet]) => {
    document.documentElement.style.setProperty(
      token,
      `${Math.round(triplet[0])} ${Math.round(triplet[1])} ${Math.round(triplet[2])}`,
    );
  });
};

const clearInlineTokens = () => {
  COLOR_TOKENS.forEach((token) => document.documentElement.style.removeProperty(token));
};

const validateStoredTheme = (value) =>
  typeof value === 'string' && THEME_IDS.includes(value) ? value : undefined;

export function useTheme() {
  const [theme, setThemeState] = useState(() => {
    const stored = readStorage(STORAGE_KEYS.theme, validateStoredTheme, DEFAULT_THEME);
    return validateStoredTheme(stored) ?? DEFAULT_THEME;
  });

  const tweenRef = useRef(null);
  const isFirstRender = useRef(true);

  /* Keep the document in sync with state (also covers the initial hydrate). */
  useEffect(() => {
    const root = document.documentElement;
    const meta = document.querySelector('meta[name="theme-color"]');

    if (isFirstRender.current) {
      isFirstRender.current = false;
      root.dataset.theme = theme;
      clearInlineTokens();
      if (meta) meta.setAttribute('content', getTheme(theme).themeColor);
      return;
    }

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const from = readThemeTokens();

    root.dataset.theme = theme;
    clearInlineTokens();
    const to = readThemeTokens();

    if (meta) meta.setAttribute('content', getTheme(theme).themeColor);

    if (prefersReducedMotion) return;

    tweenRef.current?.kill();
    const progress = { value: 0 };
    applyTokens(from);

    tweenRef.current = gsap.to(progress, {
      value: 1,
      duration: 0.65,
      ease: 'power2.inOut',
      onUpdate: () => {
        const blended = {};
        Object.keys(to).forEach((token) => {
          const start = from[token] ?? to[token];
          const end = to[token];
          blended[token] = [
            start[0] + (end[0] - start[0]) * progress.value,
            start[1] + (end[1] - start[1]) * progress.value,
            start[2] + (end[2] - start[2]) * progress.value,
          ];
        });
        applyTokens(blended);
      },
      onComplete: () => {
        clearInlineTokens(); // hand control back to the CSS palette
      },
    });
  }, [theme]);

  useEffect(
    () => () => {
      tweenRef.current?.kill();
      clearInlineTokens();
    },
    [],
  );

  const setTheme = useCallback((nextTheme) => {
    if (!THEME_IDS.includes(nextTheme)) return; // ignore anything unexpected
    setThemeState((current) => {
      if (current === nextTheme) return current;
      writeStorage(STORAGE_KEYS.theme, nextTheme);
      return nextTheme;
    });
  }, []);

  return { theme, setTheme, model: getTheme(theme) };
}
