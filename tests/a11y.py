"""Accessibility: axe-core against the real build, plus the keyboard path.

axe is injected from node_modules, so no network and no CDN. The context sets
bypass_csp because the app's policy (rightly) refuses injected inline script, and
injecting axe is the one thing a test needs that a visitor never does. The header
itself is checked in the production suite. Axe runs on the states
a person actually meets: first run, the room in each of the three themes, the
settings dialog and the session sheet. Violations are grouped by impact, so the
serious ones are hard to miss.
"""

import asyncio
import json
import os
import re
import sys

from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

AXE = os.path.join(os.path.dirname(__file__), "..", "node_modules", "axe-core", "axe.min.js")
BOOTED = """
localStorage.setItem('coflow.v1:onboarded', JSON.stringify(true));
localStorage.setItem('coflow.v1:room', JSON.stringify('quiet-cafe'));
"""
SERIOUS = {"serious", "critical"}
report = {}


async def run_axe(page, label):
    await page.add_script_tag(path=AXE)
    result = await page.evaluate(
        """async () => {
            const r = await axe.run(document, {
                runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
            });
            return r.violations.map(v => ({
                id: v.id,
                impact: v.impact,
                help: v.help,
                nodes: v.nodes.length,
                sample: (v.nodes[0] && v.nodes[0].html || '').slice(0, 120),
                detail: v.nodes.slice(0, 4).map(n => ({
                    target: (n.target || []).join(' '),
                    html: (n.html || '').slice(0, 160),
                    why: (n.failureSummary || '')
                        .replace(new RegExp(String.fromCharCode(10), 'g'), ' ')
                        .slice(0, 260),
                })),
            }));
        }"""
    )
    report[label] = result
    blocking = [v for v in result if v["impact"] in SERIOUS]
    check(
        f"axe: no serious or critical violations ({label})",
        not blocking,
        "; ".join(f"{v['id']}×{v['nodes']}" for v in blocking) or f"{len(result)} minor/moderate",
    )
    return result


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)

        # ---------------------------------------- first run: door, then setup
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900}, bypass_csp=True)
        page = await ctx.new_page()
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1400)
        if await page.locator("[data-auth-surface]").count():
            await run_axe(page, "first run, the door")
        if await page.get_by_role("button", name="Continue as a guest").count():
            await page.get_by_role("button", name="Continue as a guest").click()
            await page.wait_for_timeout(800)
        if await page.locator("#onboarding-name").count():
            await run_axe(page, "onboarding")
            await ctx.close()
        else:
            check("first run reaches onboarding from the door", False, "onboarding not shown")
            await ctx.close()

        # ------------------------------------------------ the room, three themes
        for theme, title in [("midnight", "Midnight"), ("matcha", "Matcha"), ("paper", "Paper")]:
            ctx = await browser.new_context(viewport={"width": 1280, "height": 900}, bypass_csp=True)
            await ctx.add_init_script(BOOTED)
            await ctx.add_init_script(
                f"localStorage.setItem('coflow.v1:theme', '\"{theme}\"');"
            )
            page = await ctx.new_page()
            await page.goto(BASE, wait_until="load")
            await page.wait_for_timeout(1600)
            await run_axe(page, f"room · {theme}")

            if theme == "midnight":
                # settings dialog
                await page.get_by_role("button", name="Open settings").click()
                await page.wait_for_timeout(700)
                await run_axe(page, "settings dialog")

                # keyboard path through the dialog and back out
                seen = []
                for _ in range(14):
                    await page.keyboard.press("Tab")
                    seen.append(
                        await page.evaluate(
                            "() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName || '')"
                        )
                    )
                inside = await page.evaluate(
                    "() => Boolean(document.activeElement?.closest('[role=dialog]'))"
                )
                await page.keyboard.press("Escape")
                await page.wait_for_timeout(400)
                returned = await page.evaluate(
                    "() => document.activeElement?.getAttribute('aria-label')"
                )
                check(
                    "keyboard-only: tab stays in the dialog, Escape returns to the gear",
                    inside and returned == "Open settings",
                    f"returned={returned} stops={len(set(seen))}",
                )

                # session sheet
                await page.get_by_role("button", name="Open session settings").click()
                await page.wait_for_timeout(700)
                await run_axe(page, "session sheet")

                # the optional account screen
                await page.keyboard.press("Escape")
                await page.wait_for_timeout(500)
                await page.get_by_role("button", name="Sign in or create an account").click()
                await page.wait_for_timeout(900)
                await run_axe(page, "account screen")

                # the theme menu, open, is a second surface with its own focus order.
                # The header keeps its own picker behind the page, so scope to the
                # account surface rather than matching both.
                surface = page.locator("[data-auth-surface]")
                await surface.get_by_role("button", name=re.compile("^Colour theme")).click()
                await page.wait_for_timeout(500)
                await run_axe(page, "account screen, theme menu open")
            await ctx.close()

        # ------------------------------------------------------- report the detail
        totals = {}
        for label, violations in report.items():
            for violation in violations:
                key = (violation["id"], violation["impact"])
                totals[key] = totals.get(key, 0) + 1
        print("\n--- axe violations by rule (label × count) ---")
        for (rule, impact), count in sorted(totals.items(), key=lambda kv: kv[1], reverse=True):
            print(f"  {impact:8} {rule:28} in {count} view(s)")
        if not totals:
            print("  none")
        with open(os.path.join(os.path.dirname(__file__), "a11y-report.json"), "w") as handle:
            json.dump(report, handle, indent=2)

        await browser.close()
    return summarise()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
