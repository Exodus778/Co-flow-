"""Optional accounts, tested without creating a user in your Supabase project.

Failure paths (wrong password, bad email) run against the live project, because
they write nothing. The states that would need an account, signup success and
magic-link, are produced by intercepting requests and answering Supabase's
endpoints ourselves, so no test user is ever created.

The product rule under test throughout: nothing about guests changes.
"""

import asyncio
import json
import re
import sys

from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

BOOTED = """
localStorage.setItem('coflow.v1:onboarded', JSON.stringify(true));
localStorage.setItem('coflow.v1:room', JSON.stringify('quiet-cafe'));
"""


async def new_page(browser, vp=(1440, 950)):
    ctx = await browser.new_context(viewport={"width": vp[0], "height": vp[1]})
    await ctx.add_init_script(BOOTED)
    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    def _console(m):
        if m.type == "error" and "Failed to load resource" not in m.text:
            errors.append(m.text)
    page.on("console", _console)
    return ctx, page, errors


async def open_auth(page):
    button = page.get_by_role("button", name=re.compile("Sign in|Account:"))
    await button.first.click()
    await page.wait_for_timeout(700)
    return page.locator("[data-auth-surface]")


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)

        # ------------------------------------------------------- 1. discovery
        ctx, page, errors = await new_page(browser)
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1800)
        check(
            "header offers an account entry point",
            await page.get_by_role("button", name="Sign in or create an account").count() == 1,
        )

        # guests are unaffected: the room is fully usable, no modal in the way
        check(
            "the room is usable without signing in",
            await page.get_by_role("button", name=re.compile("Start (focus )?sprint")).count() == 1
            and await page.locator('[role="timer"]').count() == 1,
        )

        surface = await open_auth(page)
        check(
            "the signup screen opens",
            await surface.locator("h1", has_text="One small thing").count() == 1,
        )
        check(
            "signup asks for name, email and password",
            await surface.locator("#auth-name").count() == 1
            and await surface.locator("input[type=email]").count() == 1
            and await surface.locator("input[type=password]").count() == 1,
        )
        check(
            "a generated guest name is not pre-filled as your account name",
            (await surface.locator("#auth-name").input_value()) == "",
        )

        # ------------------------------------------------------- 2. validation
        submit = surface.locator('form button[type="submit"]').first
        await submit.click(force=True)
        await page.wait_for_timeout(400)
        submit_disabled = await submit.is_disabled()
        check("submit stays disabled until the form is valid", submit_disabled)

        await surface.locator("#auth-name").fill("Ada")
        await surface.locator("input[type=email]").fill("not-an-email")
        await surface.locator("input[type=password]").fill("short")
        await page.wait_for_timeout(200)
        still_disabled = await submit.is_disabled()
        check("an invalid email or short password keeps submit disabled", still_disabled)

        # a complete, valid form enables submit
        await surface.locator("input[type=email]").fill("ada@example.com")
        await surface.locator("input[type=password]").fill("correct-horse-battery")
        await page.wait_for_timeout(300)
        check(
            "a long password enables submit",
            not await submit.is_disabled(),
        )
        await surface.get_by_role("button", name="Show password").click()
        visible = await surface.locator("input[type=text][name=new-password]").count()
        check("password reveal toggles the field type", visible == 1)

        picker = surface.get_by_role("button", name=re.compile("^Colour theme"))
        hidden = await surface.get_by_role("button", name="Matcha", exact=True).count()
        check("the theme picker stays collapsed until it is asked", hidden == 0, f"visible options={hidden}")

        await picker.click()
        await page.wait_for_timeout(400)
        await surface.get_by_role("button", name="Matcha", exact=True).click()
        await page.wait_for_timeout(900)
        themed = await page.evaluate("() => document.documentElement.dataset.theme")
        collapsed = await surface.get_by_role("button", name="Matcha", exact=True).count()
        check(
            "picking a theme applies it and folds the picker away",
            themed == "matcha" and collapsed == 0,
            f"{themed}, options still visible={collapsed}",
        )
        await picker.click()
        await page.wait_for_timeout(300)
        await surface.get_by_role("button", name="Midnight", exact=True).click()
        await page.wait_for_timeout(700)

        # --------------------------------------------------- 3. keyboard + a11y
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(500)
        closed = await surface.locator("h1", has_text="One small thing").count() == 0
        focus_back = await page.evaluate(
            "() => document.activeElement?.getAttribute('aria-label') || ''"
        )
        check(
            "Escape closes the screen and returns focus to the account button",
            closed and "Sign in" in focus_back,
            focus_back,
        )
        await ctx.close()

        # ------------------------------------- 4. real network: wrong password
        ctx, page, errors = await new_page(browser)
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1600)
        surface = await open_auth(page)
        await surface.get_by_role("button", name="Sign in", exact=True).click()
        await page.wait_for_timeout(300)
        await surface.locator("input[type=email]").fill("coflow.qa.nonexistent@example.com")
        await surface.locator("input[type=password]").fill("definitely-not-the-password")
        await surface.locator('form button[type="submit"]').first.click()
        await page.wait_for_timeout(4000)
        error_text = ""
        alerts = page.get_by_role("alert")
        if await alerts.count():
            error_text = (await alerts.first.inner_text()).strip()
        check(
            "a wrong password surfaces a human error, not a crash",
            bool(error_text) and errors == [],
            error_text[:80],
        )
        await ctx.close()

        # ------------------------------- 5. simulated signup (no real account)
        ctx, page, errors = await new_page(browser)
        await ctx.route(
            "**/auth/v1/signup*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(
                    {
                        "id": "00000000-0000-4000-8000-000000000000",
                        "email": "ada@example.com",
                        "confirmation_sent_at": "2026-12-01T08:00:00Z",
                        "user_metadata": {"display_name": "Ada"},
                    }
                ),
            ),
        )
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1600)
        surface = await open_auth(page)
        await surface.locator("#auth-name").fill("Ada")
        await surface.locator("input[type=email]").fill("ada@example.com")
        await surface.locator("input[type=password]").fill("correct-horse-battery")
        await surface.locator('form button[type="submit"]').first.click()
        await page.wait_for_timeout(3000)
        confirm_shown = await surface.locator("text=Check your inbox").count()
        check(
            "signup with confirmation on shows a check-your-inbox state",
            confirm_shown == 1,
            f"alerts={await page.get_by_role('alert').count()}",
        )
        await page.screenshot(path="/home/user/shots/auth-confirm.png")

        # a lost email must not be a dead end: the resend control is right there,
        # counting down with the project's own one-a-minute limit
        resend = surface.get_by_role("button", name=re.compile("^Send it again"))
        resend_text = (await resend.inner_text()) if await resend.count() else ""
        check(
            "the check-your-inbox state offers a resend with a countdown",
            await resend.count() == 1 and "in 4" in resend_text,
            resend_text,
        )
        await ctx.close()

        # --------------------------------------- 6. simulated magic-link send
        ctx, page, errors2 = await new_page(browser)
        await ctx.route(
            "**/auth/v1/otp*",
            lambda route: route.fulfill(status=200, content_type="application/json", body="{}"),
        )
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1600)
        surface = await open_auth(page)
        await surface.locator("input[type=email]").fill("ada@example.com")
        await surface.get_by_role("button", name="Email me a sign in link instead").click()
        await page.wait_for_timeout(2500)
        check(
            "the magic-link path confirms the email was sent",
            await surface.locator("text=Link sent").count() == 1,
        )
        await ctx.close()

        # -------------------------------- 7. settings is the second entry point
        ctx, page, errors3 = await new_page(browser)
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1600)
        await page.get_by_role("button", name="Open settings").click()
        await page.wait_for_timeout(600)
        signin_in_settings = await page.get_by_role("dialog").get_by_role(
            "button", name="Sign in"
        ).count()
        check("Settings offers the same entry point", signin_in_settings >= 1)
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(400)
        await page.screenshot(path="/home/user/shots/auth-desktop.png")
        await ctx.close()

        # --------------------------------------- 8. guest invite flow untouched
        ctx, page, errors4 = await new_page(browser)
        await page.goto(BASE + "?i=" + "garbage-code", wait_until="load")
        await page.wait_for_timeout(1500)
        check(
            "a guest with a bad invite never meets an auth wall",
            await page.locator("h1").count() >= 1 and errors4 == [],
            str(errors4[:1]),
        )
        await ctx.close()

        # ------------------------------- 9. the door greets a clean device
        ctx, page, door_errors = await browser.new_context(
            viewport={"width": 1440, "height": 950}
        ), None, None
        ctx = ctx
        page = await ctx.new_page()
        door_errors = []
        page.on("pageerror", lambda e: door_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: door_errors.append(m.text) if m.type == "error" else None)
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1500)

        door = page.locator("[data-auth-surface]")
        check("a clean device lands on the account page", await door.count() == 1)
        check(
            "setup does not appear before the door is answered",
            await page.locator("#onboarding-name").count() == 0,
        )
        check(
            "the doorway still leaves the room un-asked",
            await page.get_by_role("button", name="Start focus").count() == 0
            or not await page.get_by_role("button", name="Start focus").is_visible(),
        )

        await page.get_by_role("button", name="Continue as a guest").click()
        await page.wait_for_timeout(900)
        check(
            "the guest path leads straight into setup",
            await page.locator("#onboarding-name").count() == 1,
        )
        await page.get_by_role("button", name="Skip setup").click()
        await page.wait_for_timeout(700)
        check(
            "the room arrives after setup, with the door gone",
            await page.get_by_role("button", name="Start focus").count() == 1
            and await door.count() == 0,
        )

        await page.reload(wait_until="load")
        await page.wait_for_timeout(1400)
        check(
            "answering the door once is enough for this device",
            await page.locator("[data-auth-surface]").count() == 0
            and await page.get_by_role("button", name="Start focus").count() == 1,
        )
        check("no console errors on the door pass", door_errors == [], str(door_errors[:2]))
        await page.screenshot(path="/home/user/shots/door-first-run.png")
        await ctx.close()

        # an invite link never meets the door
        ctx, page, invite_errors = await browser.new_context(
            viewport={"width": 1440, "height": 950}
        ), None, None
        page = await ctx.new_page()
        invite_errors = []
        page.on("pageerror", lambda e: invite_errors.append(f"pageerror: {e}"))
        await page.goto(BASE + "?i=garbage-code", wait_until="load")
        await page.wait_for_timeout(1400)
        check(
            "an invite link skips the account page entirely",
            await page.locator("[data-auth-surface]").count() == 0 and invite_errors == [],
            str(invite_errors[:1]),
        )
        await ctx.close()

        # ------------------------------------------------- 8. password recovery
        ctx, page, reset_errors = await new_page(browser)
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1400)
        surface = await open_auth(page)
        # the door opens on signup; recovery belongs to the sign-in form
        await surface.get_by_role("button", name="Sign in", exact=True).first.click()
        await page.wait_for_timeout(500)
        forgot = page.get_by_role("button", name="Forgot password?")
        check("the sign-in form offers password recovery", await forgot.count() == 1, await forgot.count())
        await forgot.click()
        await page.wait_for_timeout(500)
        resetting = await page.get_by_role("button", name="Send reset link").count()
        check("requesting a reset asks for one thing: the email", resetting == 1)
        check(
            "the reset request hides the magic link and the divider",
            await page.get_by_role("button", name=re.compile("Email me a sign", re.I)).count() == 0,
            "",
        )
        back = page.get_by_role("button", name=re.compile("Back to sign in", re.I))
        if await back.count():
            await back.first.click()
            await page.wait_for_timeout(400)
            check(
                "and there is a way back to signing in",
                await page.get_by_role("button", name="Send reset link").count() == 0,
                "",
            )
        await ctx.close()

        # -------------------------------- 9. the reset link itself
        #
        # Two shapes arrive from Supabase, and only one of them says what it is:
        #   implicit  #access_token=...&type=recovery
        #   pkce      ?code=<uuid>   (the type does not survive the redirect)
        # The PKCE case can only be recognised by the intent this browser wrote
        # when it asked for the mail, so that is what these checks exercise.

        def recovery_session():
            return {
                "access_token": "stub.header.payload",
                "token_type": "bearer",
                "expires_in": 3600,
                "expires_at": 9999999999,
                "refresh_token": "stub-refresh",
                "user": {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "aud": "authenticated",
                    "email": "ada@example.com",
                    "created_at": "2026-01-01T00:00:00Z",
                    "user_metadata": {"display_name": "Ada"},
                },
            }

        async def seeded_page(script):
            ctx = await browser.new_context(viewport={"width": 1440, "height": 950})
            await ctx.add_init_script(
                "localStorage.setItem('coflow.v1:door','guest');"
                "localStorage.setItem('coflow.v1:onboarded','true');" + script
            )
            page = await ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            return ctx, page, errors

        # PKCE, with the intent marker a real visit would have written
        ctx, page, pkce_errors = await seeded_page(
            "localStorage.setItem('coflow.v1:resetIntent', String(Date.now()));"
            # auth-js keeps its PKCE verifier here; without one the exchange is
            # refused before it ever leaves the browser.
            "localStorage.setItem('coflow.auth-code-verifier', JSON.stringify('test-verifier'));"
        )
        exchanged = []

        async def stub_token(route):
            exchanged.append(route.request.post_data or "")
            await route.fulfill(
                status=200, content_type="application/json", body=json.dumps(recovery_session())
            )

        await page.route("**/auth/v1/token*", stub_token)
        await page.goto(BASE + "?code=test-recovery-code", wait_until="load")
        await page.wait_for_timeout(2200)
        asked = page.get_by_text("Choose a new password", exact=True)
        check("a reset link opens the set-a-password screen", await asked.count() == 1, await asked.count())
        new_field = await page.get_by_label(re.compile("New password", re.I)).count()
        confirm_field = await page.get_by_label(re.compile("Confirm", re.I)).count()
        check("it asks for the password twice", new_field == 1 and confirm_field == 1, f"{new_field} / {confirm_field}")
        check("it trades the code for a session before asking", bool(exchanged), exchanged[:1])
        check(
            "the code is taken out of the address bar",
            "code=" not in page.url and "type=recovery" not in page.url,
            page.url,
        )
        check("no page errors on the recovery pass", pkce_errors == [], str(pkce_errors[:2]))
        await ctx.close()

        # ------------------------ 9. the door, once you are already through it
        # Sign in for real through the form, with Supabase's token endpoint
        # answering from a fixture, then look at what the door becomes.
        session = {
            "access_token": "test-access-token",
            "token_type": "bearer",
            "expires_in": 3600,
            "refresh_token": "test-refresh-token",
            "user": {
                "id": "11111111-1111-4111-8111-111111111111",
                "aud": "authenticated",
                "role": "authenticated",
                "email": "ada@example.com",
                "email_confirmed_at": "2026-11-01T09:00:00Z",
                "created_at": "2026-11-01T09:00:00Z",
                "user_metadata": {"display_name": "Ada"},
            },
        }

        ctx, page, profile_errors = await new_page(browser, vp=(430, 900))
        await ctx.route(
            "**/auth/v1/token*",
            lambda route: route.fulfill(
                status=200, content_type="application/json", body=json.dumps(session)
            ),
        )
        await ctx.route(
            "**/auth/v1/user*",
            lambda route: route.fulfill(
                status=200, content_type="application/json", body=json.dumps(session["user"])
            ),
        )
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1600)
        surface = await open_auth(page)
        await surface.get_by_role("button", name="Sign in", exact=True).click()
        await page.wait_for_timeout(300)
        await surface.locator("input[type=email]").fill("ada@example.com")
        await surface.locator("input[type=password]").fill("correct-horse-battery")
        await surface.locator('form button[type="submit"]').first.click()
        await page.wait_for_timeout(2600)
        if await page.locator("[data-auth-surface]").count():
            await page.keyboard.press("Escape")
            await page.wait_for_timeout(600)

        header = page.get_by_role("button", name=re.compile("^Account:"))
        check("the header turns into the account once signed in", await header.count() == 1, "")
        await header.first.click()
        await page.wait_for_timeout(900)
        surface = page.locator("[data-auth-surface]")
        check(
            "it opens the profile, not a sign-in form",
            await surface.get_by_text("Signed in", exact=True).count() == 1
            and await surface.locator("input[type=password]").count() == 0,
            "",
        )
        check(
            "the profile names the account and its address",
            await surface.get_by_text("ada@example.com").count() >= 1
            and await surface.get_by_role("heading", name="Ada").count() == 1,
            "",
        )
        check(
            "it says what is stored where",
            await surface.get_by_text("this browser only", exact=True).count() == 1,
            "",
        )
        check(
            "the profile offers sign out",
            await surface.get_by_role("button", name="Sign out").count() == 1,
            "",
        )
        await page.screenshot(path="/home/user/shots/profile-panel.png")

        await surface.get_by_role("button", name="Sign out").click()
        await page.wait_for_timeout(2000)
        check(
            "signing out closes the page and leaves you in the room",
            await page.locator("[data-auth-surface]").count() == 0
            and await page.get_by_role("button", name="Sign in or create an account").count() == 1,
            "",
        )
        check("no page errors on the profile pass", profile_errors == [], str(profile_errors[:2]))
        await ctx.close()

        # the same ?code= without a reset behind it is a magic link, not a reset
        ctx, page, magic_errors = await seeded_page("")
        await page.goto(BASE + "?code=test-magic-link", wait_until="load")
        await page.wait_for_timeout(2000)
        claimed = await page.evaluate("window.__coflowRecovery ?? 'unset'")
        check(
            "a magic link is not mistaken for a password reset",
            claimed == "unset"
            and await page.get_by_text("Choose a new password", exact=True).count() == 0
            and await page.get_by_text("That link did not work", exact=True).count() == 0,
            claimed,
        )
        await ctx.close()

        # a link that cannot be used says so, and offers the way round it
        ctx, page, broken_errors = await seeded_page("")
        await page.goto(
            BASE + "#access_token=damaged&refresh_token=damaged&type=recovery", wait_until="load"
        )
        await page.wait_for_timeout(2200)
        failed = page.get_by_text("That link did not work", exact=True)
        check("an unusable reset link explains itself", await failed.count() == 1, await failed.count())
        check(
            "and offers a new link instead of a dead end",
            await page.get_by_role("button", name="Send a new link").count() == 1,
            "",
        )
        check(
            "the spent token never lingers in the URL",
            "access_token" not in page.url,
            page.url,
        )
        check("no page errors on the broken-link pass", broken_errors == [], str(broken_errors[:2]))
        await ctx.close()

        # a refused send keeps the reset form, with the reason in it
        ctx, page, limit_errors = await seeded_page("")
        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(1400)
        surface = await open_auth(page)
        await surface.get_by_role("button", name="Sign in", exact=True).first.click()
        await page.wait_for_timeout(400)
        await page.get_by_role("button", name="Forgot password?").click()
        await page.wait_for_timeout(400)

        async def stub_limited(route):
            await route.fulfill(
                status=429,
                content_type="application/json",
                body=json.dumps(
                    {
                        "code": 429,
                        "error_code": "over_email_send_rate_limit",
                        "msg": "email rate limit exceeded",
                    }
                ),
            )

        await page.route("**/auth/v1/recover*", stub_limited)
        await page.get_by_label(re.compile("^Email$", re.I)).fill("ada@example.com")
        await page.get_by_role("button", name="Send reset link").click()
        await page.wait_for_timeout(1200)
        refusal = await page.get_by_role("alert").inner_text()
        check(
            "a refused reset keeps the form and names the limit",
            "mail limit" in refusal,
            refusal,
        )
        check(
            "and the button is still there to try again",
            await page.get_by_role("button", name="Send reset link").count() == 1,
            "",
        )
        check("no page errors on the limited-send pass", limit_errors == [], str(limit_errors[:2]))
        await ctx.close()


        all_errors = errors + errors2 + errors3 + errors4 + door_errors
        check("no console errors across the auth pass", all_errors == [], str(all_errors[:3]))
        await browser.close()
    return summarise()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
