# CoFlow

A body-doubling focus room: pomodoro sprints, procedural ambient audio, and quiet
company while you work. No accounts, no tracking, nothing stored on a server.

```bash
npm install
npm run dev      # http://localhost:5173, hot reload
npm run lint     # eslint, zero warnings
npm run build    # production build to dist/
npm run publish  # build, precompress, and copy to static-site (this is the app)
npm run serve    # static server for static-site, port 5173
npm run verify   # seven browser suites against it
```

Restart the server after a publish: it reads the build stamp once at boot, and a
server still holding the old stamp will make every browser reload itself (see the
stale-build row below). That is the intended behaviour, not a bug.

```
scripts/
  serve.py         static server: cache headers, build stamp, security headers
  serve.sh         boot it against static-site
  precompress.mjs  brotli + inline the stylesheet, after vite build
  make-preview.sh  build preview.html, one self-contained file
```

`serve.py` is built for one problem:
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
| `X-CoFlow-Build: app.js/<stamp>` on every response | you can prove which build the browser is rendering without devtools |
| SPA fallback for extension-less paths | deep links and the invite route work on a hard refresh |

It also sends the response headers a static host should send, which a file server
never does: a `Content-Security-Policy` with no `unsafe-inline` in `script-src`
(the two inline guards in `index.html` are hashed at boot, so the policy follows
the document), `connect-src` limited to Supabase over `https` and `wss`,
`frame-ancestors` naming only this origin and the preview host, HSTS,
`Permissions-Policy` denying every device, and `Cross-Origin-Opener-Policy`. The
production suite asserts each of them. If you deploy behind Nginx, Vercel or
Cloudflare, copy the same header block into that config; the file is
`content_security_policy()` in `scripts/serve.py`, and the inline hashes must be
recomputed per build, which is why the server does it rather than the build.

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

**Background ambience**, off by default: one switch in Settings, Sound, keeps the
mix playing while CoFlow sits in another tab or window, until you mute it. The
default is deliberately the opposite, because sound from a page nobody is looking
at reads as a bug and a laptop in a bag should not keep a fire going. What makes
it work is small and specific: the crackle is now queued one and a half seconds
ahead on the audio clock instead of fired whenever a timer happens to run, since
hidden tabs have their timers clamped to about a second and the old version turned
into a metronome. The mix also registers a media session, so the machine's own
widget shows "CoFlow ambience" with a working pause. Phones stop it when you leave
the app, closing the tab ends it, and the setting says so rather than promising
something Safari cannot do.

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
clamped on arrival. Peers see each other's clocks and can follow any live sprint.
An empty room looks empty: there are no invented people in it, and the card says
"waiting for company" rather than filling the space with strangers.

**Room chat, behind the door only.** Invite-only rooms carry a chat card under the
room name, on `C` or the pill. It is ephemeral in the same way everything else
here is: text rides the room's own broadcast channel, is capped at 240 characters,
stripped of markup, rate limited to five lines per ten seconds, and the list is
bounded at sixty. Nothing is stored, so there is no history to rejoin and nothing
to moderate later, and the card says so. Public rooms have no chat at all, because
anyone can open one and a stranger's line would outlive them. Closing the door or
rotating the invite takes the conversation with it.

**Settings**, a gear in the header (or the `,` key) opens one sheet that decides
how CoFlow *starts*: display name, theme and a less-motion switch, the default
focus length and what a break does, which cues make a sound, whether ambience
outlives the tab, and what is stored versus shared. Changes save on interaction, there is no Save button to forget,
and each section has its own Reset. It deliberately does **not** duplicate the
theme switcher or the volume sliders, which stay where you reach for them
mid-sprint: settings owns defaults, the room owns the moment.

**A keyboard layer.** `Space` runs the sprint, `1` to `4` pick a room, `T` walks
the themes, `G` puts the cursor in the goal field, `,` opens settings and `?`
opens the list of all of it. Every shortcut stands down while you type in a
field, and while a sheet or the account page is open, because a shortcut that
fires in a text box is a bug.

**Saved mixes.** Six sliders are the right control surface and the wrong thing to
dial every time you sit down, so three arrangements (Quiet room, Rain and fire,
Deep focus) are one press away in the mixer. They write volumes; the sliders stay
where you leave them, and the mix persists as it always did.

**A week strip.** The streak says how long, which is a claim. The seven-day strip
on the focus card says how it has actually gone, oldest day first, counted from
the same log the streak is, and described in full for a screen reader.

