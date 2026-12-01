# CoFlow

A body-doubling focus room: pomodoro sprints, procedural ambient audio, and quiet
company while you work. No accounts, no tracking, nothing stored on a server.

```bash
npm install
npm run dev      # http://localhost:5173, hot reload
npm run lint     # eslint, zero warnings
npm run build    # production build → dist/
npm run publish  # build → static-site/ on one build stamp (this is the app)
./serve.sh       # dependency-free static server for the built app (port 5173)
```

`serve.sh` runs `serve.py`, a dependency-free static server built for one problem:
**an update that doesn't show up.** A served page has to be correct even when
something between the app and the browser is holding on to an old copy.

| Defence | What it buys |
| --- | --- |
| `Cache-Control: no-store` on HTML and every unhashed file | a proxy or browser can't pin the document |
| stable entry names (`/assets/app.js`, `/assets/app.css`), served `no-store` | even a *pinned* document points at a file that exists and holds the newest code |
| asset URLs carry `?b=<build>` | every deploy has a URL no cache has seen, so a stale bundle can't be served under a stable name |
| `CDN-Cache-Control` / `Surrogate-Control: no-store` | edges that ignore plain `Cache-Control` obey these |
| `index.html` compares its stamp with `/build.json` and reloads once | a stale document notices it is stale instead of looking like a missing feature |
| the bundle compares its compiled id with the document's stamp and reloads once | a fresh document with a stale bundle reconciles instead of silently serving old features |
| `/assets/index-<old-hash>.js` is remapped to `app.js` | a document cached before the switch to stable names still boots, instead of 404-ing into a blank screen |
| `X-CoFlow-Build: app.js/202611301416` on every response | you can prove which build the browser is rendering without devtools |
| SPA fallback for extension-less paths | deep links and the invite route work on a hard refresh |

`npm run publish` is the only way the app should be produced. It pins a single
build id (`COFLOW_BUILD_ID`), so `dist/`, `static-site/` and any single-file copy
carry the same stamp and cannot silently drift into different versions.

`npm run publish:file` optionally writes `preview.html`, the whole app with CSS
and JS inlined, no fetches at all, for opening from a `file://` URL where the
origin is `null` and module scripts would otherwise be blocked by CORS. It is a
generated artefact and is not kept in the tree.

---

## What's in it

**Sprints**, 25 / 5 / 50 defaults, any length from 5 to 180 minutes. The clock is
driven by an absolute `endsAt` timestamp, so throttled background tabs, sleeping
laptops and dropped frames can't desynchronise it. A running sprint is persisted
and resumes after a reload. A custom focus block scales the break to a fifth of
it, so a 90-minute sprint is never followed by a five-minute "reset".

**Ambient audio**, six channels synthesised live with the Web Audio API (brown
noise, filtered rain, café murmur, a fireplace with randomly scheduled crackle,
night wind with two slow LFOs, and a 40 Hz binaural beat). No audio files, no
network, unlocked on first gesture.

**Cues**, seven short tones from the same oscillator bench: sprint end, goal
checked, sprint start, pause, resume, a knock at the door, and someone joining.
The palette follows the theme, so Midnight, Matcha and Paper each sound like
themselves. Three separate switches in Settings decide which families speak.

**Micro-goals**, one pinned focus at a time, a queue, a daily streak, and a log.
80 characters, plain text, sanitised, stored locally.

**Three themes**, Midnight, Matcha, Paper. Each is a set of CSS-variable triples,
so switching is one attribute change plus a colour transition. The header carries a
single swatch that opens the three choices on click and closes on a pick, an
Escape or a click outside; the Settings sheet, which is already open, lists them
directly.

**Shared rooms**, Supabase Realtime presence on a per-room topic. Presence
carries `{ name, task, state, modeId, minutes, sprintEndsAt }`, all validated and
clamped on arrival. Peers see each other's clocks and can follow any live sprint;
a simulated cast of peers keeps the room feeling inhabited when nobody else is
online.

**Settings**, a gear in the header (or the `,` key) opens one sheet that decides
how CoFlow *starts*: display name, theme and a less-motion switch, the default
focus length and what a break does, which cues make a sound, and what is stored
versus shared. Changes save on interaction, there is no Save button to forget,
and each section has its own Reset. It deliberately does **not** duplicate the
theme switcher or the volume sliders, which stay where you reach for them
mid-sprint: settings owns defaults, the room owns the moment.

**Invite-only rooms**, see below.

---

## Invitations (no database)

A host mints a **signed, expiring invite**, a guest **knocks**, and the host
**lets them in**. The room then lives on a topic only admitted guests know.

