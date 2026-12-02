/**
 * Shared presence, live sprints and synced clocks.
 *
 * Everything here treats the wire as hostile: remote payloads go through the same
 * sanitisers as local ones, lists are capped, and malformed metadata is replaced
 * with safe defaults.
 *
 * The topic is injected rather than derived, because an invited room lives on a
 * private topic only the host's admitted guests know.
 *
 * Degradation is quiet: no client means status 'local' and the room runs alone;
 * a network failure means 'error' and everything else keeps working.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSessionId, initialsOf, isRealtimeConfigured, roomTopic } from '../lib/realtime.js';
import { CHAT_MAX_LENGTH, sanitizeChat, sanitizeDisplayName, sanitizeGoal } from '../lib/sanitize.js';
import { createId } from '../lib/id.js';

export const CONNECTION = Object.freeze({
  local: 'local',
  connecting: 'connecting',
  live: 'live',
  error: 'error',
});

const PEER_STATES = new Set(['focusing', 'break', 'checked']);
const MODE_IDS = new Set(['focus', 'short', 'deep']);
const MAX_PEERS = 40;
const MAX_SPRINTS = 5;
const MIN_MINUTES = 5;
const MAX_MINUTES = 180;

const EVENT_TTL_MS = 9000;
const TRACK_DEBOUNCE_MS = 200;

/* Chat limits. They apply to typing, not to receiving: a hostile peer can send
   faster than this and the list stays bounded anyway. */
const CHAT_MAX_MESSAGES = 60;
const CHAT_WINDOW_MS = 10000;
const CHAT_MAX_PER_WINDOW = 5;
const CHAT_MIN_GAP_MS = 500;

const clampMinutes = (value, fallback) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(numeric)));
};

/** Coerce one untrusted presence metadata blob into a render-safe peer. */
function normalizePeer(meta, key, selfId) {
  const safe = meta && typeof meta === 'object' ? meta : {};
  const name = sanitizeDisplayName(safe.name) || 'Guest';
  const sprintEndsAt = Number.isFinite(safe.sprintEndsAt) ? safe.sprintEndsAt : 0;
  const modeId = MODE_IDS.has(safe.modeId) ? safe.modeId : 'focus';

  return {
    id: key,
    name,
    initials: initialsOf(name),
    task: sanitizeGoal(safe.task) || 'Working quietly',
    state: PEER_STATES.has(safe.state) ? safe.state : 'focusing',
    modeId,
    minutes: clampMinutes(safe.minutes, modeId === 'short' ? 5 : 25),
    sprintEndsAt: sprintEndsAt > 0 ? sprintEndsAt : 0,
    isSelf: key === selfId,
  };
}

function collectPeers(presenceState, selfId) {
  const peers = [];
  // One peer per presence key. During a re-track Supabase can briefly hold both
  // the previous and the new metadata for a key, keep the newest entry only,
  // which also guarantees unique React keys.
  Object.entries(presenceState || {}).forEach(([key, metas]) => {
    if (!Array.isArray(metas) || metas.length === 0) return;
    if (peers.length >= MAX_PEERS) return;
    peers.push(normalizePeer(metas[metas.length - 1], key, selfId));
  });
  return peers;
}

/**
 * @param {{
 *   client: import('@supabase/supabase-js').SupabaseClient | null,
 *   roomId: string,
 *   topic?: string,
 *   identity: { name: string, task: string, state: string, modeId: string, minutes: number, sprintEndsAt: number },
 * }} params `identity` must be referentially stable (memoised on primitives).
 */
