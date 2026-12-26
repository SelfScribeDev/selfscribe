// Which letters a font is made of: an outline file of this package, or someone's own font. Both
// hosts (the app's dialog and the site's page) make fonts through here, each in its own worker.

import { fontBase, openFont, readFacts, type FontFacts, type FontFiles } from './anyfont.js';
import { readBase } from './font.js';
import { compileFont, COPYRIGHT, type FontOptions, type FontResult } from './index.js';

export type Letters = { kind: 'own'; files: readonly Uint8Array[] } | { kind: 'mono' | 'sans' | 'serif'; outlines: Uint8Array };

/** One file, or the cuts of a family in any order: which is which is written in them. */
async function sorted(files: readonly Uint8Array[]): Promise<{ cuts: FontFiles; facts: FontFacts }> {
  const all = await Promise.all(files.map(async (f) => {
    const bytes = await openFont(f);
    return { bytes, facts: readFacts(bytes) };
  }));
  const find = (bold: boolean, italic: boolean): Uint8Array | undefined => all.find((f) => f.facts.italic === italic && f.facts.weight >= 600 === bold)?.bytes;
  const first = all.find((f) => !f.facts.italic && f.facts.weight < 600) ?? all[0];
  if (!first) throw new Error('Choose a font file.');
  const more = (key: 'bold' | 'italic' | 'boldItalic', b: Uint8Array | undefined): Partial<FontFiles> => (b && b !== first.bytes ? { [key]: b } : {});
  return { cuts: { regular: first.bytes, ...more('bold', find(true, false)), ...more('italic', find(false, true)), ...more('boldItalic', find(true, true)) }, facts: first.facts };
}

/** What someone's own font says of itself. Throws, with a sentence to show, when it cannot be built on. */
export async function readFamily(files: readonly Uint8Array[]): Promise<FontFacts> {
  const { facts } = await sorted(files);
  if (!facts.mayChange) throw new Error(`The maker of ${facts.family} does not allow changed copies of it. Choose another font.`);
  return facts;
}

/** The rules as a font of these letters, under the letters' own notices. */
export async function makeWith(letters: Letters, options: Omit<FontOptions, 'base' | 'copyright' | 'licence'>): Promise<FontResult> {
  if (letters.kind !== 'own') return compileFont({ ...options, base: readBase(letters.outlines), copyright: COPYRIGHT[letters.kind] });
  const { cuts, facts } = await sorted(letters.files);
  if (!facts.mayChange) throw new Error(`The maker of ${facts.family} does not allow changed copies of it. Choose another font.`);
  return compileFont({ ...options, base: fontBase(cuts, options.sample === undefined ? {} : { sample: options.sample }), copyright: facts.copyright, licence: { text: facts.licence, url: facts.licenceUrl } });
}