```
invite  = base64url(payload) + "." + HMAC-SHA256(hostKey, base64url(payload))[0..16]
payload = { v, r: roomId, rn: roomName, h: hostId, hn: hostName,
            d: minutes, s: startsAt, e: expiresAt, n: nonce }
```

* `hostKey` (256-bit) and `nonce` live in the host tab's `sessionStorage`. Closing
  the tab invalidates every link it minted.
* `hostId` is a 128-bit per-tab id embedded in the link, so the guest knows which
  door to knock on.
* The host verifies **signature + current nonce + expiry** before showing a knock.
  A guest cannot extend the expiry, change the length, or move the start time,
  all of it is inside the signature.
* On approval the host sends the guest the **topic secret**, and the room moves to
  `coflow:room:<roomId>:<secret>` (96-bit). Holding the secret *is* membership, so
  the topic itself is the capability.
* **Rotate** mints a new nonce *and* a new topic secret, then re-admits everyone
  already inside. Old links stop verifying, and anyone not re-admitted is outside
  a channel that no longer exists. **End** tells everyone to leave and returns the
  host to the public room.

### Threat model, honestly

| Property | Enforced? |
| --- | --- |
| Link expiry | Yes, inside the signature, checked before the door opens |
| Payload tampering (length, start time) | Yes, signature |
| Stale links after rotation | Yes, nonce + re-keyed topic |
| Kicking everyone at once | Yes, rotation |
| Kicking one admitted guest | No, rotate instead; the guest already holds a secret |
| Single-use links | No, needs a database |
| A guest re-sharing the topic secret | No, but rotation cuts them off |

Anonymous by construction: the publishable key ships in the bundle by design, the
project has **no tables** (presence and broadcast only), and the only thing that
leaves the browser is `{ name }` on a check-off.

---

## Accounts (optional, identity only)

**The account page is the front door.** A new visitor lands on it, not on the room
and not on setup. It is a doorway rather than a wall: `Enter as a guest` sits in the
header on the first run and again at the foot of the page, and either it or a real
sign-in answers the question for this device (`coflow.v1:door`), so the second
visit goes straight to the room. Setup follows the door, and an invite link skips
both, because a link from a friend should never meet an account form. Devices that
had already finished setup are treated as answered, so nobody is asked twice.

CoFlow works exactly as before without an account: no wall, no prompt on first
run, invite links unchanged. Signing in buys one thing, **your name and its
colour follow you to another browser**, and nothing else. Goals, streak, theme,
mixer levels and prefs stay on the device they were set on.

What actually exists in the Supabase project: the auth record itself (email,
hashed password, `display_name` in `user_metadata`) and **no tables**. No
profiles, no sessions, no rows anyone could query later.

* **Two ways in**, email + password, or a one-time magic link.
* **The page itself**, one centred column, a serif statement, fields that are
  lines rather than boxes. The theme control is a single swatch in the top left
  that opens the three palettes only when you press it, then folds away again; the
  guest link sits at the bottom, always.
* **Confirm email is off on this project.** A fresh signup is signed in on the
  spot and walks straight through the door into setup; no mail is involved, which
  is the only honest default while no SMTP sender is connected. The
  *Check your inbox* screen and its resend are still there, and they take over the
  moment confirmation is switched back on.
* **Magic links are PKCE.** The link only completes in the browser that asked
  for it. Opening it on a phone from a desktop request fails by design; ask for
  a new link there instead.
* **A generated name is fair game.** If your name is still the auto-made
  `Guest 4F2`, signing in replaces it with your account name. A name you typed
  yourself is never overwritten.
* **Signing out** keeps your local identity, you go back to being a guest with
  the same name, not a stranger.
* **Password handling** is Supabase's: hashed server-side, never seen by the app.
  The app applies the 8-character minimum and a strength hint, nothing cleverer.

### Project settings this relies on
**Mail is the one thing the app cannot supply**, and today nothing depends on it:
confirmation is off, so signup needs no email. Turn it back on once a sender is
connected. Supabase's built-in sender is a test service: it delivers only to addresses on the project's own team, sends at
most a couple of messages an hour for the whole project, and answers everyone else
with `email_address_not_authorized`. With `mailer_autoconfirm` off, that means
signup confirmations and magic links silently go nowhere for real users. Connect
custom SMTP under Authentication, Emails, SMTP Settings (Resend, Postmark, SES and
friends all work) and raise the limit under Authentication, Rate Limits. Until then
the account surface says so in plain words instead of pretending, and both waiting
screens carry a resend that counts down with the project's one-a-minute rule.

