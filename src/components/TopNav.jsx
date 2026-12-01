/** TopNav, sticky glass header: brand mark, room state, streak, account, theme, settings. */

import { Settings as SettingsIcon, UserRound } from 'lucide-react';
import { StreakGlyph } from './icons/index.jsx';
import { ThemeDropdown } from './ThemeSwitcher.jsx';
import Avatar from './Avatar.jsx';
import { BrandMark, ShieldCheckMark } from './icons/index.jsx';

const displayNameFallback = (auth) =>
  auth.user?.displayName || auth.user?.email?.split('@')[0] || 'you';

export default function TopNav({
  theme,
  onThemeChange,
  streakCount,
  activeRoomName,
  isPrivate,
  onOpenSettings,
  auth,
  onOpenAuth,
}) {
  const signedIn = Boolean(auth?.isSignedIn);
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
            title={`${streakCount} micro goal${streakCount === 1 ? '' : 's'} completed today`}
          >
            <StreakGlyph className="h-3.5 w-3.5 text-accent2" />
            <span className="tabular-nums">{streakCount}</span>
            <span className="text-muted">today</span>
          </span>
          {auth && auth.isConfigured !== false ? (
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label={
                signedIn ? `Account: ${auth.user?.email ?? 'signed in'}` : 'Sign in or create an account'
              }
              title={signedIn ? 'Your account' : 'Sign in, optional'}
              className="grid h-11 w-11 place-items-center rounded-full border border-line/80 bg-elevated/60 text-muted transition-colors hover:text-ink sm:flex sm:h-9 sm:w-auto sm:gap-2 sm:px-2.5"
            >
              {signedIn ? (
                <Avatar
                  id={auth.user?.id || auth.user?.email || 'account'}
                  name={displayNameFallback(auth)}
                  size="sm"
                  className="!h-6 !w-6 !text-[0.55rem]"
                />
              ) : (
                <>
                  <UserRound className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
                  <span className="hidden text-[0.76rem] font-semibold text-ink sm:inline">Sign in</span>
                </>
              )}
            </button>
          ) : null}
          <ThemeDropdown theme={theme} onChange={onThemeChange} align="end" dense />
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
