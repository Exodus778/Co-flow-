/**
 * useRoomDoor — invite-only rooms without a database.
 *
 * Two halves of one knock-knock protocol:
 *
 *   host  ── listens on `coflow:door:<hostId>` ──▶ receives { guestId, name, code }
 *         ── verifies signature + nonce + expiry ──▶ shows an accept prompt
 *         ── sends `admit` on `coflow:knock:<guestId>` ──▶ hands over the topic secret
 *
 *   guest ── listens on `coflow:knock:<guestId>` ──▶ waits for admit/deny
 *         ── broadcasts `knock` on the host's door ──▶ asks to come in
 *
 * The room topic is `coflow:room:<roomId>:<secret>`. Holding the secret *is*
 * membership, which is what makes revocation possible without a server: the host
 * mints a new secret, re-admits the people already inside, and everyone else is
 * silently outside a channel that no longer exists.
 *
 * Boundaries, stated plainly: expiry, integrity and rotation are enforced here.
 * Single-use links are not (that needs a database), and neither is kicking
 * someone who already received a secret — rotation is the answer to both.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { doorTopic, knockTopic, randomToken, roomTopic } from '../lib/realtime.js';
import { sanitizeDisplayName } from '../lib/sanitize.js';
import { createInviteCode, newNonce, verifyInviteCode } from '../lib/inviteCode.js';

const MAX_KNOCKS = 6;
const MAX_ADMITTED = 24;
const KNOCK_RATE_LIMIT_MS = 1200;
const KNOCK_TTL_MS = 90_000;
const GUEST_TIMEOUT_MS = 75_000;
const SUBSCRIBE_TIMEOUT_MS = 4000;

/* ============================== HOST SIDE ================================= */

/**
 * @param {{
 *   client: object | null,
 *   roomId: string,
 *   roomName: string,
 *   hostName: string,
 * }} params
 */
