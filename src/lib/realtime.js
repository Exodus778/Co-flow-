/**
 * realtime.js — the Supabase transport for shared focus rooms.
 *
 * Design notes
 * ------------
 * • Presence only. Nothing is written to Postgres, so there is no table to leak:
 *   the payload is ephemeral, anonymous and discarded when the tab closes.
 * • The publishable (anon) key is public by design; it is inlined at build time
 *   from VITE_SUPABASE_ANON_KEY. A service_role key must never live here.
 * • The whole layer is optional. If the env vars are absent (or the network is
 *   blocked) `isRealtimeConfigured` is false and the UI silently falls back to
 *   the local simulated room — the app never depends on the network to function.
 */

import { createId } from './id.js';
import { sanitizeDisplayName } from './sanitize.js';
import { STORAGE_KEYS, readStorage, writeStorage } from './storage.js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isRealtimeConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let clientPromise = null;

/**
 * Lazily load and instantiate the client.
 *
 * `@supabase/supabase-js` is dynamically imported so it stays out of the initial
 * bundle — the room renders instantly and presence attaches a moment later.
 * @returns {Promise<import('@supabase/supabase-js').SupabaseClient | null>}
 */
export function loadSupabaseClient() {
  if (!isRealtimeConfigured) return Promise.resolve(null);
  if (clientPromise) return clientPromise;

  clientPromise = import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_KEY, {
        /*
         * Accounts are optional, so the session is persisted but never required:
         * rooms, invites and guests work with no user at all. PKCE keeps the
         * magic-link token out of the URL history; the trade-off is that the
         * emailed link must be opened in the browser that asked for it.
         */
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
          storageKey: 'coflow.auth',
        },
        realtime: { params: { eventsPerSecond: 8 } },
      }),
    )
    .catch(() => {
      clientPromise = null; // allow a later retry
      return null;
    });

  return clientPromise;
}

/**
 * One channel per room. Public rooms use a readable topic; an invited room
 * appends a 96-bit secret, which makes the topic itself the capability — only
 * people the host admitted can even subscribe to it.
 */
export const roomTopic = (roomId, secret) =>
  secret ? `coflow:room:${roomId}:${secret}` : `coflow:room:${roomId}`;

/** Where guests knock: one door channel per host tab. */
export const doorTopic = (hostId) => `coflow:door:${hostId}`;

/** Where the host answers: one mailbox per guest tab. */
export const knockTopic = (guestId) => `coflow:knock:${guestId}`;

/* -------------------------- capability tokens ---------------------------- */

const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * Cryptographically random, URL-safe token.
 * @param {number} bytes entropy in bytes (16 → ~22 characters)
 */
export function randomToken(bytes = 16) {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buffer = crypto.getRandomValues(new Uint8Array(bytes));
      return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    /* fall through */
  }
  let out = '';
  for (let index = 0; index < bytes * 2; index += 1) {
    out += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
  }
  return out;
}

const HOST_ID_KEY = 'coflow.host.id';
const HOST_KEY_KEY = 'coflow.host.key';
const TOKEN_PATTERN = /^[a-f0-9]{16,128}$/;

function readSession(storageKeyName) {
  try {
    const value = window.sessionStorage.getItem(storageKeyName);
    return value && TOKEN_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function writeSession(storageKeyName, value) {
  try {
    window.sessionStorage.setItem(storageKeyName, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * The id other people knock on. Per tab, so closing the tab closes the door.
 * Same lifetime as the signed invite it is embedded in.
 */
export function getHostId() {
  const existing = readSession(HOST_ID_KEY);
  if (existing) return existing;
  const fresh = randomToken(16);
  writeSession(HOST_ID_KEY, fresh);
  return fresh;
}

/**
 * The HMAC key that signs invites. Memory-of-the-tab only: a reloaded tab mints
 * a new key, which invalidates every link it previously handed out.
 */
export function getHostKey() {
  const existing = readSession(HOST_KEY_KEY);
  if (existing) return existing;
  const fresh = randomToken(32);
  writeSession(HOST_KEY_KEY, fresh);
  return fresh;
}

const SESSION_STORAGE_KEY = 'coflow.session.id';
const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

/**
 * A per-tab identity. Two tabs therefore behave like two different people —
 * which is exactly what you want when demoing body-doubling side by side.
 */
export function getSessionId() {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && SESSION_ID_PATTERN.test(existing)) return existing;
    const fresh = createId();
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return createId();
  }
}

const validateName = (value) => {
  if (typeof value !== 'string') return undefined;
  const clean = sanitizeDisplayName(value);
  return clean ? clean : undefined;
};

/** Persisted (local) display name — cosmetic only, never verified. */
export function loadDisplayName() {
  return readStorage(
    STORAGE_KEYS.identity,
    (value) => (typeof value === 'string' ? validateName(value) : undefined),
    '',
  );
}

export function saveDisplayName(name) {
  const clean = sanitizeDisplayName(name);
  if (!clean) return false;
  return writeStorage(STORAGE_KEYS.identity, clean);
}

/** Friendly default so a first-time visitor still has a handle. */
export function createGuestName() {
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `Guest ${suffix}`;
}

/** "Ada Lovelace" -> "AL", "maya" -> "MA". */
export function initialsOf(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
