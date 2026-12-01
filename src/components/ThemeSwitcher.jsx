/**
 * ThemeSwitcher — segmented, accessible theme control.
 *
 * A tiny GSAP pop on the active swatch gives the switch a tactile feel; the
 * colour cross-fade itself is handled by the CSS-variable tween in useTheme.
 */

import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { THEMES } from '../themes/themes.js';

gsap.registerPlugin(useGSAP);

export default function ThemeSwitcher({ theme, onChange, label = 'Colour theme', compact = false }) {
  const scopeRef = useRef(null);
  const previousTheme = useRef(theme);

  useGSAP(
    () => {
      if (previousTheme.current === theme) return;
      previousTheme.current = theme;
      const active = scopeRef.current?.querySelector(`[data-theme-id="${theme}"] [data-swatch]`);
      if (!active) return;
      gsap.fromTo(
        active,
        { scale: 0.82, rotate: -12 },
        { scale: 1, rotate: 0, duration: 0.55, ease: 'elastic.out(1, 0.55)' },
      );
    },
    { dependencies: [theme], scope: scopeRef },
  );

  return (
    <div
      ref={scopeRef}
      className="flex items-center gap-1 rounded-full border border-line/80 bg-elevated/60 p-1 backdrop-blur-md theme-tween"
      role="group"
      aria-label={label}
    >
      {THEMES.map((option) => {
        const isActive = option.id === theme;
        return (
          <button
            key={option.id}
            type="button"
            data-theme-id={option.id}
            onClick={() => onChange(option.id)}
            aria-pressed={isActive}
            title={`${option.name} — ${option.description}`}
            aria-label={compact ? option.name : undefined}
            className={`group flex h-10 items-center gap-2 rounded-full text-xs font-medium transition-colors duration-200 ${compact ? 'w-10 justify-center px-0 sm:h-9 sm:w-9' : 'px-2.5 sm:h-8'} ${
              isActive
                ? 'bg-surface text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.06)_inset]'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span
              data-swatch
              className="relative grid h-4 w-4 shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-inset ring-black/10"
              style={{ background: option.swatches[0] }}
            >
              <span
                className="absolute inset-0"
                style={{
                  background: `conic-gradient(${option.swatches[2]} 0deg 130deg, ${option.swatches[1]} 130deg 250deg, ${option.swatches[3]} 250deg 360deg)`,
                }}
              />
              <span
                className={`absolute inset-0 rounded-full border ${
                  isActive ? 'border-ink/70' : 'border-transparent'
                }`}
              />
            </span>
            {compact ? null : <span className={isActive ? 'inline' : 'hidden sm:inline'}>{option.name}</span>}
          </button>
        );
      })}
    </div>
  );
}
