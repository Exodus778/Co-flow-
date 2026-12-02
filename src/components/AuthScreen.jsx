/**
 * The doorway, set like a printed page.
 *
 * One centred column of type: a serif statement, a quiet rule, and fields that are
 * lines rather than boxes. Colour comes from the same tokens as the room, so the
 * page matches the theme it was opened in, and the theme can be changed from here
 * without leaving.
 *
 * Nothing on this surface is required. The guest door is a plain link at the
 * bottom, and closing the page puts you back exactly where you stood.
 *
 * States: idle, submitting, then confirm or link-sent or error.
 */

import { useEffect, useId, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ArrowRight, Eye, EyeOff, Mail, MailCheck, X } from 'lucide-react';
import { MIN_PASSWORD_LENGTH, passwordStrength } from '../hooks/useAuth.js';
import { BrandMark, KeyGlyph } from './icons/index.jsx';
import { ThemeDropdown } from './ThemeSwitcher.jsx';
import { NAME_MAX_LENGTH } from '../lib/sanitize.js';
import ProfilePanel from './ProfilePanel.jsx';

gsap.registerPlugin(useGSAP);

const MODES = {
  signup: {
    id: 'signup',
    label: 'Create account',
    cta: 'Enter the room',
    head: ['One small thing.', 'One room.'],
    sub: 'A name to greet you by, an address to reach you on. You can sit down without either, but a name follows you from one browser to the next.',
  },
  signin: {
    id: 'signin',
    label: 'Sign in',
    cta: 'Take my seat',
    head: ['Welcome back.', 'Take your seat.'],
    sub: 'Your name and your colour are waiting. Your streak and your goals stay on this device, exactly where you left them.',
  },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function StrengthTicks({ password }) {
  const { score, label } = passwordStrength(password);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1" aria-hidden="true">
      {[1, 2, 3, 4].map((tick) => (
        <span
          key={tick}
          className={`h-[2px] flex-1 rounded-full transition-colors duration-300 ${
            score >= tick ? (score >= 3 ? 'bg-accent' : 'bg-accent2/80') : 'bg-transparent'
          }`}
        />
      ))}
      <span className="ml-2 w-16 shrink-0 text-right text-[0.6rem] font-bold uppercase tracking-[0.1em] text-muted">
        {password.length > 0 ? label : ''}
      </span>
    </div>
  );
}

function LineField({ id, label, children, strength }) {
  return (
    <div className="text-left">
      <label
        htmlFor={id}
        className="block text-[0.64rem] font-bold uppercase tracking-[0.15em] text-muted"
      >
        {label}
      </label>
      <div className="relative border-b border-line/80 transition-colors duration-200 focus-within:border-accent">
        {children}
        {strength}
      </div>
    </div>
  );
}