`site_url` is `http://localhost:5173` and the redirect allow list covers the local
dev and preview ports plus `https://*.e2b.app/**`; add your production origin
before going live, or every confirmation link will bounce to the wrong host.

| Setting | Needs to be | Why |
| --- | --- | --- |
| Email provider | on | both flows |
| Allow new users to sign up | on | signup |
| Confirm email | **on** for the shipped copy | without it, signup lands in a session immediately and the *Check your inbox* state is dead code |
| Site URL / redirect URLs | your deployed origin | the magic link must come back to the app |
| OAuth providers | off | not implemented, nothing to misconfigure |

Turning confirm-email **off** is supported, the app checks for a session after
`signUp()` and skips the inbox state when one comes back. Nothing else changes.

### If you would rather not have accounts

Delete `src/hooks/useAuth.js`, `src/components/AuthScreen.jsx` and the three
call sites (`TopNav` account button, `SettingsSheet` account row, `App.jsx`
`openAuth`), the room never imported anything else from them.

---

## Architecture

```
src/
  App.jsx                    composition root: flows, doors, onboarding, sheets
  hooks/
    usePomodoro.js           drift-free sprint engine, durations, resume
    useRealtimeRoom.js       presence, live sprints, topic injection
    useSupabaseClient.js     one lazy client for every consumer
    useAuth.js               optional accounts: signup, signin, magic link, signout
    useRoomDoor.js           useInviteHost + useInviteGuest (knock protocol)
    useAmbientAudio.js       Web Audio channel graph
    useGoals.js              queue, pinned goal, streak, log
    useTheme.js              theme + persistence
    usePrefs.js              preferences + the side effects they own
    useRoomPresence.js       simulated cast (fallback when nobody is online)
  components/
    icons/index.jsx          brand mark + 14 custom glyphs (24px, 1.75 stroke)
    illustrations.jsx        empty-state drawings, same vocabulary
    Avatar.jsx               hashed identity pucks (contrast-checked ink)
    SessionSheet.jsx         length, live sprints, invite door
    SettingsSheet.jsx        name, appearance, sprint rules, sound, about
    InviteLanding.jsx        guest door screen
    KnockToast.jsx           host door bell
    Onboarding.jsx           name → room → length, shown once, after the door
    BottomSheet.jsx          sheet on phones, dialog on desktop
    RoomHeader.jsx           cover, emblem, presence, session pills
    RoomPresence.jsx         avatar row / illustrated empty state
    TimerPanel.jsx           ring, digits, transport (design unchanged)
    ...                      AudioMixer, GoalQueue, TopNav, ThemeSwitcher, …
  lib/
    inviteCode.js            signing, parsing, verification
    realtime.js              topics, tokens, host key/id, names
    identityColor.js         FNV-1a → hue, WCAG ink selection
    storage.js               namespaced, validated localStorage
    audioEngine.js chime.js  procedural sound
  components/AuthScreen.jsx  the account surface, signup, signin, link sent, confirm
  data/rooms.js              four rooms, their cast and task pools
public/                      icon set, manifest, OG card
public/fonts/                Spectral + Karla, woff2, latin subset (84 KB)
```

### Storage keys

`coflow.v1:{theme, goals, mixer, room, identity, timer, onboarded, door, prefs}`, all
reads go through a validator, all writes are wrapped, and a malformed payload can
never crash hydration.

`coflow.auth` is the one key that is not ours: it is Supabase's session store,
written only when someone signs in. Clear it and you are simply a guest again.

`prefs` is one object rather than five keys: one parse, one failure mode. Its
validator coerces booleans, rejects unknown enums (a `breakRule` of
`"the-floor-is-lava"` becomes `"auto"`) and drops prototype-polluting keys, the
suite asserts that a corrupt payload lands on defaults with no console noise.

---

## Type

Two faces, both self hosted, no font CDN and no flash of an unstyled heading:

| Face | Where | Licence |
| --- | --- | --- |
| **Spectral** 400 + italic | headlines, the name you type, statements | SIL Open Font Licence 1.1 |
| **Karla** 400 + 700 | labels, fields, buttons, captions | SIL Open Font Licence 1.1 |

Four woff2 files, 84 KB together, latin subset. The rest of the interface keeps the
system stack, so the serif reads as a deliberate voice rather than a theme applied
to everything. Tailwind gets two families: `font-display` and `font-ui`.

---

## Design system notes

* **Icons**, 24 × 24, 1.75 px stroke, round caps, `currentColor`. Lucide is used
  for utility actions; the custom set carries meaning (which room, which channel,
  what someone is doing). Weight matches, so the two coexist invisibly.
