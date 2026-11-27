import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { foldedRanges } from '@codemirror/language';
import { forEachDiagnostic } from '@codemirror/lint';
import { getResult, selfscribe, parseStats, reparse, type EngineResult } from '../src/index.js';
import { getCore } from '../src/state.js';
import { engineResult, manualParse, mount, ready, tick, until } from './helpers.js';
import { plainMessage } from '../src/plain.js';

beforeAll(async () => {
  await ready;
});

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

describe('parse driver', () => {
  it('parses on start and applies the result', async () => {
    const seen: EngineResult[] = [];
    view = mount('# Hi\n', selfscribe({ parse: async (s) => engineResult(s), onResult: (r) => seen.push(r) }));
    await until(() => getResult(view!.state) !== null);
    expect(getResult(view.state)?.blocks[0]?.html).toBe('<h1>Hi</h1>');
    expect(seen).toHaveLength(1);
    expect(view.dom.querySelector('.self-t-h1')).not.toBeNull();
  });

  it('debounces edits into one parse', async () => {
    const p = manualParse();
    view = mount('a\n', selfscribe({ parse: p.parse, debounce: 20, mode: 'source' }));
    await until(() => p.calls.length === 1);
    p.calls[0]!.resolve(engineResult('a\n'));
    await tick();
    // Three edits within the debounce (back to back: real pauses stretch under load), then one
    // parse of all three, and no more however long we wait.
    for (const ch of 'bcd') view.dispatch({ changes: { from: view.state.doc.length, insert: ch } });
    await until(() => p.calls.length === 2);
    await tick(80);
    expect(p.calls).toHaveLength(2);
    expect(p.calls[1]!.source).toBe('a\nbcd');
  });

  it('drops a result whose text changed while parsing, keeping the mapped old one', async () => {
    const p = manualParse();
    view = mount('**x**\n', selfscribe({ parse: p.parse, debounce: 5, mode: 'source' }));
    await until(() => p.calls.length === 1);
    const first = engineResult('**x**\n');
    p.calls[0]!.resolve(first);
    await until(() => getResult(view!.state) === first);

    view.dispatch({ changes: { from: 0, insert: 'A' } });
    await until(() => p.calls.length === 2);
    // Edit again while the second parse is in flight.
    view.dispatch({ changes: { from: 0, insert: 'B' } });
    p.calls[1]!.resolve(engineResult(p.calls[1]!.source));
    await tick();
    expect(getResult(view.state)).toBe(first);
    expect(parseStats(view)?.dropped).toBe(1);
    // The old highlighting was mapped: the strong mark still covers **x**.
    const text = view.state.doc.toString();
    const spans: string[] = [];
    getCore(view.state).highlight.between(0, text.length, (f, t, d) => {
      if ((d.spec as { class: string }).class === 'self-t-strong') spans.push(text.slice(f, t));
    });
    expect(spans).toEqual(['**x**']);

    // The follow-up parse sees the latest text and is applied.
    await until(() => p.calls.length === 3);
    expect(p.calls[2]!.source).toBe('BA**x**\n');
    const last = engineResult(p.calls[2]!.source);
    p.calls[2]!.resolve(last);
    await until(() => getResult(view!.state) === last);
    expect(parseStats(view)).toEqual({ requested: 3, applied: 2, dropped: 1, failed: 0 });
  });

  it('keeps one parse in flight and coalesces edits made meanwhile', async () => {
    const p = manualParse();
    view = mount('x\n', selfscribe({ parse: p.parse, debounce: 1, mode: 'source' }));
    await until(() => p.calls.length === 1);
    for (let i = 0; i < 5; i++) {
      view.dispatch({ changes: { from: 0, insert: String(i) } });
      await tick(5);
    }
    expect(p.calls).toHaveLength(1);
    p.calls[0]!.resolve(engineResult('x\n'));
    await until(() => p.calls.length === 2);
    expect(p.calls[1]!.source).toBe('43210x\n');
    expect(parseStats(view)?.dropped).toBe(1);
  });

  it('survives a rejecting parse and reparses on request', async () => {
    let n = 0;
    view = mount('# A\n', selfscribe({ parse: async (s) => (++n === 1 ? Promise.reject(new Error('boom')) : engineResult(s)), mode: 'source' }));
    await until(() => parseStats(view!)?.failed === 1);
    expect(getResult(view.state)).toBeNull();
    reparse(view);
    await until(() => getResult(view!.state) !== null);
    expect(parseStats(view)?.applied).toBe(1);
  });

  it('publishes diagnostics through @codemirror/lint', async () => {
    const doc = '~~~ selfscribe\nline ! _ -> nosuchtarget\nset slot .\n~~~\n! hi\n';
    view = mount(doc, selfscribe({ parse: async (s) => engineResult(s), mode: 'source' }));
    await until(() => getResult(view!.state) !== null);
    const found: { from: number; to: number; severity: string; message: string }[] = [];
    forEachDiagnostic(view.state, (d, from, to) => found.push({ from, to, severity: d.severity, message: d.message }));
    const expected = getResult(view.state)!.diagnostics;
    expect(expected.length).toBeGreaterThan(0);
    const key = (d: { from: number; to: number; severity: string; message: string }) => `${d.from}-${d.to} ${d.severity} ${plainMessage(d.message)}`;
    expect(found.map(key).sort()).toEqual(expected.map(key).sort());
  });

  it('reports diagnostics from imported files at the document start', async () => {
    const files = { 'bad.self': '~~~ selfscribe\nline ! _ -> nosuchtarget\n~~~\n' };
    const doc = '~~~ selfscribe\nuse bad.self\n~~~\n! hi\n';
    view = mount(doc, selfscribe({ parse: async (s) => engineResult(s, files), mode: 'source' }));
    await until(() => getResult(view!.state) !== null);
    const found: string[] = [];
    forEachDiagnostic(view.state, (d, from) => found.push(`${from} ${d.message}`));
    expect(found.some((m) => m.startsWith('0 bad.self, line 2:'))).toBe(true);
  });

  it('folds the rules block on the first result when `set rules hide` (D4)', async () => {
    const doc = '~~~ selfscribe\nset rules hide\nline ! _ -> p\n~~~\n! hi\n';
    view = mount(doc, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    const folded: [number, number][] = [];
    foldedRanges(view.state).between(0, doc.length, (f, t) => {
      folded.push([f, t]);
    });
    expect(folded).toEqual([[14, doc.indexOf('~~~\n!') + 3]]);
  });

  it('does not fold the rules block by default', async () => {
    const doc = '~~~ selfscribe\nline ! _ -> p\n~~~\n! hi\n';
    view = mount(doc, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    expect(foldedRanges(view.state).size).toBe(0);
  });
});
