/**
 * Precompress the built assets with brotli.
 *
 * Runs after `vite build`, writes `app.js.br` and friends beside the originals.
 * serve.py prefers them when the browser offers `br`, and falls back to gzip
 * on the fly, so nothing breaks for a client that does not.
 */
import { brotliCompressSync, constants } from 'node:zlib';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.argv[2] ?? 'dist';

/**
 * The stylesheet is 47 kB of Tailwind output and 7 kB on the wire, but on a slow
 * link the round trip costs more than the bytes do. Inlining it into the
 * document removes a render-blocking request from the critical path entirely.
 * The file stays on disk, so the single-file preview and any cached reference
 * still resolve.
 */
async function inlineStylesheet() {
  const htmlPath = path.join(ROOT, 'index.html');
  let html = await readFile(htmlPath, 'utf8');
  let inlined = 0;

  const tags = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)];
  for (const [tag] of tags) {
    const href = /\shref="([^"]+)"/.exec(tag)?.[1];
    if (!href || !href.startsWith('/')) continue;
    const file = path.join(ROOT, href.split('?')[0]);
    let css;
    try {
      css = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    if (css.length > 120_000) continue; // refuse to make the document huge
    html = html.replace(tag, `<style>\n${css}\n</style>`);
    inlined += 1;
  }

  if (inlined > 0) {
    await writeFile(htmlPath, html);
    console.log(`inlined ${inlined} stylesheet(s) into index.html`);
  }
}

await inlineStylesheet();

/**
 * One URL per module.
 *
 * The document asks for /assets/app.js?b=<build>; Rollup's cross-chunk imports
 * say /assets/app.js. Two URLs, two module instances, two copies of React, and
 * a hook error the moment a lazy chunk renders. So the stamp goes everywhere, at
 * build time, in both the document and the chunks themselves.
 */
async function stampChunkImports() {
  // The build stamp lives in the document; build.json is written by the server.
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const stamp = /name="coflow-build" content="([^"]+)"/.exec(html)?.[1] ?? '';
  if (!stamp) return;
  const entries = await readdir(path.join(ROOT, 'assets'));
  const chunks = new Set(entries.filter((file) => file.endsWith('.js')));

  // Rollup writes cross-chunk imports relative to /assets, in two shapes:
  // import ... from "./app.js" and the preload map's "assets/app.js".
  const pattern = /(["'])((?:\.\/|assets\/)([A-Za-z0-9._-]+\.js))\1/g;

  for (const name of chunks) {
    const file = path.join(ROOT, 'assets', name);
    const code = await readFile(file, 'utf8');
    const stamped = code.replace(pattern, (match, quote, specifier, base) =>
      chunks.has(base) ? `${quote}${specifier}?b=${stamp}${quote}` : match,
    );
    if (stamped !== code) await writeFile(file, stamped);
  }

  console.log(`stamped chunk imports with build ${stamp}`);
}

await stampChunkImports();

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (/\.(js|css|html|json|svg|webmanifest)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const files = await walk(ROOT);
let saved = 0;

for (const file of files) {
  const source = await readFile(file);
  if (source.length < 1024) continue;
  const compressed = brotliCompressSync(source, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
    },
  });
  if (compressed.length >= source.length) continue;
  await writeFile(`${file}.br`, compressed);
  saved += source.length - compressed.length;
  console.log(
    `${path.relative(ROOT, file)}: ${(source.length / 1024).toFixed(1)} kB to ${(
      compressed.length / 1024
    ).toFixed(1)} kB`,
  );
}

console.log(`brotli: saved ${(saved / 1024).toFixed(1)} kB across ${files.length} files`);
