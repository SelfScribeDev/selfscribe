// Generates src/styles-css.ts from templates/styles.css (the document styles stylesheet,
// D79), so the JS package ships the same bytes the `self` CLI compiles in. `--check` exits 1
// when the generated file is out of date (the unit tests check the same).
import { readFileSync, writeFileSync } from 'node:fs';

const css = readFileSync(new URL('../../../templates/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const out = new URL('../src/styles-css.ts', import.meta.url);
const text = `// Generated from templates/styles.css by scripts/styles-css.mjs. Do not edit.\n\n/** The document styles stylesheet (D79). */\nexport const STYLES_CSS: string = ${JSON.stringify(css)};\n`;

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(out, 'utf8');
  } catch {
    // missing
  }
  if (current !== text) {
    console.error('src/styles-css.ts is out of date: run `pnpm --filter selfscribe styles`');
    process.exit(1);
  }
} else {
  writeFileSync(out, text);
}
