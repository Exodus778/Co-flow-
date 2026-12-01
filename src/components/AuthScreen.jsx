/**
 * AuthScreen — optional accounts, given a room to stand in.
 *
 * A full surface rather than a sheet: on desktop it splits into the form on the
 * left and the room you are about to carry your name into on the right; on a
 * phone it collapses to one warm column. Nothing here is required — the screen
 * says so, and every guest path stays account-free.
 *
 * States: idle → submitting → (confirm | link-sent | signed-in) | error.
 * Escaping or closing returns you exactly where you were.
 */

import { useEffect, useId, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MailCheck,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import { MIN_PASSWORD_LENGTH, passwordStrength } from '../hooks/useAuth.js';
import { RoomGlyph, BrandMark } from './icons/index.jsx';
import { NAME_MAX_LENGTH } from '../lib/sanitize.js';

gsap.registerPlugin(useGSAP);

const MODES = {
  signup: { id: 'signup', label: 'Create account', cta: 'Create account' },
  signin: { id: 'signin', label: 'Sign in', cta: 'Sign in' },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function StrengthMeter({ password }) {
  const { score, label } = passwordStrength(password);
  const tone = score >= 4 ? 'bg-accent' : score === 3 ? 'bg-accent/80' : score === 2 ? 'bg-accent2/80' : 'bg-line';
  return (
    <div className="mt-2 flex items-center gap-2" aria-hidden="true">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((tick) => (
          <span
            key={tick}
            className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
              score >= tick ? tone : 'bg-line/50'
            }`}
          />
        ))}
      </div>
      <span className="w-20 text-right text-[0.62rem] font-medium uppercase tracking-[0.08em] text-muted">
        {password.length > 0 ? label : ''}
      </span>
    </div>
  );
}

function Field({ id, label, icon: Icon, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-muted">
        {label}
      </label>
      <div className="relative">
        <Icon
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          strokeWidth={2}
          aria-hidden="true"
        />
        {children}
      </div>
      {hint ? <div className="min-h-[1.1rem]">{hint}</div> : null}
    </div>
  );
}

export default function AuthScreen({
  open,
  initialMode = 'signup',
  onClose,
  auth,
  displayName,
  roomName = 'a focus room',
  avatarId,
}) {
  const idPrefix = useId();
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState(displayName ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | submitting | confirm | link-sent
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const scopeRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const restoreRef = useRef(null);

  /* Reset the surface every time it opens. */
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

  /* Focus, scroll lock and Escape — the same contract as the rest of the app. */
  useEffect(() => {
    if (!open) return undefined;
    restoreRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => {
      const first = initialMode === 'signup' ? scopeRef.current?.querySelector('#auth-name') : emailRef.current;
      first?.focus?.();
    }, 80);

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (restoreRef.current instanceof HTMLElement) restoreRef.current.focus?.();
    };
  }, [open, initialMode, onClose]);

  useGSAP(
    () => {
      if (!open) return;
      const reduced =
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.reduceMotion === 'true';
      if (reduced) return;
      gsap.from('[data-auth-anim]', {
        y: 14,
        opacity: 0,
        duration: 0.5,
        stagger: 0.06,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
      gsap.to('[data-auth-emblem]', {
        y: -8,
        duration: 4.2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    },
    { dependencies: [open, mode], scope: scopeRef },
  );

  if (!open) return null;

  const strength = passwordStrength(password);
  const canSubmit =
    phase !== 'submitting' &&
    EMAIL_PATTERN.test(email.trim()) &&
    (mode === 'signin' || (password.length >= MIN_PASSWORD_LENGTH && name.trim().length > 0));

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
    try {
      if (mode === 'signup') {
        const result = await auth.signUp({ email, password, name });
        if (result?.needsConfirmation) {
          setPhase('confirm');
        } else {
          setPhase('idle');
          setNotice('You’re in. Your name now follows you between browsers.');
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
    } catch (problem) {
      setPhase('idle');
      setError(problem.message ?? 'We couldn’t send that link.');
    }
  };

  const inputClass =
    'h-11 w-full rounded-xl border border-line/80 bg-elevated/60 pl-10 pr-3 text-[0.88rem] text-ink placeholder:text-muted/70 outline-none transition-colors focus:border-accent/70';

  return (
    <div ref={scopeRef} data-auth-surface className="fixed inset-0 z-[59] overflow-y-auto bg-canvas">
      <div
        role="region"
        aria-label={mode === 'signup' ? 'Create your account' : 'Sign in to CoFlow'}
        className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]"
      >
        {/* ------------------------------- form ------------------------------- */}
        <div className="relative flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close and go back to the room"
            className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full border border-line/80 text-muted transition-colors hover:text-ink sm:right-6 sm:top-6"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="mx-auto w-full max-w-[26rem]">
            <div data-auth-anim className="mb-7 flex items-center gap-2.5">
              <span
                className="grid h-10 w-10 place-items-center rounded-xl border border-line/80 bg-gradient-to-br from-accent/25 via-surface to-accent2/20 text-ink"
                aria-hidden="true"
              >
                <BrandMark className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[1rem] font-semibold leading-none tracking-tight text-ink">CoFlow</p>
                <p className="mt-1 text-[0.7rem] text-muted">Optional accounts</p>
              </div>
            </div>

            <h1 data-auth-anim className="text-[1.6rem] font-semibold leading-[1.15] tracking-[-0.03em] text-ink">
              Carry your name
              <br />
              into every room.
            </h1>
            <p data-auth-anim className="mt-2 text-[0.82rem] leading-relaxed text-muted">
              An account remembers the name and colour you already chose, so rooms recognise you on a
              new laptop. Everything else — goals, streak, themes — still lives on the device.
            </p>

            {phase === 'confirm' ? (
              <div role="status" className="mt-6 rounded-2xl border border-accent/30 bg-accent/10 p-4">
                <p className="flex items-center gap-2 text-[0.85rem] font-semibold text-ink">
                  <MailCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                  Check your inbox
                </p>
                <p className="mt-1.5 text-[0.76rem] leading-relaxed text-muted">
                  We sent a confirmation link to <span className="text-ink">{email}</span>. Open it in
                  this browser to finish, then you can sign in from anywhere.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPhase('idle');
                    setMode('signin');
                  }}
                  className="mt-3 text-[0.76rem] font-semibold text-accent underline decoration-accent/40 underline-offset-4"
                >
                  Already confirmed? Sign in
                </button>
              </div>
            ) : phase === 'link-sent' ? (
              <div role="status" className="mt-6 rounded-2xl border border-accent/30 bg-accent/10 p-4">
                <p className="flex items-center gap-2 text-[0.85rem] font-semibold text-ink">
                  <MailCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                  Link sent
                </p>
                <p className="mt-1.5 text-[0.76rem] leading-relaxed text-muted">
                  Open it on this device — the link signs you in once and expires shortly. No password
                  needed.
                </p>
                <button
                  type="button"
                  onClick={() => setPhase('idle')}
                  className="mt-3 text-[0.76rem] font-semibold text-accent underline decoration-accent/40 underline-offset-4"
                >
                  Use a password instead
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-6" noValidate>
                <div
                  data-auth-anim
                  role="group"
                  aria-label="Account action"
                  className="mb-5 flex rounded-full border border-line/80 bg-elevated/50 p-1"
                >
                  {Object.values(MODES).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={mode === option.id}
                      onClick={() => switchMode(option.id)}
                      className={`h-9 flex-1 rounded-full text-[0.78rem] font-semibold transition-colors ${
                        mode === option.id ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3.5">
                  {mode === 'signup' ? (
                    <Field id={`${idPrefix}-name`} label="Display name" icon={UserRound}>
                      <input
                        id="auth-name"
                        name="name"
                        autoComplete="nickname"
                        value={name}
                        maxLength={NAME_MAX_LENGTH}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="How rooms should greet you"
                        className={inputClass}
                      />
                    </Field>
                  ) : null}

                  <Field id={`${idPrefix}-email`} label="Email" icon={Mail}>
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
                  </Field>

                  <Field
                    id={`${idPrefix}-password`}
                    label="Password"
                    icon={Lock}
                    hint={
                      mode === 'signup' ? (
                        <>
                          <StrengthMeter password={password} />
                          <span className="sr-only" aria-live="polite">
                            {password.length > 0 ? `Password strength: ${strength.label}` : ''}
                          </span>
                        </>
                      ) : null
                    }
                  >
                    <input
                      ref={passwordRef}
                      id={`${idPrefix}-password`}
                      name={mode === 'signup' ? 'new-password' : 'current-password'}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={mode === 'signup' ? `At least ${MIN_PASSWORD_LENGTH} characters` : 'Your password'}
                      className={`${inputClass} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted transition-colors hover:text-ink"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </Field>
                </div>

                <div aria-live="polite" className="min-h-[1.4rem]">
                  {error ? (
                    <p role="alert" className="mt-2 text-[0.76rem] font-medium text-accent2">
                      {error}
                    </p>
                  ) : notice ? (
                    <p className="mt-2 text-[0.76rem] font-medium text-accent">{notice}</p>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-accent text-[0.85rem] font-semibold text-onaccent transition-[filter] hover:brightness-110 disabled:opacity-50"
                >
                  {phase === 'submitting' ? 'One moment…' : MODES[mode].cta}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <div className="my-4 flex items-center gap-3 text-[0.66rem] uppercase tracking-[0.12em] text-muted">
                  <span className="h-px flex-1 bg-line/60" aria-hidden="true" />
                  or
                  <span className="h-px flex-1 bg-line/60" aria-hidden="true" />
                </div>

                <button
                  type="button"
                  onClick={magicLink}
                  disabled={phase === 'submitting'}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line/80 text-[0.82rem] font-semibold text-ink transition-colors hover:border-accent/40 disabled:opacity-50"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Email me a sign-in link instead
                </button>

                <p className="mt-5 flex items-start gap-2 text-[0.68rem] leading-relaxed text-muted">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  CoFlow stores your email and display name, nothing else. Your password is hashed by
                  Supabase and never reaches the app. Accounts are optional — joining a room never
                  needs one.
                </p>
              </form>
            )}

            <button
              type="button"
              onClick={onClose}
              className="mt-6 flex items-center gap-1.5 text-[0.76rem] font-medium text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Continue without an account
            </button>
          </div>
        </div>

        {/* ------------------------------ the room ---------------------------- */}
        <aside
          aria-hidden="true"
          className="relative hidden overflow-hidden border-l border-line/60 lg:block"
        >
          <div className="absolute inset-0 bg-[radial-gradient(58rem_38rem_at_20%_-10%,rgb(var(--c-accent)/0.30),transparent_60%),radial-gradient(46rem_32rem_at_90%_20%,rgb(var(--c-accent2)/0.22),transparent_58%)]" />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-canvas/40 to-canvas" />

          <div className="relative flex h-full flex-col justify-between p-12">
            <p className="text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-accent">
              Who you are, everywhere
            </p>

            <div className="flex flex-col items-center">
              <span
                data-auth-emblem
                className="grid h-24 w-24 place-items-center rounded-3xl border border-line/70 bg-surface/50 text-accent shadow-lift backdrop-blur-md"
              >
                <RoomGlyph id="late-night-code" className="h-11 w-11" />
              </span>

              <div className="mt-10 w-full max-w-sm rounded-2xl border border-line/70 bg-surface/70 p-4 shadow-lift backdrop-blur-xl">
                <p className="mb-3 text-[0.68rem] font-medium uppercase tracking-[0.12em] text-muted">
                  {roomName}
                </p>
                <div className="flex items-center gap-3">
                  <Avatar id={avatarId || name || 'you'} name={name || displayName || 'You'} size="lg" isSelf />
                  <div className="min-w-0">
                    <p className="truncate text-[0.85rem] font-semibold text-ink">
                      {name || displayName || 'You'}
                    </p>
                    <p className="text-[0.7rem] text-muted">focusing · 25:00</p>
                  </div>
                  <span className="ml-auto grid h-6 w-6 place-items-center rounded-full bg-accent/15 text-accent">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3 border-t border-line/50 pt-3 opacity-45">
                  <Avatar id="maya-demo" name="Maya" size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-[0.78rem] font-medium text-ink">Maya</p>
                    <p className="text-[0.66rem] text-muted">deep work · 50:00</p>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-3 opacity-25">
                  <Avatar id="alex-demo" name="Alex" size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-[0.78rem] font-medium text-ink">Alex</p>
                    <p className="text-[0.66rem] text-muted">on a break · 05:00</p>
                  </div>
                </div>
              </div>
            </div>

            <p className="text-[0.7rem] leading-relaxed text-muted">
              Same name, same colour, in every room you walk into — on any browser you sign in to.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
