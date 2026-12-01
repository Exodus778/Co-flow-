"""Settings acceptance suite: the new surface plus the core loop it must not break."""


import asyncio, re
import json
import sys

from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

DOOR = """
localStorage.setItem('coflow.v1:door', JSON.stringify(true));
"""


async def boot(ctx, url=BASE + "?debug=1"):
    await ctx.add_init_script(DOOR)
    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    await page.goto(url, wait_until="load")
    await page.wait_for_timeout(1400)
    if await page.locator("text=Skip setup").count():
        await page.get_by_role("button", name="Skip setup").click()
        await page.wait_for_timeout(500)
    return page, errors


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900})
        page, errors = await boot(ctx)
        # Clear once, then reload, because an init script would wipe storage on every
        # navigation and quietly defeat the persistence checks below.
        await page.evaluate("() => { localStorage.clear(); sessionStorage.clear(); }")
        await page.reload(wait_until="load")
        await page.wait_for_timeout(1200)
        if await page.locator("text=Skip setup").count():
            await page.get_by_role("button", name="Skip setup").click()
            await page.wait_for_timeout(400)

        # ---- discovery -------------------------------------------------------
        gear = page.get_by_role("button", name="Open settings")
        check("gear button exists with an accessible name", await gear.count() == 1)

        await gear.click()
        await page.wait_for_timeout(500)
        dialog = page.get_by_role("dialog")
        check("gear opens the Settings dialog", await dialog.count() == 1)
        title = await dialog.locator("h2").first.inner_text()
        check("dialog is titled Settings", title.strip() == "Settings", title)
        for section in ["You", "Appearance", "Sprint", "Sound", "Your data", "About"]:
            named = await page.get_by_role(
                "heading", name=re.compile(rf"^{section}$", re.IGNORECASE)
            ).count()
            assert named == 1, f"{section} headings: {named}"
        check("all six sections rendered", True)

        # ---- keyboard: escape + focus restore --------------------------------
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        closed = await page.get_by_role("dialog").count() == 0
        focus_name = await page.evaluate("() => document.activeElement?.getAttribute('aria-label')")
        check("Escape closes settings and restores focus to the gear", closed and focus_name == "Open settings", focus_name)

        await page.keyboard.press(",")
        await page.wait_for_timeout(400)
        check("`,` opens settings from the keyboard", await page.get_by_role("dialog").count() == 1)

        # ---- tab is trapped inside the panel --------------------------------
        stops = 0
        for _ in range(9):
            await page.keyboard.press("Tab")
            inside = await page.evaluate(
                "() => Boolean(document.activeElement?.closest('[role=dialog]'))"
            )
            stops += 1 if inside else 0
        check("Tab stays inside the dialog", stops == 9, f"{stops}/9")

        # ---- You: rename ----------------------------------------------------
        name_input = page.locator("input[id$='-name']")
        await name_input.fill("Bola")
        await name_input.press("Enter")
        await page.wait_for_timeout(600)
        stored = await page.evaluate("() => JSON.parse(localStorage.getItem('coflow.v1:identity') || '{}')")
        self_name = await page.evaluate("() => window.__coflow?.peers?.find(p => p.self)?.name")
        check("rename saves through settings", "Bola" in json.dumps(stored) and self_name == "Bola", f"{stored} / {self_name}")

        # ---- Appearance: theme + less motion --------------------------------
        await dialog.get_by_role("button", name="Matcha").click()
        await page.wait_for_timeout(900)
        theme_attr = await page.evaluate("() => document.documentElement.dataset.theme")
        check("theme switches from settings", theme_attr == "matcha", str(theme_attr))

        motion = dialog.get_by_role("switch", name="Less motion")
        await motion.click()
        await page.wait_for_timeout(300)
        motion_attr = await page.evaluate("() => document.documentElement.dataset.reduceMotion")
        motion_state = await motion.get_attribute("aria-checked")
        check("less motion sets the document flag + aria-checked", motion_attr == "true" and motion_state == "true", f"{motion_attr}/{motion_state}")

        # ---- Sprint: default length -----------------------------------------
        await dialog.get_by_role("button", name="50 min").click()
        await page.wait_for_timeout(400)
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(500)
        clock = await page.locator('[role="timer"]').first.inner_text()
        check("50-minute default arms the clock", clock.strip().startswith("50:0"), clock.strip())

        # ---- Sprint: fixed break is not overwritten -------------------------
        await page.keyboard.press(",")
        await page.wait_for_timeout(400)
        await dialog.get_by_role("button", name="Fixed").click()
        await page.wait_for_timeout(250)
        break_input = page.locator("input[id$='-break']")
        await break_input.fill("7")
        await break_input.press("Enter")
        await page.wait_for_timeout(300)
        length_input = page.locator("input[id$='-length']")
        await length_input.fill("90")
        await length_input.press("Enter")
        await page.wait_for_timeout(600)
        durations = await page.evaluate(
            "() => JSON.parse(localStorage.getItem('coflow.v1:timer') || '{}').durations"
        )
        check("fixed break survives a focus-length change", durations.get("short") == 7 and durations.get("focus") == 90, str(durations))

        # ---- Sprint: auto-start breaks (clock jumped, engine untouched) -----
        await dialog.get_by_role("switch", name="Start breaks automatically").click()
        await dialog.get_by_role("button", name="15 min").click()
        await page.wait_for_timeout(300)
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        await page.evaluate(
            """() => {
                const real = Date.now.bind(Date);
                window.__jump = 0;
                Date.now = () => real() + window.__jump;
            }"""
        )
        await page.get_by_role("button", name=re.compile("Start (focus )?sprint")).click()
        await page.wait_for_timeout(400)
        await page.evaluate("() => { window.__jump = 15 * 60 * 1000 + 4000; }")
        await page.wait_for_timeout(2400)
        after = await page.evaluate("() => window.__coflow && document.title")
        mode_label = await page.locator('[data-mode-chip], [aria-label="Sprint mode"]').count()
        timer_text = await page.locator('[role="timer"]').first.inner_text()
        check("focus completion rolls into the break", "Break" in (after or ""), f"{after} / {timer_text.strip()} / chips={mode_label}")
        await page.evaluate("() => { delete window.__jump; }")
        await page.reload(wait_until="load")
        await page.wait_for_timeout(1200)

        # ---- persistence across reload --------------------------------------
        await page.wait_for_timeout(200)
        persisted = await page.evaluate(
            """() => ({
                theme: document.documentElement.dataset.theme,
                motion: document.documentElement.dataset.reduceMotion,
                prefs: JSON.parse(localStorage.getItem('coflow.v1:prefs') || '{}'),
            })"""
        )
        check(
            "theme, motion and prefs survive a reload",
            persisted["theme"] == "matcha"
            and persisted["motion"] == "true"
            and persisted["prefs"].get("autoStartBreaks") is True
            and persisted["prefs"].get("breakRule") == "fixed",
            json.dumps(persisted),
        )

        # ---- sound toggles persist ------------------------------------------
        await page.get_by_role("button", name="Open settings").click()
        await page.wait_for_timeout(450)
        await page.get_by_role("switch", name="Sprint-end chime").click()
        await page.wait_for_timeout(300)
        chime = await page.evaluate("() => JSON.parse(localStorage.getItem('coflow.v1:prefs') || '{}').chimeSession")
        check("chime preference persists", chime is False, str(chime))

        # ---- 320px: no overflow with the sheet open -------------------------
        await page.set_viewport_size({"width": 320, "height": 720})
        await page.wait_for_timeout(500)
        overflow = await page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check("no horizontal overflow at 320px with settings open", overflow <= 0, f"{overflow}px")
        await page.screenshot(path="/home/user/shots/settings-mobile.png", full_page=False)

        await page.set_viewport_size({"width": 1280, "height": 900})
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        await page.get_by_role("button", name="Open settings").click()
        await page.wait_for_timeout(600)
        await page.screenshot(path="/home/user/shots/settings-desktop.png", full_page=False)
        await page.keyboard.press("Escape")

        # ---- six ambience channels and the quiet cues switch ----------------
        page3 = await ctx.new_page()
        await page3.goto(BASE + "?debug=1", wait_until="load")
        await page3.wait_for_timeout(1200)
        if await page3.locator("text=Skip setup").count():
            await page3.get_by_role("button", name="Skip setup").click()
            await page3.wait_for_timeout(400)
        mixer = page3.locator('section[aria-label="Ambient audio mixer"]')
        if await page3.get_by_role("button", name="Expand mixer").count():
            await page3.get_by_role("button", name="Expand mixer").click()
            await page3.wait_for_timeout(400)
        found = {}
        for channel in ["Brown Noise", "Soft Rain", "Café Hum", "Fireplace", "Night Wind", "Binaural Focus"]:
            found[channel] = await mixer.get_by_text(channel, exact=False).count()
        check(
            "the mixer lists six ambience channels",
            all(count >= 1 for count in found.values()),
            json.dumps(found),
        )

        await page3.get_by_role("button", name="Open settings").click()
        await page3.wait_for_timeout(400)
        quiet = page3.get_by_role("dialog").get_by_role("switch", name="Quiet cues")
        check("the quiet cues switch exists", await quiet.count() == 1)
        before = await quiet.get_attribute("aria-checked")
        await quiet.click()
        await page3.wait_for_timeout(250)
        after = await quiet.get_attribute("aria-checked")
        stored = await page3.evaluate("() => JSON.parse(localStorage.getItem('coflow.v1:prefs') || '{}').chimeInterface")
        check(
            "toggling quiet cues flips the switch and persists",
            before != after and stored is (after == "true"),
            f"before={before} after={after} stored={stored}",
        )
        await page3.close()

        # ---- the streak and focus marks are CoFlow glyphs, not stock icons ---
        marks = await page.evaluate(
            """() => {
              const chips = [...document.querySelectorAll('svg')];
              return chips.map((svg) => svg.getAttribute('class') || '');
            }"""
        )
        stray = [cls for cls in marks if "lucide-flame" in cls or "lucide-sparkles" in cls]
        check("no stock flame or sparkle icons remain on the room", stray == [], str(stray[:3]))

        check("no console errors in the core run", errors == [], str(errors[:3]))
        await ctx.close()

        # ---- corrupt prefs degrade to defaults ------------------------------
        ctx2 = await browser.new_context(viewport={"width": 1100, "height": 800})
        await ctx2.add_init_script(
            "window.localStorage.setItem('coflow.v1:prefs', '{\"breakRule\":\"the-floor-is-lava\",\"reduceMotion\":\"yes\",\"__proto__\":{\"x\":1}}');"
        )
        page2, errors2 = await boot(ctx2)
        defaults = await page2.evaluate(
            "() => ({ prefs: JSON.parse(localStorage.getItem('coflow.v1:prefs') || '{}'), motion: document.documentElement.dataset.reduceMotion })"
        )
        ok = (
            defaults["prefs"].get("breakRule") == "auto"
            and defaults["prefs"].get("reduceMotion") is False
            and defaults["motion"] == "false"
            and not errors2
        )
        check("corrupt prefs fall back to defaults silently", ok, json.dumps(defaults))
        await ctx2.close()
        await browser.close()

    return summarise()


sys.exit(asyncio.run(main()))
