# CoFlow

A body-doubling focus room: pomodoro sprints, procedural ambient audio, a small
goal queue, and quiet company from whoever else is sitting in the same room.

It works alone and it works better with someone beside you. Everything it records
stays in the browser it was recorded in. There is no database, no analytics, no
cookie banner, and no account unless you want one, which buys exactly one thing:
your name and its colour follow you to another browser.

| | |
| --- | --- |
| Status | private beta, not public launch. The reasons are in [What would come next](#what-would-come-next) |
| Stack | React 18, Vite 5, Tailwind 3, GSAP, Supabase Realtime and Auth |
| Storage | `localStorage` only. Realtime carries presence and short chat lines, never rows |
| Tests | 176 browser checks in 7 Playwright suites, plus a CI workflow |
| Ship command | `npm run publish`, served by `scripts/serve.py` |
| Deeper docs | [`docs/NEXT-STEPS.md`](./docs/NEXT-STEPS.md), [`docs/QA-REPORT.md`](./docs/QA-REPORT.md) |

## Contents

- [Quick start](#quick-start)
- [Scripts](#scripts)
- [Configuration](#configuration)
- [What it does](#what-it-does)
- [The sprint clock](#the-sprint-clock)
- [Shared rooms and presence](#shared-rooms-and-presence)
- [Invitations](#invitations)
- [Room chat](#room-chat)
- [Audio](#audio)
- [Theme and type](#theme-and-type)
- [Accounts](#accounts)
- [Local data](#local-data)
- [Offline](#offline)
- [Serving, caching and headers](#serving-caching-and-headers)
- [Performance](#performance)
- [Accessibility](#accessibility)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Using this as a starting point](#using-this-as-a-starting-point)
- [Deployment checklist](#deployment-checklist)
- [Troubleshooting](#troubleshooting)
- [Conventions](#conventions)
- [What would come next](#what-would-come-next)

## Quick start

Node 18 or newer (CI uses 20) and npm. Add Python 3.10+ and Playwright's Chromium
only if you want the browser suites.

```bash
npm install
cp .env.example .env   # optional, add your own Supabase project
npm run dev            # http://localhost:5173, hot reload
```

Without a `.env` the app still runs, alone: `isRealtimeConfigured` is false, there
are no other people in the rooms, and the interface says so rather than showing an
empty room that might be a bug. Sprints, goals, audio, themes, export and settings
all work without a network at all.

A first visit goes account page, then setup, then the room:

1. **The door.** Sign in, create an account, or `Enter as a guest`. The answer is
   remembered for this device, so this is the only time you see it.
2. **Setup.** Name, room, length. Everything is defaulted, so Continue always
   works, and it is skippable.
3. **The room.** Pick a goal, press Space, and the sprint runs.

To produce what actually ships:

```bash
npm run publish   # build, precompress, copy to static-site/, stamp the build
npm run serve     # static server for static-site on port 5173
```

Restart the server after a publish. It reads the build stamp once at boot, and a
server still holding the old stamp will make every browser reload itself once.
That is intentional, see [Serving, caching and headers](#serving-caching-and-headers).

Then the checks, with the server already running:

```bash
npm run lint
./tests/run.sh             # all seven suites, about three minutes
./tests/run.sh security    # or one suite
```

## Scripts

Every command is an npm script, and the shell scripts behind them are readable.

| Command | What it does | When |
| --- | --- | --- |
| `npm run dev` | Vite dev server on `0.0.0.0:5173` | while working |
| `npm run build` | plain `vite build` to `dist/` | to see whether it compiles |
| `npm run lint` | ESLint over `src`, zero warnings expected | before a commit |
| `npm run publish` | one build id, brotli, inlined CSS, copied to `static-site/` | the only way to ship |
| `npm run serve` | `scripts/serve.py` against `static-site/` | local production |
| `npm run publish:file` | writes `preview.html`, the whole app in one file | for `file://` viewing |
| `npm run verify` | `./tests/run.sh`, all suites | before a release |
| `npm run preview` | Vite's own preview server | rarely; `serve` is the honest one |

Underneath:

```
scripts/
  serve.py         static server: cache headers, build stamp, security headers
  serve.sh         boots serve.py against static-site
  precompress.mjs  brotli every asset and inline the stylesheet, after vite build
  make-preview.sh  one self-contained preview.html
```

`npm run publish` is the only supported way to produce the app. It pins a single
build id (`COFLOW_BUILD_ID`), so `dist/`, `static-site/` and any single-file copy
carry the same stamp and cannot drift into different versions.

`npm run publish:file` is a convenience for viewers that open a local file where
the origin is `null` and fetched modules would be blocked by CORS. It inlines the
CSS, the JS and the fonts as data URIs, drops every network hint, and is not kept
in the tree.

## Configuration

### Environment variables

All of these are build time. Vite inlines them, so changing one means rebuilding.

| Variable | Required | What it does |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | for rooms and accounts | the project URL |
| `VITE_SUPABASE_ANON_KEY` | for rooms and accounts | the publishable key. Public by design, safe in a bundle |
| `VITE_AUTH_REDIRECT_URL` | optional | where a recovery or magic link returns. Defaults to the page it runs on |

Never put a `service_role` or secret key in a `VITE_` variable. Anything with that
prefix is shipped to the browser, and that key would grant every table the project
has. There are no tables here, which is part of why the publishable key is enough.

Two more variables matter only to the build and test tooling: `COFLOW_BUILD_ID`
(pins the stamp, set by `npm run publish`) and `COFLOW_URL` (points the suites at a
different origin). `PORT` moves the served app off 5173.

One detail if you run your own project: `index.html` preconnects to the Supabase
host used during development. Change that host along with `VITE_SUPABASE_URL`, or
you will warm a connection you never use.

### Supabase project settings

Realtime needs nothing but the key. Presence and broadcast are channel features and
the project is created with them on.

| Setting | Needs to be | Why |
| --- | --- | --- |
| Email provider | on | signup and magic links |
| Allow new users to sign up | on | signup |
| Confirm email | **off** here, **on** once a sender exists | off, signup lands in a session immediately and walks through the door. On, the *Check your inbox* screen takes over and mail must actually arrive |
| Site URL / redirect URLs | your deployed origin | a link has to come back to the app |
| OAuth providers | off | not implemented, nothing to misconfigure |

`site_url` is `http://localhost:5173` on this project, and the redirect allow list
covers `localhost` and `127.0.0.1` on the dev and preview ports plus
`https://*.e2b.app/**`. Add your production origin before going live, or every
confirmation link bounces to the wrong host.

**Mail is the one thing the app cannot supply.** Supabase's built-in sender is a
test service: it delivers only to addresses on the project's own team, sends at
most a couple of messages an hour for the whole project, and answers everyone else
with `email_address_not_authorized`. Nothing in the current setup depends on it,
because confirmation is off. Turn confirmation back on only after connecting custom
SMTP under Authentication, Emails, SMTP Settings (Resend, Postmark and SES all
work), and raise the limit under Authentication, Rate Limits.

Going to a real origin takes three things, and the third is the one people forget:

1. **Supabase, URL Configuration.** Set `Site URL` to the production origin, and add
   both `https://your-domain/**` and the exact page a link should land on to
   `Redirect URLs`. A target that is not on that list is silently replaced with
   `Site URL`.
2. **The app's own hint.** Set `VITE_AUTH_REDIRECT_URL=https://your-domain/`.
   Without it, links come back to the page the visitor was on, which is right for a
   single deployment and wrong for a preview host that mints links to somewhere else.
3. **The build.** `npm run publish` bakes the value in. The document and the bundle
   must be built together, which is why the build stamp is checked at boot.

A missing origin does not fail loudly. The link simply signs nobody in, which looks
exactly like a broken mailer. Check the redirect list before suspecting SMTP.

## What it does

**Sprints**, 25 / 5 / 50 defaults, any length from 5 to 180 minutes. The clock is
driven by an absolute `endsAt` timestamp, so throttled background tabs, sleeping
laptops and dropped frames cannot desynchronise it. A running sprint is persisted
and resumes after a reload. A custom focus block scales its break to a fifth of it,
so a 90-minute sprint is never followed by a five-minute "reset".

**Ambient audio**, six channels synthesised live with the Web Audio API: brown
noise, filtered rain, cafe murmur, a fireplace with randomly scheduled crackle,
night wind with two slow LFOs, and a 40 Hz binaural beat. No audio files, no
network, unlocked on the first gesture.

**Background ambience**, off by default: one switch in Settings, Sound, keeps the mix
playing while CoFlow sits in another tab, until you mute it. The default is
deliberately the opposite, because sound from a page nobody is looking at reads as
a bug and a laptop in a bag should not keep a fire going. The crackle is queued a
second and a half ahead on the audio clock rather than fired from a timer, because
hidden tabs clamp timers to about a second and the earlier version turned into a
metronome. The mix also registers a media session, so the machine's own widget shows
"CoFlow ambience" with a working pause. Phones stop it when you leave the app,
closing the tab ends it, and the setting says so rather than promising something
Safari cannot do.

**Cues**, seven short tones from the same oscillator bench: sprint end, goal
checked, sprint start, pause, resume, a knock at the door, and someone joining. The
palette follows the theme, so Midnight, Matcha and Paper each sound like themselves.
Three switches in Settings decide which families speak.

**Micro-goals**, one pinned focus at a time, a queue, a daily streak, and a log.
80 characters, plain text, sanitised, stored locally.

**Three themes**, Midnight, Matcha, Paper. Each is a set of CSS variable triples, so
switching is one attribute change plus a colour transition.

**Shared rooms**, Supabase Realtime presence on a per-room topic. Peers see each
other's clocks and can follow any live sprint. An empty room looks empty: there are
no invented people in it, and the card says "waiting for company" rather than
filling the space with strangers.

**Room chat**, invite-only rooms only, under the room name. Ephemeral by
construction: text rides the room's own broadcast channel, nothing is stored, and
closing the door takes the conversation with it.

**Settings**, one sheet that decides how CoFlow *starts*: display name, theme and a
less-motion switch, the default focus length and what a break does, which cues make
a sound, whether ambience outlives the tab, and what is stored versus shared.
Changes save on interaction, there is no Save button to forget, and each section has
its own Reset. It deliberately does not duplicate the theme switcher or the volume
sliders, which stay where you reach for them mid-sprint.

**A keyboard layer.** `Space` runs the sprint, `1` to `4` pick a room, `T` walks the
themes, `G` puts the cursor in the goal field, `C` toggles room chat, `,` opens
settings and `?` lists all of it. Every shortcut stands down while you type in a
field and while a sheet or the account page is open, because a shortcut that fires
in a text box is a bug.

**Saved mixes.** Three arrangements (Quiet room, Rain and fire, Deep focus) are one
press away in the mixer. They write volumes, the sliders stay where you leave them,
and the mix persists as it always did.

**A week strip.** The streak says how long, which is a claim. The seven-day strip on
the focus card says how it has actually gone, oldest day first, counted from the
same log the streak is, and described in full for a screen reader.

**Your data, out and back in.** Settings, Your data exports everything this browser
holds as one readable JSON file, imports it back after validating the signature and
version, and can delete it all behind a two-press confirmation that offers "Keep it"
in between. The file never contains a password or a session.

**An offline shell.** A service worker caches the document, the bundle and the icons
under a cache named for the build, and `/build.json` is never cached because it is
the one thing whose whole job is to be current.

## The sprint clock

`src/hooks/usePomodoro.js` owns all timing. Components only render what it returns,
so the ring, the digits and the tab title cannot disagree.

```
status: idle | running | paused | complete
modes:  focus 25 min   short 5 min   deep 50 min
length: 5 to 180 minutes, presets 15 / 25 / 50
state:  { modeId, minutes, endsAt, remainingMs, status }
```

The rule that makes it survive real life: **remaining is always computed from
`endsAt` and `Date.now()`**, never by decrementing a counter. A tick every 200 ms
only exists to repaint. When the tab is hidden, the timers are clamped, and when the
machine sleeps nothing runs at all, the first tick after waking recomputes the truth
and the clock is correct to the second. Coming back from a sleep that outlasted the
sprint shows it finished, not a countdown that resumes from where it was left.

The running sprint is written to `coflow.v1:timer` and validated on read, so a
reload resumes the same clock instead of quietly losing a 50-minute block. A sprint
adopted from a peer keeps that peer's length and `endsAt`, which is why two people
following the same sprint finish on the same second.

Break length follows `breakRule`: `auto` gives a fifth of the focus block clamped to
3 to 15 minutes, `fixed` keeps whatever you chose. A finished focus block rolls into
its break only if you asked for that in Settings.

## Shared rooms and presence

Rooms are topics, not lists of people. Everyone who opens the same room joins the
same channel, so whoever is actually there is who you see.

| Topic | Purpose |
| --- | --- |
| `coflow:room:<roomId>` | a public room |
| `coflow:room:<roomId>:<secret>` | an invite-only room, 96-bit secret |
| `coflow:door:<hostId>` | where guests knock, one per host tab |
| `coflow:knock:<guestId>` | where the host answers, one per guest tab |

Each tab also has a session id: a 128-bit token in `sessionStorage`. Presence is
tracked under it, so two tabs in one browser are two people.

The presence payload is small on purpose:

```js
{ name, task, state, modeId, minutes, sprintEndsAt }
```

Nothing else leaves the tab. Every field is sanitised and clamped on arrival rather
than trusted: names go through `sanitizeDisplayName`, tasks through `sanitizeGoal`,
`state` must be one of `focusing`, `break`, `checked`, `modeId` must be one of the
three known modes, minutes are clamped to 5 to 180, and the array is capped at 40
peers. A peer that sends nonsense is rendered as a quiet guest, never as markup.

Sprints are announced as a broadcast (`sprint` with `minutes` and `endsAt`) and
expire after nine seconds, so the banner asking whether to join is tied to something
that just happened rather than to a stale row. At most five live sprints are offered
at once.

If Supabase is unconfigured or unreachable, the room falls back to local: everything
except other people keeps working, and the connection state in the header says
`local` or `offline` instead of showing a spinner forever.

`?debug=1` exposes `window.__coflow` with topic, status, peers, door and guest state.
It is a test surface, not a feature.

## Invitations

A host mints a signed, expiring invite, a guest knocks, and the host lets them in.
The room then lives on a topic only admitted guests know.

```
invite  = base64url(payload) + "." + HMAC-SHA256(hostKey, base64url(payload))[0..16]
payload = { v, r: roomId, rn: roomName, h: hostId, hn: hostName,
            d: minutes, s: startsAt, e: expiresAt, n: nonce }
```

- `hostKey` (256-bit) and `nonce` live in the host tab's `sessionStorage`. Closing
  the tab invalidates every link it minted.
- `hostId` is a 128-bit per-tab id embedded in the link, so a guest knows which door
  to knock on.
- The host verifies signature, current nonce and expiry before showing a knock. A
  guest cannot extend the expiry, change the length or move the start time, because
  all of it is inside the signature.
- On approval the host sends the guest the topic secret, and the room moves to
  `coflow:room:<roomId>:<secret>`. Holding the secret is membership, so the topic
  itself is the capability.
- Rotate mints a new nonce and a new topic secret, then re-admits everyone already
  inside. Old links stop verifying, and anyone not re-admitted is outside a channel
  that no longer exists. End tells everyone to leave and returns the host to the
  public room.

There is no key material to leak because there is nowhere to store it, but that is
also the cost:

| Property | Enforced? |
| --- | --- |
| Link expiry | yes, inside the signature, checked before the door opens |
| Payload tampering (length, start time) | yes, signature |
| Stale links after rotation | yes, nonce plus a re-keyed topic |
| Kicking everyone at once | yes, rotation |
| Kicking one admitted guest | no, rotate instead. The guest already holds a secret |
| Single-use links | no, that needs a database |
| A guest re-sharing the topic secret | no, but rotation cuts them off |

## Room chat

Room chat appears only when the room is behind a door, because anyone can open a
public room and a stranger's line would outlive them.

- Transport is the room's own channel: `broadcast` event `chat` with `{ name, text }`.
- Nothing is written down. No table, no history to rejoin, nothing to moderate later.
- Limits: 240 characters, five lines per ten seconds, 500 ms between sends, list
  bounded at 60 messages. The rate limits apply to typing, not to receiving, so a
  hostile peer cannot lock your input, and the bounded list protects you anyway.
- Text is sanitised on the way in and again on arrival, and is rendered as text, never
  as markup. Links are not linkified.
- `C` toggles it, the pill under the room name opens it, and it is a card in the left
  column rather than an overlay, because a floating panel covers the clock.

## Audio

Six channels, all synthesised. There is no audio file in the repository.

| Channel | Sound |
| --- | --- |
| `brown` | warm low hum, easy to disappear into |
| `rain` | pink noise, filtered and slowly breathing |
| `cafe` | distant murmur, cups and low talk |
| `fire` | low embers and an occasional crackle |
| `wind` | slow gusts against a night window |
| `binaural` | 200 Hz left, 240 Hz right, a 40 Hz beat |

Graph shape: one `AudioContext`, a shared master gain into a limiter, and a channel
gain behind its own filters (low-pass, band-pass and high-pass, plus two slow LFOs on
the wind). Each noise channel is six seconds of generated buffer, looped, which is
long enough that the loop point is not audible and far cheaper than synthesising
samples forever. The fireplace is the exception: it schedules short filtered bursts
with a 40 to 90 ms envelope, so nothing there repeats.

Volumes live from 0 to 100, default 32 on brown and 0 everywhere else, and are
validated on read.

Cues are separate from ambience and quieter by default. Each one has its own voice
table in `src/lib/chime.js` (a resolving major triad for the end of a sprint, two
falling notes for a knock) and a theme transform that transposes it and moves the
low-pass corner. Three preference switches group them: session, goal, interface.

Audio only starts after a gesture, because browsers require it. Nothing about the
rest of the app depends on the context existing; `playChime` returns quietly when
audio is unsupported or still locked.

## Theme and type

Colour is a set of CSS variables declared as `R G B` triples, which lets Tailwind
compose alpha over them (`bg-surface/60`) while a theme swap stays a single
attribute change on `<html>`.

| Theme | Personality |
| --- | --- |
| `midnight` | obsidian calm, indigo accent, amber highlight |
| `matcha` | organic moss, lime accent, warm gold |
| `paper` | editorial ink on off-white, burnt orange accent |

`src/themes/themes.js` holds the metadata the UI needs (labels, swatches, browser
chrome colour). The colours themselves are in `src/index.css`.

Two faces, both self hosted, no font CDN and no flash of an unstyled heading:

| Face | Where | Licence |
| --- | --- | --- |
| **Spectral** 400 and italic | headlines, the name you type, statements | SIL Open Font Licence 1.1 |
| **Karla** 400 and 700 | labels, fields, buttons, captions | SIL Open Font Licence 1.1 |

Four woff2 files, 84 KB together, latin subset. The rest of the interface keeps the
system stack, so the serif reads as a deliberate voice rather than a theme applied
to everything.

## Accounts

CoFlow works without an account exactly as it did before accounts existed. Signing
in buys one thing, and the account surface repeats that sentence instead of
implying more:

| | Without an account | With an account |
| --- | --- | --- |
| Start a sprint, join a room | yes | yes |
| Goals, streak, week strip | on this device | on this device |
| Theme, mixer levels, preferences | on this device | on this device |
| Invite a friend, let them knock | yes | yes |
| Your name and avatar colour elsewhere | no | **yes** |
| Password reset by email | not applicable | yes, once a sender exists |

**The account page is the front door, not a wall.** A new visitor lands on it, and
`Enter as a guest` sits in the header and at the foot of the page. Either answer
records the decision for this device (`coflow.v1:door`), so the second visit goes
straight to the room. Setup follows the door, and an invite link skips both, because
a link from a friend should never meet an account form.

What exists in the Supabase project is the auth record itself: email, hashed
password, `display_name` in `user_metadata`, and no tables at all.

- **Two ways in**, email and password, or a one-time magic link.
- **Confirm email is off on this project**, so a fresh signup is signed in on the
  spot. The *Check your inbox* screen and its resend are still implemented and take
  over the moment confirmation is switched back on.
- **Magic links and reset links are PKCE.** They only complete in the browser that
  asked. Opening a reset link on a phone from a desktop request fails by design, and
  the app says so instead of showing a form that cannot save.
- **Password reset, end to end.** Sign in, Forgot password, an address, and the link
  comes back to the page that asked. Implicit links carry `#access_token=...&type=recovery`,
  while PKCE links carry a bare `?code=` that looks exactly like a magic link, so the
  browser notes when it asked for a reset and treats a code that lands within two
  hours as one. The token is captured before React mounts, taken out of the address
  bar and the history, traded for a session, and only then does the password form
  appear.
- **A refused send stays put.** When the mailer says no, the form stays on screen
  with the reason in it, because going back would look like the button did nothing.
- **The profile behind the account button.** Signed in, that button opens your page
  rather than a sign-in form: the name you are known by, the address and whether it
  is confirmed, when the account started, an editable display name, sign out, and a
  password link with the honest result when the project's mailer refuses. Signed out
  it is still the door. A recovery link still wins, because choosing a password
  cannot wait.
- **A generated name is fair game.** If your name is still the auto-made `Guest 4F2`,
  signing in replaces it with your account name. A name you typed yourself is never
  overwritten.
- **Signing out** keeps your local identity. You go back to being a guest with the
  same name, not a stranger.

If you would rather not have accounts at all: delete `src/hooks/useAuth.js`,
`src/components/AuthScreen.jsx`, `src/components/ProfilePanel.jsx` and the three call
sites (`TopNav`'s account button, the account row in `SettingsSheet`, `openAuth` in
`App.jsx`). The room never imported anything else from them.

## Local data

Everything lives under one namespace, `coflow.v1:`, and every read goes through an
explicit validator. A malformed payload, a truncated write or a value edited by hand
lands on defaults instead of crashing hydration.

| Key | Contents |
| --- | --- |
| `coflow.v1:theme` | the chosen theme id |
| `coflow.v1:goals` | queue, pinned goal, streak and log |
| `coflow.v1:mixer` | six volumes and the mute flag |
| `coflow.v1:room` | the room you were last in |
| `coflow.v1:identity` | your name and the guest id |
| `coflow.v1:timer` | the running sprint, so a reload resumes it |
| `coflow.v1:onboarded` | whether setup has been seen |
| `coflow.v1:door` | whether this device has answered the account page |
| `coflow.v1:prefs` | every preference, as one object |

`coflow.auth` is the one key that is not ours: it is Supabase's session store,
written only when someone signs in. Clear it and you are simply a guest again.

Preferences are one object rather than five keys, so there is one parse and one
failure mode:

```js
{ chimeSession: true, chimeGoal: true, chimeInterface: true,
  breakRule: 'auto',            // 'auto' | 'fixed'
  autoStartBreaks: false, reduceMotion: false, keepPlaying: false }
```

Its validator coerces booleans, rejects unknown enums (a `breakRule` of
`the-floor-is-lava` becomes `auto`) and drops prototype-polluting keys. The suite
asserts that a corrupt payload lands on defaults with no console noise.

`sessionStorage` holds three more things, all of which die with the tab: the host id,
the host key, and the guest's view of a door. That is the whole point of putting them
there.

### Export, import, delete

`buildExport()` writes one readable file:

```json
{
  "app": "coflow",
  "version": 1,
  "exportedAt": "2026-11-29T09:12:44.001Z",
  "data": { "theme": "midnight", "goals": { }, "prefs": { } }
}
```

Import validates before touching a single key: it must be JSON, under 512 KB, carry
the `coflow` signature, be a version this build understands, and contain at least one
key this app owns. Anything else is refused with a sentence. Delete removes every
`coflow.v1:` key and nothing else, so `coflow.auth` survives on purpose, because
signing out of an account is a different decision from clearing goals.

## Offline

`public/sw.js` caches the document, the bundle and the icons under a cache named for
the build. Coming back without a network gives you the room instead of a dinosaur, a
new deploy replaces the cache in one step, and `/build.json` is never cached because
its whole job is to be current.

What offline does not do: presence and chat need the channel, so a room full of
people the network cannot reach looks empty. That is the honest behaviour, and the
header says `offline` rather than leaving you to guess.

## Serving, caching and headers

`serve.py` exists instead of `python3 -m http.server` for one reason: **an update that
does not show up.** A served page has to be correct even when something between the
app and the browser is holding an old copy.

| Defence | What it buys |
| --- | --- |
| `Cache-Control: no-store` on HTML and every unhashed file | a proxy or browser cannot pin the document |
| stable entry names (`/assets/app.js`, `/assets/app.css`), served `no-store` | even a pinned document points at a file that exists and holds the newest code |
| asset URLs carry `?b=<build>` | every deploy has a URL no cache has seen, so a stale bundle cannot be served under a stable name |
| `CDN-Cache-Control` and `Surrogate-Control: no-store` | edges that ignore plain `Cache-Control` obey these |
| `index.html` compares its stamp with `/build.json` and reloads once | a stale document notices it is stale instead of looking like a missing feature |
| the bundle compares its compiled id with the document's stamp and reloads once | a fresh document with a stale bundle reconciles |
| `/assets/index-<old-hash>.js` is remapped to `app.js` | a document cached before the switch to stable names still boots |
| `X-CoFlow-Build: app.js/<stamp>` on every response | you can prove which build a browser is rendering without devtools |
| SPA fallback for extension-less paths | deep links and the invite route work on a hard refresh |

It also sends the response headers a static host should send and a file server never
does: a `Content-Security-Policy` with no `unsafe-inline` in `script-src` (the two
inline guards in `index.html` are hashed at boot, so the policy follows the document),
`connect-src` limited to Supabase over `https` and `wss`, `frame-ancestors` naming
only this origin and the preview host, HSTS, `Permissions-Policy` denying every
device, and `Cross-Origin-Opener-Policy`. The production suite asserts each of them.

If you deploy behind Nginx, Vercel or Cloudflare, copy the same block into that
config. It is `content_security_policy()` in `scripts/serve.py`, and the inline hashes
have to be recomputed per build, which is why the server does it rather than the
build.

## Performance

Measured the way a phone in a cafe experiences it, not the way a laptop on fibre
does: Chromium with a 4x CPU throttle, 1.6 Mbit/s and 150 ms of latency, empty cache,
loading the room after the door. Same script before and after, three runs, the middle
number quoted.

| | Before | After | |
| --- | --- | --- | --- |
| First contentful paint | 536 ms | **360 ms** | -33% |
| DOM content loaded | 1084 ms | **949 ms** | -12% |
| Load | 1091 ms | **954 ms** | -13% |
| Transferred | 132 kB | **116 kB** | -12% |
| Requests before first paint | 3 | **1** | |

Four changes, in the order they mattered:

1. **The stylesheet comes inside the document.** It is 47 kB of Tailwind output and
   7 kB on the wire, but at 150 ms of latency the round trip costs more than the
   bytes. `npm run publish` inlines it and the render-blocking request stops
   existing. The file stays on disk, so the single-file preview still resolves.
2. **Brotli, precompressed at publish time.** `scripts/precompress.mjs` writes `.br`
   next to every asset, `serve.py` prefers it when the browser offers `br`, and
   gzips on the fly for anything else. The entry bundle lands at 101 kB instead of
   125 kB.
3. **Nothing is downloaded before it is asked for.** The sheets, setup and the invite
   landing are `React.lazy` chunks that mount on the click that opens them, which
   took 38 kB off the first download. Each one is gated behind the same flag that
   opens it, because a `Suspense` boundary around a closed sheet still fetches its
   chunk. Chunk imports carry `?b=<build>` too: two URLs for `app.js` would mean two
   copies of React and a hook error the moment a lazy chunk renders.
4. **The boot guard waits for `load`.** The staleness check still asks `/build.json`
   and still reloads a stale document once, but after the room is painted rather than
   in the middle of the critical path.

The long pole is now the bundle: 101 kB of brotli, about 720 ms of it on this
profile, which is the cost of React plus GSAP plus Supabase's realtime client.
Splitting Supabase out already happened (a 34 ms dynamic import). The honest next
step, if it is ever worth it, is a smaller animation layer than GSAP.

## Accessibility

- Skip link, landmarks, and a focus trap in every sheet, with focus restored to
  whatever opened it.
- `focus-visible` rings everywhere, never removed, and every touch target at least
  44 px.
- All motion goes through GSAP timelines that are skipped under
  `prefers-reduced-motion: reduce`, and the Settings switch honours the same choice on
  top of the OS setting.
- `aria-live` announcements are restricted to the final five minutes of a sprint, so
  a screen reader is not narrating a clock for 50 minutes.
- Mixer sliders expose `aria-valuetext` ("Rain, 40 percent") rather than a bare number.
- Every icon-only control has an accessible name that contains its visible text.
  The name-change control reads "Your display name is Ada. Change it." while showing
  *You: Ada*, which is why axe's `label-content-name-mismatch` rule passes.
- Avatar ink is chosen by relative luminance against the hashed gradient, so initials
  clear AA on all three themes.
- The week strip is described in full text for a screen reader, not just drawn.

Axe reports **zero** violations, not even a minor one, on the account screen, the
room in all three themes, the profile page, setup, the settings dialog and the session
sheet.

## Testing

Seven suites, all real browser runs against the built app. `./tests/run.sh` starts
each one, prints a per-suite handoff and a failed count, and exits non-zero if
anything fails.

| Suite | File | Checks | Covers |
| --- | --- | --- | --- |
| Core | `tests/core.py` | 22 | first visit, the door, setup, rooms, invites, presence, following a sprint, resume after reload |
| Settings | `tests/settings.py` | 22 | the sheet, focus trap, rename, theme and motion persistence, break rules, chime off, corrupt prefs |
| Accounts | `tests/auth.py` | 51 | signup, sign in, wrong password, magic link, recovery, refused send, the profile page |
| Security | `tests/security.py` | 15 | tampered invites, expired links, rotation, markup in names and goals, storage poisoning |
| Production | `tests/production.py` | 25 | headers, cache policy, build stamp, brotli, inlined CSS, no em dashes, audit |
| Accessibility | `tests/a11y.py` | 10 | axe-core over seven views, focus order, announcements |
| Returning user | `tests/power.py` | 31 | shortcuts, saved mixes, week strip, export, import, delete, delivery guarantees |

Last full pass: **176/176, 0/7 suites failing** on build `20261202122856`. The
detailed report, with findings and residual risks, is
[`docs/QA-REPORT.md`](./docs/QA-REPORT.md).

Practical notes:

- The suites need the app running (`npm run serve`) and Chromium. `CHROME` points at
  the binary, `COFLOW_URL` at the origin, default `http://127.0.0.1:5173/`.
- The accessibility suite injects axe, which the CSP correctly blocks, so it starts
  the page with `bypass_csp=True`. That is the one thing a test needs and a visitor
  never gets, and the policy itself is asserted over HTTP in the production suite.
- The accounts suite never creates a user. Failure paths run against the real project
  because they write nothing, and success paths answer Supabase's endpoints locally
  (`**/auth/v1/token*`, `**/auth/v1/user*`), so the form is exercised for real.
- Restart the server after `npm run publish`. It holds the stamp from boot, and a
  stale stamp makes the browser reload mid-test.

Several checks are house rules rather than features. The production suite
decompresses the shipped bundle and fails on a single em dash or en dash, asserts that
the header theme picker shows no options until it is pressed and folds away after a
choice, and the settings suite asserts that six ambience channels are listed and that
no stock flame or sparkle icon survives on the room.

`.github/workflows/verify.yml` runs lint, publish, serve and all seven suites on every
push and pull request, Chromium only, and keeps the server log if a suite fails.

## Project layout

```
src/
  main.jsx                   entry: captures a recovery token before React mounts
  App.jsx                    composition root: flows, doors, onboarding, sheets, keys
  index.css                  theme variables, base layer, print and boot styles
  hooks/
    usePomodoro.js           drift-free sprint engine, modes, resume
    useRealtimeRoom.js       presence, live sprints, chat transport
    useSupabaseClient.js     one lazy client for every consumer
    useAuth.js               optional accounts: signup, signin, magic link, reset, signout
    useRoomDoor.js           useInviteHost and useInviteGuest, the knock protocol
    useAmbientAudio.js       audio graph, saved mixes, sleeps with the tab by default
    useGoals.js              queue, pinned goal, streak, log
    useTheme.js              theme and persistence
    usePrefs.js              preferences and the side effects they own
  components/
    AuthScreen.jsx           the account surface: signup, signin, link sent, confirm, recovery
    ProfilePanel.jsx         what the account button shows once you are signed in
    Onboarding.jsx           name, room, length, shown once, after the door
    InviteLanding.jsx        guest door screen
    KnockToast.jsx           host door bell
    RoomHeader.jsx           cover, emblem, connection state, session pills
    RoomPresence.jsx         who is here, or an illustrated empty state
    RoomSelector.jsx         four rooms as thumb-scrollable tabs
    RoomChat.jsx             ephemeral chat card, invite-only rooms
    SprintSyncBanner.jsx     "someone started a sprint, join them?"
    TimerPanel.jsx           hero card: mode switch, ring, digits, transport
    TimerRing.jsx            the progress arc, driven by GSAP quickTo
    SessionSheet.jsx         length, live sprints to follow, the invite door
    SettingsSheet.jsx        name, appearance, sprint rules, sound, data, about
    ShortcutSheet.jsx        the keyboard vocabulary, on ?
    AudioMixer.jsx           master toggle, six channels, three saved mixes
    GoalQueue.jsx            the queue with one pinned active goal
    ActiveGoalSpotlight.jsx  the single thing you are doing right now
    IdentityChip.jsx         your display name, editable in place
    TopNav.jsx               sticky header: brand, room state, streak, account, theme, settings
    ThemeSwitcher.jsx        the swatch menu and the inline list
    MobileControlBar.jsx     thumb-reachable transport once the hero scrolls away
    OfflineBanner.jsx        honest network state, without blocking anything
    BottomSheet.jsx          sheet on phones, dialog on desktop, one implementation
    ErrorBoundary.jsx        a themed recovery card instead of a blank page
    Avatar.jsx               hashed identity pucks with contrast-checked ink
    icons/index.jsx          brand mark and the custom glyph set, 24 px, 1.75 stroke
    illustrations.jsx        empty-state drawings, same vocabulary
  lib/
    storage.js               namespaced, validated localStorage
    prefs.js                 preference shape, defaults, validator
    sanitize.js              text limits, markup stripping, clamping
    dataTransfer.js          export, validated import, delete everything
    realtime.js              topics, tokens, host key and id, names, initials
    inviteCode.js            signing, parsing, verifying
    recovery.js              reset intent, PKCE arrival capture
    identityColor.js         FNV-1a to hue, WCAG ink selection
    audioEngine.js           the Web Audio graph
    chime.js                 cue voices and theme transforms
    id.js                    safe ids
    time.js                  day keys and duration formatting
  data/rooms.js              four rooms: name, tagline, clock, capacity
  themes/themes.js           palette metadata: labels, swatches, chrome colour
public/                      icons, manifest, OG card, service worker
public/fonts/                Spectral and Karla, woff2, latin subset
tests/                       seven Playwright suites and a shared harness
scripts/                     serve.py, precompress.mjs, make-preview.sh
docs/                        the roadmap and the QA report
```

There is no client router. The app is one screen with state, plus an invite query
parameter, and a single-file build that has to work from `file://`.

## Using this as a starting point

The parts worth taking are the ones that are hard to get right and easy to copy:

- **`scripts/serve.py`**, the cache and staleness defence, which applies to any
  static app that ships often.
- **`usePomodoro.js`**, the `endsAt` rule, which is the difference between a timer
  that is right and one that drifts.
- **`storage.js` and `prefs.js`**, validated reads with defaults, which turn every
  corrupt-localStorage bug into a non-event.
- **`inviteCode.js` and `useRoomDoor.js`**, capability links over a channel with no
  database. The threat model table above is the whole design.
- **`tests/`**, which is plain Playwright and asserts the product's house rules, not
  just the happy path.

Keep the `.env` out of git and the `service_role` key out of the bundle, and it is
yours.

## Deployment checklist

1. `npm ci`
2. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_AUTH_REDIRECT_URL` for
   the production origin.
3. In Supabase, set `Site URL` and add the redirect URLs. Confirm email stays off
   until SMTP exists.
4. `npm run lint`
5. `npm run publish`
6. Serve `static-site/` with the header block from `scripts/serve.py`, or copy that
   block into your host's config.
7. `COFLOW_URL=https://your-domain/ ./tests/run.sh` against the deployed build.
8. Check `X-CoFlow-Build` matches the stamp you just built.
9. Load it once on a real phone, with the sound on, and start a sprint. Phone audio
   is the one thing no suite here can fully vouch for.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| The app looks unchanged after a deploy | the server is holding an old stamp | restart `./scripts/serve.sh` |
| A reload happens once right after a publish | the build guard working | nothing, it is intended |
| Rooms show nobody, ever | no env vars, or Supabase unreachable | check `.env`, then the connection state in the header |
| A magic link signs nobody in | the origin is missing from the redirect list | add it in Supabase, then send a new link |
| Mail never arrives | built-in sender, two messages an hour, team addresses only | connect SMTP |
| `email_address_not_authorized` | same | same |
| A reset link opens on the wrong device and fails | PKCE links only complete where they were requested | ask for a new link on that device |
| Chat is missing | the room is public | chat is invite-only by design |
| Chat messages do not cross tabs | offline, or no realtime | nothing to fix locally |
| `no app at ...` from the suites | the server is not running | `npm run serve` |
| Playwright cannot find the browser | `CHROME` unset or shared libraries missing | set `CHROME`, and export `LD_LIBRARY_PATH` for the Chromium build |
| axe is blocked when a suite runs | the CSP doing its job | the a11y suite already bypasses it |
| `localStorage` throws in a viewer | opaque origin on a `file://` page | use `npm run publish:file`, which shims a memory store |

## Conventions

These are enforced, not suggested. The production suite greps the shipped bundle for
the dash rule, and the rest are checked in review.

- **No em dashes and no en dashes**, in code, comments, docs or copy. Commas,
  parentheses and full stops do the work.
- **Comments are plain, short and professional**: one or two lines, reason first,
  normal capitalisation. If a comment only restates the code, delete it.
- **Sanitise at every edge.** Anything typed, anything from a channel, anything from
  storage goes through `lib/sanitize.js` or a validator before it is stored or shown.
- **Render text, never markup.** React already escapes; the sanitiser is depth.
- **Validate on read, not on trust.** Every stored value has a validator and a
  default, and an invalid one is treated as absent.
- **No invented data.** An empty room is empty, an unknown peer is a quiet guest, and
  a mailer that refuses is reported rather than papered over.
- **State that must match the clock is stored as a timestamp**, never as a countdown.

## What would come next

The honest verdict is **private beta yes, public launch no**. What is missing is not
polish:

1. **A real mail sender**, then confirmation back on. `smtp_host` is null, so magic
   links and password resets cannot reach a stranger.
2. **A production origin** in Supabase's URL configuration and
   `VITE_AUTH_REDIRECT_URL`, or every link bounces to localhost.
3. **The same headers on the real host**, copied from `serve.py`.
4. **A stronger password policy** than the 8-character minimum, once mail exists to
   make resets reliable.
5. **Phone audio tested on real hardware**, iOS Safari in particular, where the
   context suspends on lock and the media session behaves differently.

Smaller items, ordered, live in [`docs/NEXT-STEPS.md`](./docs/NEXT-STEPS.md) and are
kept current as things land.

## Licence

Application code here is unlicensed for now: it is not published for reuse. The two
typefaces ship under the SIL Open Font Licence 1.1, which is what their files say,
and that licence travels with `public/fonts/`. Lucide's icons are ISC licensed. Check
`npm audit --omit=dev` before shipping; it reports zero vulnerabilities at this
commit.
