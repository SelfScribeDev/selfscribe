// Makes the fonts behind `draw NAME` (assets/draw/*.woff2) and the stylesheet that names them
// (assets/draw.css). A browser fetches a font named there only when a page uses it. Run it
// again after changing src/draw.ts:
//
//   npm run build && node scripts/make-drawings.mjs
//
// Drawings whose result is words or figures inside a sentence come with book letters as well
// ("Selfscribe metric serif"): a page set in a serif names them in `--draw-metric` and so on.

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COPYRIGHT, DRAWINGS, SERIF_DRAWINGS, drawFont } from '../dist/index.js';
import { woff2 } from './woff2.mjs';

const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const out = `${assets}draw/`;

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (f.endsWith('.woff2')) rmSync(out + f);

const sets = [
  { letters: 'sans', names: DRAWINGS.map((d) => d.name), tail: '' },
  { letters: 'serif', names: SERIF_DRAWINGS, tail: ' serif' },
];
let css = `/* The fonts behind \`draw NAME\` in a Selfscribe document's rules. Made by scripts/make-drawings.mjs.
   Letters: Inter and Literata, SIL Open Font License (OFL.txt). A font loads only when used. */
`;
let sum = 0;
for (const { letters, names, tail } of sets) {
  const base = readFileSync(`${assets}${letters}.bin`);
  for (const name of names) {
    const family = `Selfscribe ${name}${tail}`;
    const { bytes, glyphs } = drawFont({ base, drawing: name, family, copyright: COPYRIGHT[letters] });
    const packed = woff2(bytes);
    const file = `${name}${tail.replace(' ', '-')}.woff2`;
    writeFileSync(out + file, packed);
    css += `@font-face { font-family: "${family}"; src: url("./draw/${file}") format("woff2"); font-display: block; }\n`;
    sum += packed.length;
    console.log(`${file}: ${glyphs} glyphs, ${Math.round(bytes.length / 1024)} KB, ${Math.round(packed.length / 1024)} KB packed`);
  }
}
writeFileSync(`${assets}draw.css`, css);
console.log(`${Math.round(sum / 1024)} KB in all`);
