/**
 * inviteCode.js — signed, expiring invite codes.
 *
 * A code is `<base64url(payload)>.<base64url(hmac)>`. The payload is readable
 * on purpose (the guest needs the room name, length and start time to show a
 * sensible door screen) but it is *not* trusted by the guest, and it cannot be
 * edited by anyone: the HMAC is keyed with a secret that only lives in the
 * host's tab.
 *
 * What that buys us without a database:
 *   • expiry       — `e` is inside the signature, so it can't be extended
 *   • integrity    — a guest can't quietly change the length or start time
 *   • rotation     — a new nonce invalidates every previously minted code
 *   • revocation   — rotating also re-keys the room topic (see useRoomDoor)
 */

import { randomToken } from './realtime.js';

const VERSION = 1;
const CODE_VERSION_SUPPORTED = new Set([VERSION]);
const MAX_CODE_LENGTH = 512;

/* ------------------------------- base64url -------------------------------- */

const toBase64Url = (bytes) => {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (value) => {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = window.atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

const encodeJson = (value) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

const decodeJson = (value) => JSON.parse(new TextDecoder().decode(fromBase64Url(value)));

/* ---------------------------------- hmac ---------------------------------- */

const importKey = async (secret) =>
  window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );

const signValue = async (value, secret) => {
  const key = await importKey(secret);
  const signature = await window.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  // 16 bytes of the digest is plenty for a capability link we can also revoke.
  return toBase64Url(new Uint8Array(signature).slice(0, 16));
};

const timingSafeEqual = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
};

/* --------------------------------- public --------------------------------- */

/**
 * Mint a signed invite.
 * @param {{
 *   roomId: string,
 *   roomName: string,
 *   hostId: string,
 *   hostName: string,
 *   minutes: number,
 *   startsAt: number,
 *   ttlMs: number,
 *   nonce: string,
 *   hostKey: string,
 * }} input
 * @returns {Promise<{ code: string, payload: object, url: string } | null>}
 */
export async function createInviteCode(input) {
  const { roomId, roomName, hostId, hostName, minutes, startsAt, ttlMs, nonce, hostKey } = input;
  if (!roomId || !hostId || !hostKey || !nonce) return null;

  const now = Date.now();
  const payload = {
    v: VERSION,
    r: roomId,
    rn: roomName,
    h: hostId,
    hn: hostName,
    d: minutes,
    s: Math.max(0, Math.round(startsAt || 0)),
    e: now + Math.max(60_000, Math.min(ttlMs, 24 * 60 * 60 * 1000)),
    n: nonce,
  };

  try {
    const body = encodeJson(payload);
    const signature = await signValue(body, hostKey);
    const code = `${body}.${signature}`;
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('i', code);
    return { code, payload, url: url.toString() };
  } catch {
    return null;
  }
}

/**
 * Parse a code without trusting it — used by the guest to render the door.
 * @returns {{ ok: boolean, payload?: object, reason?: string }}
 */
export function parseInviteCode(code) {
  if (typeof code !== 'string' || code.length === 0 || code.length > MAX_CODE_LENGTH) {
    return { ok: false, reason: 'malformed' };
  }
  const [body, signature] = code.split('.');
  if (!body || !signature) return { ok: false, reason: 'malformed' };

  try {
    const payload = decodeJson(body);
    if (!payload || typeof payload !== 'object') return { ok: false, reason: 'malformed' };
    if (!CODE_VERSION_SUPPORTED.has(payload.v)) return { ok: false, reason: 'version' };
    if (typeof payload.r !== 'string' || typeof payload.h !== 'string') {
      return { ok: false, reason: 'malformed' };
    }
    if (!Number.isFinite(payload.e) || payload.e < Date.now()) return { ok: false, reason: 'expired' };
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'malformed' };
  }
}

/**
 * Full verification, host-side only: signature + current nonce + expiry.
 * @returns {Promise<{ ok: boolean, payload?: object, reason?: string }>}
 */
export async function verifyInviteCode(code, { hostKey, nonce }) {
  const parsed = parseInviteCode(code);
  if (!parsed.ok) return parsed;

  const [body, signature] = String(code).split('.');
  try {
    const expected = await signValue(body, hostKey);
    if (!timingSafeEqual(signature, expected)) return { ok: false, reason: 'signature' };
  } catch {
    return { ok: false, reason: 'signature' };
  }

  if (parsed.payload.n !== nonce) return { ok: false, reason: 'stale' };
  if (parsed.payload.e < Date.now()) return { ok: false, reason: 'expired' };

  return { ok: true, payload: parsed.payload };
}

/** Human copy for each rejection reason. */
export const INVITE_REASON_COPY = Object.freeze({
  malformed: 'That invite link looks incomplete.',
  version: 'That invite was made by a newer version of CoFlow.',
  expired: 'This invite has expired — ask for a fresh link.',
  signature: 'This link was not minted by that host.',
  stale: 'That link has been replaced by a newer one.',
});

export const newNonce = () => randomToken(9);
