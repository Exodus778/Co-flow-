#!/usr/bin/env bash
# Regenerate preview.html — one self-contained file (CSS + JS inlined) that runs
# from a file:// URL inside the workspace viewer, where the origin is `null` and
# any fetched module is blocked by CORS.
set -euo pipefail
cd "$(dirname "$0")"
npx vite build --config vite.preview-inline.config.js >/dev/null
python3 - <<'PY'
import re, pathlib
src = pathlib.Path('preview-inline-build/index.html').read_text()
css = pathlib.Path('preview-inline-build/assets/app.css').read_text()
js  = pathlib.Path('preview-inline-build/assets/app.js').read_text()
html = re.sub(r'\s*<link rel="stylesheet"[^>]*>', '', src)
html = html.replace('</head>', f'<style>\n{css}\n</style>\n</head>')
html = re.sub(r'\s*<script type="module"[^>]*></script>', '', html)
html = html.replace('</body>', '<script type="module">\n' + js.replace('</script>', '<\\/script>') + '\n</script>\n</body>')
for pat in [r'\s*<link rel="manifest"[^>]*>', r'\s*<link rel="apple-touch-icon"[^>]*>', r'\s*<meta property="og:image"[^>]*>']:
    html = re.sub(pat, '', html)
pathlib.Path('preview.html').write_text(html)
print(f"preview.html · {len(html)/1024:.0f} kB")
PY
rm -rf preview-inline-build
