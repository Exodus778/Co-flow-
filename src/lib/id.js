/** id.js — collision-resistant, non-guessable local identifiers. */

/** @returns {string} a UUID (or a safe fallback on insecure contexts). */
export function createId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    /* fall through */
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const ID_PATTERN = /^[a-zA-Z0-9_-]{6,64}$/;

/** Validate an id that came from persisted storage before trusting it. */
export const isSafeId = (value) => typeof value === 'string' && ID_PATTERN.test(value);
