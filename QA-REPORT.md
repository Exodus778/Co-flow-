# CoFlow — test, security and production report

**Build under test:** `20261201065626` (`X-CoFlow-Build: app.js/20261201065626`)
**Where:** production build served by `serve.py` (the same artefact the preview serves), Chromium via Playwright, plus static analysis of `src/` and the bundle.
**When:** run as a single pass; every number below is from that pass unless marked "before".

```
npm run verify        # ./tests/run.sh — all five suites
./tests/run.sh security   # or any single suite
```

| Suite | File | Checks | Result |
| --- | --- | --- | --- |
| Core flows (onboarding, invite, door, sync, resume) | `tests/core.py` | 15 | **15/15 pass** |
| Settings | `tests/settings.py` | 18 | **18/18 pass** |
| Security / adversarial | `tests/security.py` | 15 | **15/15 pass** |
| Production / serving | `tests/production.py` | 21 | **21/21 pass** |
| Accessibility (axe-core, 7 views) | `tests/a11y.py` | 7 | **7/7 pass** |
| **Total** | | **76** | **0 failures** |

---

## 1. What the run found, and what I changed

Five real defects surfaced and were fixed in this pass rather than filed.

**Accessibility — 4 serious violations across 6 views.** All from axe-core:
`label-content-name-mismatch` on three controls whose accessible name didn't contain
their visible text (the identity chip read "Your display name is Ada. Change it." while
showing *You: Ada*; the timer transport said "Start sprint" while showing *Start focus*;
the invite pill said "Open session settings…" while showing *Invite*), and
`color-contrast` at **4.46:1** against the 4.5:1 AA floor on every accent button in the
Midnight theme. Fixes: names now contain their visible text; Midnight's accent moved
from `#6366F1` to `#5C5FEE` (4.85:1 — same indigo, no layout change); onboarding gained
`role="dialog"`. **Result: 0 violations across 7 views**, down from 4 serious rules.

**Serving — the bundle was uncompressed.** 367 kB of JavaScript shipped raw. `serve.py`
now gzips text assets per request: **367 kB → 117 kB** (CSS 42 kB → 7.8 kB).

**Dev dependencies — 4 advisories, 2 of them direct.** `npm audit fix` (non-breaking)
brought Vite 5.4.11 → 5.4.21 and dropped the count to **2 dev-only advisories**, both in
Vite's dev server. Production dependencies: **0**.

**Two of my own test bugs** — worth stating, because they'd otherwise have read as app
failures: the production suite was parsing gzip bytes as text (four false failures), and
`settings.py` had been shadowing the shared `check()` so its summary line printed
`0/0` while every check had in fact passed.

---

## 2. Security

### Passed (15/15)

| Attack | Result |
| --- | --- |
| `<img src=x onerror=…>` in `?name=` | not executed, sanitised before storage (`Guest HAF`) |
| Markup/script in a micro-goal | stored and rendered as text, no execution |
| Poisoned `localStorage` (`__proto__`, oversized volumes, bad enum) | `Object.prototype` untouched, app boots silently, defaults restored |
| Garbage / empty-signature / 4 kB / wrong-version invite codes | refused, no crash, no join button |
| **Tampered invite** (payload re-written from 25 → 180 minutes, signature unchanged) | zero knocks reached the host door; guest never admitted |
| Privileged credentials in the bundle | none: `service_role`, `sb_secret`, `SERVICE_KEY`, `postgres://` all 0 |
| Shipped Supabase key | `sb_publishable…` — publishable, not a role-escalating JWT |
| Dangerous sinks in `src/` | `dangerouslySetInnerHTML` 0, `eval` 0, `new Function` 0, `document.write` 0 |
| Invite code left in the address bar after admission | stripped |
| `npm audit --omit=dev` | 0 vulnerabilities |

The invite design holds up under test: the payload is readable but signed with a
per-tab 256-bit key that never travels, so a guest can *render* a door screen from a
forged code but can never get through it. Expiry lives inside the signature, so it can't
be extended.

### Findings — not exploited, but I'd fix the first one

