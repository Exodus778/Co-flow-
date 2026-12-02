#!/usr/bin/env python3
"""
Static server for the built app. No dependencies.

It exists instead of `python3 -m http.server` for three reasons. Cache headers,
because a cached index.html pointing at deleted hashed assets is the classic
"my update did not show up". A build stamp on every response, so you can see
which build the browser is really running. And the security headers, which a
local file server never sends and which the browser suite checks for.

Usage: python3 scripts/serve.py [port] [directory]
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import json
import mimetypes
import os
import re
import sys
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", "5173"))
ROOT = os.path.abspath(
    sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "static-site")
)

# Only genuinely content-hashed filenames (…-CHdDi4_i.js) may be cached forever.
# The stable entry (`/assets/app.js`, `/assets/app.css`) must always be
# revalidated, so an old cached document still boots the newest code.
HASHED_NAME = re.compile(r"[.-][A-Za-z0-9_-]{8,}\.(?:js|css|png|svg|webmanifest)$")
TEXT_EXTENSIONS = (".html", ".js", ".css", ".svg", ".webmanifest", ".json", ".txt")


INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.S)


def inline_script_hashes(path: str) -> list[str]:
    """
    CSP hashes for the two inline scripts in index.html: the theme flash guard and
    the stale-build guard. Hashing them keeps script-src free of unsafe-inline.
    The hashes follow the served document, so a new build never needs a code edit.
    """
    try:
        with open(path, encoding="utf-8") as handle:
            html = handle.read()
    except OSError:
        return []

    hashes = []
    for body in INLINE_SCRIPT.findall(html):
        digest = hashlib.sha256(body.encode("utf-8")).digest()
        hashes.append(f"'sha256-{base64.b64encode(digest).decode('ascii')}'")
    return hashes


def content_security_policy(hashes: list[str]) -> str:
    """
    One policy, no nonces (there is no per-request rendering to mint them from).

    connect-src carries Supabase over https and wss, which is the only origin the
    app talks to. frame-ancestors allows the preview host to embed the app, which
    is why it cannot be none; everything else is locked to self.
    """
    script_src = " ".join(["'self'", *hashes]) if hashes else "'self'"
    return "; ".join(
        [
            "default-src 'self'",
            f"script-src {script_src}",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data:",
            "font-src 'self' data:",
            "media-src 'self' blob:",
            "worker-src 'self'",
            "manifest-src 'self'",
            "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
            # The app is embedded in the preview proxy's iframe; a wildcard here
            # would let anyone frame it, so it names e2b explicitly.
            "frame-ancestors 'self' https://*.e2b.app",
            "base-uri 'none'",
            "form-action 'self'",
            "object-src 'none'",
        ]
    )


def detect_build(directory: str):
    """Read the entry file and build stamp out of index.html so nothing lies."""
    try:
        with open(os.path.join(directory, "index.html"), "r", encoding="utf-8") as handle:
            html = handle.read()
    except OSError:
        return "dev", "", "unknown"

    stamp_match = re.search(r'name="coflow-build" content="([^"]+)"', html)
    entry_match = re.search(r"/assets/([A-Za-z0-9._-]+\.js)", html)
    stamp = stamp_match.group(1) if stamp_match else ""
    entry = entry_match.group(1) if entry_match else "app.js"
    return entry, stamp, "/".join(x for x in (entry, stamp) if x)


BUILD_ENTRY, BUILD_STAMP, BUILD = detect_build(ROOT)

CSP = content_security_policy(inline_script_hashes(os.path.join(ROOT, "index.html")))

# Nothing here asks for a device. Say so, rather than leaving it to inheritance.
PERMISSIONS_POLICY = (
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=()"
)


# Only these are worth compressing: JSON config, JS, CSS, SVG, HTML.
COMPRESSIBLE = (
    "text/",
    "application/javascript",
    "application/json",
    "application/manifest+json",
    "image/svg+xml",
)
COMPRESS_MIN_BYTES = 1024


class CoFlowHandler(SimpleHTTPRequestHandler):
    server_version = "CoFlowStatic/2.0"

    def _send_file(self, target: str, head_only: bool = False) -> None:
        """
        Serve one file, gzipped when the client accepts it.

        The entry bundle is ~367 kB of JavaScript; shipping it uncompressed costs
        a third of a second on a slow link for no reason. Compression happens per
        request here (a few milliseconds at this size) rather than through a
        build-time asset pipeline, which the project deliberately doesn't have.
        """
        try:
            with open(target, "rb") as handle:
                data = handle.read()
        except OSError:
            self.send_error(404, "Not found")
            return

        content_type = mimetypes.guess_type(target)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type in (
            "application/javascript",
            "application/json",
            "application/manifest+json",
            "image/svg+xml",
        ):
            content_type += "; charset=utf-8"

        accepts = self.headers.get("Accept-Encoding", "").lower()
        body = data
        encoding = None

        # A .br file beside the asset, written at publish time, is the cheapest
        # win available: brotli lands most of a second ahead of gzip on this
        # bundle and costs the server nothing but a read.
        brotli_path = f"{target}.br"
        if (
            len(data) >= COMPRESS_MIN_BYTES
            and content_type.startswith(COMPRESSIBLE)
            and "br" in accepts
            and os.path.exists(brotli_path)
        ):
            try:
                with open(brotli_path, "rb") as handle:
                    body = handle.read()
                encoding = "br"
            except OSError:
                body, encoding = data, None

        if encoding is None and (
            len(data) >= COMPRESS_MIN_BYTES
            and content_type.startswith(COMPRESSIBLE)
            and "gzip" in accepts
        ):
            body = gzip.compress(data, 6)
            encoding = "gzip"

        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if encoding:
            self.send_header("Content-Encoding", encoding)
            self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def end_headers(self) -> None:
        path = self.path.split("?", 1)[0]
        self.send_header("X-CoFlow-Build", BUILD)
        # Never let a proxy or browser pin the document.
        if HASHED_NAME.search(os.path.basename(path)):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            # Some CDNs ignore Cache-Control but obey the vendor-prefixed forms.
            self.send_header("CDN-Cache-Control", "no-store")
            self.send_header("Surrogate-Control", "no-store")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Permissions-Policy", PERMISSIONS_POLICY)
        self.send_header("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
        self.send_header("Cross-Origin-Resource-Policy", "same-site")
        # Ignored over plain http, meaningful the moment this sits behind TLS.
        self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        super().end_headers()

    def _send_build_json(self) -> None:
        """
        The truth about what this server is currently serving.

        A document cached by a browser or a CDN has no other way to find out it
        is out of date: index.html carries its own stamp, and this endpoint
        carries the server's. The inline guard in index.html compares the two
        and reloads itself against the current build exactly once.
        """
        body = json.dumps(
            {"build": BUILD_STAMP, "entry": BUILD_ENTRY, "server": "CoFlowStatic/2.0"}
        ).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802 - stdlib naming
        path = self.path.split("?", 1)[0]
        if path == "/build.json":
            self._send_build_json()
            return
        # Any document cached before the switch to stable entry names still
        # references a hashed bundle that no longer exists. Map it onto the
        # current entry instead of 404-ing, so even a pinned page self-heals.
        legacy = re.fullmatch(r"/assets/index-[A-Za-z0-9_-]+\.(js|css)", path)
        if legacy and not os.path.exists(os.path.join(ROOT, path.lstrip("/"))):
            self.path = f"/assets/app.{legacy.group(1)}"
            path = self.path
        target = os.path.join(ROOT, path.lstrip("/"))
        # Single-page app: extension-less routes fall back to index.html.
        if not os.path.exists(target) and "." not in os.path.basename(path):
            self.path = "/index.html"
            target = os.path.join(ROOT, "index.html")
        if os.path.isdir(target):
            target = os.path.join(target, "index.html")
        self._send_file(target)

    def do_HEAD(self) -> None:  # noqa: N802 - stdlib naming
        path = self.path.split("?", 1)[0]
        if path == "/build.json":
            self._send_build_json()
            return
        target = os.path.join(ROOT, path.lstrip("/"))
        if not os.path.exists(target) and "." not in os.path.basename(path):
            target = os.path.join(ROOT, "index.html")
        # A bare "/" resolves to the site directory, same as in do_GET. Without
        # this, HEAD / opens a directory and answers 404, which is what health
        # checks and fetch prefetches ask for first.
        if os.path.isdir(target):
            target = os.path.join(target, "index.html")
        self._send_file(target, head_only=True)

    def log_message(self, fmt: str, *args) -> None:
        stamp = time.strftime("%H:%M:%S")
        sys.stdout.write(f"{stamp} {self.address_string()} {fmt % args}\n")
        sys.stdout.flush()


def main() -> None:
    if not os.path.isdir(ROOT):
        sys.stderr.write(f"serve.py: {ROOT} does not exist, run `npm run build` first\n")
        raise SystemExit(1)

    handler = partial(CoFlowHandler, directory=ROOT)
    with ThreadingHTTPServer(("0.0.0.0", PORT), handler) as httpd:
        httpd.daemon_threads = True
        print(f"CoFlow static · build {BUILD}")
        print(f"  serving {ROOT}")
        print(f"  listening on http://0.0.0.0:{PORT}")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nstopped")


if __name__ == "__main__":
    main()
