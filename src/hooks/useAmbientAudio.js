/**
 * Six procedural ambience channels, mixed locally.
 *
 * The graph is built on the first gesture and only re-targeted afterwards, so
 * dragging a slider never rebuilds nodes and never clicks. Nothing is created
 * before that gesture, which is what every autoplay policy asks for. By default
 * the mix sleeps when the tab hides; one preference changes that.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  closeAudioContext,
  createAmbientGraph,
  isAudioSupported,
  resumeAudio,
  suspendAudio,
  wakeAudio,
} from '../lib/audioEngine.js';
import { STORAGE_KEYS, isPlainObject, readStorage, writeStorage } from '../lib/storage.js';
import { clampNumber } from '../lib/sanitize.js';

export const AMBIENT_CHANNELS = [
  {
    id: 'brown',
    name: 'Brown Noise',
    description: 'Warm low hum, easy to disappear into',
    icon: 'waves',
  },
  {
    id: 'rain',
    name: 'Soft Rain',
    description: 'Pink noise, filtered and slowly breathing',
    icon: 'cloud-rain',
  },
  {
    id: 'cafe',
    name: 'Café Hum',
    description: 'Distant murmur, cups and low talk',
    icon: 'coffee',
  },
  {
    id: 'fire',
    name: 'Fireplace',
    description: 'Low embers and an occasional crackle',
    icon: 'fire',
  },
  {
    id: 'wind',
    name: 'Night Wind',
    description: 'Slow gusts against a night window',
    icon: 'wind',
  },
  {
    id: 'binaural',
    name: 'Binaural Focus',
    description: '200 Hz left, 240 Hz right, 40 Hz beat',
    icon: 'headphones',
  },
];

export const DEFAULT_VOLUMES = Object.freeze({
  brown: 32,
  rain: 0,
  cafe: 0,
  fire: 0,
  wind: 0,
  binaural: 0,
});

const CHANNEL_IDS = AMBIENT_CHANNELS.map((channel) => channel.id);

/**
 * Saved mixes. Six sliders are the right surface and the wrong thing to dial every
 * time you sit down, so the three arrangements people converge on are one press
 * away. A preset only writes volumes; the sliders stay where you leave them.
 */
export const AMBIENT_PRESETS = Object.freeze([
  {
    id: 'quiet',
    name: 'Quiet room',
    hint: 'Barely there',
    volumes: { brown: 22, rain: 0, cafe: 0, fire: 0, wind: 0, binaural: 0 },
  },
  {
    id: 'rain-fire',
    name: 'Rain and fire',
    hint: 'Rain outside, fire in',
    volumes: { brown: 0, rain: 46, cafe: 0, fire: 32, wind: 0, binaural: 0 },
  },
  {
    id: 'deep',
    name: 'Deep focus',
    hint: 'Low bed, 40 Hz',
    volumes: { brown: 18, rain: 0, cafe: 0, fire: 0, wind: 0, binaural: 30 },
  },
]);

function validateStoredMixer(value) {
  if (!isPlainObject(value)) return undefined;
  const volumes = {};
  CHANNEL_IDS.forEach((id) => {
    const raw = value.volumes && isPlainObject(value.volumes) ? value.volumes[id] : undefined;
    volumes[id] = clampNumber(raw, 0, 100, DEFAULT_VOLUMES[id]);
  });
  return { volumes, muted: value.muted === true };
}

