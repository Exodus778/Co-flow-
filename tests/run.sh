#!/usr/bin/env bash
# Runs every CoFlow browser suite against the built app.
#   ./tests/run.sh            all suites
#   ./tests/run.sh security   one suite
# Needs: the preview server on $COFLOW_URL (start it with ./scripts/serve.sh).
set -uo pipefail
cd "$(dirname "$0")/.."

export LD_LIBRARY_PATH=$(find /tmp/debs/root -type d -name x86_64-linux-gnu 2>/dev/null | tr '\n' ':'):${LD_LIBRARY_PATH:-}
export COFLOW_URL="${COFLOW_URL:-http://127.0.0.1:5173/}"

if ! curl -sf -o /dev/null "$COFLOW_URL"; then
  echo "no app at $COFLOW_URL, start it with ./scripts/serve.sh first" >&2
  exit 2
fi

suites=("$@")
if [ ${#suites[@]} -eq 0 ]; then suites=(core settings auth security production a11y power); fi

failed=0
for suite in "${suites[@]}"; do
  echo
  echo "=============================== $suite ==============================="
  ( cd tests && python3 "$suite.py" ) || failed=$((failed + 1))
done

echo
echo "suites failed: $failed/${#suites[@]}"
exit $(( failed > 0 ))
