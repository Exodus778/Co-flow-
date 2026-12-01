#!/usr/bin/env bash
# Dependency-free static server for the built app.
# `dist` is a build artefact; `static-site` is the persisted copy so the preview
# still works in a fresh sandbox before `npm install` has run.
set -euo pipefail
cd "$(dirname "$0")"

[ -d static-site ] || { npm run build && cp -r dist static-site; }

exec python3 serve.py "${PORT:-5173}" static-site
