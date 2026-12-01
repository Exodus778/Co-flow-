"""Shared bootstrap for the CoFlow browser suites.

Chromium comes from CHROME (or a known sandbox path); the app comes from
COFLOW_URL (default: the local preview server). Nothing here reaches the network
except the app under test.
"""

import os
import sys

CHROME = os.environ.get(
    "CHROME", "/home/user/.local/share/choreographer/deps/chrome-linux64/chrome"
)
BASE = os.environ.get("COFLOW_URL", "http://127.0.0.1:5173/")
LAUNCH_ARGS = ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"]

results = []


def check(label, ok, detail=""):
    results.append((ok, label, detail))
    print(("PASS " if ok else "FAIL ") + label + (f"  [{detail}]" if detail else ""))


def summarise() -> int:
    passed = sum(1 for ok, _, _ in results if ok)
    print(f"\n{passed}/{len(results)} passed")
    return 0 if passed == len(results) else 1
