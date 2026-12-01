import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A build id, unless the caller pins one — `npm run publish` pins it so the
// served app and the single-file preview.html are provably the same build.
const buildId =
  process.env.COFLOW_BUILD_ID || new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

export default defineConfig({
  define: {
    /* Compiled into the bundle, so a running app can state which build it is —
       and notice when the document around it is newer than the code inside. */
    __COFLOW_BUILD__: JSON.stringify(buildId),
  },
  plugins: [
    react(),
    {
      // A build stamp in <head> so "did the preview update?" is answerable
      // without opening devtools.
      name: 'coflow-build-id',
      transformIndexHtml(html) {
        return html.replace(
          '</head>',
          `  <meta name="coflow-build" content="${buildId}" />\n  </head>`,
        );
      },
    },
    {
      /*
       * Version the asset URLs, not the asset filenames.
       *
       * Stable names (/assets/app.js) mean a stale document still resolves to a
       * real file — but they also mean every cache in the chain can serve an old
       * copy of that name forever. Adding `?b=<build>` gives each build a URL no
       * cache has ever seen, while the path stays stable for the legacy remap.
       */
      name: 'coflow-asset-version',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          return html.replace(
            /(\/assets\/[A-Za-z0-9._-]+\.(?:js|css))(?!\?)/g,
            `$1?b=${buildId}`,
          );
        },
      },
    },
  ],
  build: {
    // Stable, un-hashed entry names on purpose. If a proxy or browser ever
    // holds an old index.html, that stale document still points at a file
    // that exists and always contains the newest code — the app can never be
    // left referencing a hashed bundle that has since been deleted.
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: (info) => `assets/app${info.names?.[0]?.endsWith('.css') ? '.css' : (info.extname || '.bin')}`,
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // The Arena preview proxy serves the app from a *.e2b.app host.
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
});
