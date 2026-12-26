import { defineConfig, type Plugin } from 'vite';

/**
 * Vite writes a bundled file's address in an AMD chunk as `require.toUrl(...)`, which needs a
 * global `require`. The loader (src/client/load.ts) gives `__ssUrl` instead, so no library inside
 * a chunk sees a global `require` it might mistake for Node's. Every chunk sits in assets/, so
 * one base serves them all.
 */
function classicUrls(): Plugin {
  return {
    name: 'site:classic-urls',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk' && file.code.includes('require.toUrl(')) file.code = file.code.replace(/\brequire\.toUrl\(/g, '__ssUrl(');
      }
    },
  };
}

// Bundles only the client scripts; the HTML pages come from scripts/build.ts. `base: './'`
// keeps every URL relative, so dist/ works from any static host or subpath. The chunks are AMD
// for the loader in src/client/load.ts: classic scripts, so the site also runs opened from disk,
// where a browser refuses module scripts. Workers stay ES modules; they need a web server anyway.
export default defineConfig({
  root: '.',
  base: './',
  publicDir: false,
  logLevel: 'info',
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['selfscribe'] },
  plugins: [classicUrls()],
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
        fonts: 'src/client/fonts.ts',
      },
      output: {
        format: 'amd',
        amd: { define: '__ssDefine', forceJsExtensionForImports: true },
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
          // The front page's two demos, small and on their own.
          if (/[\\/]packages[\\/]selfscribe[\\/](dist|src)[\\/]client[\\/]morph\./.test(id)) return 'morph';
          // Playing with a drawing needs none of the font compiler.
          if (/[\\/]packages[\\/]selfscribe-font[\\/](dist|src)[\\/]play\./.test(id)) return 'play';
          if (/[\\/]packages[\\/]selfscribe-(font[\\/]|cm6[\\/](dist|src)[\\/](pattern|text)\.)/.test(id)) return 'font';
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
