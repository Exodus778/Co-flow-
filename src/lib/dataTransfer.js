/**
 * dataTransfer, the whole of a device's CoFlow state, in one file.
 *
 * Everything the app knows lives in this browser's localStorage, which is a
 * promise worth making only if the data can leave. Export writes one readable
 * JSON file; import validates it hard before touching a single key, because a
 * file is exactly the sort of thing that arrives edited, truncated or from
 * another app entirely.
 */

import { STORAGE_KEYS, isPlainObject, storageKey } from './storage.js';

const TRANSFERABLE = Object.freeze([
  STORAGE_KEYS.theme,
  STORAGE_KEYS.goals,
  STORAGE_KEYS.mixer,
  STORAGE_KEYS.room,
  STORAGE_KEYS.identity,
  STORAGE_KEYS.timer,
  STORAGE_KEYS.onboarded,
  STORAGE_KEYS.door,
  STORAGE_KEYS.prefs,
]);

export const EXPORT_VERSION = 1;
const SIGNATURE = 'coflow';
const MAX_BYTES = 512 * 1024;

/** Read every key this app owns, parsed, into one object. */
export function collectData() {
  const data = {};
  TRANSFERABLE.forEach((key) => {
    try {
      const raw = window.localStorage.getItem(storageKey(key));
      if (raw === null) return;
      data[key] = JSON.parse(raw);
    } catch {
      /* a broken key is simply left out of the export */
    }
  });
  return data;
}

export function buildExport() {
  return {
    app: SIGNATURE,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    data: collectData(),
  };
}

export function exportFilename(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `coflow-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/** Hand the visitor a file. Returns false when the browser refuses. */
export function downloadExport() {
  try {
    const payload = JSON.stringify(buildExport(), null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exportFilename();
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate a file before it is allowed near storage.
 * @returns {{ok: true, data: object} | {ok: false, reason: string}}
 */
export function parseImport(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return { ok: false, reason: 'That file is empty.' };
  }
  if (text.length > MAX_BYTES) {
    return { ok: false, reason: 'That file is too large to be a CoFlow export.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That file is not JSON.' };
  }

  if (!isPlainObject(parsed) || parsed.app !== SIGNATURE) {
    return { ok: false, reason: 'That file did not come from CoFlow.' };
  }
  if (!Number.isFinite(parsed.version) || parsed.version > EXPORT_VERSION) {
    return { ok: false, reason: 'That file was written by a newer CoFlow.' };
  }
  if (!isPlainObject(parsed.data)) {
    return { ok: false, reason: 'That file has no data in it.' };
  }

  const data = {};
  TRANSFERABLE.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(parsed.data, key)) {
      const value = parsed.data[key];
      // Only plain JSON values travel; anything else is dropped rather than
      // trusted, and __proto__ is rejected by isPlainObject.
      if (isPlainObject(value) || Array.isArray(value) || typeof value !== 'object') {
        data[key] = value;
      }
    }
  });

  if (Object.keys(data).length === 0) {
    return { ok: false, reason: 'That file has nothing this app can use.' };
  }
  return { ok: true, data };
}

/** Write a validated payload. Returns how many keys were taken. */
export function applyImport(data) {
  let written = 0;
  TRANSFERABLE.forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(data, key)) return;
    try {
      window.localStorage.setItem(storageKey(key), JSON.stringify(data[key]));
      written += 1;
    } catch {
      /* quota, private mode: skip this key and keep going */
    }
  });
  return written;
}

/** Remove every key this app owns, and nothing else. */
export function clearAllData() {
  const prefix = storageKey('');
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(prefix))
      .forEach((key) => window.localStorage.removeItem(key));
    return true;
  } catch {
    return false;
  }
}