**S1 · Medium · one invite holder can watch other guests' admissions.**
The door topic is `coflow:door:<hostId>` and `hostId` is inside the invite payload, so
anyone holding *any* invite can subscribe to it. Each knock carries `{ id, name }`, and
the guest's mailbox is `coflow:knock:<guestId>` — so a holder of the link can harvest
guest ids from the door, then subscribe to a stranger's mailbox and read the admission
payload, including the private room secret. Not a remote exploit (it needs a Supabase
client and the link), but it defeats the "one guest at a time" intent.
*Fix sketch:* mint the door topic per invite — `coflow:door:<hostId>:<nonce>` — and have
the host listen on each nonce it has issued. An eavesdropper then only ever sees the door
belonging to the link they already hold.

**S2 · Low · the comment on `getHostKey()` is wrong, and the behaviour behind it matters.**
It says the key is "memory-of-the-tab only: a reloaded tab mints a new key". It is stored
in `sessionStorage`, which survives a reload. So an invite link stays valid across a host
reload and only dies when the tab closes. That's defensible, but the security claim in the
source should match the code — either move the key to a JS variable, or fix the comment.

**S3 · Low · no `Content-Security-Policy` header.** Nothing in the app needs inline script
at runtime except the boot splash and the two staleness guards, which would need a nonce
or hash. Right now a hypothetical injection has no second line of defence. The axe/XSS
tests say there is no injection vector today; CSP is the belt to that braces.

**S4 · Low · no rate limit on knocks.** The host caps the visible list (6) and admissions
(24), but nothing throttles arrivals: someone with a link can flood the door channel. A
token bucket per `guestId` (e.g. one knock per 5 s, three per minute) would cost ten lines.

**S5 · Informational.** Public rooms are `coflow:room:<roomId>` on a publishable key —
by design anyone may join them and see presence. Private rooms rely on the topic secret
(96-bit) being unguessable, which it is. Worth stating in the README so nobody mistakes
public rooms for private ones.

---

## 3. Vulnerabilities (dependency audit)

| Scope | Before `npm audit fix` | After |
| --- | --- | --- |
| Production dependencies | 0 | **0** |
| Development dependencies | 4 (2 low, 1 moderate, 1 high) | **2 (1 moderate, 1 high)** |

Remaining, all **dev-server only** and unreachable in the served artefact: Vite path
traversal in optimized-deps `.map` handling, cross-origin script execution via custom
middleware, and `launch-editor` Windows argument handling. The app is served as static
files by `serve.py`, never by `vite dev`, so exposure requires someone running the dev
server and browsing hostile pages at the same time. Clearing them properly means Vite 6/7
(a breaking major) — recommend doing that deliberately, not under an audit-fix flag.

---

## 4. Production behaviour

| Check | Result |
| --- | --- |
| HTML cache policy | `no-store` + `CDN-Cache-Control: no-store` + `Surrogate-Control: no-store` |
| Asset URLs | `/assets/app.js?b=20261201065626` — versioned per build |
| Build stamp agreement (header / meta / `/build.json` / footer) | all four identical |
| Deep link `/rainy-library` | 200, boots the app |
| `/assets/nope-1234.js`, `/nope.json` | real 404s (no SPA fallback swallowing them) |
| Compression | gzip on JS/CSS/HTML, `Vary: Accept-Encoding` |
| First contentful paint | **68 ms** (local, warm) |
| DOMContentLoaded | 59 ms |
| Cumulative layout shift | **0.013** |
| DOM nodes | 419 |
| JS heap after boot | 5.3 MB |
| Horizontal overflow, 320 → 1920 px | 0 px at every width |
| Theme switching (3 themes) | 0 console errors |
| Offline → online | banner appears and clears |
| Sprint after reload | `24:59 → 24:58`, resumed |
| Console errors across the pass | 0 |

Transfer budget: **117 kB JS + 7.8 kB CSS** (+56 kB lazy chunk only when Supabase is used).

---

## 5. Accessibility

axe-core 4.14 (WCAG 2.0/2.1 A + AA + best-practice) on: onboarding, the room in all three
themes, the settings dialog and the session sheet.

