/** TopNav — sticky glass header: brand mark, room state, streak, theme, settings. */

import { Flame, Settings as SettingsIcon } from 'lucide-react';
import ThemeSwitcher from './ThemeSwitcher.jsx';
import { BrandMark, ShieldCheckMark } from './icons/index.jsx';

export default function TopNav({
  theme,
  onThemeChange,
  streakCount,
  activeRoomName,
  isPrivate,
  onOpenSettings,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-canvas/80 backdrop-blur-2xl theme-tween">
      <div className="mx-auto flex h-16 w-full max-w-[92rem] 2xl:max-w-[104rem] items-center justify-between gap-3 px-4 sm:h-[4.5rem] sm:px-6 lg:px-8">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line/80 bg-gradient-to-br from-accent/25 via-surface to-accent2/20 text-ink theme-tween"
            aria-hidden="true"
          >
            <BrandMark className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="flex items-baseline gap-1.5 text-[1.05rem] font-semibold leading-none tracking-tight">
              CoFlow
              <span className="hidden rounded-full border border-line/80 px-1.5 py-0.5 text-[0.6rem] font-medium uppercase tracking-[0.14em] text-muted sm:inline">
                beta
              </span>
            </p>
            <p className="mt-1 flex items-center gap-1.5 truncate text-[0.72rem] text-muted">
              {isPrivate ? (
                <>
                  <ShieldCheckMark className="h-3 w-3 shrink-0 text-accent" />
                  Invite-only · {activeRoomName}
                </>
              ) : activeRoomName ? (
                `In ${activeRoomName}`
              ) : (
                'Calm, shared momentum'
              )}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          <span
            className="hidden items-center gap-1.5 rounded-full border border-line/80 bg-elevated/60 px-3 py-1.5 text-xs font-medium text-ink theme-tween sm:inline-flex"
            title={`${streakCount} micro-goal${streakCount === 1 ? '' : 's'} completed today`}
          >
            <Flame className="h-3.5 w-3.5 text-accent2" strokeWidth={2.4} aria-hidden="true" />
            <span className="tabular-nums">{streakCount}</span>
            <span className="text-muted">today</span>
          </span>
          <ThemeSwitcher theme={theme} onChange={onThemeChange} />
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            title="Settings ( , )"
            className="grid h-11 w-11 place-items-center rounded-full border border-line/80 bg-elevated/60 text-muted transition-colors hover:text-ink sm:h-9 sm:w-9"
          >
            <SettingsIcon className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
