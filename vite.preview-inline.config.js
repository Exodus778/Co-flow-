import base from './vite.config.js';

// Single-file build for the workspace viewer: the file:// origin is `null`, so
// any fetched module/CSS is blocked by CORS. Everything (CSS + JS + the lazy
// Supabase chunk) must therefore end up inside the HTML document itself.
export default {
  ...base,
  build: {
    ...base.build,
    outDir: 'preview-inline-build',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/app[extname]',
      },
    },
  },
};