| | Before | After |
| --- | --- | --- |
| Serious/critical violations | 4 rules across 6 views | **0** |
| Moderate | 1 (`region` — onboarding content outside a landmark) | **0** |
| Views clean | 1/7 | **7/7** |
| Keyboard: Tab trapped in dialog, Escape restores focus to the gear | pass | pass |

Caveat: this is **axe, not Lighthouse**. It covers automated rules only — no substitute
for a screen-reader pass (NVDA/VoiceOver) or a real 25-minute focus session. I'd treat
"a11y ≥95" as *plausible now*, not certified.

---

## 6b. Addendum — optional accounts (build `20261201080615`)

Identity-only auth landed after the first report. Same rules apply: what I could
not test is named.

**Verified (accounts suite 16/16, plus axe on the new surface with 0 violations).**

- Guests are untouched: the room boots, the timer runs and an invite link resolves
  with no auth wall anywhere in the path.
- Signup and signin validation — submit stays disabled until name + real-looking
  email + 8-character password are present; a wrong password returns
  *"That email and password don't match an account."* from the live project, not a
  crash.
- The `Check your inbox` state, the magic-link *Link sent* state and the
  Escape-returns-focus-to-the-account-button path, all exercised.
- No console errors in any auth pass.

**Not verified, and why.**

- **A completed signup/sign-in against the real project.** The suite must not
  create users in your Supabase project, and I have no admin key; `signUp` with
  confirm-email on cannot complete from a script either. The success states are
  proved with the network layer answered locally — behaviour is real, the server
  round-trip is not.
- **Email deliverability.** Confirmation and magic-link mail come from Supabase's
  default sender, which is rate-limited and frequently filtered. Set a custom SMTP
  provider before telling anyone to sign up.
- **Rate limits.** Supabase throttles auth requests per hour; hammering the form in
  a test loop returns 429. The app surfaces the message but does not queue or retry.

**Addendum, the redesign (build `20261201090814`).** The account page was rebuilt as
a printed page: one column, a serif headline, underlined fields, a theme switcher in
the corner. Two defects were found and fixed while testing it. Escape could restore
focus to a control inside the page when the parent had re-rendered (a fresh `onClose`
identity re-ran the effect and re-captured the restore target), and the room behind
the page stayed reachable by Tab. The first is fixed by capturing the restore target
once per open and reading the handler through a ref; the second by a Tab trap inside
the surface. Axe now reports zero violations on the account screen in all three
themes, and the suites cover the theme switch from the page itself.

**Residual risks.**

- Auth pages have no CSP (S3 still open) — the *only* surface where a typed
  password exists, so this is now the strongest reason to add one.
- The session lives in `localStorage` under `coflow.auth`; on a shared machine a
  signed-in session outlives the tab. Signing out clears it.
- Magic link + PKCE means the link is bound to the requesting browser; users will
  try it cross-device and be confused. The copy says so; the failure is Supabase's.

---

## 6. Not tested — say so before shipping

- **Timer drift <100 ms over 25 backgrounded minutes.** Still uncertified; the tightest
  measured spread between two live tabs is 1–3 s of wall-clock start skew, not drift.
- **Real-device pass.** Everything ran in desktop Chromium; 320/390 px are emulated.
- **Load / concurrency.** One host plus one guest. `MAX_ADMITTED = 24` is untested in
  practice, and nobody has tried two hosts in one room.
- **Supabase-side posture.** There are no tables, so no RLS to review; Realtime
  authorisation is limited to "knows the publishable key and the topic".
- **Dependency freshness of the app bundle** (`react`, `gsap`, `lucide-react`) was only
  assessed through `npm audit` — no SBOM or licence scan.

---

## 7. Recommended order of work

1. **S1 — per-invite door topics.** The only finding here that weakens a product promise.
2. **Rate-limit knocks (S4)** and **fix the `getHostKey` comment or behaviour (S2)** — both small.
3. **CSP header (S3)** with a hash for the two inline guards.
4. **Move the suites behind `npm run verify` in CI** (they already run here in ~2 minutes).
5. **Vite major bump** to clear the remaining dev advisories on a planned day, not blindly.
6. **Drift certification + a screen-reader pass** — the two acceptance criteria still open.
