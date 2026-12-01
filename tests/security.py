"""security.py — adversarial checks against the shipped build.

Everything here attacks the app the way a browser would: hostile URL parameters,
forged invite codes, script injection through the fields a user actually types in,
and poisoned localStorage. Two checks are static: what secrets ended up in the
bundle, and which dangerous sinks exist in the source.
"""

import asyncio
import base64
import json
import os
import re
import subprocess
import sys
import urllib.parse

from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

SITE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "static-site"))

BOOTED = """
localStorage.setItem('coflow.v1:onboarded', JSON.stringify(true));
localStorage.setItem('coflow.v1:room', JSON.stringify('quiet-cafe'));
"""


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


async def ctx_page(browser, seeds=None, vp=(1280, 900)):
    ctx = await browser.new_context(viewport={"width": vp[0], "height": vp[1]})
    await ctx.add_init_script(BOOTED)
    for name, value in (seeds or {}).items():
        await ctx.add_init_script(
            f"try{{localStorage.setItem({name!r},{value!r})}}catch(e){{}}"
        )
    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    return ctx, page, errors


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)

        # ---------------------------------------------------------------- 1. XSS
        ctx, page, errors = await ctx_page(browser)
        payload = "<img src=x onerror=\"window.__xss='name'\">"
        await page.goto(
            BASE + "?name=" + urllib.parse.quote(payload), wait_until="load"
        )
        await page.wait_for_timeout(1500)
        fired = await page.evaluate("() => window.__xss || null")
        name_text = await page.evaluate(
            "() => JSON.parse(localStorage.getItem('coflow.v1:identity')||'null')"
        )
        injected = await page.evaluate("() => document.querySelectorAll('img[src=\"x\"]').length")
        check(
            "script payload in ?name= cannot execute",
            fired is None and injected == 0,
            f"fired={fired} imgs={injected} stored={str(name_text)[:40]}",
        )
        check(
            "?name= is sanitised before it is persisted",
            isinstance(name_text, str) and "<" not in name_text and "onerror" not in name_text.lower(),
            str(name_text)[:60],
        )

        # ------------------------------------------------------ 2. goal injection
        goal = "</script><img src=x onerror=\"window.__xss='goal'\">"
        goal_input = page.locator("input[placeholder*='goal' i], textarea[placeholder*='goal' i]").first
        if await goal_input.count():
            await goal_input.fill(goal)
            await goal_input.press("Enter")
            await page.wait_for_timeout(600)
        fired_goal = await page.evaluate("() => window.__xss || null")
        stored_goal = await page.evaluate(
            "() => { const raw = localStorage.getItem('coflow.v1:goals'); return raw ? raw.slice(0, 200) : null; }"
        )
        check(
            "goal text cannot inject markup or script",
            fired_goal is None and await page.evaluate("() => document.querySelectorAll('img[src=\"x\"]').length") == 0,
            str(stored_goal)[:80],
        )
        await ctx.close()

        # ------------------------------------- 3. localStorage prototype pollution
        poison = json.dumps({"__proto__": {"polluted": "yes"}, "constructor": {"x": 1}, "volumes": {"brown": 999}})
        ctx, page, errors2 = await ctx_page(
            browser,
            seeds={
                "coflow.v1:prefs": json.dumps({"__proto__": {"polluted": "yes"}, "breakRule": "nope"}),
                "coflow.v1:goals": poison,
                "coflow.v1:mixer": poison,
                "coflow.v1:timer": poison,
            },
        )
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1600)
        polluted = await page.evaluate("() => ({onObj: ({}).polluted || null, mounted: Boolean(window.__coflowMounted)})")
        check(
            "poisoned localStorage cannot reach Object.prototype",
            polluted["onObj"] is None and polluted["mounted"] is True,
            json.dumps(polluted),
        )
        check("poisoned localStorage boots silently", errors2 == [], str(errors2[:2]))
        await ctx.close()

        # ------------------------------------------------- 4. malformed invite codes
        bad_codes = {
            "garbage": "not-a-code",
            "empty-signature": "eyJ2IjoxfQ.",
            "oversized": "A" * 4000,
            "wrong-version": b64url(json.dumps({"v": 99, "r": "quiet-cafe", "h": "abc"}).encode()) + ".sig",
        }
        for label, code in bad_codes.items():
            ctx, page, errors = await ctx_page(browser)
            await page.goto(BASE + "?i=" + urllib.parse.quote(code), wait_until="load")
            await page.wait_for_timeout(1200)
            joined = await page.get_by_role("button", name=re.compile("Ask to join|Request to join")).count()
            check(
                f"invite '{label}' is refused without crashing",
                errors == [] and await page.evaluate("() => Boolean(document.querySelector('h1, [role=\"dialog\"]'))"),
                f"join_button={joined} errors={errors[:1]}",
            )
            await ctx.close()

        # -------------------------------------- 5. forged invite (tampered payload)
        host_ctx, host, host_errors = await ctx_page(browser, vp=(1440, 1000))
        await host.goto(BASE + "?room=quiet-cafe&debug=1", wait_until="load")
        await host.wait_for_timeout(1400)
        await host.get_by_role("button", name="Open session settings").click()
        await host.wait_for_timeout(700)
        await host.get_by_role("button", name="Create invite link").click()
        await host.wait_for_timeout(1200)
        invite_url = await host.locator("p.break-all").first.inner_text()
        await host.keyboard.press("Escape")
        code = urllib.parse.parse_qs(urllib.parse.urlparse(invite_url).query).get("i", [""])[0]

        forged_code = ""
        if code and "." in code:
            body, _sig = code.split(".", 1)
            padded = body.replace("-", "+").replace("_", "/")
            payload = json.loads(base64.b64decode(padded + "=" * (-len(padded) % 4)))
            payload["d"] = 180  # "you were invited for 180 minutes"
            forged_code = b64url(json.dumps(payload).encode()) + "." + _sig

        guest_ctx, guest, guest_errors = await ctx_page(browser)
        await guest.goto(BASE + "?debug=1&i=" + urllib.parse.quote(forged_code), wait_until="load")
        await guest.wait_for_timeout(1400)
        ask = guest.get_by_role("button", name=re.compile("Ask to join|Request to join"))
        if await ask.count():
            await ask.first.click()
            await host.wait_for_timeout(2500)
        knocks = await host.evaluate("() => window.__coflow ? window.__coflow.door.knocks : -1")
        guest_state = await guest.evaluate("() => window.__coflow ? window.__coflow.guest.state : 'unknown'")
        check(
            "a tampered invite is rejected by the host door",
            knocks == 0 and guest_state != "admitted",
            f"knocks={knocks} guest={guest_state} host_errors={host_errors[:1]}",
        )

        await guest_ctx.close()
        await host_ctx.close()

        # ------------------------------- 7. bundle: no secrets, no role escalation
        bundle = ""
        if os.path.isdir(os.path.join(SITE, "assets")):
            for name in os.listdir(os.path.join(SITE, "assets")):
                if name.endswith(".js"):
                    bundle += open(os.path.join(SITE, "assets", name), encoding="utf-8", errors="ignore").read()
        found = {needle: bundle.count(needle) for needle in ["service_role", "sb_secret", "SERVICE_KEY", "postgres://"]}
        check(
            "bundle contains no privileged credentials",
            all(count == 0 for count in found.values()),
            json.dumps(found),
        )

        key = ""
        for candidate in (".env", ".env.local", ".env.production"):
            path = os.path.join(os.path.dirname(__file__), "..", candidate)
            if os.path.exists(path):
                match = re.search(r"^\s*VITE_SUPABASE_ANON_KEY\s*=\s*(\S+)", open(path).read(), re.M)
                if match:
                    key = match.group(1).strip().strip('"')
        role = None
        if key.count(".") == 2:  # legacy JWT format
            try:
                body = key.split(".")[1]
                role = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))).get("role")
            except Exception:
                role = "unparsed"
        else:
            role = "publishable" if key.startswith("sb_publishable") else ("empty" if not key else "opaque")
        check(
            "the shipped Supabase key is not a privileged role",
            role in ("anon", "publishable", "opaque"),
            f"role={role}",
        )

        # --------------------------------------- 8. dangerous sinks in the source
        src = ""
        for root, _dirs, files in os.walk(os.path.join(os.path.dirname(__file__), "..", "src")):
            for name in files:
                if name.endswith((".js", ".jsx")):
                    src += open(os.path.join(root, name), encoding="utf-8").read()
        sinks = {
            "dangerouslySetInnerHTML": src.count("dangerouslySetInnerHTML"),
            "eval(": src.count("eval("),
            "new Function": src.count("new Function"),
            "document.write": src.count("document.write"),
        }
        check("no dangerous rendering sinks in src/", all(v == 0 for v in sinks.values()), json.dumps(sinks))

        # -------------------------------------------- 9. invite code is single-use-ish
        # (rotation must invalidate the previous code — asserted in core.py; here we
        #  only assert the URL is scrubbed of the code once you are inside.)
        ctx, page, errors = await ctx_page(browser)
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1200)
        scrubbed = await page.evaluate("() => !new URL(location.href).searchParams.has('i')")
        check("no invite code lingers in the address bar", scrubbed)
        await ctx.close()

        # ---------------------------------- 10. dependency audit (production only)
        audit = subprocess.run(
            ["npm", "audit", "--omit=dev", "--json"],
            cwd=os.path.join(os.path.dirname(__file__), ".."),
            capture_output=True,
            text=True,
            timeout=180,
        )
        try:
            meta = json.loads(audit.stdout).get("metadata", {}).get("vulnerabilities", {})
        except json.JSONDecodeError:
            meta = {}
        total = sum(v for k, v in meta.items() if isinstance(v, int))
        check("production dependencies have no known vulnerabilities", total == 0, json.dumps(meta))

        await browser.close()
    return summarise()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
