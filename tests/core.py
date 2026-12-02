"""The room itself: door, onboarding, host and guest, synced sprints, the clock."""

import asyncio, json, re, sys
from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

SEED = """
localStorage.setItem('coflow.v1:onboarded', JSON.stringify(true));
localStorage.setItem('coflow.v1:room', JSON.stringify('quiet-cafe'));
localStorage.setItem('coflow.v1:identity', JSON.stringify(NAME));
"""
def secs(t):
    m = re.match(r"(\d+):(\d+)", t.strip())
    return int(m.group(1))*60 + int(m.group(2)) if m else -1

async def make(b, name="Ada", vp=(1440,1000), seed=True):
    ctx = await b.new_context(viewport={"width":vp[0],"height":vp[1]}, device_scale_factor=2)
    pg = await ctx.new_page()
    errs=[]
    pg.on("console", lambda m: errs.append(f"{m.type}: {m.text[:160]}") if m.type=="error" else None)
    pg.on("pageerror", lambda e: errs.append(f"PAGEERROR: {e}"))
    if seed: await pg.add_init_script(SEED.replace("NAME", f"'{name}'"))
    return ctx, pg, errs
async def dbg(pg):
    return await pg.evaluate("() => window.__coflow ? JSON.parse(JSON.stringify(window.__coflow)) : null")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)

        # ---------- 1. first run ----------
        ctx0, f, err0 = await make(b, seed=False)
        await f.goto(BASE, wait_until="networkidle"); await f.wait_for_timeout(900)
        check(
            "a first-time visitor meets the account page first",
            await f.locator("[data-auth-surface]").count() == 1
            and await f.locator("#onboarding-name").count() == 0,
        )
        await f.get_by_role("button", name="Continue as a guest").click()
        await f.wait_for_timeout(800)
        check("onboarding follows the door", await f.locator("#onboarding-name").count() == 1)
        await f.fill("#onboarding-name", "Ada")
        await f.get_by_role("button", name="Continue").click(); await f.wait_for_timeout(350)
        await f.get_by_role("button", name="Rainy Library").click()
        await f.get_by_role("button", name="Continue").click(); await f.wait_for_timeout(350)
        await f.get_by_role("button", name="50", exact=True).click()
        await f.screenshot(path="/home/user/shots/v2-onboarding-3.png")
        await f.get_by_role("button", name="Start focusing").click(); await f.wait_for_timeout(900)
        check("a public room has no room chat", await f.get_by_role("button", name="Room chat").count() == 0)
        check("onboarding completes into a sprint", await f.locator("#onboarding-name").count() == 0 and "50:00" in await f.locator('[role="timer"]').inner_text())
        check("chosen room applied", "Rainy Library" in await f.locator("h1").first.inner_text())

        # ---------- 2. host + guest ----------
        ctxA, A, errA = await make(b, "Ada")
        await A.goto(BASE + "?room=quiet-cafe&debug=1", wait_until="networkidle"); await A.wait_for_timeout(1800)
        await A.get_by_role("button", name="Open session settings").click(); await A.wait_for_timeout(300)
        await A.get_by_role("button", name="Create invite link").click(); await A.wait_for_timeout(900)
        url = (await A.locator("p.break-all").first.inner_text()).strip()
        check("invite link minted", url.startswith("http") and "?i=" in url, f"{len(url)} chars")
        await A.keyboard.press("Escape"); await A.wait_for_timeout(500)

        ctxB, B, errB = await make(b, "Maya")
        await B.goto(url + "&debug=1", wait_until="networkidle"); await B.wait_for_timeout(1400)
        check("guest sees the door screen", "Quiet Café" in await B.locator("h1").first.inner_text())
        await B.get_by_role("button", name=re.compile("Ask to join|Request to join")).first.click()
        await A.wait_for_timeout(1500)
        check("host receives the knock", (await dbg(A))["door"]["knocks"] > 0)
        await A.screenshot(path="/home/user/shots/v2-knock.png")
        await A.get_by_role("button", name="Let in").first.click(); await B.wait_for_timeout(3200)
        da, dbb = await dbg(A), await dbg(B)
        check("both on the same private topic", da.get("topic") == dbb.get("topic") and da.get("topic") is not None)
        check("mutual presence", [q["name"] for q in da["peers"]] == ["Ada","Maya"] and [q["name"] for q in dbb["peers"]] == ["Maya","Ada"])
        check("guest landing closed", await B.locator("text=YOU’RE INVITED").count() == 0 and await B.locator("text=YOU'RE INVITED").count() == 0)

        # ---------- 2b. room chat, behind the door only ----------
        check("a private room offers room chat", await A.get_by_role("button", name="Room chat").count() == 1)
        await A.get_by_role("button", name="Room chat").click(); await A.wait_for_timeout(400)
        await A.get_by_label("Message the room").fill("second wind")
        await A.get_by_role("button", name="Send").click(); await A.wait_for_timeout(1600)
        await B.get_by_role("button", name="Room chat").click(); await B.wait_for_timeout(900)
        said = await B.locator("[data-chat-message]").last.inner_text()
        check("the line reached the guest", "second wind" in said, said.replace("\n", " / "))
        await B.get_by_label("Message the room").fill("<script>alert(1)</script>on it")
        await B.get_by_role("button", name="Send").click(); await B.wait_for_timeout(1600)
        answer = await A.locator("[data-chat-message]").last.inner_text()
        check("the guest can answer", "on it" in answer, answer.replace("\n", " / "))
        check(
            "markup in a message is stripped, not run",
            "<script" not in answer
            and await A.locator("[data-chat-list] script").count() == 0
            and await A.locator("[data-chat-list] img").count() == 0,
            answer.replace("\n", " / "),
        )
        check("the host's own line is in their list too", (await dbg(A))["chat"]["count"] >= 2, json.dumps((await dbg(A))["chat"]))
        await A.get_by_role("button", name="Close room chat").click()
        await B.get_by_role("button", name="Close room chat").click()
        await A.wait_for_timeout(300)

        # ---------- 3. synced sprint ----------
        await A.get_by_role("button", name=re.compile("Start (focus )?sprint")).click(); await A.wait_for_timeout(1800)
        await B.get_by_role("button", name="Open session settings").click(); await B.wait_for_timeout(1000)
        follows = await B.get_by_role("button", name="Follow").count()
        check("guest sees the live sprint", follows >= 1)
        if follows: await B.get_by_role("button", name="Follow").first.click(); await B.wait_for_timeout(1200)
        tA, tB = await A.locator('[role="timer"]').inner_text(), await B.locator('[role="timer"]').inner_text()
        check("clocks within 2s", abs(secs(tA)-secs(tB)) <= 2, f"{tA} vs {tB}")
        await B.keyboard.press("Escape"); await B.wait_for_timeout(600)

        # ---------- 4. custom length ----------
        await A.get_by_role("button", name="Open session settings").click(); await A.wait_for_timeout(400)
        await A.get_by_role("button", name="Five minutes longer").click(); await A.wait_for_timeout(300)
        await A.keyboard.press("Escape"); await A.wait_for_timeout(300)
        await A.get_by_role("button", name="Reset timer").click(); await A.wait_for_timeout(400)
        tA2 = await A.locator('[role="timer"]').inner_text()
        check("custom length arms the clock", secs(tA2) > 25*60, tA2)

        # ---------- 5. persistence on reload ----------
        await A.get_by_role("button", name=re.compile("Start (focus )?sprint")).click(); await A.wait_for_timeout(800)
        before = await A.locator('[role="timer"]').inner_text()
        await A.reload(wait_until="networkidle"); await A.wait_for_timeout(1400)
        after = await A.locator('[role="timer"]').inner_text()
        check("sprint survives a reload", secs(after) > 0 and secs(after) <= secs(before), f"{before} → {after}")

        # ---------- 6. mobile ----------
        ctxM, M, errM = await make(b, "Ada", vp=(390,844))
        await M.goto(BASE + "?room=quiet-cafe", wait_until="networkidle"); await M.wait_for_timeout(1600)
        check("no horizontal overflow at 390px", (await M.evaluate("()=>document.documentElement.scrollWidth")) <= 390)
        await M.get_by_role("button", name="Open session settings").click(); await M.wait_for_timeout(700)
        await M.screenshot(path="/home/user/shots/v2-mobile-sheet.png")
        await M.keyboard.press("Escape")

        await A.screenshot(path="/home/user/shots/v2-final-desktop.png", full_page=True)
        await B.screenshot(path="/home/user/shots/v2-final-guest.png", full_page=True)

        errors = err0 + errA + errB + errM
        check("zero console errors", len(errors) == 0, str(errors[:3]))
        await b.close()

    return summarise()

sys.exit(asyncio.run(main()))
