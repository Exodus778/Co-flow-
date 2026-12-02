/**
 * CoFlow: a body-doubling focus room.
 *
 * App is the composition root. It owns the hooks, persists the chosen room and
 * hands narrow prop bundles to presentational sections. Layout is a bento on
 * desktop, two columns on tablet, one column on a phone.
 *
 * Three flows meet here: the sprint engine, shared presence on a public or
 * invite-only topic, and the door that hands that topic out one guest at a time.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { CheckCircle2 } from 'lucide-react';

import TopNav from './components/TopNav.jsx';
import RoomSelector from './components/RoomSelector.jsx';
import RoomHeader from './components/RoomHeader.jsx';
import RoomChat from './components/RoomChat.jsx';
import TimerPanel from './components/TimerPanel.jsx';
import ActiveGoalSpotlight from './components/ActiveGoalSpotlight.jsx';
import AudioMixer from './components/AudioMixer.jsx';
import GoalQueue from './components/GoalQueue.jsx';
import MobileControlBar from './components/MobileControlBar.jsx';
import SprintSyncBanner from './components/SprintSyncBanner.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import KnockToast from './components/KnockToast.jsx';
import OfflineBanner from './components/OfflineBanner.jsx';

import { useTheme } from './hooks/useTheme.js';
import { usePomodoro } from './hooks/usePomodoro.js';
import { useAmbientAudio } from './hooks/useAmbientAudio.js';
import { useGoals } from './hooks/useGoals.js';
import { useRealtimeRoom } from './hooks/useRealtimeRoom.js';
import { useSupabaseClient } from './hooks/useSupabaseClient.js';
import { useInviteGuest, useInviteHost } from './hooks/useRoomDoor.js';
import { usePrefs } from './hooks/usePrefs.js';
import { useAuth } from './hooks/useAuth.js';
import { playChime, setChimeTheme } from './lib/chime.js';

/*
 * Every surface that opens after a decision is its own chunk: the sheets, setup,
 * the invite landing. They are the biggest components in the app and none of them
 * belongs in the first paint, which is the room or the account page in front of
 * it.
 */
/**
 * Mount a lazy surface the first time it is asked for, then leave it mounted. A
 * Suspense boundary around a closed sheet still downloads its chunk, so the fetch
 * has to wait for the same click.
 */
function useOnceOpen(open) {
  const [opened, setOpened] = useState(Boolean(open));
  useEffect(() => {
    if (open) setOpened(true);
  }, [open]);
  return opened;
}

const SettingsSheet = lazy(() => import('./components/SettingsSheet.jsx'));
const ShortcutSheet = lazy(() => import('./components/ShortcutSheet.jsx'));
const SessionSheet = lazy(() => import('./components/SessionSheet.jsx'));
const InviteLanding = lazy(() => import('./components/InviteLanding.jsx'));
const Onboarding = lazy(() => import('./components/Onboarding.jsx'));

import { DEFAULT_ROOM_ID, ROOMS, getRoom } from './data/rooms.js';
import { THEMES } from './themes/themes.js';
import { STORAGE_KEYS, readStorage, writeStorage } from './lib/storage.js';
import { sanitizeDisplayName } from './lib/sanitize.js';
import { createGuestName, getSessionId, loadDisplayName, saveDisplayName } from './lib/realtime.js';
import { parseInviteCode } from './lib/inviteCode.js';

gsap.registerPlugin(useGSAP);

const GUEST_SESSION_KEY = 'coflow.guest.session';

/** Only accept a persisted room id that still exists. */
const validateRoomId = (value) =>
  typeof value === 'string' && getRoom(value).id === value ? value : undefined;

