/**
 * ThemeSwitcher, the colour control, in two shapes.
 *
 * `ThemeDropdown` is the shape the app ships: a single swatch that opens the
 * three choices only when you ask for them, then folds itself away again.
 * `ThemeSwitcher` is the segmented row kept for the Settings sheet, where the
 * options sit inside an already-opened dialog and belong on the page.
 *
 * Both share the same swatch markup and the same pressed-state semantics, so a
 * screen reader hears one control, not two. The colour cross-fade itself is
 * handled by the CSS-variable tween in useTheme; GSAP only adds the small pop.
 */

import { useEffect, useId, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ChevronDown } from 'lucide-react';
import { THEMES } from '../themes/themes.js';

gsap.registerPlugin(useGSAP);

function Swatch({ option, isActive, size = 'md' }) {
  return (
    <span
      data-swatch
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-inset ring-black/10 ${
        size === 'sm' ? 'h-4 w-4' : 'h-[1.15rem] w-[1.15rem]'
      }`}
      style={{ background: option.swatches[0] }}
    >
      <span
        className="absolute inset-0"
        style={{
          background: `conic-gradient(${option.swatches[2]} 0deg 130deg, ${option.swatches[1]} 130deg 250deg, ${option.swatches[3]} 250deg 360deg)`,
        }}
      />
      <span
        className={`absolute inset-0 rounded-full border ${isActive ? 'border-ink/70' : 'border-transparent'}`}
      />
    </span>
  );
}

function useSwatchPop(scopeRef, theme) {
  const previousTheme = useRef(theme);
  useGSAP(
    () => {
      if (previousTheme.current === theme) return;
      previousTheme.current = theme;
      const active = scopeRef.current?.querySelector(`[data-theme-id="${theme}"] [data-swatch]`);
      if (!active) return;
      gsap.fromTo(active, { scale: 0.82, rotate: -12 }, { scale: 1, rotate: 0, duration: 0.55, ease: 'elastic.out(1, 0.55)' });
    },
    { dependencies: [theme], scope: scopeRef },
  );
}

export default function ThemeSwitcher({ theme, onChange, label = 'Colour theme', compact = false }) {
  const scopeRef = useRef(null);
  useSwatchPop(scopeRef, theme);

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
            title={`${option.name}, ${option.description}`}
            aria-label={compact ? option.name : undefined}
            className={`group flex h-10 items-center gap-2 rounded-full text-xs font-medium transition-colors duration-200 ${
              compact ? 'w-10 justify-center px-0 sm:h-9 sm:w-9' : 'px-2.5 sm:h-8'
            } ${isActive === true ? 'bg-surface text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.06)_inset]' : 'text-muted hover:text-ink'}`}
          >
            <Swatch option={option} isActive={isActive} size="sm" />
            {compact ? null : <span className={isActive ? 'inline' : 'hidden sm:inline'}>{option.name}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ThemeDropdown({
  theme,
  onChange,
  label = 'Colour theme',
  align = 'start',
  dense = false,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();
  const active = THEMES.find((option) => option.id === theme) ?? THEMES[0];

  useSwatchPop(rootRef, theme);

  /* Open where the current theme is, so the eye starts on the right choice. */
  useEffect(() => {
    if (!open) return;
    const target = menuRef.current?.querySelector(`[data-theme-id="${theme}"]`);
    target?.focus?.();
  }, [open, theme]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  /* Escape belongs to the menu first. The page around it listens on the document
     in the capture phase, so it defers to anything marked `data-escape-layer`. */
  const onKeyDown = (event) => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    triggerRef.current?.focus?.();
  };

  const choose = (id) => {
    onChange(id);
    setOpen(false);
    triggerRef.current?.focus?.();
  };

  return (
    <div ref={rootRef} data-escape-layer={open ? '' : undefined} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${label}: ${active.name}`}
        onClick={() => setOpen((value) => !value)}
        className={`group flex h-11 items-center gap-2 rounded-full border border-line/80 bg-elevated/60 pl-3 pr-2.5 text-muted transition-colors duration-200 hover:border-accent/40 hover:text-ink ${
          dense ? 'sm:h-9' : 'sm:h-10'
        }`}
      >
        <span data-theme-id={active.id} className="flex items-center">
          <Swatch option={active} isActive size="sm" />
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="group"
          aria-label={label}
          className={`absolute top-full z-20 mt-2 flex items-center gap-1 rounded-full border border-line/80 bg-surface/95 p-1 shadow-lift backdrop-blur-md theme-tween ${
            align === 'end' ? 'right-0' : 'left-0'
          }`}
        >
          {THEMES.map((option) => {
            const isActive = option.id === theme;
            return (
              <button
                key={option.id}
                type="button"
                data-theme-id={option.id}
                onClick={() => choose(option.id)}
                aria-pressed={isActive}
                title={`${option.name}, ${option.description}`}
                className={`flex h-10 items-center gap-2 rounded-full px-3 text-xs font-medium transition-colors duration-200 ${
                  isActive ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                <Swatch option={option} isActive={isActive} size="sm" />
                <span>{option.name}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
