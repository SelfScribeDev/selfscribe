// syncScroll in happy-dom. There is no layout, so geometry is stubbed on both sides: editor
// line n occupies [20(n-1), 20n) and preview block i occupies [100i, 100i + 80).

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { BlockInfo, EditorView } from '@codemirror/view';
import { getResult, selfscribe, previewHtml, syncScroll } from '../src/index.js';
import { engineResult, mount, ready, tick, until } from './helpers.js';

beforeAll(async () => {
  await ready;
});

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

// Blocks on lines 1, 3, 5, ... (one paragraph line, one blank line).
const DOC = Array.from({ length: 40 }, (_, i) => `para ${i}\n`).join('\n');

const box = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON() {} }) as DOMRect;

function stubEditor(v: EditorView): void {
  const s = v.scrollDOM;
  s.getBoundingClientRect = () => box(0, 300);
  Object.defineProperty(v, 'documentTop', { get: () => -s.scrollTop });
  (v as { lineBlockAt: (pos: number) => BlockInfo }).lineBlockAt = (pos: number) => {
    const n = v.state.doc.lineAt(pos).number;
    return { top: (n - 1) * 20, bottom: n * 20, height: 20 } as BlockInfo;
  };
}

function stubPreview(html: string): HTMLElement {
  const preview = document.createElement('div');
  preview.innerHTML = html;
  document.body.appendChild(preview);
  preview.getBoundingClientRect = () => box(0, 500);
  preview.querySelectorAll<HTMLElement>('.self-block').forEach((el, i) => {
    el.getBoundingClientRect = () => box(i * 100 - preview.scrollTop, 80);
  });
  return preview;
}

const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

async function setup() {
  view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s), mode: 'source' }));
  await until(() => getResult(view!.state) !== null);
  stubEditor(view);
  const preview = stubPreview(previewHtml(getResult(view.state)!));
  return { v: view, preview, stop: syncScroll(view, preview) };
}

describe('syncScroll', () => {
  it('preview to editor: same block, same relative position; gaps interpolate', async () => {
    const { v, preview, stop } = await setup();
    // Block 10 is on line 21: editor [400, 420). Preview 1040 is half-way through block 10.
    preview.scrollTop = 1040;
    preview.dispatchEvent(new Event('scroll'));
    await frame();
    expect(v.scrollDOM.scrollTop).toBe(410);
    // Preview 1090 is half-way through the gap after block 10: editor gap [420, 440).
    preview.scrollTop = 1090;
    preview.dispatchEvent(new Event('scroll'));
    await frame();
    expect(v.scrollDOM.scrollTop).toBe(430);
    stop();
    preview.remove();
  });

  it('editor to preview, ignoring the scroll event it causes, and stopping when disposed', async () => {
    const { v, preview, stop } = await setup();
    v.scrollDOM.scrollTop = 205; // line 11 = block 5, a quarter in
    v.scrollDOM.dispatchEvent(new Event('scroll'));
    await frame();
    expect(preview.scrollTop).toBe(520);
    // The echo of our own scroll does not move the editor back.
    preview.dispatchEvent(new Event('scroll'));
    await frame();
    expect(v.scrollDOM.scrollTop).toBe(205);
    stop();
    v.scrollDOM.scrollTop = 0;
    v.scrollDOM.dispatchEvent(new Event('scroll'));
    await frame();
    await tick();
    expect(preview.scrollTop).toBe(520);
    preview.remove();
  });
});
