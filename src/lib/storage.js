/**
 * storage.js, safe persistence.
 *
 * Everything written to localStorage is namespaced, JSON-encoded and read back
 * through an explicit validator. A malformed payload can therefore never crash
 * hydration, and unknown shapes (or prototype-polluting keys) are dropped.
 */

const NAMESPACE = 'coflow.v1';

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export const STORAGE_KEYS = Object.freeze({
  theme: 'theme',
  goals: 'goals',
  mixer: 'mixer',
  room: 'room',
  identity: 'identity',
  timer: 'timer',
  onboarded: 'onboarded',
  door: 'door',
  prefs: 'prefs',
});

export const storageKey = (key) => `${NAMESPACE}:${key}`;

/** A plain object with no prototype-pollution lurkers. */
export function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !Object.keys(value).some((key) => FORBIDDEN_KEYS.has(key));
}

/**
 * Read + validate a stored value.
 * @param {string} key
 * @param {(value: unknown) => any} validate returns the sanitized value or `undefined`
 * @param {any} fallback
 */
export function readStorage(key, validate, fallback) {
  try {
    const raw = window.localStorage.getItem(storageKey(key));
    if (typeof raw !== 'string' || raw.length === 0) return fallback;

    const parsed = JSON.parse(raw);
    const validated = validate(parsed);
    return validated === undefined || validated === null ? fallback : validated;
  } catch {
    // Corrupted JSON, disabled storage, Safari private mode, quota errors…
    return fallback;
  }
}

/** Write-through helper; silent on failure so the UI never blocks. */
export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(storageKey(key), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Remove a single namespaced key (used by the "reset room" affordance). */
export function clearStorage(key) {
  try {
    window.localStorage.removeItem(storageKey(key));
  } catch {
    /* no-op */
  }
}
