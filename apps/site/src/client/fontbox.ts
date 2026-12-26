// A text box coloured by a font made from rules: on the front page (src/build/wonder.ts) and on
// the fonts page (fonts-page.ts). Changing a rule makes a new font here, in the browser, and the
// box takes it. Loaded when a font is first needed; the fonts are made in a worker.

import { compileRules } from 'selfscribe-cm6/pattern';
import { isEnglish, LENGTH_WORDS } from 'selfscribe/length';
import type { FontFacts, FontResult, Letters, Marks } from 'selfscribe-font';
import mono from 'selfscribe-font/assets/mono.bin?url';
import sans from 'selfscribe-font/assets/sans.bin?url';
import serif from 'selfscribe-font/assets/serif.bin?url';
import { parseExample } from './engine.ts';
import type { Answer, Ask } from './font.worker.ts';

export type Face = 'mono' | 'sans' | 'serif';
const URLS: Record<Face, string> = { mono, sans, serif };
const outlines = new Map<Face, Promise<Uint8Array>>();

function outlinesOf(face: Face): Promise<Uint8Array> {
  let p = outlines.get(face);
  if (!p) {
    p = fetch(URLS[face]).then(async (r) => {
      if (!r.ok) throw new Error('the letters could not be loaded');
      return new Uint8Array(await r.arrayBuffer());
    });
    p.catch(() => outlines.delete(face));
    outlines.set(face, p);
  }
  return p;
}

let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, { ok: (a: Answer) => void; fail: (e: Error) => void }>();

type Unnumbered<T> = T extends unknown ? Omit<T, 'id'> : never;

function ask(what: Unnumbered<Ask>): Promise<Answer> {
  if (!worker) {
    worker = new Worker(new URL('./font.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<Answer>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if ('error' in e.data) w?.fail(new Error(e.data.error));
      else w?.ok(e.data);
    });
    worker.addEventListener('error', () => {
      for (const w of waiting.values()) w.fail(new Error('the part that makes fonts did not start'));
      waiting.clear();
      worker?.terminate();
      worker = null;
    });
  }
  const w = worker;
  return new Promise((ok, fail) => {
    const id = ++last;
    waiting.set(id, { ok, fail });
    w.postMessage({ ...what, id });
  });
}

/** What someone's own font says of itself; an error is a sentence to show. */
export async function readOwn(files: Uint8Array[]): Promise<FontFacts> {
  const a = await ask({ do: 'read', files });
  if (!('facts' in a)) throw new Error('This is not a font.');
  return a.facts;
}

/** One drawing as a .ttf to install: all text in it is that drawing. */
export async function drawingFont(drawing: string): Promise<Uint8Array> {
  const a = await ask({ do: 'draw', drawing, outlines: await outlinesOf('sans') });
  if (!('bytes' in a)) throw new Error('no font was made');
  return a.bytes;
}

export interface Making {
  family: string;
  letters?: Face | Uint8Array[];
  marks?: Marks;
  /** With a slider that makes text shorter. */
  length?: boolean;
}

/** The rules as a font, or the first problem in them. */
export async function makeFont(rules: string, text: string, { family, letters = 'mono', marks = 'quiet', length = false }: Making): Promise<FontResult | { problem: string }> {
  const source = `~~~ selfscribe\n${rules}\n~~~\n${text}\n`;
  const [result, from] = await Promise.all([parseExample(source), Array.isArray(letters) ? ({ kind: 'own', files: letters } satisfies Letters) : outlinesOf(letters).then((o): Letters => ({ kind: letters, outlines: o }))]);
  const wrong = result.diagnostics.find((d) => d.severity === 'error') ?? result.diagnostics.find((d) => d.severity === 'warning' && d.line <= rules.split('\n').length + 1);
  if (wrong) return { problem: `Line ${Math.max(1, wrong.line - 1)}: ${wrong.message}` };
  const a = await ask({ do: 'make', letters: from, options: { rules: compileRules(result.rules, source), palette: result.palette ?? [], classes: result.classStyles ?? [], family, marks, sample: text, length: length ? (isEnglish(text) ? LENGTH_WORDS : 'rules') : undefined } });
  if (!('font' in a)) throw new Error('no font was made');
  return a.font;
}

const faces = new WeakMap<HTMLTextAreaElement, { made: number; face: FontFace | null }>();
let names = 0;

/** Makes the font again and gives it to the box; `note` says how it went. The font, if one was made. */
export async function refont(rules: string, box: HTMLTextAreaElement, making: Making, note: HTMLElement): Promise<FontResult | null> {
  const mine = faces.get(box) ?? { made: 0, face: null };
  faces.set(box, mine);
  const turn = ++mine.made;
  const started = performance.now();
  const say = (text: string, wrong: boolean): null => {
    note.textContent = text;
    note.classList.toggle('is-problem', wrong);
    return null;
  };
  try {
    const font = await makeFont(rules, box.value, making);
    if (turn !== mine.made) return null;
    if ('problem' in font) return say(font.problem, true);
    const next = new FontFace(`${making.family} ${++names}`, font.bytes.buffer as ArrayBuffer);
    await next.load();
    if (turn !== mine.made) return null;
    const ms = performance.now() - started;
    document.fonts.add(next);
    box.style.fontFamily = `"${next.family.replace(/"/g, '')}", monospace`;
    if (mine.face) document.fonts.delete(mine.face);
    mine.face = next;
    say(`A new font, made here in ${ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`}.`, false);
    return font;
  } catch (e) {
    return turn === mine.made ? say(e instanceof Error ? e.message : String(e), true) : null;
  }
}

/** Saves bytes as a file from the page. */
export function saveFont(bytes: Uint8Array, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'font/ttf' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
