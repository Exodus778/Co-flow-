/**
 * useRoomPresence, simulated body-doubling presence.
 *
 * Peers are entirely fictional and local. Every 8 to 15 seconds one peer quietly
 * changes task or steps away for a break, which is enough to make the room feel
 * inhabited without ever pulling focus.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getRoom } from '../data/rooms.js';

const MIN_DELAY = 8000;
const MAX_DELAY = 15000;

const clonePeers = (room) => room.peers.map((peer) => ({ ...peer, updatedAt: 0 }));

export function useRoomPresence(roomId) {
  const room = getRoom(roomId);
  const [peers, setPeers] = useState(() => clonePeers(room));
  const [pulse, setPulse] = useState({ id: null, at: 0 });

  const peersRef = useRef(peers);
  peersRef.current = peers;
  const roomRef = useRef(room);
  roomRef.current = room;

  /* Switching rooms resets the cast. */
  useEffect(() => {
    const nextPeers = clonePeers(getRoom(roomId));
    peersRef.current = nextPeers;
    setPeers(nextPeers);
    setPulse({ id: null, at: 0 });
  }, [roomId]);

  /* Recursive, randomised scheduler, no drift, no overlapping timers. */
  useEffect(() => {
    let cancelled = false;
    let timer = null;

    const schedule = () => {
      const delay = MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY);
      timer = window.setTimeout(step, delay);
    };

    const step = () => {
      if (cancelled) return;

      const current = peersRef.current;
      if (current.length > 0) {
        const index = Math.floor(Math.random() * current.length);
        const peer = current[index];

        const pool = roomRef.current.taskPool;
        const nextTask = pool[Math.floor(Math.random() * pool.length)];

        const roll = Math.random();
        const nextState = roll < 0.14 ? 'break' : roll < 0.22 ? 'checked' : 'focusing';

        const nextPeers = current.map((item, itemIndex) =>
          itemIndex === index
            ? { ...item, task: nextState === 'checked' ? `Checked off: ${nextTask}` : nextTask, state: nextState, updatedAt: Date.now() }
            : item,
        );

        peersRef.current = nextPeers;
        setPeers(nextPeers);
        setPulse({ id: peer.id, at: Date.now() });
      }

      schedule();
    };

    schedule();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [roomId]);

  /** Manual "nudge" so the room can be re-rolled on demand. */
  const refresh = useCallback(() => {
    const nextPeers = clonePeers(getRoom(roomId)).map((peer) => ({
      ...peer,
      updatedAt: Date.now(),
    }));
    peersRef.current = nextPeers;
    setPeers(nextPeers);
    setPulse({ id: null, at: Date.now() });
  }, [roomId]);

  const focusedCount = peers.filter((peer) => peer.state === 'focusing').length;

  return { room, peers, pulse, focusedCount, refresh };
}
