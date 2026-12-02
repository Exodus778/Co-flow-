# Next steps for CoFlow

Rewritten on build `20261202063711`, after items 2 to 12 landed and after the
optional background ambience switch. Everything here is ordered by what would
embarrass you first, not by what is most fun to build. Each line says where it
touches and roughly what it costs.

**Done since the first draft:** password reset (sign in, Forgot password, link,
choose a new password); the production origin documented in the README and
`.env.example`; what an account buys stated in a table on the door and in the
README; a CI workflow at `.github/workflows/verify.yml`; audio that sleeps with
the tab by default; an offline shell; export, import and delete; the keyboard layer; saved
mixes; the week strip; safe-area and scroll-margin for phones; a load pass that
took first paint from 536 ms to 372 ms on a throttled phone profile; and
background ambience as an opt-in switch, with the crackle scheduler rebuilt to
survive a hidden tab. The suites went from 113 checks to 161, in seven suites.

No em dashes. House rule.

---

## P0, before you invite anyone

**1. Connect a real sender, then turn confirmation back on.**
Still the first thing. Nothing sends mail: `smtp_host` is null, so the built-in
test mailer refuses everyone but your own team at two messages an hour. Signup
works because confirmation is off. Magic link and the new password reset do not
send anything until this exists, and the recovery screen is honest about that
rather than pretending. Resend, Postmark or SES, then raise Authentication, Rate
Limits. Effort: an hour, mostly DNS.
*Where:* Supabase dashboard. No app change; `mailer_autoconfirm` can stay off if
you want the inbox screen back.

**2. Add the security headers the favicon deserves.**
The suites assert that there is no CSP because none is documented; a real deploy
should have `Content-Security-Policy`, `Strict-Transport-Security`,
`Permissions-Policy` and `Cross-Origin-Opener-Policy`, with the Supabase origin
allowed for `connect-src` and `wss:`. Effort: an afternoon of getting the policy
right, which is why it has not been rushed. *Where:* `serve.py`, plus the host's
own config in production.

---

## P1, quality you will feel

**3. One real phone run.**
The 320 px sweep is green, safe-area insets are in place, and a focused field now
carries `scroll-margin` so the iOS keyboard does not hide it. What has never
happened is a thumb on glass: reach to the mixer, the bottom bar against a home
indicator, a sprint started one handed. Effort: an hour with a device and a list
of what felt wrong.

**4. Background ambience on real hardware.**
The switch works in Chromium: hidden, the clock keeps running and the crackle
still lands irregularly because it is queued ahead. What no test here can prove is
the rest of the world: Chrome on Android with the screen off, Safari refusing as
documented, a Bluetooth headset taking the audio route in the middle of a block,
and the battery cost of an hour of brown noise on a laptop. Effort: an afternoon
with two devices and a stopwatch.

**5. A smaller animation layer, or none.**
The bundle is now 101 kB of brotli and 720 ms of the 928 ms to DOM ready on a
throttled phone. GSAP is the largest single dependency and it is doing entrances,
a streak pop and a sheet slide. CSS transitions and `prefers-reduced-motion` do
most of that already. Effort: two days, with a re-measure of the same script.
*Where:* `BottomSheet.jsx`, `ActiveGoalSpotlight.jsx`, `App.jsx` timeline.

**5. Sync, or say never.**
Item 4 of the old list is answered on the door: an account buys a name and its
colour, nothing else. The remaining decision is whether that is permanent. If it
is, one sentence in the README closes it. If it is not, `profiles` and `goals`
tables with row level security, an explicit opt in, and an honest rewrite of the
no-tracking paragraph. Effort: one sentence, or a week.

**6. An update prompt that is not a reload.**
The service worker swaps caches on activation and the staleness guard reloads a
stale document once. A sprint in progress reloads with it. A quiet "a new version
is ready, it will apply after this block" would respect the timer. Effort: half a
day. *Where:* `public/sw.js`, `index.html` guard, a small banner.

**7. The export, scheduled.**
Export is a button. Nobody presses it. A weekly reminder in Settings, or an
automatic export whenever the goal log passes a threshold, would make the promise
real for people who never open that section. Effort: half a day.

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
