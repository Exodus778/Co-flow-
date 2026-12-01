/**
 * BottomSheet — one dialog that becomes a sheet on phones and a centred card on
 * desktop. Escape closes, the scrim closes, focus is trapped to the panel and
 * restored afterwards, and the background stops scrolling while it is open.
 */

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { X } from 'lucide-react';

gsap.registerPlugin(useGSAP);

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

export default function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  id,
  /* Optional: lets a wider panel (settings) reuse this dialog verbatim. */
  panelClassName = 'sm:max-w-lg',
}) {
  const panelRef = useRef(null);
  const restoreRef = useRef(null);

  useGSAP(
    () => {
      if (!open || !panelRef.current) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        gsap.set(panelRef.current, { opacity: 1, y: 0 });
        return;
      }
      gsap.fromTo(
        panelRef.current,
        { y: 34, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.42, ease: 'power3.out' },
      );
    },
    { dependencies: [open], scope: panelRef },
  );

  useEffect(() => {
    if (!open) return undefined;

    restoreRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const node = panelRef.current;
    const first = node?.querySelector(FOCUSABLE);
    window.setTimeout(() => first?.focus?.(), 60);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !node) return;

      const focusable = [...node.querySelectorAll(FOCUSABLE)].filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;

      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (restoreRef.current instanceof HTMLElement) restoreRef.current.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-canvas/70 backdrop-blur-sm"
        tabIndex={-1}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id ? `${id}-title` : undefined}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[1.6rem] border border-line/80 bg-surface shadow-lift theme-tween sm:rounded-[1.6rem] ${panelClassName}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line/60 px-5 pb-3.5 pt-4">
          <div className="min-w-0">
            <span
              aria-hidden="true"
              className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line sm:hidden"
            />
            <h2 id={id ? `${id}-title` : undefined} className="text-[1.02rem] font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {subtitle ? <p className="mt-1 text-[0.76rem] leading-relaxed text-muted">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line/80 text-muted transition-colors hover:text-ink"
            aria-label="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>

        {footer ? (
          <div
            className="border-t border-line/60 px-5 py-3.5"
            style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