export function useRealtimeRoom({ client = null, roomId, topic, identity }) {
  const sessionId = useMemo(() => getSessionId(), []);
  const channelTopic = topic ?? roomTopic(roomId);

  const [status, setStatus] = useState(() =>
    isRealtimeConfigured ? CONNECTION.connecting : CONNECTION.local,
  );
  const [rawPeers, setRawPeers] = useState([]);
  const [lastEvent, setLastEvent] = useState(null);
  const [messages, setMessages] = useState([]);
  const sentAtRef = useRef([]);

  const channelRef = useRef(null);
  const statusRef = useRef(status);
  const identityRef = useRef(identity);
  const trackTimeoutRef = useRef(null);
  const eventTimeoutRef = useRef(null);

  /* Keep refs in sync with render output (used by callbacks/effects that must
     not close over stale state). */
  statusRef.current = status;
  identityRef.current = identity;

  /* Channel lifecycle */
  useEffect(() => {
    if (!client) {
      setStatus(isRealtimeConfigured ? CONNECTION.connecting : CONNECTION.local);
      setRawPeers([]);
      return undefined;
    }

    let cancelled = false;
    const channel = client.channel(channelTopic, {
      config: {
        presence: { key: sessionId },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        if (cancelled) return;
        setRawPeers(collectPeers(channel.presenceState(), sessionId));
      })
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        if (cancelled) return;
        const text = sanitizeChat(payload?.text);
        if (!text) return;
        const entry = {
          id: createId(),
          name: sanitizeDisplayName(payload?.name) || 'Guest',
          text,
          at: Date.now(),
        };
        setMessages((current) => [...current, entry].slice(-CHAT_MAX_MESSAGES));
      })
      .on('broadcast', { event: 'checkoff' }, ({ payload }) => {
        if (cancelled) return;
        const name = sanitizeDisplayName(payload?.name) || 'Someone';
        setLastEvent({ id: createId(), name, at: Date.now() });
        if (eventTimeoutRef.current) window.clearTimeout(eventTimeoutRef.current);
        eventTimeoutRef.current = window.setTimeout(() => {
          if (!cancelled) setLastEvent(null);
        }, EVENT_TTL_MS);
      })
      .subscribe((nextStatus) => {
        if (cancelled) return;
        if (nextStatus === 'SUBSCRIBED') {
          setStatus(CONNECTION.live);
          // Announce ourselves as soon as the socket is ready.
          channel.track(identityRef.current).catch(() => {});
        } else if (nextStatus === 'CHANNEL_ERROR' || nextStatus === 'TIMED_OUT') {
          setStatus(CONNECTION.error);
        } else if (nextStatus === 'CLOSED') {
          setStatus(CONNECTION.local);
        }
      });

    return () => {
      cancelled = true;
      channelRef.current = null;
      if (trackTimeoutRef.current) window.clearTimeout(trackTimeoutRef.current);
      if (eventTimeoutRef.current) window.clearTimeout(eventTimeoutRef.current);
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
    // `channelTopic` changes when an invite is created, rotated or closed.
  }, [client, channelTopic, sessionId]);

  /* A new topic is a new room, so the conversation from the old one goes. */
  useEffect(() => {
    setMessages([]);
    sentAtRef.current = [];
  }, [channelTopic]);

  /* Re-track when identity changes */
  useEffect(() => {
    identityRef.current = identity;

    const channel = channelRef.current;
    if (!channel || statusRef.current !== CONNECTION.live) return undefined;

    if (trackTimeoutRef.current) window.clearTimeout(trackTimeoutRef.current);
    trackTimeoutRef.current = window.setTimeout(() => {
      channel.track(identityRef.current).catch(() => {});
    }, TRACK_DEBOUNCE_MS);

    return () => {
      if (trackTimeoutRef.current) window.clearTimeout(trackTimeoutRef.current);
    };
  }, [identity, status]);

  /** Fire-and-forget "I just finished a goal" signal (no goal text: privacy). */
  const announceCheckoff = useCallback(() => {
    const channel = channelRef.current;
    if (!channel || statusRef.current !== CONNECTION.live) return;
    channel
      .send({
        type: 'broadcast',
        event: 'checkoff',
        payload: { name: sanitizeDisplayName(identityRef.current?.name) || 'Guest' },
      })
      .catch(() => {
        /* realtime is best-effort */
      });
  }, []);

  /**
   * Send one line to the room. Returns a reason when it does not go, so the
   * panel can say why rather than swallowing the keystroke.
   */
  const sendChat = useCallback((draft) => {
    const channel = channelRef.current;
    if (!channel || statusRef.current !== CONNECTION.live) return { ok: false, reason: 'offline' };

    const text = sanitizeChat(draft);
    if (!text) return { ok: false, reason: 'empty' };

    const now = Date.now();
    const recent = sentAtRef.current.filter((at) => now - at < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_MAX_PER_WINDOW) return { ok: false, reason: 'rate' };
    if (recent.length > 0 && now - recent[recent.length - 1] < CHAT_MIN_GAP_MS) {
      return { ok: false, reason: 'rate' };
    }
    sentAtRef.current = [...recent, now];

    const entry = {
      id: createId(),
      name: sanitizeDisplayName(identityRef.current?.name) || 'You',
      text,
      at: now,
      isSelf: true,
    };
    setMessages((current) => [...current, entry].slice(-CHAT_MAX_MESSAGES));

    channel
      .send({
        type: 'broadcast',
        event: 'chat',
        payload: { name: sanitizeDisplayName(identityRef.current?.name) || 'Guest', text: text.slice(0, CHAT_MAX_LENGTH) },
      })
      .catch(() => {
        /* realtime is best-effort */
      });

    return { ok: true };
  }, []);

  /* Derived */
  const peers = useMemo(() => {
    const list = [...rawPeers];
    if (!list.some((peer) => peer.isSelf)) {
      // Show yourself immediately, before the first presence sync lands.
      list.unshift({ ...normalizePeer(identity, sessionId, sessionId), isSelf: true });
    }
    return list.sort((a, b) => Number(b.isSelf) - Number(a.isSelf)).slice(0, MAX_PEERS);
  }, [rawPeers, identity, sessionId]);

  const remotePeers = useMemo(() => peers.filter((peer) => !peer.isSelf), [peers]);

  /** Every live sprint in the room, soonest to finish first. */
  const liveSprints = useMemo(() => {
    const now = Date.now();
    return remotePeers
      .filter((peer) => peer.sprintEndsAt > now + 5000)
      .sort((a, b) => a.sprintEndsAt - b.sprintEndsAt)
      .slice(0, MAX_SPRINTS)
      .map((peer) => ({
        id: peer.id,
        hostName: peer.name,
        hostInitials: peer.initials,
        modeId: peer.modeId,
        minutes: peer.minutes,
        endsAt: peer.sprintEndsAt,
        startedAt: peer.sprintEndsAt - peer.minutes * 60 * 1000,
      }));
  }, [remotePeers]);

  return {
    status,
    isLive: status === CONNECTION.live,
    isSupported: isRealtimeConfigured,
    sessionId,
    topic: channelTopic,
    peers,
    remotePeers,
    liveSprints,
    /** The sprint that finishes first, what the banner offers to join. */
    joinableSprint: liveSprints[0] ?? null,
    lastEvent,
    messages,
    sendChat,
    announceCheckoff,
  };
}