export function useAmbientAudio({ keepPlaying = false } = {}) {
  const [initial] = useState(() =>
    readStorage(STORAGE_KEYS.mixer, validateStoredMixer, {
      volumes: { ...DEFAULT_VOLUMES },
      muted: false,
    }),
  );
  const [volumes, setVolumes] = useState(initial.volumes);
  const [muted, setMuted] = useState(initial.muted);
  const [isReady, setIsReady] = useState(false);

  const graphRef = useRef(null);
  const volumesRef = useRef(volumes);
  const mutedRef = useRef(muted);
  const bootRef = useRef(null); // dedupes concurrent graph creation

  volumesRef.current = volumes;
  mutedRef.current = muted;

  /** Build (once) and re-apply the current mix. Safe to call repeatedly. */
  const ensureGraph = useCallback(async () => {
    if (!isAudioSupported()) return null;

    if (!bootRef.current) {
      bootRef.current = (async () => {
        const ctx = await resumeAudio();
        if (!ctx) return null;
        if (!graphRef.current) {
          graphRef.current = createAmbientGraph(ctx, volumesRef.current);
          setIsReady(true);
        }
        return graphRef.current;
      })();
    }

    const graph = await bootRef.current;
    if (!graph) return null;

    // Re-assert the last known mix (cheap, and self-healing after tab sleep).
    graph.setMaster(mutedRef.current ? 0 : 1);
    CHANNEL_IDS.forEach((id) => graph.setVolume(id, volumesRef.current[id] ?? 0));
    return graph;
  }, []);

  const setVolume = useCallback(
    (id, value) => {
      if (!CHANNEL_IDS.includes(id)) return;
      const clamped = clampNumber(value, 0, 100, 0);

      setVolumes((prev) => ({ ...prev, [id]: clamped }));

      // Moving any slider implies intent to hear it.
      if (mutedRef.current) {
        mutedRef.current = false;
        setMuted(false);
      }

      ensureGraph()
        .then((graph) => {
          if (!graph) return;
          graph.setMaster(1);
          graph.setVolume(id, clamped);
        })
        .catch(() => {
          /* audio is best-effort only */
        });
    },
    [ensureGraph],
  );

  /** One press, a whole mix. Any slider can then be nudged from there. */
  const applyPreset = useCallback(
    (presetId) => {
      const preset = AMBIENT_PRESETS.find((entry) => entry.id === presetId);
      if (!preset) return;
      const next = { ...DEFAULT_VOLUMES, ...preset.volumes };
      setVolumes(next);

      if (mutedRef.current) {
        mutedRef.current = false;
        setMuted(false);
      }

      ensureGraph()
        .then((graph) => {
          if (!graph) return;
          graph.setMaster(1);
          CHANNEL_IDS.forEach((id) => graph.setVolume(id, next[id] ?? 0));
        })
        .catch(() => {
          /* audio is best-effort only */
        });
    },
    [ensureGraph],
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);

    ensureGraph()
      .then((graph) => graph?.setMaster(nextMuted ? 0 : 1))
      .catch(() => {
        /* no-op */
      });
  }, [ensureGraph]);

  const soloChannel = useCallback(
    (id) => {
      if (!CHANNEL_IDS.includes(id)) return;
      const next = {};
      CHANNEL_IDS.forEach((channelId) => {
        next[channelId] = channelId === id ? Math.max(volumesRef.current[id] ?? 0, 45) : 0;
      });
      setVolumes(next);
      mutedRef.current = false;
      setMuted(false);
      ensureGraph()
        .then((graph) => {
          if (!graph) return;
          graph.setMaster(1);
          CHANNEL_IDS.forEach((channelId) => graph.setVolume(channelId, next[channelId]));
        })
        .catch(() => {
          /* no-op */
        });
    },
    [ensureGraph],
  );

  /* Persist the mix (volumes + master mute). */
  useEffect(() => {
    writeStorage(STORAGE_KEYS.mixer, { volumes, muted });
  }, [volumes, muted]);

  /* Full teardown on unmount: stop sources, disconnect nodes, close the context. */
  useEffect(
    () => () => {
      graphRef.current?.dispose();
      graphRef.current = null;
      bootRef.current = null;
      closeAudioContext();
    },
    [],
  );

  const activeCount = CHANNEL_IDS.filter((id) => (volumes[id] ?? 0) > 0).length;

  /*
   * What a hidden tab does with the sound. By default it stops, because a page
   * nobody is looking at should not hum and a laptop in a bag should not keep a
   * fire going. With background ambience on, the tab stops being the boundary.
   * Coming back always wakes the graph. The preference is read through a ref so
   * flipping it does not rebuild the listener mid sprint.
   */
  const keepPlayingRef = useRef(keepPlaying);
  keepPlayingRef.current = keepPlaying;

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibility = () => {
      if (document.hidden) {
        if (!keepPlayingRef.current) suspendAudio();
      } else {
        wakeAudio();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  /*
   * Tell the OS what this is. With metadata and handlers set, the machine's own
   * media widget names the sound and can pause it, which is the difference
   * between background ambience and a mystery noise from a tab you cannot find.
   */
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return undefined;
    const session = navigator.mediaSession;
    const audible = !muted && Object.values(volumes).some((value) => value > 0);

    if (!audible) {
      try {
        session.playbackState = 'paused';
      } catch {
        /* older browsers are write only on some fields */
      }
      return undefined;
    }

    try {
      if (typeof window.MediaMetadata === 'function') {
        session.metadata = new window.MediaMetadata({
          title: 'CoFlow ambience',
          artist: 'Synthesised in your browser',
          album: 'CoFlow',
        });
      }
      session.playbackState = 'playing';
      session.setActionHandler('pause', () => toggleMute());
      session.setActionHandler('stop', () => toggleMute());
      session.setActionHandler('play', () => {
        if (muted) toggleMute();
        else ensureGraph();
      });
    } catch {
      /* media session is a courtesy, never a requirement */
    }

    return () => {
      try {
        ['play', 'pause', 'stop'].forEach((action) => session.setActionHandler(action, null));
      } catch {
        /* noop */
      }
    };
  }, [muted, volumes, toggleMute, ensureGraph]);

  return {
    channels: AMBIENT_CHANNELS,
    volumes,
    muted,
    isReady,
    isSupported: isAudioSupported(),
    activeCount,
    setVolume,
    toggleMute,
    soloChannel,
    applyPreset,
    presets: AMBIENT_PRESETS,
  };
}
