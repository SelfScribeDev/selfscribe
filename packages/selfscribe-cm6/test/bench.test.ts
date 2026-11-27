// Micro-benchmark (06 §7): main-thread time of one keystroke transaction on a 10 000-line
// document with a result applied, in hybrid and source mode. happy-dom has no layout, so
// this measures state and DOM-update work only; the real gate is the editor's Playwright
// perf test. The threshold here is generous; set SELFSCRIBE_BENCH=1 to print the numbers.

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { getResult, selfscribe, setMode, type Mode } from '../src/index.js';
import { engineResult, manualParse, mount, ready, until } from './helpers.js';

beforeAll(async () => {
  await ready;
});

/** A dense Markdown document of `lines` lines (like the engine benchmark, D68). */
export function benchDoc(lines: number): string {
  const out = ['~~~ selfscribe', 'use markdown', '~~~'];
  let i = 0;
  while (out.length < lines) {
    const n = i++;
    switch (n % 8) {
      case 0:
        out.push(`## Section ${n}`, '');
        break;
      case 1:
        out.push(`Some **bold** text with *emphasis*, \`code\` and a [link](https://x.org/${n}).`, `A second line with ~~strike~~ and __strong__ ${n}.`, '');
        break;
      case 2:
        out.push(`- item **${n}**`, `- item *two*`, `  - nested \`x\``, '');
        break;
      case 3:
        out.push('| a | b |', '|---|---|', `| ${n} | **y** |`, '');
        break;
      case 4:
        out.push('```js', `const x = ${n};`, 'console.log(x);', '```', '');
        break;
      case 5:
        out.push(`1. first ${n}`, '2. second', '');
        break;
      case 6:
        out.push(`> quoted *${n}*`, '> more', '');
        break;
      default:
        out.push(`Plain paragraph ${n} with ![img](a.png) and text.`, '');
    }
  }
  return out.slice(0, lines).join('\n') + '\n';
}

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((xs.length * p) / 100))] as number;

async function measure(mode: Mode, showSyntax = false) {
  const doc = benchDoc(10_000);
  const p = manualParse();
  view = mount(doc, selfscribe({ parse: p.parse, mode, showSyntax, debounce: 1_000_000 }));
  await until(() => p.calls.length === 1);
  const result = engineResult(doc);
  const t0 = performance.now();
  p.calls[0]!.resolve(result);
  await until(() => getResult(view!.state) === result);
  const apply = performance.now() - t0;
  // Caret in the middle of the document, scrolled there.
  const mid = view.state.doc.line(5_000).from;
  view.dispatch({ selection: { anchor: mid }, scrollIntoView: true });
  await new Promise((r) => setTimeout(r, 20));
  const times: number[] = [];
  for (let i = 0; i < 60; i++) {
    const pos = view.state.selection.main.head;
    const s = performance.now();
    view.dispatch({ changes: { from: pos, insert: 'x' }, selection: { anchor: pos + 1 }, userEvent: 'input.type' });
    times.push(performance.now() - s);
  }
  const keys = times.slice(10); // warm-up
  return { apply, median: pct(keys, 50), p95: pct(keys, 95), decorations: result.decorations.length, blocks: result.blocks.length };
}

describe('keystroke micro-benchmark (10 000 lines)', () => {
  it('stays well inside a frame in hybrid mode', async () => {
    const r = await measure('hybrid');
    if (process.env['SELFSCRIBE_BENCH']) console.log('hybrid', r);
    expect(r.p95).toBeLessThan(50);
  }, 60_000);

  it('stays well inside a frame in hybrid mode with syntax shown (D75)', async () => {
    const r = await measure('hybrid', true);
    if (process.env['SELFSCRIBE_BENCH']) console.log('hybrid, syntax shown', r);
    expect(r.p95).toBeLessThan(50);
    expect(view!.dom.querySelectorAll('.self-hybrid-below').length).toBeGreaterThan(0);
  }, 60_000);

  it('stays well inside a frame in source mode, and switching modes works on a big document', async () => {
    const r = await measure('source');
    if (process.env['SELFSCRIBE_BENCH']) console.log('source', r);
    expect(r.p95).toBeLessThan(50);
    const s = performance.now();
    setMode(view!, 'hybrid');
    const sw = performance.now() - s;
    if (process.env['SELFSCRIBE_BENCH']) console.log('switch to hybrid ms', sw);
    expect(view!.dom.querySelectorAll('.self-hybrid-block').length).toBeGreaterThan(0);
  }, 60_000);
});
