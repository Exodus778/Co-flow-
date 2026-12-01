/**
 * useSupabaseClient — one lazy client for the whole app.
 *
 * The client is loaded once, off the critical path, and shared by the room
 * channel and the door channels. If realtime isn't configured (or the dynamic
 * import fails) every consumer degrades to its local fallback on its own.
 */

import { useEffect, useState } from 'react';
import { isRealtimeConfigured, loadSupabaseClient } from '../lib/realtime.js';

export const CLIENT_STATE = Object.freeze({
  disabled: 'disabled',
  loading: 'loading',
  ready: 'ready',
  failed: 'failed',
});

export function useSupabaseClient() {
  const [client, setClient] = useState(null);
  const [state, setState] = useState(
    isRealtimeConfigured ? CLIENT_STATE.loading : CLIENT_STATE.disabled,
  );

  useEffect(() => {
    if (!isRealtimeConfigured) {
      setState(CLIENT_STATE.disabled);
      return undefined;
    }

    let cancelled = false;
    loadSupabaseClient()
      .then((instance) => {
        if (cancelled) return;
        if (instance) {
          setClient(instance);
          setState(CLIENT_STATE.ready);
        } else {
          setState(CLIENT_STATE.failed);
        }
      })
      .catch(() => {
        if (!cancelled) setState(CLIENT_STATE.failed);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { client, state, isSupported: isRealtimeConfigured };
}
