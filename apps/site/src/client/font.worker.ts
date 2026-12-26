// Makes fonts away from the page (fontbox.ts asks): the rules compiled there, the font made here.

import { drawFont, COPYRIGHT, makeWith, readFamily, type FontFacts, type FontOptions, type FontResult, type Letters } from 'selfscribe-font';

export type Ask =
  | { id: number; do: 'read'; files: Uint8Array[] }
  | { id: number; do: 'draw'; drawing: string; outlines: Uint8Array }
  | { id: number; do: 'make'; letters: Letters; options: Omit<FontOptions, 'base' | 'copyright' | 'licence'> };

export type Answer = { id: number; error: string } | { id: number; facts: FontFacts } | { id: number; bytes: Uint8Array } | { id: number; font: FontResult };

async function answer(ask: Ask): Promise<Answer> {
  if (ask.do === 'read') return { id: ask.id, facts: await readFamily(ask.files) };
  if (ask.do === 'draw') return { id: ask.id, bytes: drawFont({ base: ask.outlines, drawing: ask.drawing, family: `Selfscribe ${ask.drawing}`, copyright: COPYRIGHT.sans }).bytes };
  return { id: ask.id, font: await makeWith(ask.letters, ask.options) };
}

const scope = globalThis as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer): void };
scope.onmessage = ({ data }) => {
  answer(data).then(
    (a) => scope.postMessage(a),
    (e: unknown) => scope.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) }),
  );
};