**Your data, out and back in.** Settings, Your data exports everything this
browser holds as one readable JSON file (goals, streak, theme, mixer, prefs, name
and this device's door answer), imports it back after validating the signature and
version, and can delete it all behind a two-press confirmation that offers "Keep
it" in between. The file never contains a password or a session. There is no
account to delete because there are no tables; this is the device.

**An offline shell.** A service worker caches the document, the bundle and the
icons under a cache named for the build. Coming back without a network gives you
the room instead of a dinosaur, a new deploy replaces the cache in one step, and
`/build.json` is never cached because it is the one thing whose whole job is to be
current.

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
mixer levels and prefs stay on the device they were set on. That sentence is the
whole product, so the account surface repeats it rather than implying more:

| | Without an account | With an account |
| --- | --- | --- |
| Start a sprint, join a room | yes | yes |
| Goals, streak, week strip | on this device | on this device |
| Theme, mixer levels, preferences | on this device | on this device |
| Invite a friend, let them knock | yes | yes |
| Your name and avatar colour elsewhere | no | **yes** |
| Password reset by email | not applicable | yes, once a sender exists |

Nothing is locked behind the door, and nothing about the room shortens when you
decline it. A guest who never signs in is the intended path, not a trial.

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
* **Magic links and reset links are PKCE.** Both only complete in the browser
  that asked for them. Opening a reset link on a phone from a desktop request
  fails by design, and the app says so instead of showing a form that cannot
  save; ask for a new link there instead.
* **The profile behind the account button.** Signed in, that button opens your
  page rather than a sign-in form: the name you are known by, the address and
  whether it is confirmed, when the account started, an editable display name,
  sign out, and a password link with the honest result when the project's mailer
  refuses. Signed out it is still the door.
* **Password reset, end to end.** Sign in, `Forgot password?`, an address, and
  the link comes back to the page that asked. There are two shapes a reset link
  can arrive in and only one of them names itself: implicit links carry
  `#access_token=...&type=recovery`, while PKCE links carry a bare `?code=` that
  looks exactly like a magic link. So the browser notes *when it asked for a
  reset*, and a code that lands within two hours of that note is treated as a
  reset. The token is captured before React mounts, taken out of the address bar
  and the history, and traded for a session; only then does the password form
  appear. A link that is spent, damaged or from another browser gets one honest
  sentence and a button to send a new one, never a silent bounce back to sign
  in.
* **A refused send stays put.** When the mailer says no (this project allows two
  messages an hour until SMTP exists), the reset form stays on screen with the
  reason in it. Going back to the sign-in page would look like the button did
  nothing.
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

`site_url` is `http://localhost:5173` and the redirect allow list covers
`localhost` and `127.0.0.1` on the dev and preview ports, plus
`https://*.e2b.app/**`; add your production origin
before going live, or every confirmation link will bounce to the wrong host.

Going to a real origin takes three things, and the third is the one people forget:

1. **Supabase, URL Configuration.** Set `Site URL` to the production origin, and
   add both `https://your-domain/**` and the exact page the link should land on to
   `Redirect URLs`. A link whose target is not on that list is silently replaced
   with `Site URL`.
2. **The app's own hint.** Set `VITE_AUTH_REDIRECT_URL=https://your-domain/` (see
   `.env.example`). Without it, recovery and magic links come back to the page the
   visitor was on, which is usually right for a single deployment and wrong for a
   preview host that mints links other than its own.
3. **The build.** `npm run publish` bakes the value in; the served document and the
   bundle must be built together, which is why the build stamp is checked at boot.

An origin that is missing from the allow list does not fail loudly: the link
still signs nobody in, which looks exactly like a broken mailer. Check the
redirect list before suspecting SMTP.

| Setting | Needs to be | Why |
| --- | --- | --- |
| Email provider | on | both flows |
| Allow new users to sign up | on | signup |
| Confirm email | **off** on this project, **on** once a sender exists | off, signup lands in a session immediately and walks through the door; on, the *Check your inbox* screen takes over and mail must actually arrive |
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
    useAmbientAudio.js       Web Audio graph, saved mixes, sleeps with the tab by default
    useGoals.js              queue, pinned goal, streak, log
    useTheme.js              theme + persistence
    usePrefs.js              preferences + the side effects they own
  components/
    icons/index.jsx          brand mark + 14 custom glyphs (24px, 1.75 stroke)
    illustrations.jsx        empty-state drawings, same vocabulary
    Avatar.jsx               hashed identity pucks (contrast-checked ink)
    RoomChat.jsx             ephemeral chat card, invite-only rooms
    SessionSheet.jsx         length, live sprints, invite door
    SettingsSheet.jsx        name, appearance, sprint rules, sound, data, about
    ShortcutSheet.jsx        the keyboard vocabulary, on `?`
    InviteLanding.jsx        guest door screen
    KnockToast.jsx           host door bell
    Onboarding.jsx           name → room → length, shown once, after the door
    BottomSheet.jsx          sheet on phones, dialog on desktop
    RoomHeader.jsx           cover, emblem, presence, session pills
    RoomPresence.jsx         who is here, or an illustrated empty state
    TimerPanel.jsx           ring, digits, transport (design unchanged)
    ...                      AudioMixer, GoalQueue, TopNav, ThemeSwitcher, …
  lib/
    inviteCode.js            signing, parsing, verification
    realtime.js              topics, tokens, host key/id, names
    identityColor.js         FNV-1a → hue, WCAG ink selection
    storage.js               namespaced, validated localStorage
    dataTransfer.js          export, validated import, delete everything
    audioEngine.js chime.js  procedural sound
  data/rooms.js              four rooms: name, tagline, clock, capacity
  components/AuthScreen.jsx  the account surface: signup, signin, link sent, confirm, recovery
