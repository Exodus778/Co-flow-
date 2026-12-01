/**
 * useAuth, optional accounts on top of the same lazy Supabase client.
 *
 * CoFlow works without an account: rooms, invites, guests and every local
 * preference are untouched by this hook. What an account buys is *identity* , 
 * the display name and colour you already chose follow you to another browser.
 *
 * There is no database and no row per user. The only server-side state is the
 * Supabase auth record itself (email + a hashed password + the name you gave
 * us, held in user metadata).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRealtimeConfigured, loadSupabaseClient } from '../lib/realtime.js';
import {
  clearRecoveryArrival,
  forgetResetRequest,
  readRecoveryArrival,
  rememberResetRequest,
} from '../lib/recovery.js';

export const AUTH_STATUS = Object.freeze({
  disabled: 'disabled', // no Supabase configured, so accounts simply do not exist
  loading: 'loading',
  anonymous: 'anonymous',
  signedIn: 'signed-in',
});

export const MIN_PASSWORD_LENGTH = 8;

/** Turn Supabase's error strings into something a human can act on. */
function friendlyError(error) {
  const message = String(error?.message ?? '').toLowerCase();
  if (!message) return 'Something went wrong. Try again in a moment.';
  if (message.includes('invalid login credentials')) return 'That email and password don’t match an account.';
  if (message.includes('email not confirmed')) return 'Check your inbox. That account still needs its confirmation link.';
  if (message.includes('user already registered')) return 'That email already has an account. Sign in instead.';
  if (message.includes('password should be at least')) return `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (message.includes('unable to validate email') || message.includes('invalid email')) return 'That doesn’t look like an email address.';
  if (
    message.includes('email address not authorized') ||
    message.includes('email_address_not_authorized')
  ) {
    return 'This project can only email its own team until a mail service is connected. Sit down as a guest, or ask the owner to add SMTP.';
  }
  if (message.includes('over_email_send_rate_limit') || message.includes('email rate limit')) {
    return 'The mail limit for this project is used up. It resets within the hour, and a connected mail service raises it.';
  }
  if (message.includes('rate limit') || message.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  if (message.includes('signups not allowed')) return 'Sign-ups are closed on this project.';
  if (message.includes('failed to fetch') || message.includes('network')) return 'We couldn’t reach the server. Check your connection.';
  if (
    message.includes('invalid jwt') ||
    message.includes('jwt expired') ||
    message.includes('token has expired') ||
    message.includes('invalid claim')
  )
    return 'That link has expired or has already been used. Ask for a new one.';
  if (message.includes('auth session missing') || message.includes('session missing'))
    return 'That link has already been used or has expired. Ask for a new one.';
  if (message.includes('invalid flow state') || message.includes('code verifier'))
    return 'That link has to be opened in the browser that asked for it. Ask for a new one here.';
  return error.message;
}

/**
 * A deliberately small strength signal: length carries most of the weight,
 * character variety adds a little. No dictionary, no third-party script, it is
 * a hint, not a gate (the gate is MIN_PASSWORD_LENGTH).
 */
export function passwordStrength(password) {
  const value = String(password ?? '');
  if (value.length === 0) return { score: 0, label: 'Empty' };

  let score = 0;
  if (value.length >= MIN_PASSWORD_LENGTH) score += 1;
  if (value.length >= 12) score += 1;
  if (value.length >= 16) score += 1;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^\p{L}\p{N}]/u].filter((rule) => rule.test(value)).length;
  if (classes >= 2) score += 1;
  if (classes >= 3) score += 1;

  const bounded = Math.min(4, Math.max(1, Math.round((score / 5) * 4)));
  const labels = ['Too short', 'Weak', 'Fair', 'Strong', 'Excellent'];
  return { score: bounded, label: labels[bounded] ?? labels[0] };
}

/** Narrow, validated shape of the user we expose to the rest of the app. */
const describeUser = (user) => {
  if (!user) return null;
  const metadata = user.user_metadata ?? {};
  const name = typeof metadata.display_name === 'string' ? metadata.display_name : '';
  return {
    id: user.id,
    email: user.email ?? '',
    displayName: name,
    createdAt: user.created_at ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
  };
};

export function useAuth({ client } = {}) {
  const [status, setStatus] = useState(() =>
    isRealtimeConfigured ? AUTH_STATUS.loading : AUTH_STATUS.disabled,
  );
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState(false);
  /* Set when a reset link arrives but cannot be turned into a session. */
  const [recoveryProblem, setRecoveryProblem] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /* The client arrives asynchronously (it is dynamically imported). */
  const authRef = useRef(null);
  useEffect(() => {
    authRef.current = client?.auth ?? null;
    if (!client) {
      if (!isRealtimeConfigured) setStatus(AUTH_STATUS.disabled);
      return undefined;
    }

    let cancelled = false;

    client.auth
      .getSession()
      .then(({ data }) => {
        if (cancelled || !mountedRef.current) return;
        setUser(describeUser(data?.session?.user));
        setStatus(data?.session?.user ? AUTH_STATUS.signedIn : AUTH_STATUS.anonymous);
      })
      .catch(() => {
        if (!cancelled && mountedRef.current) setStatus(AUTH_STATUS.anonymous);
      });

    const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;
      setUser(describeUser(session?.user));
      setStatus(session?.user ? AUTH_STATUS.signedIn : AUTH_STATUS.anonymous);
      // A magic link (or a confirmation link) lands back on this page and the
      // client strips the token from the URL itself; nothing to clean up here.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setBusy(false);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });

    return () => {
      cancelled = true;
      subscription?.subscription?.unsubscribe?.();
    };
  }, [client]);



  /* Make sure we never sit on "loading" if the client cannot load at all. */
  useEffect(() => {
    if (!isRealtimeConfigured) return undefined;
    const timeout = window.setTimeout(() => {
      if (mountedRef.current && status === AUTH_STATUS.loading) setStatus(AUTH_STATUS.anonymous);
    }, 6000);
    return () => window.clearTimeout(timeout);
  }, [status]);

  /*
   * Where Supabase may send someone back to. The page it was asked from by
   * default, which is right on any host the project allows, and overridable for
   * a deploy whose public origin differs from the one serving the bundle.
   */
  const redirectTo = useMemo(() => {
    const configured = String(import.meta.env?.VITE_AUTH_REDIRECT_URL ?? '').trim();
    if (configured) return configured;
    if (typeof window === 'undefined') return undefined;
    const url = new URL(window.location.href);
    url.search = ''; // never bounce someone back into a stale invite or debug flag
    url.hash = '';
    return url.toString();
  }, []);

  /*
   * The reset link itself. main.jsx captured it before React mounted (see
   * src/lib/recovery.js), so this only has to finish the job: say yes to the
   * screen straight away, then trade the token for a session, which is what
   * updateUser() needs.
   */
  const arrival = useMemo(() => readRecoveryArrival(), []);

  useEffect(() => {
    if (!arrival) return;
    if (arrival.kind === 'error') {
      setRecoveryProblem(
        arrival.message || 'That link has expired. Ask for a new one and it will work.',
      );
      forgetResetRequest();
      return;
    }
    setRecovery(true);
  }, [arrival]);


  const requireClient = useCallback(async () => {
    if (client) return client;
    const instance = await loadSupabaseClient();
    return instance;
  }, [client]);

  useEffect(() => {
    if (!arrival || arrival.kind === 'error') return undefined;
    let cancelled = false;

    (async () => {
      const instance = await requireClient();
      if (!instance) {
        if (!cancelled) {
          setRecovery(false);
          setRecoveryProblem('Accounts are unavailable right now, so that link cannot be used.');
        }
        return;
      }
      try {
        if (arrival.kind === 'code') {
          const { error } = await instance.auth.exchangeCodeForSession(arrival.code);
          if (error) throw error;
        } else if (arrival.accessToken) {
          const { error } = await instance.auth.setSession({
            access_token: arrival.accessToken,
            refresh_token: arrival.refreshToken ?? '',
          });
          if (error) throw error;
        }
        if (cancelled) return;
        setRecovery(true);
      } catch (error) {
        if (cancelled) return;
        /* A spent or foreign link must not leave someone staring at a form that
           can never save. Say what happened and offer the way round it. */
        setRecovery(false);
        setRecoveryProblem(friendlyError(error));
        forgetResetRequest();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [arrival, requireClient]);

  const signUp = useCallback(
    async ({ email, password, name }) => {
      setBusy(true);
      try {
        const instance = await requireClient();
        if (!instance) throw new Error('Accounts are unavailable right now.');

        const { data, error } = await instance.auth.signUp({
          email: String(email ?? '').trim(),
          password: String(password ?? ''),
          options: {
            emailRedirectTo: redirectTo,
            data: { display_name: String(name ?? '').trim().slice(0, 18) },
          },
        });
        if (error) throw error;
        setBusy(false);

        // Confirmation on: Supabase returns a user but no session until the
        // emailed link is clicked. That is a success, not a failure.
        return {
          needsConfirmation: !data?.session,
          email: String(email ?? '').trim(),
        };
      } catch (error) {
        setBusy(false);
        throw new Error(friendlyError(error));
      }
    },
    [redirectTo, requireClient],
  );

  const signIn = useCallback(
    async ({ email, password }) => {
      setBusy(true);
      try {
        const instance = await requireClient();
        if (!instance) throw new Error('Accounts are unavailable right now.');
        const { data, error } = await instance.auth.signInWithPassword({
          email: String(email ?? '').trim(),
          password: String(password ?? ''),
        });
        if (error) throw error;
        setBusy(false);
        return { user: describeUser(data?.user) };
      } catch (error) {
        setBusy(false);
        throw new Error(friendlyError(error));
      }
    },
    [requireClient],
  );

  const sendMagicLink = useCallback(
    async ({ email }) => {
      setBusy(true);
      try {
        const instance = await requireClient();
        if (!instance) throw new Error('Accounts are unavailable right now.');
        const { error } = await instance.auth.signInWithOtp({
          email: String(email ?? '').trim(),
          options: { emailRedirectTo: redirectTo, shouldCreateUser: true },
        });
        if (error) throw error;
        setBusy(false);
        return { email: String(email ?? '').trim() };
      } catch (error) {
        setBusy(false);
        throw new Error(friendlyError(error));
      }
    },
    [redirectTo, requireClient],
  );

  /*
   * Password recovery, in two halves. The first asks Supabase for a link (which
   * needs a real sender, see the README). The second is what happens when that
   * link comes back: the client has already turned the token into a session, so
   * setting the new password is an update on the signed-in user.
   */
  const requestPasswordReset = useCallback(
    async ({ email }) => {
      setBusy(true);
      try {
        const instance = await requireClient();
        if (!instance) throw new Error('Accounts are unavailable right now.');
        const { error } = await instance.auth.resetPasswordForEmail(String(email ?? '').trim(), {
          redirectTo,
        });
        if (error) throw error;
        /* The link comes back as a bare ?code=, so this marker is the only
           thing that will tell us later that a code means "reset", not "sign in". */
        rememberResetRequest();
        setBusy(false);
        return { email: String(email ?? '').trim() };
      } catch (error) {
        setBusy(false);
        throw new Error(friendlyError(error));
      }
    },
    [redirectTo, requireClient],
  );

  const updatePassword = useCallback(
    async ({ password }) => {
      setBusy(true);
      try {
        const instance = await requireClient();
        if (!instance) throw new Error('Accounts are unavailable right now.');
        const { error } = await instance.auth.updateUser({ password: String(password ?? '') });
        if (error) throw error;
        setBusy(false);
        setRecovery(false);
        setRecoveryProblem('');
        forgetResetRequest();
        clearRecoveryArrival();
        return { ok: true };
      } catch (error) {
        setBusy(false);
        throw new Error(friendlyError(error));
      }
    },
    [requireClient],
  );

  const resendConfirmation = useCallback(
    async ({ email }) => {
      setBusy(true);
      try {
        const instance = await requireClient();
        if (!instance) throw new Error('Accounts are unavailable right now.');
        const { error } = await instance.auth.resend({
          type: 'signup',
          email: String(email ?? '').trim(),
          options: { emailRedirectTo: redirectTo },
        });
        if (error) throw error;
        setBusy(false);
        return { email: String(email ?? '').trim() };
      } catch (error) {
        setBusy(false);
        throw new Error(friendlyError(error));
      }
    },
    [redirectTo, requireClient],
  );

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      const instance = await requireClient();
      await instance?.auth.signOut();
      setUser(null);
      setStatus(AUTH_STATUS.anonymous);
    } catch {
      /* signing out locally is enough even if the network call fails */
      setUser(null);
      setStatus(AUTH_STATUS.anonymous);
    } finally {
      setBusy(false);
    }
  }, [requireClient]);

  /** Keep the server-side name in step with a rename in Settings. */
  const updateDisplayName = useCallback(
    async (name) => {
      const clean = String(name ?? '').trim().slice(0, 18);
      if (!clean || status !== AUTH_STATUS.signedIn) return;
      try {
        const instance = await requireClient();
        await instance?.auth.updateUser({ data: { display_name: clean } });
      } catch {
        /* identity is local-first; a failed metadata write must not block a rename */
      }
    },
    [requireClient, status],
  );

  return {
    status,
    user,
    busy,
    isConfigured: isRealtimeConfigured,
    isSignedIn: status === AUTH_STATUS.signedIn,
    signUp,
    signIn,
    sendMagicLink,
    resendConfirmation,
    requestPasswordReset,
    updatePassword,
    recovery,
    recoveryProblem,
    clearRecovery: () => {
      setRecovery(false);
      setRecoveryProblem('');
    },
    signOut,
    updateDisplayName,
  };
}
