# Next steps for CoFlow

Written after the production push on build `20261201124133`. Everything here is
ordered by what would embarrass you first, not by what is most fun to build. Each
line says where it touches and roughly what it costs.

No em dashes. House rule.

---

## P0, before you invite anyone

**1. Connect a real sender, then turn confirmation back on.**
Nothing sends mail today: `smtp_host` is null, so Supabase's built-in test mailer
sits there refusing everyone but your own team at two messages an hour. Signup
works because confirmation is off, but magic link and password reset do not, and
the account surface still offers a magic link button. Resend, Postmark or SES,
then raise Authentication, Rate Limits. Effort: an hour, mostly DNS.
*Where:* Supabase dashboard, `src/lib/../hooks/useAuth.js` (nothing to change if
you leave confirmation off).

**2. Add password reset before real users have passwords.**
`resetPasswordForEmail` is not called anywhere in the app. Right now a user who
forgets their password has no path at all, and an account with no recovery is a
support ticket waiting. The recovery email template is already configured on the
project, so this is UI plus one auth call. Effort: half a day.
*Where:* `AuthScreen.jsx` (a "Forgot password" link in signin), `useAuth.js`, and
a `PASSWORD_RECOVERY` handling branch when Supabase redirects back.

**3. Point the project at your production origin.**
`site_url` is `http://localhost:5173` and the allow list covers local ports plus
`https://*.e2b.app/**`. The first deploy to a real domain will bounce every
confirmation and magic link to the wrong host. Effort: five minutes.
*Where:* Supabase, Authentication, URL Configuration.

**4. Decide what an account actually buys.**
Today it buys a name and a colour. Goals, streak, ambience and preferences stay
in `localStorage`, so signing in on a second device gives you a nicer header and
an empty queue. Either say that in one line on the door, or add
`profiles`/`goals` tables with row level security and sync them. Effort:
one line of copy, or a week of careful work.
Consequence: the no-tracking promise in the README changes if you sync. Say so
there at the same time.

**5. Put the suites on a leash.**
There is no `.github/`. The six browser suites take about two and a half minutes
and have already caught real regressions this week (the Escape layering, the
theme picker in the header, the door). Effort: an afternoon, once.
*Where:* a workflow that runs `npm ci`, builds, runs `./serve.sh` in the
background, then `./tests/run.sh`; Chromium is the only heavy dependency.

---

## P1, quality you will feel

**6. Stop the audio when the tab is hidden.**
Nothing listens for `visibilitychange`, so a hidden tab keeps every oscillator,
both LFOs and the fireplace crackle scheduler running. Battery, and a laptop that
gets warm in a bag. Suspend the graph on hide, resume on return with a short
fade, and leave a playing sprint's clock alone. Effort: two hours.
*Where:* `src/hooks/useAmbientAudio.js`, `src/lib/audioEngine.js`.

**7. An offline shell.**
The manifest exists but there is no service worker, so a reload on a train is a
blank page even though the timer design assumes it keeps running. Cache
`app.js`, `app.css` and the four woff2 files behind the build stamp you already
have in `/build.json`, and let the staleness guard do the rest. Effort: a day,
including the honest update prompt.
*Where:* new `public/sw.js`, registration in `main.jsx`.

**8. Take your data with you.**
Everything lives in one device's `localStorage` and the only way to move it is to
type it again. An export that writes one JSON file (prefs, goals, streak log,
room) and an import that validates it, plus a "delete everything" button, is
cheap and makes the privacy promise concrete rather than rhetorical. Effort: a
day.
*Where:* `src/lib/storage.js`, a section in Settings.

**9. A keyboard layer, not one shortcut.**
Space and `,` are the whole vocabulary. Rooms `1` to `4`, `T` to cycle the theme,
`G` to jump to the goal field, and `?` for a cheat sheet dialog would make the app
feel owned by the people who use it daily. Effort: half a day, plus tests.
*Where:* the shortcut effect in `App.jsx`.

**10. Presets in the mixer.**
Six sliders is the right control surface and the wrong thing to dial every time
you sit down. Two or three saved mixes ("Rain and fire", "Quiet room") stored in
prefs would make the new channels actually get used. Effort: half a day.
*Where:* `useAmbientAudio.js`, `AudioMixer.jsx`, `prefs.js`.

**11. A week, honestly measured.**
The check-off log is already in storage; a seven day strip beside the streak says
what the number means without turning focus into a game. No badges, no confetti.
Effort: half a day.
*Where:* `ActiveGoalSpotlight.jsx`, `useGoals.js`.

**12. One real phone run.**
The 320 px overflow sweep is green, but safe-area insets under the fixed bottom
bar, the iOS keyboard pushing the door form, and thumb reach on the mixer have
only been checked in Chromium at emulated sizes. Effort: an hour with a device.
*Where:* `MobileControlBar.jsx`, `index.css` (`env(safe-area-inset-bottom)`).

---

## P2, worth considering later

**13. Quiet mode.** The simulated cast is charming and occasionally distracting.
One switch that empties the room of strangers, keeping your own presence, would
suit deep work days. The "demo peers" badge already tells the truth.

**14. A sprint recap.** When a block ends: the focus you held, the minutes, the
streak, in the same paper type as the door, with a save-as-image. Shareable
without being a leaderboard.

**15. Room material for sound.** Themes already retune the cues. Rooms could go
one step further: a library chime quieter than a studio one, so the room you are
in is audible in a way you cannot quite name.

**16. Start together.** Hosts can invite, approve and end. A "start now" that
offers the whole room a synchronised sprint is the natural next move, and the
sprint sync banner already knows how to follow one.

---

## Two decisions still open

* **The door on a return visit.** Today it is answered once per device. If you
  want it every reload, it is one line in `App.jsx`; the trade is a guest who
  only wants the timer seeing a form each morning.
* **Guests and the streak.** A guest who later signs in keeps their local streak,
  which is right, but it is not travel. Deciding item 4 decides this too.
