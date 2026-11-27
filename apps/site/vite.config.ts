import { defineConfig } from 'vite';

// Bundles only the client scripts; the HTML pages come from scripts/build.ts. `base: './'`
// keeps every URL relative (workers and the .wasm are found through import.meta.url), so
// dist/ works from any static host or subpath.
export default defineConfig({
  root: '.',
  base: './',
  publicDir: false,
  logLevel: 'info',
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['selfscribe'] },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    manifest: true,
    sourcemap: false,
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
    rollupOptions: {
      input: {
        docs: 'src/client/docs.ts',
        home: 'src/client/home.ts',
        playground: 'src/client/playground.ts',
        examples: 'src/client/examples.ts',
        reader: 'src/client/reader.ts',
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        // CodeMirror, selfscribe-cm6 and the worker client in one chunk that docs pages load
        // only on the first "Try it". The examples page's client plugins (selfscribe/client and
        // selfscribe-plugins) get their own small chunk, and the plugin libraries they load on
        // demand (Mermaid, KaTeX and the rest) stay in their own lazy chunks.
        manualChunks: (id) => {
          // Vite's preload helper gets a chunk of its own: left to itself it lands in `plugins`,
          // and every page then downloads the whole plugin catalog to load two kilobytes.
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'runtime';
          if (/[\\/]packages[\\/]selfscribe(-plugins)?[\\/](dist|src)[\\/]client[\\/]|[\\/]packages[\\/]selfscribe-plugins[\\/]/.test(id)) return 'plugins';
          // The engine's worker client and the look classes on their own: the reader page needs
          // them without CodeMirror.
          if (/[\\/]packages[\\/]selfscribe[\\/](dist|src|wasm)[\\/](worker|worker-core|core|patch|utf16|types|styles|styles-css|selfscribe_wasm)\.(js|ts)$/.test(id)) return 'engine';
          if (/[\\/]packages[\\/]selfscribe/.test(id)) return 'editor';
          if (/[\\/]node_modules[\\/](\.pnpm[\\/])?(@codemirror|@lezer|style-mod|w3c-keyname|crelt|@marijn|fflate)/.test(id)) return 'editor';
          return undefined;
        },
      },
    },
  },
});
