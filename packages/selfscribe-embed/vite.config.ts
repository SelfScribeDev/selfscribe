import { defineConfig } from 'vitest/config';

// One file per entry, to load with a script tag from any static host or CDN. Shared code and
// the libraries a block needs (KaTeX, Mermaid, the engine's .wasm) are separate files beside
// them, fetched only when a page uses them; every address is relative to the entry's own.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      input: {
        selfscribe: 'src/selfscribe.ts',
        tikz: 'src/tikz.ts',
        flow: 'src/flow.ts',
        block: 'src/block.ts',
        doc: 'src/doc.ts',
      },
      // An entry keeps its exports (`renderTikz`, `mountFlow`…) for pages that import it.
      preserveEntrySignatures: 'exports-only',
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        chunkFileNames: 'parts/[name]-[hash].js',
        // The drawing fonts keep their names: the command line's pages load them by name too.
        assetFileNames: (file) => (/^[a-z]+(-serif)?\.woff2$/.test(file.name ?? '') ? 'draw/[name][extname]' : 'parts/[name]-[hash][extname]'),
      },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
  },
});
