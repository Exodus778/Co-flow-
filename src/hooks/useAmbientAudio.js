/**
 * useAmbientAudio, six procedurally synthesised ambience channels.

 * The graph sleeps with the tab. Suspending rather than tearing down keeps the
 * mix exactly where it was, so a minute in another window costs no battery and
 * no restart.
 *
 * Audio is *lazily* created: nothing is instantiated until the user touches a
 * slider or the master toggle, which satisfies every browser autoplay policy.
 * The graph is built once and then only re-targeted, so dragging a slider never
 * re-creates nodes (and never clicks).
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
 * Saved mixes. Six sliders is the right control surface and the wrong thing to
 * dial every time you sit down, so the three arrangements most people converge
 * on are one press away. Nothing is locked: a preset writes volumes, and the
 * sliders stay exactly where you leave them.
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

export function useAmbientAudio() {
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

  /* A hidden tab should not hum to an empty room, nor cook a laptop in a bag. */
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibility = () => {
      if (document.hidden) suspendAudio();
      else wakeAudio();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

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