public/                      icons, manifest, OG card, service worker
public/fonts/                Spectral and Karla, woff2, latin subset (84 KB)
scripts/precompress.mjs      inline the CSS, stamp chunk imports, write brotli
docs/                        the roadmap and the QA report
```

### Storage keys

`coflow.v1:{theme, goals, mixer, room, identity, timer, onboarded, door, prefs}`, all
reads go through a validator, all writes are wrapped, and a malformed payload can
never crash hydration.

`coflow.auth` is the one key that is not ours: it is Supabase's session store,
written only when someone signs in. Clear it and you are simply a guest again.

That whole list is what Settings, Your data exports to a file, and what "Delete
everything" removes, prefix and all: keys that are not ours, like `coflow.auth`,
survive on purpose, because signing out of an account is a different decision from
clearing goals.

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

## Load performance

Measured the way a phone in a café experiences it, not the way a laptop on fibre
does: Chromium with a 4x CPU throttle, 1.6 Mbit/s and 150 ms of latency, cache
empty, loading the room after the door. Same script before and after, three runs,
the middle number quoted.

| | Before | After | |
| --- | --- | --- | --- |
| First contentful paint | 536 ms | **360 ms** | -33% |
| DOM content loaded | 1084 ms | **949 ms** | -12% |
| Load | 1091 ms | **954 ms** | -13% |
| Transferred | 132 kB | **116 kB** | -12% |
| Requests before first paint | 3 | **1** | |

Four changes, in the order they mattered:

1. **The stylesheet comes inside the document.** It is 47 kB of Tailwind output
   and 7 kB on the wire, but at 150 ms of latency the round trip costs more than
   the bytes. `npm run publish` inlines it and the render-blocking request stops
   existing. The file stays on disk, so the single-file preview still resolves.
2. **Brotli, precompressed at publish time.** `scripts/precompress.mjs` writes
   `.br` next to every asset; `serve.py` prefers it when the browser offers `br`
   and gzips on the fly for anything else. The entry bundle lands at 101 kB
   instead of 125 kB.
3. **Nothing is downloaded before it is asked for.** The sheets, setup and the
   invite landing are `React.lazy` chunks that mount on the click that opens them,
   which took 38 kB off the first download. A `Suspense` boundary around a closed
   sheet still fetches its chunk, so each one is gated behind the same flag that
   opens it. One module, one URL: the build stamps chunk imports with `?b=<build>`
   too, because two URLs for `app.js` means two copies of React and a hook error
   the moment a lazy chunk renders.
4. **The boot guard waits for `load`.** The staleness check still asks
   `/build.json` and still reloads a stale document once, but after the room is
   painted rather than in the middle of the critical path. The display font is
   preloaded; the body font is not, and arrives with the first line of text.

The long pole is now the bundle itself: 101 kB of brotli, about 720 ms of it on
this profile, which is the cost of React plus GSAP plus Supabase's realtime
client.
Splitting Supabase out already happened (it is a 34 ms dynamic import); the honest
next step, if it is ever worth it, is a smaller animation layer than GSAP.

## What would come next

A prioritised list lives in [`docs/NEXT-STEPS.md`](./docs/NEXT-STEPS.md), kept
honest as items land: what is left is the mail sender, the last accessibility and
performance edges, and the handful of product decisions still open.

## Verification

`npm run verify` runs seven browser suites against the built app (`tests/`, ~3
minutes): core flows (22), settings (22), accounts (51), security/adversarial (15),
production/serving (25), accessibility via axe-core (10) and the returning-user
pass (31). The last full pass was **176/176, 0/7 suites failing** on build
20261202122856; the detailed report with findings and residual risks is
[`docs/QA-REPORT.md`](./docs/QA-REPORT.md). `.github/workflows/verify.yml` runs the same
seven suites on every push, with Chromium only.

The returning-user suite is the newest one and the most opinionated: it presses
`2`, `T`, `G` and `?` rather than clicking, types `t2g` in a field to prove the
shortcuts stand down, presses a saved mix and reads the volumes back out of
storage, seeds three days of check-offs and asserts the week strip counts them,
downloads the export and refuses a file from another app, imports its own file
back, arms and cancels the delete, and finally checks the two delivery
guarantees: the stylesheet is inlined into the document and the bundle arrives
brotli-compressed with gzip still available behind it.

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

`tests/` needs the app running (`npm run serve`) and Chromium at `$CHROME`;
`COFLOW_URL` points the suites somewhere else. The accessibility suite bypasses the
content security policy so it can inject axe, which is the one thing a test needs
that a visitor never does; the policy itself is asserted over HTTP in the
production suite.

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
| Bundle brotli in transit (358 kB → 101 kB), gzip behind it | pass |
| Stylesheet inlined, no render-blocking CSS request | pass |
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