/** Remember an admitted topic for this tab, so a reload doesn't re-knock. */
function loadGuestSession() {
  try {
    const raw = window.sessionStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.topic !== 'string' || !parsed.topic.startsWith('coflow:room:')) return null;
    if (typeof parsed?.roomId !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveGuestSession(value) {
  try {
    if (!value) window.sessionStorage.removeItem(GUEST_SESSION_KEY);
    else window.sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(value));
  } catch {
    /* storage is best-effort */
  }
}

/**
 * Two build ids, on purpose. compiledBuild is baked into this bundle by Vite's
 * define, so it names the code. documentBuild is the stamp in the HTML around it.
 * If a cache ever pairs a fresh document with a stale bundle the two disagree, and
 * the app can say so instead of quietly serving yesterday's features.
 */
const compiledBuild = typeof __COFLOW_BUILD__ === 'string' ? __COFLOW_BUILD__ : 'dev';
const documentBuild =
  (typeof document !== 'undefined' &&
    document.querySelector('meta[name="coflow-build"]')?.getAttribute('content')) ||
  '';

const buildId = compiledBuild;

export default function App() {
  const { theme, setTheme } = useTheme();

  /* A ?room= link wins over the last room you were in. */
  const [roomId, setRoomId] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('room');
    if (fromUrl && getRoom(fromUrl).id === fromUrl) return fromUrl;
    return readStorage(STORAGE_KEYS.room, validateRoomId, DEFAULT_ROOM_ID);
  });

  const room = getRoom(roomId);

  /* ?name= lets one link seed a second browser with a different identity. */
  const [displayName, setDisplayName] = useState(() => {
    const fromUrl = sanitizeDisplayName(
      new URLSearchParams(window.location.search).get('name') ?? '',
    );
    return fromUrl || loadDisplayName() || createGuestName();
  });

  const [notice, setNotice] = useState(null);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  /* The door */

  /*
   * The account page is the first thing a visitor sees. It is a doorway rather
   * than a wall: answering it either way is remembered on this device, so only the
   * first visit pays for it. Invite links skip it entirely, because a link from a
   * friend should never meet an account form. Devices that finished setup before
   * this existed count as answered, so nobody is asked twice.
   */
  const inviteParam = useMemo(
    () => new URLSearchParams(window.location.search).get('i'),
    [],
  );
  const onboardedBefore = readStorage(STORAGE_KEYS.onboarded, (value) => value === true, false) === true;

  const [doorAnswered, setDoorAnswered] = useState(
    () =>
      Boolean(inviteParam) ||
      onboardedBefore ||
      readStorage(STORAGE_KEYS.door, (value) => value === true, false) === true,
  );
  const [authOpen, setAuthOpen] = useState(() => !doorAnswered);
  const [authMode, setAuthMode] = useState('signup');

  /* Preferences decide how the app starts: sprint rules, cues, less motion. */
  const preferences = usePrefs();
  const [showOnboarding, setShowOnboarding] = useState(!onboardedBefore);

  /* Invite state */

  const [inviteCode, setInviteCode] = useState(inviteParam);
  const parsedInvite = useMemo(
    () => (inviteCode ? parseInviteCode(inviteCode) : null),
    [inviteCode],
  );

  const [guestSession, setGuestSession] = useState(loadGuestSession);
  const [privateTopic, setPrivateTopic] = useState(() => loadGuestSession()?.topic ?? null);

  const { client } = useSupabaseClient();
  const auth = useAuth({ client });
  const sessionId = useMemo(() => getSessionId(), []);
  const scopeRef = useRef(null);

  /* Timer needs the notice setter, which lives here in the composition root. */
  const handleSprintComplete = useCallback((mode) => {
    setNotice({
      id: Date.now(),
      title: `${mode.minutes}-minute ${mode.label.toLowerCase()} complete`,
      body:
        mode.id === 'short'
          ? 'Break over. Ready for another block?'
          : 'Stand up, breathe, then go again.',
    });
  }, []);

  const timer = usePomodoro({ onComplete: handleSprintComplete, prefs: preferences.prefs });
  const mixer = useAmbientAudio({ keepPlaying: preferences.prefs.keepPlaying });
  const goals = useGoals();

  const { toggle: toggleTimer, adoptSprint, scheduleSprint, setMinutes } = timer;

  /*
   * Stale-bundle guard. When the document is newer than the code inside it, the
   * page is showing an older app than the server is serving, which is exactly
   * what "the feature I shipped is not there" looks like. Reload once against the
   * document's build; asset URLs are versioned, so that reload cannot hand back
   * the same stale bundle.
   */
  useEffect(() => {
    if (!documentBuild || documentBuild === compiledBuild) return;
    // The document-side guard (index.html) already reloads with `?v=`: if we
    // arrive carrying one, the page has been reconciled once and we stop there
    // rather than trading reloads with it.
    if (new URLSearchParams(window.location.search).has('v')) return;

    const KEY = 'coflow.bundle.guard';
    try {
      if (window.sessionStorage.getItem(KEY) === documentBuild) return;
      window.sessionStorage.setItem(KEY, documentBuild);
    } catch {
      /* no storage: still worth one reload */
    }

    const url = new URL(window.location.href);
    url.searchParams.set('v', documentBuild);
    window.location.replace(url.toString());
  }, []);

  const openAuth = useCallback((mode = 'signup') => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  /*
   * Leaving the doorway by signing in or taking the guest path answers it for
   * this device. A signed-in visitor never needs it again, and an invite link
   * never counts, because that visitor did not come for an account.
   */
  const closeAuth = useCallback(() => {
    setAuthOpen(false);
    setDoorAnswered(true);
    if (!inviteParam) writeStorage(STORAGE_KEYS.door, true);
  }, [inviteParam]);

  /*
   * An account carries your identity, so a generated name (Guest K3F) gives way
   * to the one you signed up with. A name you typed is never overwritten.
   */
  const isGeneratedName = (value) => /^guest\b/i.test(String(value ?? '').trim());

  useEffect(() => {
    if (!auth.isSignedIn) return;
    const accountName = auth.user?.displayName;
    if (!accountName) return;
    if (!isGeneratedName(displayName)) return;
    handleRename(accountName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.isSignedIn, auth.user?.displayName]);

  /* Persist a generated (or URL-seeded) name on first run. */
  useEffect(() => {
    if (!loadDisplayName()) saveDisplayName(displayName);
  }, [displayName]);

  /* `?name=` is a one-time seed: strip it so a reload keeps whatever name the
     user has since chosen, while `?room=` stays for invite links. */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('name')) return;
    url.searchParams.delete('name');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  const handleRename = useCallback(
    (next) => {
      const clean = sanitizeDisplayName(next);
      if (!clean) return;
      setDisplayName(clean);
      saveDisplayName(clean);
      // Best-effort: keep the account's stored name in step. Signed-out is a no-op.
      auth.updateDisplayName?.(clean);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auth.status],
  );

  /* The door, host */

  const host = useInviteHost({
    client,
    roomId,
    roomName: room.name,
    hostName: displayName,
  });

  const guest = useInviteGuest({
    client,
    code: inviteCode,
    guestId: sessionId,
    guestName: displayName,
    enabled: Boolean(guestSession),
  });

  /* An admission upgrades this tab to the private topic and starts the clock. */
  useEffect(() => {
    if (guest.state !== 'admitted' || !guest.admission) return;
    const { topic, roomId: admittedRoom, minutes, startsAt } = guest.admission;

    const nextRoom = getRoom(admittedRoom).id === admittedRoom ? admittedRoom : roomId;
    const alreadyInside = Boolean(guestSession);

    setRoomId(nextRoom);
    setPrivateTopic(topic);
    const record = { topic, roomId: nextRoom, minutes, startsAt, at: Date.now() };
    setGuestSession(record);
    saveGuestSession(record);

    // A rotation re-admits us to a new topic; the clock keeps running untouched.
    if (alreadyInside) return;

    const resolvedStart = startsAt > Date.now() + 3000 ? startsAt : Date.now();
    const endsAt = resolvedStart + Math.max(5, Math.min(180, minutes)) * 60 * 1000;
    if (startsAt > Date.now() + 3000) {
      scheduleSprint('focus', startsAt, minutes);
      setNotice({
        id: Date.now(),
        title: `You are in. The clock starts in a moment`,
        body: `${minutes} minutes of shared focus.`,
      });
    } else if (adoptSprint('focus', endsAt, minutes)) {
      setNotice({
        id: Date.now(),
        title: 'Door opened',
        body: `Synced to ${guest.admission.hostName}'s ${minutes}-minute sprint.`,
      });
    }

    setInviteCode(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('i')) {
      url.searchParams.delete('i');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest.state, guest.admission]);

  /* The host ended the private room (or declined us later): fall back to public. */
  useEffect(() => {
    if (guest.state !== 'denied' || !guestSession) return;
    setPrivateTopic(null);
    setGuestSession(null);
    saveGuestSession(null);
    setNotice({
      id: Date.now(),
      title: 'Door closed',
      body: 'The host closed the private room, so you are back in the public one.',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest.state]);

  const dismissInvite = useCallback(() => {
    setInviteCode(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('i')) {
      url.searchParams.delete('i');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  /* Nobody left the room, but a stale guest topic shouldn't strand us. */
  const leaveGuestTopic = useCallback(() => {
    setPrivateTopic(null);
    setGuestSession(null);
    saveGuestSession(null);
  }, []);

  /* Shared presence */

  const identity = useMemo(
    () => ({
      name: displayName,
      task: goals.activeGoal?.text ?? 'Working quietly',
      state: timer.modeId === 'short' ? 'break' : 'focusing',
      modeId: timer.modeId,
      minutes: timer.mode.minutes,
      sprintEndsAt: timer.isRunning ? timer.endsAt : 0,
    }),
    [displayName, goals.activeGoal?.text, timer.modeId, timer.mode.minutes, timer.isRunning, timer.endsAt],
  );

  const topic = host.topic ?? privateTopic ?? undefined;
  const realtime = useRealtimeRoom({ client, roomId, topic, identity });
  const hasRemotePeers = realtime.isLive && realtime.remotePeers.length > 0;

  /* A recovery link signs the visitor in on arrival. Open the account page so
     they land on "choose a new password" rather than a silent session. A link
     that did not work opens the same page, to say why. */
  useEffect(() => {
    if (!auth.recovery && !auth.recoveryProblem) return;
    setAuthMode('signin');
    setAuthOpen(true);
  }, [auth.recovery, auth.recoveryProblem]);

  /* The chime palette follows the theme: same gesture, different material. The
     first run only sets the palette, so loading the app stays silent; every
     later change answers with a short phrase in the new material. */
  const themeCueRef = useRef(false);
  useEffect(() => {
    setChimeTheme(theme);
    if (themeCueRef.current) playChime('theme');
    else themeCueRef.current = true;
  }, [theme]);

  /* Stable function references for effect/callback dependencies. */
  const { announceCheckoff } = realtime;

  /* Someone knocked at the door. One cue per new knock, not per render. */
  const knockCountRef = useRef(host.knocks.length);
  useEffect(() => {
    if (host.knocks.length > knockCountRef.current) playChime('knock');
    knockCountRef.current = host.knocks.length;
  }, [host.knocks.length]);

  /* Somebody sat down beside you. The first sync after connecting fills the
     room, and announcing a crowd is noise, so the cue only fires once the room
     has been seen at least once and a new key appears after that. */
  const peerIdsRef = useRef(null);
  useEffect(() => {
    const ids = new Set(realtime.remotePeers.map((peer) => peer.id));
    if (peerIdsRef.current) {
      const arrived = [...ids].some((id) => !peerIdsRef.current.has(id));
      if (arrived && realtime.isLive) playChime('join');
    }
    peerIdsRef.current = ids;
  }, [realtime.remotePeers, realtime.isLive]);

  /* Momentum ping: announce that a goal landed, never *which* goal. */
  const logCountRef = useRef(goals.log.length);
  useEffect(() => {
    if (goals.log.length > logCountRef.current) announceCheckoff();
    logCountRef.current = goals.log.length;
  }, [goals.log.length, announceCheckoff]);

  const followSprint = useCallback(
    (sprint) => {
      if (!sprint) return;
      const joined = adoptSprint(sprint.modeId, sprint.endsAt, sprint.minutes);
      if (joined) {
        setNotice({
          id: Date.now(),
          title: `Synced with ${sprint.hostName}`,
          body: `Same ${sprint.minutes} minute clock now, same start and same finish.`,
        });
      }
    },
    [adoptSprint],
  );

  /* Switching rooms by hand leaves an invite-only topic behind. */
  const handleSelectRoom = useCallback(
    (nextRoomId) => {
      setRoomId(nextRoomId);
      if (host.invite) host.close();
      if (privateTopic) leaveGuestTopic();
    },
    [host, privateTopic, leaveGuestTopic],
  );

  // Chat exists only behind a door. A public topic accepts strangers, and a
  // message from a stranger would outlive the person who wrote it.
  const chatAvailable = Boolean(privateTopic) || Boolean(host.invite);

  // Everything the room header needs. Peers are whoever is actually on the
  // channel, self included, so an empty room reads as empty.
  const presence = useMemo(() => {
    const list = realtime.peers;
    return {
      peers: list,
      focusedCount: list.filter((peer) => peer.state === 'focusing').length,
      alone: !hasRemotePeers,
      isLive: realtime.isLive,
      status: realtime.status,
      lastEvent: realtime.lastEvent,
      name: displayName,
      onRename: handleRename,
      onOpenSession: () => setSessionOpen(true),
      minutes: timer.mode.minutes,
      isPrivate: Boolean(host.invite) || Boolean(privateTopic),
    };
  }, [
    hasRemotePeers,
    realtime.peers,
    realtime.isLive,
    realtime.status,
    realtime.lastEvent,
    displayName,
    handleRename,
    host.invite,
    privateTopic,
    timer.mode.minutes,
  ]);

  /* Closing the door takes the conversation with it. */
  useEffect(() => {
    if (!chatAvailable) setChatOpen(false);
  }, [chatAvailable]);

  /* Persist the room choice. */
  useEffect(() => {
    writeStorage(STORAGE_KEYS.room, roomId);
  }, [roomId]);

  /* Auto-dismiss the toast. */
  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(null), 5200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  /* Onboarding */

  const finishOnboarding = useCallback(
    ({ name, roomId: nextRoom, minutes }) => {
      handleRename(name);
      handleSelectRoom(nextRoom);
      setMinutes(minutes, 'focus');
      writeStorage(STORAGE_KEYS.onboarded, true);
      setShowOnboarding(false);
    },
    [handleRename, handleSelectRoom, setMinutes],
  );

  const skipOnboarding = useCallback(() => {
    writeStorage(STORAGE_KEYS.onboarded, true);
    setShowOnboarding(false);
  }, []);

  /* Staggered entrance (runs once per mount; GSAP context handles cleanup). */
  useGSAP(
    () => {
      const targets = gsap.utils.toArray('[data-entrance]');
      if (targets.length === 0) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
      gsap.from(targets, {
        y: 16,
        opacity: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    },
    { scope: scopeRef },
  );

  /* Spacebar toggles the sprint when focus is not inside a field. */
  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTyping) return;
      if (showOnboarding || sessionOpen || settingsOpen || shortcutsOpen || authOpen || inviteCode)
        return;
      if (event.code === 'Space' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        toggleTimer();
        return;
      }
      // `,` opens settings, the shortcut people already have in their fingers.
      if (event.key === ',' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setSettingsOpen(true);
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      // 1 to 4: the rooms, in the order the header lists them.
      if (/^[1-4]$/.test(event.key)) {
        const room = ROOMS[Number(event.key) - 1];
        if (room) {
          event.preventDefault();
          handleSelectRoom(room.id);
        }
        return;
      }

      // T: the next theme. Same gesture as the swatch, no menu needed.
      if (event.key.toLowerCase() === 't') {
        event.preventDefault();
        const index = THEMES.findIndex((option) => option.id === theme);
        setTheme(THEMES[(index + 1) % THEMES.length].id);
        return;
      }

      // G: put the cursor in the goal field.
      if (event.key.toLowerCase() === 'g') {
        const field = document.querySelector('[data-goal-input]');
        if (field) {
          event.preventDefault();
          field.focus();
        }
        return;
      }

      // C: the room chat. Only rooms behind a door have one.
      if (event.key.toLowerCase() === 'c' && chatAvailable) {
        event.preventDefault();
        setChatOpen((current) => !current);
        return;
      }

      // ?: the whole vocabulary, in one place.
      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    toggleTimer,
    showOnboarding,
    sessionOpen,
    settingsOpen,
    shortcutsOpen,
    authOpen,
    inviteCode,
    handleSelectRoom,
    theme,
    setTheme,
    chatAvailable,
  ]);

  /* A tiny, opt-in debug surface: `?debug=1` exposes transport state for tests. */
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    window.__coflow = {
      topic,
      status: realtime.status,
      isLive: realtime.isLive,
      sessionId,
      peers: realtime.peers.map((peer) => ({ name: peer.name, self: peer.isSelf, endsAt: peer.sprintEndsAt })),
      remote: realtime.remotePeers.length,
      door: { status: host.doorStatus, invite: host.invite?.code?.slice(0, 10) ?? null, knocks: host.knocks.length, topic: host.topic },
      chat: { available: chatAvailable, open: chatOpen, count: realtime.messages.length },
      guest: { state: guest.state, admission: Boolean(guest.admission), privateTopic },
    };
  });

  const landingVisible = Boolean(parsedInvite) && !guestSession && guest.state !== 'admitted';

  /* Lazy surfaces stay unmounted until something asks for them. */
  const settingsMounted = useOnceOpen(settingsOpen);
  const sessionMounted = useOnceOpen(sessionOpen);
  const shortcutsMounted = useOnceOpen(shortcutsOpen);
  const onboardingMounted = useOnceOpen(showOnboarding && doorAnswered);
  const landingMounted = useOnceOpen(landingVisible);

  return (
    <div className="min-h-dvh">
      {/*
       * Until the door is answered, the room is not on the page at all: hidden
       * keeps it out of the tab order and off screen readers, so the first thing
       * a visitor meets is the account page and nothing behind it.
       */}
      <div hidden={!doorAnswered}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-onaccent"
      >
        Skip to content
      </a>

      <OfflineBanner />

      <TopNav
        theme={theme}
        onThemeChange={setTheme}
        streakCount={goals.streakCount}
        activeRoomName={room.name}
        isPrivate={Boolean(host.invite) || Boolean(privateTopic)}
        onOpenSettings={() => setSettingsOpen(true)}
        auth={auth}
        onOpenAuth={() => openAuth(auth.isSignedIn ? 'signin' : 'signup')}
      />

      <main
        id="main"
        ref={scopeRef}
        className="relative mx-auto w-full max-w-[92rem] px-4 pb-32 pt-5 sm:px-6 sm:pt-7 lg:px-9 lg:pb-14 lg:pt-8 2xl:max-w-[104rem] 2xl:px-12"
      >
        <div data-entrance className="mb-5 sm:mb-6 lg:mb-7">
          <RoomSelector roomId={roomId} onSelect={handleSelectRoom} />
        </div>

        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6">
          {/* Left / centre column (7 of 12) */}
          <div className="flex flex-col gap-5 lg:col-span-7 lg:gap-6">
            <div data-entrance>
              <RoomHeader room={room} presence={presence} />
            </div>

            {chatAvailable ? (
              <div data-entrance>
                <RoomChat
                  open={chatOpen}
                  onToggle={() => setChatOpen(true)}
                  onClose={() => setChatOpen(false)}
                  messages={realtime.messages}
                  onSend={realtime.sendChat}
                  disabled={!realtime.isLive}
                />
              </div>
            ) : null}

            {realtime.joinableSprint && !timer.isRunning ? (
              <SprintSyncBanner
                sprint={realtime.joinableSprint}
                onJoin={() => followSprint(realtime.joinableSprint)}
              />
            ) : null}

            <div data-entrance>
              <TimerPanel timer={timer} />
            </div>

            <div data-entrance>
              <ActiveGoalSpotlight
                activeGoal={goals.activeGoal}
                streakCount={goals.streakCount}
                completedToday={goals.completedToday}
                log={goals.log}
                openCount={goals.pendingGoals.length}
                onComplete={goals.completeGoal}
                onUnpin={() => goals.setActiveGoal(null)}
              />
            </div>
          </div>

          {/* Right column (5 of 12) */}
          <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:gap-5 lg:col-span-5 lg:flex lg:flex-col lg:gap-6">
            <div data-entrance>
              <AudioMixer
                mixer={mixer}
                keepPlaying={preferences.prefs.keepPlaying}
                onKeepPlaying={() =>
                  preferences.setPref('keepPlaying', !preferences.prefs.keepPlaying)
                }
                className="h-full"
              />
            </div>
            <div data-entrance>
              <GoalQueue queue={goals} />
            </div>
          </div>
        </div>

        <footer className="mt-7 flex flex-col items-center justify-between gap-3 border-t border-line/50 pt-6 text-[0.68rem] text-muted sm:flex-row lg:mt-10">
          <p>
            Goals and preferences stay on this device. Accounts are optional: a name and an
            email, nothing more. Presence is live, in memory, and never written to a database.
            <span className="ml-1.5 opacity-60">· build {buildId}</span>
          </p>
          <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <kbd className="rounded border border-line/80 bg-elevated/60 px-1.5 py-0.5 font-mono text-[0.62rem] text-ink">
              Space
            </kbd>
            start / pause
            <span className="text-line" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setSessionOpen(true)}
              className="underline decoration-line underline-offset-2 transition-colors hover:text-ink"
            >
              Session &amp; invites
            </button>
            <span className="text-line" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="underline decoration-line underline-offset-2 transition-colors hover:text-ink"
            >
              Settings
            </button>
          </p>
        </footer>
      </main>

      <MobileControlBar timer={timer} />

      <Suspense fallback={null}>
        {sessionMounted ? (
          <SessionSheet
          open={sessionOpen}
          onClose={() => setSessionOpen(false)}
          timer={timer}
          room={room}
          realtime={realtime}
          door={host}
          displayName={displayName}
          onFollowSprint={followSprint}
          onNotice={setNotice}
        />
        ) : null}

        {settingsMounted ? (
        <SettingsSheet
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          name={displayName}
          onRename={handleRename}
          avatarId={sessionId}
          theme={theme}
          onThemeChange={setTheme}
          timer={timer}
          prefs={preferences.prefs}
          setPref={preferences.setPref}
          resetSection={preferences.resetSection}
          systemReducedMotion={preferences.systemReducedMotion}
          mixer={mixer}
          buildId={buildId}
          auth={auth}
          onOpenAuth={openAuth}
        />
        ) : null}
      </Suspense>
      </div>

      <AuthScreen
        open={authOpen}
        landing={!doorAnswered}
        recovery={auth.recovery}
        recoveryProblem={auth.recoveryProblem}
        initialMode={authMode}
        onClose={closeAuth}
        onClearRecoveryProblem={auth.clearRecovery}
        auth={auth}
        displayName={/^guest\b/i.test(displayName) ? '' : displayName}
        theme={theme}
        onThemeChange={setTheme}
      />

      {shortcutsMounted ? (
        <Suspense fallback={null}>
          <ShortcutSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        </Suspense>
      ) : null}

      <KnockToast knocks={host.knocks} onAccept={host.accept} onDecline={host.decline} />

      {onboardingMounted ? (
        <Suspense fallback={null}>
          <Onboarding
            open={showOnboarding && doorAnswered}
            initialName={displayName}
            initialRoomId={roomId}
            initialMinutes={timer.mode.minutes}
            onComplete={finishOnboarding}
            onSkip={skipOnboarding}
          />
        </Suspense>
      ) : null}

      {landingMounted && landingVisible && parsedInvite ? (
        <Suspense fallback={null}>
          <InviteLanding
            parsed={parsedInvite}
            state={guest.state}
            displayName={displayName}
            onRequest={(payload) => guest.requestJoin(payload)}
            onDismiss={dismissInvite}
          />
        </Suspense>
      ) : null}

      {/* Completion toast */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-8">
        {notice ? <Toast key={notice.id} title={notice.title} body={notice.body} /> : null}
      </div>
    </div>
  );
}

/** Small self-animating confirmation toast. */
function Toast({ title, body }) {
  const ref = useRef(null);

  useGSAP(
    () => {
      if (!ref.current) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
      gsap
        .timeline()
        .fromTo(
          ref.current,
          { y: 18, opacity: 0, scale: 0.97 },
          { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' },
        )
        .to(ref.current, { opacity: 0, y: -8, duration: 0.4, ease: 'power2.in', delay: 4.4 });
    },
    { scope: ref },
  );

  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-line/80 bg-surface/95 px-4 py-3 shadow-lift backdrop-blur-xl theme-tween"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
        <CheckCircle2 className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
      </span>
      <div>
        <p className="text-[0.82rem] font-semibold leading-tight text-ink">{title}</p>
        <p className="mt-0.5 text-[0.7rem] text-muted">{body}</p>
      </div>
    </div>
  );
}
