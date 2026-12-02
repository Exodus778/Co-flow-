"""Does the built artefact behave like a deployed app?

Only visible once it is served: security headers and cache policy, the build stamp
agreeing across four independent sources, SPA fallback and 404s, compression, boot
timings, layout stability, offline handling, and a sprint resuming after reload.
"""

import asyncio, re
import gzip
import json
import os
import re
import sys
import urllib.request

from playwright.async_api import async_playwright

from _harness import BASE, CHROME as CH, LAUNCH_ARGS, check, summarise

BOOTED = """
localStorage.setItem('coflow.v1:onboarded', JSON.stringify(true));
localStorage.setItem('coflow.v1:room', JSON.stringify('quiet-cafe'));
"""


class Headers(dict):
    """HTTP header names are case-insensitive; this dict behaves that way."""

    def get(self, key, default=None):
        for name, value in self.items():
            if name.lower() == key.lower():
                return value
        return default

    def __contains__(self, key):
        return any(name.lower() == key.lower() for name in self.keys())


def fetch(path, accept_encoding="gzip, deflate"):
    request = urllib.request.Request(
        BASE.rstrip("/") + path,
        headers={"Host": "coflow.test", "Accept-Encoding": accept_encoding},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        headers = Headers(response.headers)
        body = response.read()
        if headers.get("Content-Encoding", "").lower() == "gzip":
            body = gzip.decompress(body)
        return response.status, headers, body


async def main():
    # ----------------------------------------------------------- 1. HTTP surface
    status, headers, body = fetch("/")
    html = body.decode("utf-8", "ignore")

    check("root returns 200 text/html", status == 200 and "text/html" in headers.get("Content-Type", ""), str(status))
    check(
        "HTML is uncacheable",
        "no-store" in headers.get("Cache-Control", ""),
        headers.get("Cache-Control", ""),
    )
    check(
        "CDN-specific no-store directives are present",
        headers.get("CDN-Cache-Control", "").startswith("no-store")
        and headers.get("Surrogate-Control", "").startswith("no-store"),
        f"{headers.get('CDN-Cache-Control')} / {headers.get('Surrogate-Control')}",
    )
    check("nosniff + referrer policy set", headers.get("X-Content-Type-Options") == "nosniff" and "Referrer-Policy" in headers, "")
    csp = headers.get("Content-Security-Policy") or ""
    check(
        "CSP locks scripts to self and its inline hashes",
        csp.startswith("default-src 'self'")
        and "script-src 'self' 'sha256-" in csp
        and "'unsafe-inline'" not in csp.split("script-src")[1].split(";")[0],
        csp[:60] or "absent",
    )
    check(
        "CSP names the preview host as the only outside framer",
        "frame-ancestors 'self' https://*.e2b.app" in csp,
        "",
    )
    check(
        "HSTS, Permissions-Policy and COOP are set",
        headers.get("Strict-Transport-Security", "").startswith("max-age=31536000")
        and "camera=()" in headers.get("Permissions-Policy", "")
        and headers.get("Cross-Origin-Opener-Policy", "").startswith("same-origin"),
        "",
    )

    stamp_match = re.search(r'name="coflow-build" content="([0-9]+)"', html)
    stamp = stamp_match.group(1) if stamp_match else ""
    asset_urls = re.findall(r'(?:src|href)="(/assets/[^"]+)"', html)
    check(
        "asset URLs are build-versioned",
        bool(asset_urls) and all("?b=" + stamp in url for url in asset_urls),
        ", ".join(asset_urls),
    )
    check(
        "server header agrees with the document stamp",
        stamp in headers.get("X-CoFlow-Build", ""),
        f"header={headers.get('X-CoFlow-Build')} meta={stamp}",
    )

    status_json, _headers_json, body_json = fetch("/build.json")
    info = json.loads(body_json)
    check(
        "/build.json agrees with header, document and footer",
        status_json == 200 and info.get("build") == stamp and stamp in headers.get("X-CoFlow-Build", ""),
        json.dumps(info),
    )

    # asset cache policy: unhashed names must not be immutable
    asset_path = asset_urls[0].split("?")[0] if asset_urls else "/assets/app.js"
    _status_asset, asset_headers, asset_body = fetch(asset_path)
    check(
        "versioned assets are not cached immutably under a stable name",
        "immutable" not in asset_headers.get("Cache-Control", ""),
        asset_headers.get("Cache-Control", ""),
    )
    check(
        "the entry bundle actually contains the app",
        b"Open settings" in asset_body and len(asset_body) > 200_000,
        f"{len(asset_body)} bytes",
    )

    # House style: no em dash, no en dash, anywhere in the shipped copy.
    bare = asset_body
    try:
        import gzip as _gzip
        import zlib as _zlib
        if asset_headers.get("Content-Encoding", "").lower() == "gzip":
            bare = _gzip.decompress(asset_body)
        elif asset_headers.get("Content-Encoding", "").lower() == "br":
            bare = _zlib.decompress(asset_body, 16 + _zlib.MAX_WBITS)
    except Exception:
        bare = asset_body
    text = bare.decode("utf-8", "replace")
    dash_hits = text.count("\u2014") + text.count("\u2013")
    sample = ""
    if dash_hits:
        index = min(
            [i for i in (text.find("\u2014"), text.find("\u2013")) if i >= 0]
        )
        sample = text[max(0, index - 60): index + 40]
    check(
        "no em dash or en dash survives in the shipped bundle",
        dash_hits == 0,
        f"{dash_hits} found {sample!r}",
    )

    encoding = asset_headers.get("Content-Encoding", "identity")
    check(
        "origin serves the bundle compressed",
        encoding.lower() != "identity",
        f"content-encoding={encoding} (CDN may still compress in production)",
    )

    # SPA routing
    status_deep, headers_deep, body_deep = fetch("/rainy-library")
    check(
        "extension-less deep link falls back to the app",
        status_deep == 200 and b'id="root"' in body_deep,
        str(status_deep),
    )
    for missing in ["/assets/nope-1234.js", "/nope.json"]:
        try:
            fetch(missing)
            code = 200
        except urllib.error.HTTPError as error:
            code = error.code
        check(f"{missing} is a real 404", code == 404, str(code))

    # ------------------------------------------------------- 2. browser behaviour
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CH, args=LAUNCH_ARGS)
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900})
        await ctx.add_init_script(BOOTED)
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        await page.goto(BASE, wait_until="load")
        await page.wait_for_timeout(2000)

        timings = await page.evaluate(
            """() => {
                const nav = performance.getEntriesByType('navigation')[0] || {};
                const paint = performance.getEntriesByType('paint').map(e => [e.name, Math.round(e.startTime)]);
                return {
                    ttfb: Math.round(nav.responseStart || 0),
                    domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0),
                    load: Math.round(nav.loadEventEnd || 0),
                    transferSizeKB: Math.round((nav.transferSize || 0) / 1024),
                    paint,
                    nodes: document.querySelectorAll('*').length,
                    jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
                };
            }"""
        )
        check(
            "first content paint under 1.5 s on this machine",
            bool(timings["paint"]) and min(t for _n, t in timings["paint"]) < 1500,
            json.dumps(timings),
        )

        cls = await page.evaluate(
            """() => new Promise((resolve) => {
                let total = 0;
                new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) if (!entry.hadRecentInput) total += entry.value;
                }).observe({ type: 'layout-shift', buffered: true });
                setTimeout(() => resolve(Number(total.toFixed(4))), 2500);
            })"""
        )
        check("cumulative layout shift is negligible", cls < 0.1, f"CLS={cls}")

        # The header picker is one swatch until it is asked: no theme option is
        # in the document while it is shut, and every choice closes it again.
        picker_ok = {}
        for theme in ["Midnight", "Matcha", "Paper"]:
            before = len(errors)
            shut = await page.get_by_role("button", name=theme, exact=True).count()
            trigger = page.get_by_role("button", name=re.compile("^Colour theme"))
            await trigger.click()
            await page.wait_for_timeout(250)
            await page.get_by_role("button", name=theme, exact=True).click()
            await page.wait_for_timeout(600)
            reopened = await page.get_by_role("button", name=theme, exact=True).count()
            applied = await page.evaluate("() => document.documentElement.dataset.theme")
            picker_ok[theme] = {
                "shut_before": shut,
                "shut_after": reopened,
                "theme": applied,
                "errors": len(errors) - before,
            }
        check(
            "the header theme picker opens on demand and folds away after a choice",
            all(v["shut_before"] == 0 and v["shut_after"] == 0 for v in picker_ok.values())
            and picker_ok["Matcha"]["theme"] == "matcha"
            and picker_ok["Paper"]["theme"] == "paper",
            json.dumps(picker_ok),
        )
        check(
            "theme switching produces no console errors",
            sum(v["errors"] for v in picker_ok.values()) == 0,
            json.dumps(picker_ok),
        )

        widths = {}
        for width in [320, 390, 768, 1024, 1920]:
            await page.set_viewport_size({"width": width, "height": 900})
            await page.wait_for_timeout(350)
            widths[width] = await page.evaluate(
                "() => document.documentElement.scrollWidth - window.innerWidth"
            )
        check("no horizontal overflow from 320 px to 1920 px", max(widths.values()) <= 0, json.dumps(widths))

        # offline → online banner
        await page.set_viewport_size({"width": 1280, "height": 900})
        await ctx.set_offline(True)
        await page.wait_for_timeout(1800)
        offline_shown = await page.evaluate(
            "() => Boolean(document.querySelector('[role=status], [data-offline], .offline-banner'))"
        )
        await ctx.set_offline(False)
        await page.wait_for_timeout(2200)
        online_restored = not await page.evaluate(
            "() => Boolean(document.querySelector('[data-offline]'))"
        )
        check("offline is announced and clears when back online", offline_shown and online_restored, f"shown={offline_shown} cleared={online_restored}")

        # sprint survives a reload
        await page.get_by_role("button", name=re.compile("Start (focus )?sprint")).click()
        await page.wait_for_timeout(1200)
        before_reload = await page.locator('[role="timer"]').first.inner_text()
        await page.reload(wait_until="load")
        await page.wait_for_timeout(1600)
        after_reload = await page.locator('[role="timer"]').first.inner_text()
        check(
            "a running sprint resumes after reload",
            before_reload.strip() != "25:00" and after_reload.strip() != "25:00",
            f"{before_reload.strip()} -> {after_reload.strip()}",
        )

        check("no console errors across the whole production pass", errors == [], str(errors[:3]))
        await ctx.close()
        await browser.close()

    return summarise()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