export default function AuthScreen({
  landing = false,
  open,
  recovery = false,
  recoveryProblem = '',
  initialMode = 'signup',
  onClose,
  onClearRecoveryProblem,
  auth,
  displayName,
  theme = 'midnight',
  onThemeChange,
}) {
  const idPrefix = useId();

  /* Already through the door, with nothing to finish: this page is a profile,
     not a form. A recovery link still wins, because setting the password is the
     one thing that cannot wait. */
  const viewingProfile = Boolean(auth?.isSignedIn) && !recovery;
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState(displayName ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  /* idle | submitting | confirm | link-sent */
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [settingPassword, setSettingPassword] = useState(recovery);
  const [resendIn, setResendIn] = useState(0);
  const [resendNote, setResendNote] = useState('');

  /* Supabase allows one send a minute per address, so the resend button waits
     with it rather than letting a second press fail. */
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timeout = window.setTimeout(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timeout);
  }, [resendIn]);

  /* A recovery link drops the visitor into "choose a new password" and nothing else. */
  useEffect(() => {
    if (recovery) setSettingPassword(true);
  }, [recovery]);

  /* A link that cannot be used says so instead of showing a form that will fail. */
  useEffect(() => {
    if (recoveryProblem) {
      setSettingPassword(false);
      setPhase('recovery-failed');
    }
  }, [recoveryProblem]);

  const scopeRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const restoreRef = useRef(null);

  /* Focus, scroll lock and Escape, the same contract as every other surface.
   *
   * The element to return to is captured once per open and the close handler is
   * read through a ref, because the parent re-renders on every timer tick and a
   * fresh onClose identity must not re-run this effect. If it did, focus would be
   * restored to a control inside a surface that is unmounting.
   */
  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setName(displayName ?? '');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setPhase('idle');
    setError('');
    setNotice('');
  }, [open, initialMode, displayName]);

  /* Focus, scroll lock and Escape, the same contract as the rest of the app.
   *
   * The element to return to is captured once per open, and the close handler is
   * read through a ref: the parent re-renders on every timer tick, and a fresh
   * `onClose` identity must not re-run this effect, or focus would be restored to
   * a control inside the surface that is about to unmount. */
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const modeRef = useRef(initialMode);
  modeRef.current = initialMode;

  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => {
      const first = modeRef.current === 'signup' ? scopeRef.current?.querySelector('#auth-name') : emailRef.current;
      first?.focus?.();
    }, 90);

    /* Tab stays inside the page: the room behind it is still in the document and
       must not take the focus ring away from the form. */
    const focusables = () =>
      Array.from(
        scopeRef.current?.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null || element === document.activeElement);

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        /* A popover inside the page closes on its own Escape first. */
        if (event.target instanceof Element && event.target.closest('[data-escape-layer]')) return;
        event.stopPropagation();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!scopeRef.current?.contains(active)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (restoreRef.current instanceof HTMLElement) restoreRef.current.focus?.();
    };
  }, [open]);

  useGSAP(
    () => {
      if (!open) return;
      const reduced =
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.reduceMotion === 'true';
      if (reduced) return;
      gsap.from('[data-auth-anim]', {
        y: 12,
        opacity: 0,
        duration: 0.55,
        stagger: 0.05,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    },
    { dependencies: [open, mode], scope: scopeRef },
  );

  if (!open) return null;

  const copy = MODES[mode];
  const strength = passwordStrength(password);
  const canSubmit =
    phase !== 'submitting' &&
    EMAIL_PATTERN.test(email.trim()) &&
    (phase === 'reset-request' ||
      mode === 'signin' ||
      (password.length >= MIN_PASSWORD_LENGTH && name.trim().length > 0));

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setNotice('');
    setPhase('idle');
  };

  const submit = async (event) => {
    event?.preventDefault?.();
    setError('');
    setNotice('');

    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('That doesn’t look like an email address.');
      emailRef.current?.focus();
      return;
    }
    if (mode === 'signup' && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`);
      passwordRef.current?.focus();
      return;
    }

    setPhase('submitting');

    if (phase === 'reset-request') {
      try {
        await auth.requestPasswordReset({ email });
        setPhase('reset-sent');
      } catch (problem) {
        /* Stay here. Bouncing back to the sign-in form hides the one thing the
           visitor needs to read, and looks like the button did nothing. */
        setPhase('reset-request');
        setError(problem.message ?? 'That did not go through. Try again.');
      }
      return;
    }

    try {
      if (mode === 'signup') {
        const result = await auth.signUp({ email, password, name });
        if (result?.needsConfirmation) {
          setPhase('confirm');
          setResendIn(45);
          setResendNote('');
        } else {
          /* Confirmation is off on this project, so the account exists and is
             signed in already. Sitting on a notice would be a dead end; walk
             them through the door they just came in by. */
          setPhase('idle');
          onClose();
        }
      } else {
        await auth.signIn({ email, password });
        setPhase('idle');
        onClose();
      }
    } catch (problem) {
      setPhase('idle');
      setError(problem.message ?? 'Something went wrong. Try again.');
    }
  };

  const magicLink = async () => {
    setError('');
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Add your email first, then ask for a link.');
      emailRef.current?.focus();
      return;
    }
    setPhase('submitting');
    try {
      await auth.sendMagicLink({ email });
      setPhase('link-sent');
      setResendIn(45);
      setResendNote('');
    } catch (problem) {
      setPhase('idle');
      setError(problem.message ?? 'We couldn’t send that link.');
    }
  };

  /* Save the new password the recovery link earned. */
  const submitPassword = async (event) => {
    event?.preventDefault?.();
    setError('');
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`);
      passwordRef.current?.focus();
      return;
    }
    if (password !== confirmPassword) {
      setError('Those two do not match yet.');
      return;
    }
    setPhase('submitting');
    try {
      await auth.updatePassword({ password });
      setPhase('idle');
      onClose();
    } catch (problem) {
      setPhase('idle');
      setError(problem.message ?? 'That did not go through. Try again.');
    }
  };

  /* Ask for the mail again, within the project's own limits. */
  const resend = async () => {
    setResendNote('');
    setError('');
    try {
      if (phase === 'confirm') await auth.resendConfirmation({ email });
      else await auth.sendMagicLink({ email });
      setResendIn(45);
      setResendNote('Sent again. It can take a minute to land.');
    } catch (problem) {
      setResendNote(problem.message ?? 'That did not go through. Try again shortly.');
      setResendIn(10);
    }
  };

  const resendButton = (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <button
        type="button"
        onClick={resend}
        disabled={resendIn > 0 || phase === 'submitting'}
        className="text-[0.82rem] font-bold text-accent underline decoration-accent/40 underline-offset-4 transition-opacity disabled:text-muted disabled:decoration-line"
      >
        {resendIn > 0 ? `Send it again in ${resendIn}s` : 'Send it again'}
      </button>
      <span className="text-[0.72rem] text-muted">
        Nothing after a minute? Look in spam first.
      </span>
    </div>
  );

  const inputClass =
    'h-12 w-full bg-transparent pr-9 text-[0.95rem] text-ink placeholder:text-muted/60 outline-none';

  return (
    <div
      ref={scopeRef}
      data-auth-surface
      className="fixed inset-0 z-[59] overflow-y-auto bg-canvas font-ui theme-tween"
    >
      <div
        role="region"
        aria-label={
          viewingProfile ? 'Your account' : mode === 'signup' ? 'Create your account' : 'Sign in to CoFlow'
        }
        className="relative flex min-h-full flex-col"
      >
        {/* colour, from the same tokens as the room */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(46rem_32rem_at_18%_-8%,rgb(var(--c-accent)/0.22),transparent_62%),radial-gradient(38rem_28rem_at_96%_108%,rgb(var(--c-accent2)/0.16),transparent_60%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[linear-gradient(180deg,transparent_55%,rgb(var(--c-canvas)/0.65)_100%)]"
        />

        <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3.5 sm:px-8 sm:py-4">
          <div className="justify-self-start">
            <ThemeDropdown theme={theme} onChange={onThemeChange} />
          </div>

          <div className="flex items-center justify-center gap-2.5 justify-self-center">
            <span
              className="grid h-9 w-9 place-items-center rounded-[0.6rem] border border-line/80 bg-surface/60 text-ink"
              aria-hidden="true"
            >
              <BrandMark className="h-[1.1rem] w-[1.1rem]" />
            </span>
            <span className="text-[0.92rem] font-bold tracking-[-0.01em] text-ink">CoFlow</span>
            <span className="hidden text-[0.58rem] font-bold uppercase tracking-[0.16em] text-muted sm:inline">
              beta
            </span>
          </div>

          <div className="justify-self-end">
            {landing ? (
              /* First run: the way past the door has to be visible without a
                 scroll, so it is a labelled button rather than a bare X. */
              <button
                type="button"
                onClick={onClose}
                className="flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line/70 px-3.5 text-[0.78rem] font-semibold text-muted transition-colors hover:border-accent/40 hover:text-ink sm:gap-2 sm:px-4"
              >
                <span className="sm:hidden">Guest</span>
                <span className="hidden sm:inline">Enter as a guest</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close and go back to the room"
                className="grid h-11 w-11 place-items-center rounded-full border border-line/70 text-muted transition-colors hover:border-accent/40 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="relative flex flex-1 flex-col items-center justify-center px-5 pb-3 pt-0 sm:px-8 sm:pb-4">
          {viewingProfile ? (
            <ProfilePanel auth={auth} onClose={onClose} />
          ) : (
            <div className="w-full max-w-[27rem] text-center">
              <p
                data-auth-anim
                className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-muted"
              >
                Beta, four rooms and six sounds
              </p>

              <h1
                data-auth-anim
                className="mt-3 font-display text-[2.05rem] leading-[1.06] tracking-[-0.024em] text-ink sm:text-[2.7rem]"
              >
                {copy.head[0]}
                <br />
                <em className="italic text-accent2">{copy.head[1]}</em>
              </h1>

              <p
                data-auth-anim
                className="mx-auto mt-4 max-w-[32ch] text-[0.9rem] leading-[1.65] text-muted"
              >
                {copy.sub}
              </p>

              {settingPassword ? (
                /* Arrived from a recovery link: one job, choose a new password. */
                <form onSubmit={submitPassword} className="mt-7 text-left sm:mt-8" noValidate>
                  <p className="mb-5 flex items-center gap-2 text-[0.88rem] font-bold text-ink">
                    <KeyGlyph className="h-4 w-4 text-accent" />
                    Choose a new password
                  </p>
                  <div className="space-y-5 sm:space-y-6">
                    <LineField
                      id={`${idPrefix}-new-password`}
                      label="New password"
                      strength={<StrengthTicks password={password} />}
                    >
                      <input
                        ref={passwordRef}
                        id={`${idPrefix}-new-password`}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        className="absolute right-0 top-0 grid h-12 w-9 place-items-center text-muted transition-colors hover:text-ink"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </LineField>

                    <LineField id={`${idPrefix}-confirm-password`} label="Confirm password">
                      <input
                        id={`${idPrefix}-confirm-password`}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        placeholder="Same password"
                        className={inputClass}
                      />
                    </LineField>
                  </div>

                  <div aria-live="polite" className="min-h-[1.4rem] pt-3">
                    {error ? (
                      <p role="alert" className="text-[0.8rem] font-bold text-accent2">
                        {error}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    disabled={phase === 'submitting' || password.length < MIN_PASSWORD_LENGTH}
                    className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink text-[0.86rem] font-bold tracking-[0.005em] text-canvas transition-opacity duration-200 hover:opacity-90 disabled:bg-line/70 disabled:text-muted"
                  >
                    {phase === 'submitting' ? 'One moment…' : 'Save and go in'}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSettingPassword(false);
                      setError('');
                      setPassword('');
                      setConfirmPassword('');
                      onClose();
                    }}
                    className="mt-4 w-full text-center text-[0.8rem] text-muted underline decoration-line underline-offset-4 transition-colors hover:text-ink"
                  >
                    Not now
                  </button>
                </form>
              ) : phase === 'recovery-failed' ? (
                <div role="alert" className="mt-8 border-t border-line/80 pt-6 text-left">
                  <p className="flex items-center gap-2 text-[0.88rem] font-bold text-ink">
                    <KeyGlyph className="h-4 w-4 text-accent2" />
                    That link did not work
                  </p>
                  <p className="mt-2 text-[0.83rem] leading-relaxed text-muted">
                    {recoveryProblem}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPhase('reset-request');
                      setMode('signin');
                      setError('');
                      onClearRecoveryProblem?.();
                    }}
                    className="mt-4 text-[0.82rem] font-bold text-accent underline decoration-accent/40 underline-offset-4"
                  >
                    Send a new link
                  </button>
                  <p className="mt-3 text-[0.72rem] leading-relaxed text-muted">
                    Reset links last an hour and only work once. A link opened in a different
                    browser to the one that asked for it cannot be used either.
                  </p>
                </div>
              ) : phase === 'reset-sent' ? (
                <div role="status" className="mt-8 border-t border-line/80 pt-6 text-left">
                  <p className="flex items-center gap-2 text-[0.88rem] font-bold text-ink">
                    <MailCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                    Link on its way
                  </p>
                  <p className="mt-2 text-[0.83rem] leading-relaxed text-muted">
                    We sent a reset link to <span className="text-ink">{email}</span>. Open it in this
                    browser, then choose a new password.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPhase('idle');
                      setMode('signin');
                    }}
                    className="mt-4 text-[0.82rem] font-bold text-accent underline decoration-accent/40 underline-offset-4"
                  >
                    Back to sign in
                  </button>
                  <p className="mt-3 text-[0.72rem] text-muted">
                    Nothing after a minute? Look in spam first, then ask again from the sign-in screen.
                  </p>
                </div>
              ) : phase === 'confirm' ? (
                <div role="status" className="mt-8 border-t border-line/80 pt-6 text-left">
                  <p className="flex items-center gap-2 text-[0.88rem] font-bold text-ink">
                    <MailCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                    Check your inbox
                  </p>
                  <p className="mt-2 text-[0.83rem] leading-relaxed text-muted">
                    We sent a confirmation link to <span className="text-ink">{email}</span>. Open it in this
                    browser to finish, then you can sign in from anywhere.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPhase('idle');
                      setMode('signin');
                    }}
                    className="mt-4 text-[0.82rem] font-bold text-accent underline decoration-accent/40 underline-offset-4"
                  >
                    Already confirmed? Sign in
                  </button>
                  {resendButton}
                  {resendNote ? (
                    <p className="mt-2 text-[0.76rem] font-medium text-ink" role="status">
                      {resendNote}
                    </p>
                  ) : null}
                </div>
              ) : phase === 'link-sent' ? (
                <div role="status" className="mt-8 border-t border-line/80 pt-6 text-left">
                  <p className="flex items-center gap-2 text-[0.88rem] font-bold text-ink">
                    <MailCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                    Link sent
                  </p>
                  <p className="mt-2 text-[0.83rem] leading-relaxed text-muted">
                    Open it on this device. The link signs you in once and expires shortly, and no password is
                    needed.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPhase('idle')}
                    className="mt-4 text-[0.82rem] font-bold text-accent underline decoration-accent/40 underline-offset-4"
                  >
                    Use a password instead
                  </button>
                  {resendButton}
                  {resendNote ? (
                    <p className="mt-2 text-[0.76rem] font-medium text-ink" role="status">
                      {resendNote}
                    </p>
                  ) : null}
                </div>
              ) : (
                <form onSubmit={submit} className={`text-left ${landing ? 'mt-6 sm:mt-7' : 'mt-8 sm:mt-9'}`} noValidate>
                  <div className="space-y-5 sm:space-y-7">
                    {mode === 'signup' ? (
                      <LineField id="auth-name" label="What should we call you">
                        <input
                          id="auth-name"
                          name="name"
                          autoComplete="nickname"
                          value={name}
                          maxLength={NAME_MAX_LENGTH}
                          onChange={(event) => setName(event.target.value)}
                          placeholder="Ada"
                          className="h-12 w-full bg-transparent pr-3 font-display text-[1.3rem] text-ink placeholder:text-muted/45 outline-none"
                        />
                      </LineField>
                    ) : null}

                    <LineField id={`${idPrefix}-email`} label="Email">
                      <input
                        ref={emailRef}
                        id={`${idPrefix}-email`}
                        name="email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={email}
                        aria-invalid={error ? 'true' : undefined}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </LineField>

                    {phase === 'reset-request' ? null : (
                    <LineField
                      id={`${idPrefix}-password`}
                      label="Password"
                      strength={mode === 'signup' ? <StrengthTicks password={password} /> : null}
                    >
                      <input
                        ref={passwordRef}
                        id={`${idPrefix}-password`}
                        name={mode === 'signup' ? 'new-password' : 'current-password'}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={
                          mode === 'signup' ? `At least ${MIN_PASSWORD_LENGTH} characters` : 'Your password'
                        }
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        className="absolute right-0 top-0 grid h-12 w-9 place-items-center text-muted transition-colors hover:text-ink"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </LineField>
                    )}
                    {mode === 'signup' ? (
                      <span className="sr-only" aria-live="polite">
                        {password.length > 0 ? `Password strength: ${strength.label}` : ''}
                      </span>
                    ) : null}
                  </div>

                  <div aria-live="polite" className="min-h-[1.4rem] pt-3">
                    {error ? (
                      <p role="alert" className="text-[0.8rem] font-bold text-accent2">
                        {error}
                      </p>
                    ) : notice ? (
                      <p className="text-[0.8rem] font-bold text-accent">{notice}</p>
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink text-[0.86rem] font-bold tracking-[0.005em] text-canvas transition-opacity duration-200 hover:opacity-90 disabled:bg-line/70 disabled:text-muted"
                  >
                    {phase === 'submitting'
                      ? 'One moment…'
                      : phase === 'reset-request'
                        ? 'Send reset link'
                        : copy.cta}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <p className="mt-5 text-center text-[0.82rem] text-muted">
                    {mode === 'signup' ? (
                      <>
                        Already have a seat?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signin')}
                          className="font-bold text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-accent"
                        >
                          Sign in
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setPhase('reset-request');
                            setError('');
                            setNotice('');
                          }}
                          className="mr-1.5 font-medium text-muted underline decoration-line/80 underline-offset-4 transition-colors hover:text-ink"
                        >
                          Forgot password?
                        </button>
                        <span className="mr-1.5 text-line" aria-hidden="true">
                          ·
                        </span>
                        New here?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className="font-bold text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-accent"
                        >
                          Create an account
                        </button>
                      </>
                    )}
                  </p>

                  {phase === 'reset-request' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPhase('idle');
                        setError('');
                      }}
                      className="mt-4 h-11 w-full text-center text-[0.84rem] font-medium text-muted underline decoration-line/80 underline-offset-4 transition-colors hover:text-ink"
                    >
                      Back to sign in
                    </button>
                  ) : (
                    <>
                      <div className="mt-5 flex items-center gap-4">
                        <span className="h-px flex-1 bg-line/70" aria-hidden="true" />
                        <span className="text-[0.6rem] font-bold uppercase tracking-[0.18em] text-muted">
                          or
                        </span>
                        <span className="h-px flex-1 bg-line/70" aria-hidden="true" />
                      </div>

                      <button
                        type="button"
                        onClick={magicLink}
                        disabled={phase === 'submitting'}
                        className="mt-4 flex h-11 w-full items-center justify-center gap-2 text-[0.84rem] font-bold text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-accent disabled:opacity-40"
                      >
                        <Mail className="h-4 w-4" aria-hidden="true" />
                        Email me a sign in link instead
                      </button>
                    </>
                  )}

                  <p className="mt-5 text-[0.72rem] leading-[1.65] text-muted">
                    We keep your email and your name. Goals, streak and ambience stay on this
                    device, even after you sign in.
                  </p>

                  <div className={`border-t border-line/70 pt-4 text-center ${landing ? 'mt-5' : 'mt-7 pt-5'}`}>
                    <button
                      type="button"
                      onClick={onClose}
                      className="text-[0.82rem] font-medium text-muted underline decoration-line/80 underline-offset-4 transition-colors hover:text-ink hover:decoration-accent"
                    >
                      Continue as a guest
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
