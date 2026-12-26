// The front page's text box coloured by a font (src/build/wonder.ts). The font it opens with was
// made when the site was built; changing a rule makes a new one here, in the browser, and the box
// takes it. Loaded when a rule is changed or the font is saved.

import { compileRules } from 'selfscribe-cm6/pattern';
import { compileFont, type FontResult } from 'selfscribe-font';
import base from 'selfscribe-font/assets/mono.bin?url';
import { parseExample } from './engine.ts';

let letters: Promise<Uint8Array> | null = null;
let face: FontFace | null = null;
let made = 0;

function lettersOf(): Promise<Uint8Array> {
  letters ??= fetch(base).then(async (r) => {
    if (!r.ok) throw new Error('the letters could not be loaded');
    return new Uint8Array(await r.arrayBuffer());
  });
  letters.catch(() => (letters = null));
  return letters;
}

/** The rules as a font, or the first problem in them. */
export async function makeFont(rules: string, text: string, family: string): Promise<FontResult | { problem: string }> {
  const source = `~~~ selfscribe\n${rules}\n~~~\n${text}\n`;
  const [result, outlines] = await Promise.all([parseExample(source), lettersOf()]);
  const wrong = result.diagnostics.find((d) => d.severity === 'error');
  if (wrong) return { problem: `Line ${Math.max(1, wrong.line - 1)}: ${wrong.message}` };
  return compileFont({ rules: compileRules(result.rules, source), palette: result.palette ?? [], classes: result.classStyles ?? [], base: outlines, family, sample: text });
}

/** Makes the font again from the rules and gives it to the box; `note` says how it went. */
export async function refont(rules: string, box: HTMLTextAreaElement, family: string, note: HTMLElement): Promise<void> {
  const mine = ++made;
  const started = performance.now();
  const font = await makeFont(rules, box.value, family);
  if (mine !== made) return;
  if ('problem' in font) {
    note.textContent = font.problem;
    note.classList.add('is-problem');
    return;
  }
  const next = new FontFace(`${family} ${mine}`, font.bytes.buffer as ArrayBuffer);
  await next.load();
  if (mine !== made) return;
  const ms = performance.now() - started;
  document.fonts.add(next);
  box.style.fontFamily = `"${next.family.replace(/"/g, '')}", monospace`;
  if (face) document.fonts.delete(face);
  face = next;
  note.classList.remove('is-problem');
  note.textContent = `A new font, made here in ${ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`}.`;
}
