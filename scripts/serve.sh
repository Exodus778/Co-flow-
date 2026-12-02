#!/usr/bin/env bash
# Serve the built app. static-site is a copy of dist, kept in the repo working
# tree so a fresh checkout can preview without running a build first.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d static-site ] || { npm run build && cp -r dist static-site; }

exec python3 scripts/serve.py "${PORT:-5173}" static-site
