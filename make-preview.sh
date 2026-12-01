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
import base64, glob

def inline_fonts(css: str) -> str:
    """file:// cannot fetch a woff2, so the single-file build carries its faces
    inside the CSS as data URIs. Same type, same design, no CORS."""
    for path in glob.glob('public/fonts/*.woff2'):
        name = path.rsplit('/', 1)[-1]
        data = base64.b64encode(pathlib.Path(path).read_bytes()).decode('ascii')
        css = css.replace(f'/fonts/{name}', f'data:font/woff2;base64,{data}')
    return css

css = inline_fonts(css)

html = re.sub(r'\s*<link rel="stylesheet"[^>]*>', '', src)
html = html.replace('</head>', f'<style>\n{css}\n</style>\n</head>')
html = re.sub(r'\s*<script type="module"[^>]*></script>', '', html)
html = html.replace('</body>', '<script type="module">\n' + js.replace('</script>', '<\\/script>') + '\n</script>\n</body>')
# Nothing can be fetched from a file:// page, so every hint that expects the
# network is noise at best and a console error at worst. Attributes can span
# lines, hence the permissive match.
for rel in ['manifest', 'apple-touch-icon', 'preload', 'preconnect', 'dns-prefetch', 'icon']:
    html = re.sub(rf'\s*<link\b[^>]*\brel="{rel}"[^>]*>', '', html)
html = re.sub(r'\s*<meta property="og:image"[^>]*>', '', html)
# The workspace viewer runs this file from an opaque origin, where touching
# localStorage throws. A memory store keeps the app (and its validators) honest.
SHIM = '''<script>
    /* Preview shim, in-app viewer only: opaque origin, so localStorage throws. */
    (function () {
      var memory = { 'coflow.v1:room': 'quiet-cafe' };
      var store = {
        getItem: function (k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
        setItem: function (k, v) { memory[k] = String(v); },
        removeItem: function (k) { delete memory[k]; },
        clear: function () { memory = {}; },
        key: function (i) { return Object.keys(memory)[i] || null; },
        get length() { return Object.keys(memory).length; }
      };
      try {
        Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return store; } });
        Object.defineProperty(window, 'sessionStorage', { configurable: true, get: function () { return store; } });
      } catch (e) { /* the app copes without a store */ }
    })();
  </script>
'''
marker = '<script type="module">'
assert html.count(marker) == 1
html = html.replace(marker, SHIM + marker)

pathlib.Path('preview.html').write_text(html)
print(f"preview.html · {len(html)/1024:.0f} kB")
PY
rm -rf preview-inline-build