export function useInviteHost({ client, roomId, roomName, hostName }) {
  const [invite, setInvite] = useState(null);
  const [knocks, setKnocks] = useState([]);
  const [doorStatus, setDoorStatus] = useState('closed');
  const [topicSecret, setTopicSecret] = useState(null);

  const doorRef = useRef(null);
  const nonceRef = useRef(null);
  const hostKeyRef = useRef(null);
  const hostIdRef = useRef(null);
  const secretRef = useRef(null);
  const inviteRef = useRef(null);
  const admittedRef = useRef(new Map());
  const mailboxesRef = useRef(new Map());
  const recentKnockRef = useRef(new Map());
  const knockTimeoutsRef = useRef(new Map());
  const clientRef = useRef(client);

  clientRef.current = client;
  inviteRef.current = invite;

  /* The host's own tab identity, minted once per tab. */
  useEffect(() => {
    if (hostIdRef.current) return;
    hostIdRef.current = randomToken(16);
    hostKeyRef.current = randomToken(32);
    nonceRef.current = newNonce();
  }, []);

  const clearKnock = useCallback((guestId) => {
    const timeout = knockTimeoutsRef.current.get(guestId);
    if (timeout) window.clearTimeout(timeout);
    knockTimeoutsRef.current.delete(guestId);
    setKnocks((current) => current.filter((knock) => knock.id !== guestId));
  }, []);

  /**
   * Broadcast needs a channel that is *joined*, so every admitted guest gets a
   * light mailbox channel of their own that the host can speak on.
   */
  const mailboxFor = useCallback(async (guestId) => {
    const existing = mailboxesRef.current.get(guestId);
    if (existing) return existing;

    const instance = clientRef.current;
    if (!instance) return null;

    const channel = instance.channel(knockTopic(guestId), { config: { broadcast: { self: false } } });
    await new Promise((resolve) => {
      const timer = window.setTimeout(resolve, SUBSCRIBE_TIMEOUT_MS);
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          window.clearTimeout(timer);
          resolve();
        }
      });
    });

    mailboxesRef.current.set(guestId, channel);
    return channel;
  }, []);

  const sendAdmission = useCallback(
    async (guestId) => {
      const secret = secretRef.current;
      if (!secret) return false;
      const channel = await mailboxFor(guestId);
      if (!channel) return false;

      const current = inviteRef.current;
      await channel
        .send({
          type: 'broadcast',
          event: 'admit',
          payload: {
            topic: roomTopic(roomId, secret),
            roomId,
            hostName,
            minutes: current?.minutes ?? 25,
            startsAt: current?.startsAt ?? 0,
          },
        })
        .catch(() => {});
      return true;
    },
    [hostName, mailboxFor, roomId],
  );

  /* ------------------------------ door channel ----------------------------- */
  useEffect(() => {
    if (!client) return undefined;

    let cancelled = false;
    // hostId is minted in the effect above; create the channel on the next tick.
    const hostId = hostIdRef.current;
    if (!hostId) return undefined;

    const channel = client.channel(doorTopic(hostId), { config: { broadcast: { self: false } } });
    doorRef.current = channel;
    const knockTimeouts = knockTimeoutsRef.current;
    const mailboxes = mailboxesRef.current;

    channel
      .on('broadcast', { event: 'knock' }, async ({ payload }) => {
        if (cancelled) return;

        const guestId = typeof payload?.guestId === 'string' ? payload.guestId : '';
        const code = typeof payload?.code === 'string' ? payload.code : '';
        if (!/^[a-zA-Z0-9-]{6,64}$/.test(guestId) || !code) return;

        // One knock per guest per 1.2 s, and a hard cap on the queue.
        const last = recentKnockRef.current.get(guestId) ?? 0;
        if (Date.now() - last < KNOCK_RATE_LIMIT_MS) return;
        recentKnockRef.current.set(guestId, Date.now());

        if (admittedRef.current.has(guestId)) {
          // Already inside, probably after a reload: re-admit silently.
          await sendAdmission(guestId);
          return;
        }

        if (!nonceRef.current || !hostKeyRef.current) return;
        const verdict = await verifyInviteCode(code, {
          hostKey: hostKeyRef.current,
          nonce: nonceRef.current,
        });
        if (cancelled || !verdict.ok) return;

        const name = sanitizeDisplayName(payload?.name) || 'Someone';

        setKnocks((current) => {
          if (current.some((knock) => knock.id === guestId)) return current;
          return [{ id: guestId, name, at: Date.now() }, ...current].slice(0, MAX_KNOCKS);
        });

        const timeout = window.setTimeout(() => clearKnock(guestId), KNOCK_TTL_MS);
        knockTimeoutsRef.current.set(guestId, timeout);
      })
      .subscribe((status) => {
        if (cancelled) return;
        if (status === 'SUBSCRIBED') setDoorStatus('open');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setDoorStatus('error');
        else if (status === 'CLOSED') setDoorStatus('closed');
      });

    return () => {
      cancelled = true;
      doorRef.current = null;
      knockTimeouts.forEach((timeout) => window.clearTimeout(timeout));
      knockTimeouts.clear();
      mailboxes.forEach((mailbox) => {
        try {
          mailbox.unsubscribe();
        } catch {
          /* already closed */
        }
        try {
          client.removeChannel(mailbox);
        } catch {
          /* no-op */
        }
      });
      mailboxes.clear();
      try {
        channel.unsubscribe();
      } catch {
        /* already closed */
      }
      try {
        client.removeChannel(channel);
      } catch {
        /* no-op */
      }
    };
  }, [client, clearKnock, sendAdmission]);

  /* -------------------------------- actions -------------------------------- */

  const create = useCallback(
    async ({ minutes = 25, startsAt = 0, ttlMs = 60 * 60 * 1000 } = {}) => {
      if (!hostIdRef.current || !hostKeyRef.current) return null;

      const nonce = newNonce();
      nonceRef.current = nonce;

      const minted = await createInviteCode({
        roomId,
        roomName,
        hostId: hostIdRef.current,
        hostName,
        minutes,
        startsAt,
        ttlMs,
        nonce,
        hostKey: hostKeyRef.current,
      });
      if (!minted) return null;

      const secret = randomToken(12);
      secretRef.current = secret;
      setTopicSecret(secret);

      const nextInvite = {
        code: minted.code,
        url: minted.url,
        payload: minted.payload,
        expiresAt: minted.payload.e,
        minutes,
        startsAt,
      };
      inviteRef.current = nextInvite;
      setInvite(nextInvite);
      return nextInvite;
    },
    [hostName, roomId, roomName],
  );

  /** New nonce + new topic secret; re-admit whoever is already inside. */
  const rotate = useCallback(async () => {
    const current = inviteRef.current;
    if (!current) return create({});

    if (!hostIdRef.current || !hostKeyRef.current) return null;

    const secret = randomToken(12);
    const nonce = newNonce();
    nonceRef.current = nonce;
    secretRef.current = secret;
    setTopicSecret(secret);

    const minted = await createInviteCode({
      roomId,
      roomName,
      hostId: hostIdRef.current,
      hostName,
      minutes: current.minutes,
      startsAt: current.startsAt,
      ttlMs: 60 * 60 * 1000,
      nonce,
      hostKey: hostKeyRef.current,
    });
    if (!minted) return null;

    const nextInvite = {
      code: minted.code,
      url: minted.url,
      payload: minted.payload,
      expiresAt: minted.payload.e,
      minutes: current.minutes,
      startsAt: current.startsAt,
    };
    inviteRef.current = nextInvite;
    setInvite(nextInvite);

    // Everyone already in the room moves to the new topic with the host.
    const guestIds = [...admittedRef.current.keys()];
    await Promise.all(guestIds.map((guestId) => sendAdmission(guestId)));

    return nextInvite;
  }, [create, hostName, roomId, roomName, sendAdmission]);

  const accept = useCallback(
    async (guestId) => {
      const secret = secretRef.current;
      if (!secret) return false;
      if (admittedRef.current.size >= MAX_ADMITTED) return false;

      const knock = knocks.find((entry) => entry.id === guestId);
      if (!knock) return false;

      admittedRef.current.set(guestId, knock.name);
      await sendAdmission(guestId);
      clearKnock(guestId);
      return true;
    },
    [clearKnock, knocks, sendAdmission],
  );

  const decline = useCallback(
    async (guestId) => {
      const channel = await mailboxFor(guestId);
      await channel
        ?.send({ type: 'broadcast', event: 'deny', payload: { reason: 'declined' } })
        .catch(() => {});
      clearKnock(guestId);
    },
    [clearKnock, mailboxFor],
  );

  /**
   * Leave invite mode: tell everyone inside the door is shut, then go back to
   * the public room topic. Guests land in the public room with you.
   */
  const close = useCallback(async () => {
    const guestIds = [...admittedRef.current.keys()];
    await Promise.all(
      guestIds.map(async (guestId) => {
        const channel = await mailboxFor(guestId);
        await channel
          ?.send({ type: 'broadcast', event: 'deny', payload: { reason: 'closed' } })
          .catch(() => {});
      }),
    );

    admittedRef.current.clear();
    secretRef.current = null;
    inviteRef.current = null;
    setTopicSecret(null);
    setInvite(null);
    setKnocks([]);
  }, [mailboxFor]);

  return {
    invite,
    knocks,
    doorStatus,
    /** Private topic for the room channel, or null while the room is public. */
    topic: topicSecret ? roomTopic(roomId, topicSecret) : null,
    create,
    rotate,
    accept,
    decline,
    close,
  };
}

