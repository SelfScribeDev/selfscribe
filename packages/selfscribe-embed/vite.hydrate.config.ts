import { defineConfig, type Plugin } from 'vite';

// `hydrate.js`, for the pages the command line writes: one classic script with every plugin and
// the libraries they draw with inside it. Browsers load a classic script from a page opened from
// the disk (file://), where they refuse module scripts and the chunks those would fetch. Built
// after vite.config.ts, into the same dist folder.
//
// Beside it goes `plugins.txt`: the target names the catalog draws, one per line. The command
// line hands them to the engine, so `-> chart` becomes a block for this script to draw.
function targetNames(): Plugin {
  return {
    name: 'selfscribe-plugin-targets',
    async generateBundle() {
      const { PLUGIN_TARGETS } = await import('selfscribe-plugins/core');
      const lines = ['# The targets hydrate.js draws: self render --plugins gives them to the engine.', ...PLUGIN_TARGETS];
      this.emitFile({ type: 'asset', fileName: 'plugins.txt', source: `${lines.join('\n')}\n` });
      // The names of the drawing fonts (`draw bar`), which vite.config.ts put in `draw/`.
      const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(p: string, e: string): string };
      this.emitFile({ type: 'asset', fileName: 'draw.css', source: readFileSync('../selfscribe-font/assets/draw.css', 'utf8') });
    },
  };
}

export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [targetNames()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: false,
    copyPublicDir: false,
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      input: { hydrate: 'src/hydrate.ts' },
      preserveEntrySignatures: 'exports-only',
      output: {
        format: 'iife',
        name: 'SelfscribeHydrate',
        entryFileNames: '[name].js',
        // Everything in the one file: there is nothing to fetch beside it.
        inlineDynamicImports: true,
        assetFileNames: 'parts/[name]-[hash][extname]',
      },
    },
  },
});