* **Avatars**, hue from an FNV-1a hash of the peer id; ink colour chosen by
  relative luminance so initials always clear AA. No photos, no uploads.
* **Empty states**, dashed means "waiting for you", solid means "done".
* **Motion**, GSAP for entrance stagger, sheet and toast motion, presence pulses;
  every timeline is skipped under `prefers-reduced-motion: reduce`.
* **Accessibility**, skip link, landmarks, focus-visible rings, a focus trap in
  the sheet, `aria-live` announcements only in the final five minutes, mixer
  sliders expose `aria-valuetext`, and every target is at least 44 px on touch.

---

## What would come next

A prioritised list lives in [`NEXT-STEPS.md`](./NEXT-STEPS.md): the sender and the
password reset before real users, the offline shell, the data export, and the
small handful of decisions still open.

## Verification

`npm run verify` runs six browser suites against the built app (`tests/`, ~2½ minutes):
core flows (16), settings (22), accounts (27), security/adversarial (15),
production/serving (23) and accessibility via axe-core (10). The last full pass was
**113/113** on build 20261201123206; the detailed report with findings and residual
risks is [`QA-REPORT.md`](./QA-REPORT.md).

Several of those checks are house rules rather than features: the production suite
decompresses the shipped bundle and fails on a single em dash or en dash, asserts
that the header theme picker shows no options until it is pressed and folds away
again after a choice, and the settings suite asserts that six ambience channels are
listed, that the quiet cues switch persists, and that no stock flame or sparkle
icon survives on the room.

The accounts suite never creates a user: the failure paths (wrong password, bad
input) run against the real project because they write nothing, and the success
paths are produced by answering Supabase's endpoints locally. Axe reports **zero**
violations, not even a minor one, on the account screen, the room in all three
themes, onboarding, the settings dialog and the session sheet.

`tests/` needs the app running (`./serve.sh`) and Chromium at `$CHROME`; `COFLOW_URL`
points the suites somewhere else.

Run against the production build in Chromium, two isolated browser contexts plus a
third public visitor:

| Check | Result |
| --- | --- |
| First visit meets the account page, then onboarding, then the room | pass |
| Answering the door once is remembered on the device | pass |
| An invite link never meets the account page | pass |
| Chosen room and length applied | pass |
| Invite link minted (247 chars, signed) | pass |
| Guest sees door screen; host receives knock | pass |
| Approval puts both on the same private topic | pass |
| Mutual presence on the private topic | pass |
| Guest follows the host's live sprint (clocks within 2 s) | pass |
| Custom length arms the clock | pass |
| Sprint survives a reload | pass |
| Rotation keeps insiders, rejects stale links | pass |
| End returns host and guests to the public room | pass |
| Bundle gzipped in transit (367 kB → 117 kB) | pass |
| No horizontal overflow from 320 px to 1920 px | pass |
| axe-core: 0 serious/critical violations across 7 views | pass |
| npm audit --omit=dev: 0 vulnerabilities | pass |
| Three themes, zero console errors | pass |
| Settings: gear opens, Escape closes and restores focus to the gear | pass |
| Settings: `,` shortcut, Tab trapped inside the panel (9/9 stops) | pass |
| Settings: rename saves and reaches presence (`Ada` → `Bola`) | pass |
| Settings: theme + less-motion survive a reload | pass |
| Settings: default length arms the clock (50:00) | pass |
| Settings: a fixed 7-minute break survives a 90-minute focus block | pass |
| Settings: focus completion rolls into the break | pass |
| Settings: chime off persists; corrupt `prefs` degrades to defaults | pass |
| Settings: no overflow at 320 px with the sheet open | pass |

`npm run lint` and `npx vite build` are clean.

---

## Demo script (60 seconds)

1. Open the app, finish the three setup steps (or hit **Skip setup**).
2. Open **Session** → pick a length, **Create invite link**, copy it.
3. Paste the link in a second browser window. That window shows the door screen.
4. **Ask to join** → the first window gets a knock → **Let in**.
5. Both windows are now on a private topic: presence is mutual, and either person
   can start a sprint that the other can follow from **Session → Follow**.
6. Try **Rotate**: old links stop working, both of you stay in the room.

7. Open **Settings** (gear, or `,`) and change the name, the other window sees it
   in the presence list immediately. Turn on **Less motion** and the app stops
   animating; turn on **Start breaks automatically** and a finished focus block
   rolls into its break.

Add `?debug=1` to either window for a live view of the transport state
(`window.__coflow`: topic, status, peers, door, guest).
