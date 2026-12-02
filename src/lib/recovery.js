/**
 * Catching a password reset link before anything else can.
 *
 * A recovery link arrives in one of two shapes and only one of them says what it
 * is. The implicit shape carries #access_token=...&type=recovery, so the type is
 * in the URL and there is nothing to guess. The PKCE shape arrives as a bare
 * ?code=, and that code is indistinguishable from a magic-link code, because the
 * type does not survive the redirect. The only evidence left is that this browser
 * asked for a reset a moment ago, so the intent is written when the mail is
 * requested, read when a code lands, and expires after two hours.
 *
 * The capture runs at module load, before React mounts and before the lazy client
 * exists, and it cleans the URL immediately. That ordering is the point: the
 * token goes into memory, nothing is left in the address bar or the history, and
 * the client cannot race us to it.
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
 * Read the URL, keep anything that is a recovery arrival, and clean up after it.
 * Safe to call twice: the second call finds nothing to take.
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

  /* Clean up only what was taken. An invite code or a debug flag in the same URL
     has to survive. */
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

  /* A small debugging surface: ?debug=1 already reports on the room, and "why did
     my link not open the reset screen" deserves the same answer. */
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
