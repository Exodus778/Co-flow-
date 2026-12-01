/**
 * recovery.js, catching a password reset link before anyone else can.
 *
 * There are two shapes a recovery link can arrive in, and only one of them says
 * it is a recovery link:
 *
 *   1. Implicit:  #access_token=...&refresh_token=...&type=recovery
 *      The type is in the URL. Easy.
 *   2. PKCE:      ?code=<uuid>
 *      The type does not survive Supabase's redirect. A code looks exactly like
 *      the one a magic link hands back, so the only thing that distinguishes a
 *      reset from a sign-in is that this browser asked for a reset a moment ago.
 *      Hence the intent marker: written when the reset mail is requested, read
 *      when a code lands, and expired after two hours.
 *
 * The capture happens at module load, before React mounts and before the lazy
 * Supabase client is created, and it cleans the URL immediately. That ordering
 * is the whole point: the token is taken into memory, nothing is left in the
 * address bar or the history to replay, and the client cannot race us to it.
 */

const INTENT_KEY = 'coflow.v1:resetIntent';
const INTENT_TTL_MS = 2 * 60 * 60 * 1000;

/* Populated once, by captureRecoveryArrival(). */
let arrival = null;

function safeRead(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWrite(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* no store, nothing to clean */
  }
}

/** Remember that this browser just asked for a reset link. */
export function rememberResetRequest() {
  safeWrite(INTENT_KEY, String(Date.now()));
}

export function forgetResetRequest() {
  safeRemove(INTENT_KEY);
}

export function hasFreshResetIntent(now = Date.now()) {
  const raw = Number(safeRead(INTENT_KEY));
  if (!Number.isFinite(raw) || raw <= 0) return false;
  return now - raw >= 0 && now - raw < INTENT_TTL_MS;
}

/** `?a=1&b=2` or `#a=1&b=2` into a map, without trusting either. */
function paramsOf(fragment) {
  try {
    return new URLSearchParams(String(fragment ?? '').replace(/^[?#]/, ''));
  } catch {
    return new URLSearchParams();
  }
}

/**
 * Read the URL, keep anything that is a recovery arrival, and clean it up.
 * Safe to call more than once: the second call finds nothing to take.
 * @returns {{kind: 'code'|'implicit'|'error', code?: string, accessToken?: string,
 *   refreshToken?: string, message?: string} | null}
 */
export function captureRecoveryArrival() {
  if (arrival) return arrival;
  if (typeof window === 'undefined') return null;

  let url;
  try {
    url = new URL(window.location.href);
  } catch {
    return null;
  }

  const search = paramsOf(url.search);
  const hash = paramsOf(url.hash);

  const type = hash.get('type') || search.get('type');
  const code = search.get('code') || hash.get('code');
  const errorCode = search.get('error_code') || hash.get('error_code');
  const errorDescription = search.get('error_description') || hash.get('error_description');
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');

  const intent = hasFreshResetIntent();

  if (errorCode && intent) {
    arrival = { kind: 'error', message: errorDescription || errorCode };
  } else if (type === 'recovery' && accessToken) {
    arrival = { kind: 'implicit', accessToken, refreshToken };
  } else if (code && (type === 'recovery' || intent)) {
    arrival = { kind: 'code', code };
  } else {
    return null; // a magic link, a confirmation, or somebody else's problem
  }

  /* Clean up what we took, and only what we took: an invite code or a debug
     flag in the same URL has to survive. */
  const taken = ['code', 'type', 'access_token', 'refresh_token', 'expires_in', 'expires_at',
    'token_type', 'provider_token', 'error', 'error_code', 'error_description', 'state'];
  taken.forEach((key) => {
    search.delete(key);
    hash.delete(key);
  });

  const remainingHash = hash.toString();
  const cleaned = `${url.pathname}${search.toString() ? `?${search}` : ''}${
    remainingHash ? `#${remainingHash}` : ''
  }`;

  try {
    window.history.replaceState(null, '', cleaned);
  } catch {
    /* a history that refuses is not worth failing over */
  }

  /* A small, honest debugging surface: `?debug=1` already does this for the
     room, and "why did my link not open the reset screen" deserves the same. */
  try {
    window.__coflowRecovery = arrival.kind;
  } catch {
    /* nothing to see */
  }

  return arrival;
}

export function readRecoveryArrival() {
  return arrival;
}

/** Tests and the "ask for a new link" path both want a clean slate. */
export function clearRecoveryArrival() {
  arrival = null;
}