/* ============================== GUEST SIDE ================================ */

/**
 * @param {{
 *   client: object | null,
 *   code: string | null,
 *   guestId: string,
 *   guestName: string,
 * }} params
 */
export function useInviteGuest({ client, code, guestId, guestName, enabled = false }) {
  /* The mailbox has to outlive the invite code: rotation and "door closed"
     are delivered to a guest who is already inside the room. */
  const active = Boolean(code) || enabled;
  const [state, setState] = useState('idle'); // idle | knocking | admitted | denied | timeout | error
  const [admission, setAdmission] = useState(null);
  const [ready, setReady] = useState(false);

  const channelRef = useRef(null);
  const timeoutRef = useRef(null);
  const readyRef = useRef(false);
  const doorRef = useRef({ hostId: null, channel: null });

  /* Subscribe to my own mailbox before knocking, so an instant admit is caught. */
  useEffect(() => {
    if (!client || !active) return undefined;

    let cancelled = false;
    const channel = client.channel(knockTopic(guestId), { config: { broadcast: { self: false } } });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'admit' }, ({ payload: message }) => {
        if (cancelled) return;
        if (typeof message?.topic !== 'string' || !message.topic.startsWith('coflow:room:')) return;
        if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
        setAdmission({
          topic: message.topic,
          roomId: typeof message.roomId === 'string' ? message.roomId : '',
          hostName: sanitizeDisplayName(message.hostName) || 'the host',
          minutes: Number.isFinite(message.minutes) ? message.minutes : 25,
          startsAt: Number.isFinite(message.startsAt) ? message.startsAt : 0,
        });
        setState('admitted');
      })
      .on('broadcast', { event: 'deny' }, () => {
        if (cancelled) return;
        if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
        setState('denied');
      })
      .subscribe((status) => {
        if (cancelled) return;
        if (status === 'SUBSCRIBED') {
          readyRef.current = true;
          setReady(true);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setState('error');
        }
      });

    return () => {
      cancelled = true;
      channelRef.current = null;
      readyRef.current = false;
      setReady(false);
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      try {
        channel.unsubscribe();
      } catch {
        /* already closed */
      }
      try {
        client.removeChannel(channel);
      } catch {
        /* no-op */
      }
    };
  }, [active, client, guestId]);

  /**
   * The knock goes to the *host's* door, so the guest needs a joined channel on
   * that topic — sending on your own mailbox is a private conversation.
   */
  const doorChannelFor = useCallback(async (hostId) => {
    if (doorRef.current.channel && doorRef.current.hostId === hostId) return doorRef.current.channel;
    const instance = client;
    if (!instance) return null;

    const channel = instance.channel(doorTopic(hostId), { config: { broadcast: { self: false } } });
    await new Promise((resolve) => {
      const timer = window.setTimeout(resolve, SUBSCRIBE_TIMEOUT_MS);
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          window.clearTimeout(timer);
          resolve();
        }
      });
    });

    doorRef.current = { hostId, channel };
    return channel;
  }, [client]);

  const requestJoin = useCallback(
    async (invitePayload) => {
      if (!invitePayload || typeof invitePayload.h !== 'string') {
        setState('error');
        return false;
      }

      // The mailbox may still be joining on a fast click: give it a moment
      // rather than failing the knock outright.
      const deadline = Date.now() + SUBSCRIBE_TIMEOUT_MS;
      while (!readyRef.current && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 120));
      }

      const channel = channelRef.current;
      if (!channel) {
        setState('error');
        return false;
      }

      const doorChannel = await doorChannelFor(invitePayload.h);
      if (!doorChannel) {
        setState('error');
        return false;
      }

      setState('knocking');
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => setState('timeout'), GUEST_TIMEOUT_MS);

      await doorChannel
        .send({
          type: 'broadcast',
          event: 'knock',
          payload: {
            guestId,
            name: sanitizeDisplayName(guestName) || 'Guest',
            code,
          },
        })
        .catch(() => setState('error'));

      return true;
    },
    [code, doorChannelFor, guestId, guestName],
  );

  /* Tidy the door channel when the guest leaves or the code changes. */
  useEffect(
    () => () => {
      const { channel } = doorRef.current;
      doorRef.current = { hostId: null, channel: null };
      if (!channel) return;
      try {
        channel.unsubscribe();
      } catch {
        /* already closed */
      }
      try {
        client?.removeChannel(channel);
      } catch {
        /* no-op */
      }
    },
    [client, code],
  );

  const retry = useCallback(() => setState('idle'), []);

  return { state, admission, ready, requestJoin, retry };
}
