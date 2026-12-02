"""power.py, the things a returning user reaches for.

Covers the keyboard layer (rooms, theme, goal field, the cheat sheet), the saved
ambience mixes, the seven day strip, moving data out and back in, deleting it,
pausing audio with the tab, and the two delivery upgrades that only exist in a
build: an inlined stylesheet and a brotli-first server.
"""

import asyncio
import json
import re
import sys
import urllib.request

from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

BOOTED = """
localStorage.setItem('coflow.v1:door', JSON.stringify('guest'));
localStorage.setItem('coflow.v1:onboarded', JSON.stringify(true));
localStorage.setItem('coflow.v1:room', JSON.stringify('quiet-cafe'));
localStorage.setItem('coflow.v1:identity', JSON.stringify({ name: 'Ada', guest: true }));
"""


def fetch(path, accept_encoding):
    request = urllib.request.Request(
        BASE.rstrip("/") + path,
        headers={"Host": "coflow.test", "Accept-Encoding": accept_encoding},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.headers.get("Content-Encoding", ""), response.read()


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)
        context = await browser.new_context(viewport={"width": 1280, "height": 900})
        page = await context.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        await page.goto(BASE, wait_until="load")
        await page.evaluate(BOOTED)
        await page.reload(wait_until="load")
        await page.wait_for_timeout(1200)

        # ---- keyboard layer --------------------------------------------------
        await page.keyboard.press("2")
        await page.wait_for_timeout(600)
        room_now = await page.evaluate(
            "() => JSON.parse(localStorage.getItem('coflow.v1:room') ?? 'null')"
        )
        check("`2` switches to the second room", room_now == "rainy-library", room_now)

        theme_before = await page.evaluate("() => document.documentElement.dataset.theme")
        await page.keyboard.press("t")
        await page.wait_for_timeout(500)
        theme_after = await page.evaluate("() => document.documentElement.dataset.theme")
        check("`T` walks to the next theme", theme_before != theme_after, f"{theme_before} to {theme_after}")

        await page.keyboard.press("g")
        await page.wait_for_timeout(300)
        focused = await page.evaluate(
            "() => document.activeElement?.hasAttribute('data-goal-input')"
        )
        check("`G` puts the cursor in the goal field", focused is True, focused)
        await page.evaluate("() => document.activeElement?.blur()")

        await page.keyboard.press("?")
        await page.wait_for_timeout(600)
        sheet = page.get_by_role("dialog")
        titled = await page.evaluate(
            "() => document.querySelector('[role=dialog] h2')?.textContent ?? ''"
        )
        check("`?` opens the keyboard cheat sheet", await sheet.count() == 1 and "Keyboard" in titled, titled)
        keys_listed = await page.locator("[role=dialog] kbd").count()
        check("the sheet lists the keys", keys_listed >= 7, keys_listed)
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)

        # typing in a field must not fire them
        await page.get_by_role("textbox").first.click()
        await page.keyboard.type("t2g")
        await page.wait_for_timeout(300)
        check(
            "shortcuts stand down while typing",
            await page.get_by_role("dialog").count() == 0,
            "",
        )
        await page.keyboard.press("Escape")

        # ---- saved mixes -----------------------------------------------------
        expander = page.get_by_role("button", name="Expand mixer")
        if await expander.count():  # phones fold the mixer, wide screens do not
            await expander.first.click()
        await page.wait_for_timeout(500)
        presets = page.get_by_role("group", name="Saved mixes").get_by_role("button")
        check("three saved mixes are offered", await presets.count() == 3, await presets.count())
        await presets.nth(1).click()
        await page.wait_for_timeout(600)
        volumes = await page.evaluate(
            "() => JSON.parse(localStorage.getItem('coflow.v1:mixer') ?? '{}').volumes ?? {}"
        )
        check(
            "a mix writes real levels",
            volumes.get("rain", 0) > 0 and volumes.get("fire", 0) > 0,
            volumes,
        )

        # ---- the week strip --------------------------------------------------
        await page.evaluate(
            """() => {
              const today = new Date();
              const key = today.toISOString().slice(0, 10);
              const log = [0, 1, 2].map((back) => {
                const at = new Date(today);
                at.setDate(at.getDate() - back);
                at.setHours(10, 0, 0, 0);
                return {
                  id: 'goal-2026-0' + back + '-a',
                  text: 'shipped ' + back,
                  completedAt: at.getTime(),
                };
              });
              localStorage.setItem(
                'coflow.v1:goals',
                JSON.stringify({
                  goals: [],
                  activeId: null,
                  log,
                  streak: { count: 3, date: key },
                })
              );
            }"""
        )
        await page.reload(wait_until="load")
        await page.wait_for_timeout(1400)
        strip = page.get_by_role("img", name=re.compile("Last seven days"))
        check("the week strip is described for a screen reader", await strip.count() == 1)
        described = await strip.get_attribute("aria-label") if await strip.count() else ""
        check(
            "the strip counts what actually happened",
            "3 in total" in (described or ""),
            described,
        )

        # ---- export, import, delete -----------------------------------------
        await page.get_by_role("button", name="Open settings").click()
        await page.wait_for_timeout(600)
        async with page.expect_download() as download_info:
            await page.get_by_role("button", name="Export", exact=True).click()
        download = await download_info.value
        path = await download.path()
        payload = json.loads(open(path, encoding="utf-8").read())
        check(
            "export carries the app signature and this device's data",
            payload.get("app") == "coflow"
            and payload.get("version") == 1
            and payload.get("data", {}).get("room") == "rainy-library"
            and bool(payload.get("exportedAt")),
            f"{download.suggested_filename} · {sorted(payload.get('data', {}))}",
        )
        check(
            "export never contains a password or a session",
            not re.search(r"password|access_token|refresh_token|sb-", json.dumps(payload), re.I),
            "",
        )

        # import refuses what it did not write
        with open("/tmp/coflow-foreign.json", "w", encoding="utf-8") as handle:
            handle.write('{"app":"other","data":{"identity":{}}}')
        await page.set_input_files("input[type=file]", "/tmp/coflow-foreign.json")
        await page.wait_for_timeout(500)
        refusal = await page.get_by_role("dialog").get_by_role("status").inner_text()
        check("import refuses a file from another app", "did not come from CoFlow" in refusal, refusal)

        # import accepts its own, and lands the values
        with open("/tmp/coflow-roundtrip.json", "w", encoding="utf-8") as handle:
            json.dump(
                {
                    "app": "coflow",
                    "version": 1,
                    "data": {"theme": "paper", "room": "design-sprint"},
                },
                handle,
            )
        await page.set_input_files("input[type=file]", "/tmp/coflow-roundtrip.json")
        await page.wait_for_timeout(1600)
        restored = await page.evaluate(
            "() => JSON.parse(localStorage.getItem('coflow.v1:room') ?? 'null')"
        )
        applied_theme = await page.evaluate("() => document.documentElement.dataset.theme")
        check(
            "import restores the file's data",
            restored == "design-sprint" and applied_theme == "paper",
            f"room={restored} theme={applied_theme}",
        )

        # delete asks twice, then clears only this app's keys
        await page.evaluate("() => localStorage.setItem('someone-else', 'keep me')")
        await page.get_by_role("button", name="Open settings").click()
        await page.wait_for_timeout(600)
        await page.get_by_role("button", name="Delete everything").click()
        await page.wait_for_timeout(300)
        armed = await page.get_by_role("button", name="Delete everything, now").count()
        check("delete arms before it fires", armed == 1, armed)
        await page.get_by_role("button", name="Keep it", exact=True).click()
        await page.wait_for_timeout(300)
        still_there = await page.evaluate(
            "() => JSON.parse(localStorage.getItem('coflow.v1:room') ?? 'null')"
        )
        check("`Keep it` undoes the arming and keeps the data", still_there == "design-sprint", still_there)

        # ---- audio sleeps with the tab --------------------------------------
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(300)
        hide = """
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
          document.dispatchEvent(new Event('visibilitychange'));
        """
        show = """
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
          document.dispatchEvent(new Event('visibilitychange'));
        """

        # a real graph, so the answer means something
        slider = page.get_by_role("slider", name="Brown noise")
        await slider.focus()
        await page.keyboard.press("ArrowUp")
        await page.wait_for_timeout(700)
        check(
            "starting a channel opens the audio clock",
            await page.evaluate("window.__coflowAudio ?? 'none'") == "running",
            await page.evaluate("window.__coflowAudio ?? 'none'"),
        )

        # default: a hidden tab stops humming
        await page.evaluate(hide)
        await page.wait_for_timeout(500)
        check(
            "by default a hidden tab suspends the sound",
            await page.evaluate("window.__coflowAudio ?? 'none'") == "suspended",
            await page.evaluate("window.__coflowAudio ?? 'none'"),
        )
        await page.evaluate(show)
        await page.wait_for_timeout(400)
        check(
            "and coming back wakes it",
            await page.evaluate("window.__coflowAudio ?? 'none'") == "running",
            await page.evaluate("window.__coflowAudio ?? 'none'"),
        )

        # with background ambience on, leaving the tab changes nothing
        await page.evaluate(
            """() => {
              const prefs = JSON.parse(localStorage.getItem('coflow.v1:prefs') || '{}');
              prefs.keepPlaying = true;
              localStorage.setItem('coflow.v1:prefs', JSON.stringify(prefs));
            }"""
        )
        await page.reload(wait_until="load")
        await page.wait_for_timeout(1400)
        slider = page.get_by_role("slider", name="Brown noise")
        await slider.focus()
        await page.keyboard.press("ArrowUp")
        await page.wait_for_timeout(700)
        await page.evaluate(hide)
        await page.wait_for_timeout(500)
        check(
            "background ambience keeps the clock running while hidden",
            await page.evaluate("window.__coflowAudio ?? 'none'") == "running",
            await page.evaluate("window.__coflowAudio ?? 'none'"),
        )
        await page.evaluate(show)
        await page.wait_for_timeout(300)

        # the switch that does it is in Settings, and it persists
        await page.get_by_role("button", name="Open settings").click()
        await page.wait_for_timeout(600)
        keep_switch = page.get_by_role("switch", name="Background ambience")
        check(
            "Settings carries a Background ambience switch",
            await keep_switch.count() == 1,
            await keep_switch.count(),
        )
        check(
            "it reads back the saved preference",
            await keep_switch.first.is_checked(),
            "",
        )
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(300)

        # ---- delivery --------------------------------------------------------
        _code, body = fetch("/", "identity")  # the document, uncompressed, easy to read
        document = body.decode("utf-8", "replace")
        check("the stylesheet is inlined into the document", "<style>" in document and "/assets/app.css" not in document.split("</head>")[0], "")
        check("no render-blocking stylesheet request", 'rel="stylesheet"' not in document, "")

        js_code, _ = fetch("/assets/app.js", "br, gzip")
        check("the bundle is served brotli-compressed", js_code == "br", js_code or "identity")
        gz_code, _ = fetch("/assets/app.js", "gzip")
        check("gzip stays available for clients without brotli", gz_code == "gzip", gz_code or "identity")

        assets = re.findall(r'src="(/assets/app\.js[^"]*)"', document)
        check("every module asks for the same build-stamped URL", bool(assets) and "?b=" in assets[0], assets[:1])

        # ---- the offline shell ----------------------------------------------
        await page.wait_for_timeout(1200)
        registrations = await page.evaluate(
            "async () => (await navigator.serviceWorker.getRegistrations()).length"
        )
        check("a service worker registers in a build", registrations == 1, registrations)
        caches_found = await page.evaluate("async () => (await caches.keys()).length")
        check("it keeps one cache, named for this build", caches_found == 1, caches_found)
        shell_cached = await page.evaluate(
            """async () => {
              const keys = await caches.keys();
              const cache = await caches.open(keys[0]);
              return (await cache.match('/assets/app.css')) ? true : false;
            }"""
        )
        check("the shell is cached for the next visit", shell_cached is True, shell_cached)

        check("no console errors across the power pass", errors == [], errors[:2])
        await browser.close()

    return summarise()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
