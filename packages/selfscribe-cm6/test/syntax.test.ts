// Show syntax in hybrid mode and hydrated hybrid widgets (D75).

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { Rule } from 'selfscribe';
import { clearHydratedCache, getResult, getShowSyntax, hybridRanges, lookOf, selfscribe, setMode, setShowSyntax, syntaxShown } from '../src/index.js';
import { hybridField, modeCompartment, modeExtension } from '../src/hybrid.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { boxStyle, buildSyntax, splitDecl, syntaxCompartment, syntaxExtension } from '../src/syntax.js';
import { engineResult, mount, ready, stateWith, tick, until } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const DOC = [
  '~~~ selfscribe', //  1
  'use markdown', //  2
  'inline  !!_!!  -> span.warn {color: #c33; font-weight: 700; display: block; padding: 2px 6px; margin: 9px}', //  3
  'block  ::: note ... :::  -> div.callout {background: #eef; border-left: 3px solid #88f; border-radius: 6px; padding: 8px}', //  4
  'block  ``` mermaid ... ```  -> mermaid  verbatim', //  5
  '~~~', //  6
  '# Title', //  7
  '', //  8
  'Some **bold** and !!careful!! text.', //  9
  '', // 10
  '> quoted', // 11
  '', // 12
  '| a | b |', // 13
  '| 1 | 2 |', // 14
  '', // 15
  '::: note', // 16
  'inside', // 17
  ':::', // 18
  '', // 19
  '```mermaid', // 20
  'graph TD; A-->B', // 21
  '```', // 22
  '', // 23
  'A picture ![cat](cat.png) here.', // 24
  '',
].join('\n');

const lineStart = (n: number) => DOC.split('\n').slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);

const exts = (on: boolean) => [resultField, coreField, modeCompartment.of(modeExtension('hybrid')), syntaxCompartment.of(syntaxExtension(on))];

function rule(partial: Partial<Rule>): Rule {
  return {
    id: 1,
    where: 'inline',
    pattern: '_',
    target: 'span',
    classes: [],
    attrs: [],
    content: [],
    modifiers: { verbatim: false, keep: false, bound: false, nest: false, group: null, split: null, fold: null, input: null, url: false },
    style: null,
    name: null,
    scope: null,
    origin: { file: 'document.self', line: 1, col: 1, level: 'document' },
    overridden_by: null,
    disabled_at: null,
    editor: { colour: null, icon: null, bold: false, italic: false, hide: false },
    doc: null,
    ...partial,
  };
}

describe('looks of rules', () => {
  it('inline rules keep text and box declarations and drop layout', () => {
    const look = lookOf(rule({ style: { class: 'self-r1', decls: ['color: red', 'display:block', 'padding: 2px 6px', 'margin: 4px', 'background: #ffe', 'position: absolute'] } }), 'self-t-span');
    expect(look?.mark).toContain('color: red');
    expect(look?.mark).toContain('padding-inline: 6px');
    expect(look?.mark).toContain('background: #ffe');
    expect(look?.mark).toContain('box-decoration-break: clone');
    expect(look?.mark).not.toMatch(/display|margin|position/);
    expect(look?.line).toBe('');
  });

  it('block rules put their box on the lines and their text on the range', () => {
    const look = lookOf(rule({ where: 'block', target: 'div', style: { class: 'c', decls: ['background: #eef', 'border-left: 3px solid #88f', 'color: navy', 'padding: 8px'] } }), 'self-t-div')!;
    expect(look.mark).toBe('color: navy;');
    expect(look.box).toEqual([
      ['background', '#eef'],
      ['border-left', '3px solid #88f'],
    ]);
    expect(boxStyle([['border', '1px solid red'], ['border-radius', '6px']], true, false)).toBe(
      'border-left: 1px solid red; border-right: 1px solid red; border-top: 1px solid red; border-top-left-radius: 6px; border-top-right-radius: 6px;',
    );
    expect(boxStyle([['border', '1px solid red']], false, false)).toBe('border-left: 1px solid red; border-right: 1px solid red;');
  });

  it('element looks follow the target, group and verbatim', () => {
    expect(lookOf(rule({ where: 'block', target: 'code', modifiers: { ...rule({}).modifiers, verbatim: true } }), 'self-t-code')?.line).toBe('self-sl-code');
    expect(lookOf(rule({ where: 'line', target: 'p', modifiers: { ...rule({}).modifiers, group: 'blockquote' } }), 'self-t-p')?.line).toBe('self-sl-quote');
    expect(lookOf(rule({ where: 'line', target: 'tr' }), 'self-t-tr')?.line).toBe('self-sl-table');
    // A split child shares the rule but not its element.
    expect(lookOf(rule({ where: 'line', target: 'tr' }), 'self-t-td')).toBeNull();
    expect(lookOf(rule({ where: 'line', target: 'h2' }), 'self-t-h2')?.line).toBe('self-sl-heading self-sl-h2');
    expect(lookOf(rule({ where: 'block', target: 'hidden', modifiers: { ...rule({}).modifiers, verbatim: true } }), 'self-t-hidden')?.line).toBe('self-sl-hidden');
    expect(lookOf(rule({}), 'self-t-span')).toBeNull();
  });

  it('a heading font size is not compounded with the source heading size', () => {
    expect(lookOf(rule({ where: 'line', target: 'h1', style: { class: 'c', decls: ['font-size: 1.6em'] } }), 'self-t-h1')?.mark).toBe('font-size: 1em;');
  });

  it('unsafe declarations never reach the source (D42)', () => {
    expect(splitDecl('background: url(x.png)')).toBeNull();
    expect(splitDecl('color: red')).toEqual(['color', 'red']);
    expect(splitDecl('nonsense')).toBeNull();
  });
});

describe('show syntax in state', () => {
  it('replaces nothing: non-text blocks get a widget below their source', () => {
    const state = stateWith(DOC, exts(true), { cursor: 0 });
    expect(syntaxShown(state)).toBe(true);
    const ranges = hybridRanges(state);
    expect(ranges.every((r) => r.kind === 'below')).toBe(true);
    // The table, the mermaid block and the paragraph with an image.
    expect(ranges.map((r) => `${state.doc.lineAt(r.from).number}-${state.doc.lineAt(r.to).number}`)).toEqual(['13-14', '20-22', '24-24']);
    state.field(hybridField).between(0, state.doc.length, (from, to, d) => {
      expect(from).toBe(to);
      expect(d.spec.block).toBe(true);
      expect(d.spec.side).toBe(1);
    });
  });

  it('keeps the widgets under the caret and while the block is edited', () => {
    let state = stateWith(DOC, exts(true), { cursor: lineStart(21) + 3 });
    expect(hybridRanges(state)).toHaveLength(3);
    state = state.update({ changes: { from: lineStart(21), insert: 'x' } }).state;
    const ranges = hybridRanges(state);
    expect(ranges).toHaveLength(3);
    // The last rendered HTML stays until the next result.
    expect(ranges[1]?.html).toContain('data-self-plugin="mermaid"');
  });

  it('builds line and style decorations from the rule table', () => {
    const state = stateWith(DOC, exts(true), { cursor: 0 });
    const lines = new Map<number, string>();
    const marks: string[] = [];
    buildSyntax(state).between(0, state.doc.length, (from, to, d) => {
      if (from === to) lines.set(state.doc.lineAt(from).number, `${d.spec.class} ${d.spec.attributes?.style ?? ''}`.trim());
      else marks.push(`${state.doc.sliceString(from, to)} => ${d.spec.attributes?.style}`);
    });
    expect(lines.get(7)).toContain('self-sl-h1');
    expect(lines.get(11)).toContain('self-sl-quote');
    expect(lines.get(13)).toContain('self-sl-table');
    expect(lines.get(16)).toContain('self-sl-first');
    expect(lines.get(16)).toContain('background: #eef');
    expect(lines.get(16)).toContain('border-top-left-radius: 6px');
    expect(lines.get(17)).not.toContain('radius');
    expect(lines.get(18)).toContain('self-sl-last');
    expect(lines.get(20)).toContain('self-sl-code self-sl-first');
    expect(lines.get(22)).toContain('self-sl-code self-sl-last');
    expect(marks.some((m) => m.startsWith('!!careful!! => color: #c33; font-weight: 700; padding-inline: 6px'))).toBe(true);
  });

  it('is off in source mode and with the toggle off', () => {
    const off = stateWith(DOC, exts(false), { cursor: 0 });
    expect(syntaxShown(off)).toBe(false);
    expect(hybridRanges(off).some((r) => r.kind === 'below')).toBe(false);
    const source = stateWith(DOC, [resultField, coreField, modeCompartment.of(modeExtension('source')), syntaxCompartment.of(syntaxExtension(true))]);
    expect(getShowSyntax(source)).toBe(true);
    expect(syntaxShown(source)).toBe(false);
    expect(buildSyntax(source).size).toBe(0);
  });

  it('maps its decorations through edits and rebuilds on the next result', () => {
    let state = stateWith(DOC, exts(true), { cursor: 0 });
    state = state.update({ changes: { from: 0, insert: '\n' }, selection: EditorSelection.cursor(0) }).state;
    state = state.update({ effects: setResultEffect.of(engineResult(state.doc.toString())) }).state;
    expect(hybridRanges(state).map((r) => state.doc.lineAt(r.from).number)).toEqual([14, 21, 25]);
  });
});

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.head.querySelectorAll('style[data-selfscribe]').forEach((s) => s.remove());
  clearHydratedCache();
});

describe('show syntax and hydration in a view', () => {
  it('setShowSyntax switches between rendered blocks and styled source', async () => {
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s, {}, { plugins: ['mermaid'] }) }));
    await until(() => getResult(view!.state) !== null);
    expect(view.dom.classList.contains('self-syntax')).toBe(false);
    expect(view.dom.querySelectorAll('.self-hybrid-block:not(.self-hybrid-below)').length).toBeGreaterThan(0);
    setShowSyntax(view, true);
    expect(getShowSyntax(view.state)).toBe(true);
    expect(view.dom.classList.contains('self-syntax')).toBe(true);
    expect(view.dom.querySelectorAll('.self-hybrid-block:not(.self-hybrid-below)')).toHaveLength(0);
    expect(view.dom.querySelectorAll('.self-hybrid-below')).toHaveLength(3);
    // Every line is source.
    expect(view.dom.textContent).toContain('# Title');
    expect(view.dom.textContent).toContain('!!careful!!');
    expect(view.dom.querySelector('.cm-line.self-sl-code')).not.toBeNull();
    // A paragraph with text and an image shows only the image, in a strip.
    const strip = view.dom.querySelector('.self-hybrid-strip');
    expect(strip?.innerHTML).toBe('<img alt="cat" src="cat.png">');
    // Source mode never shows it; back in hybrid it is still on.
    setMode(view, 'source');
    expect(view.dom.classList.contains('self-syntax')).toBe(false);
    expect(view.dom.querySelectorAll('.self-hybrid-below')).toHaveLength(0);
    setMode(view, 'hybrid');
    expect(view.dom.querySelectorAll('.self-hybrid-below')).toHaveLength(3);
    setShowSyntax(view, false);
    expect(view.dom.querySelectorAll('.self-hybrid-below')).toHaveLength(0);
  });

  it('shows `editor hide` delimiters', async () => {
    const src = ['~~~ selfscribe', 'rule', '  where inline', '  match **_**', '  out b', '  editor hide', '~~~', 'line **one**', 'line two', ''].join('\n');
    view = mount(src, selfscribe({ parse: async (s) => engineResult(s), showSyntax: true }));
    await until(() => getResult(view!.state) !== null);
    view.dispatch({ selection: { anchor: src.indexOf('two') } });
    expect(view.dom.querySelectorAll('.cm-line')[7]?.textContent).toBe('line **one**');
  });

  it('runs the host hydrate on widgets and keeps hydrated DOM for unchanged HTML', async () => {
    const seen: string[] = [];
    const hydrate = (el: HTMLElement): void => {
      for (const m of Array.from(el.querySelectorAll('[data-self-plugin]:not([data-self-hydrated])'))) {
        m.setAttribute('data-self-hydrated', 'done');
        m.innerHTML = '<svg class="diagram"></svg>';
        seen.push(m.getAttribute('data-self-plugin') ?? '');
      }
    };
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s, {}, { plugins: ['mermaid'] }), hydrate }));
    await until(() => getResult(view!.state) !== null);
    expect(seen).toEqual(['mermaid']);
    const svg = view.dom.querySelector('svg.diagram');
    expect(svg).not.toBeNull();
    // The caret enters the diagram's block (source shows) and leaves: the same hydrated DOM returns.
    view.dispatch({ selection: { anchor: lineStart(21) } });
    expect(view.dom.querySelector('svg.diagram')).toBeNull();
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.dom.querySelector('svg.diagram')).toBe(svg);
    expect(seen).toEqual(['mermaid']);
    // With syntax shown the diagram is below its source, hydrated.
    setShowSyntax(view, true);
    await tick();
    expect(view.dom.querySelector('.self-hybrid-below svg.diagram')).not.toBeNull();
  });

  it('a changed diagram keeps its old hydrated content until the new one is ready', async () => {
    let release: () => void = () => undefined;
    let defer = false;
    const hydrate = (el: HTMLElement): Promise<void> | void => {
      const marks = Array.from(el.querySelectorAll('[data-self-plugin]:not([data-self-hydrated])'));
      if (marks.length === 0) return;
      const run = () =>
        marks.forEach((m) => {
          const src = m.textContent?.trim() ?? '';
          m.setAttribute('data-self-hydrated', 'done');
          m.innerHTML = '<svg></svg>';
          m.querySelector('svg')?.setAttribute('data-src', src);
        });
      if (!defer) return run();
      return new Promise<void>((resolve) => {
        release = () => {
          run();
          resolve();
        };
      });
    };
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s, {}, { plugins: ['mermaid'] }), hydrate, showSyntax: true, debounce: 1 }));
    await until(() => view!.dom.querySelector('.self-hybrid-below svg') !== null);
    const card = view.dom.querySelector('.self-hybrid-below svg')!.closest('.self-hybrid-below')!;
    defer = true;
    view.dispatch({ changes: { from: lineStart(21) + 'graph TD; A-->B'.length, insert: '-->C' } });
    await until(() => card.classList.contains('self-hybrid-updating'));
    // Still the old diagram while the new one hydrates off-screen.
    expect(card.querySelector('svg')?.getAttribute('data-src')).toBe('graph TD; A-->B');
    release();
    await until(() => !card.classList.contains('self-hybrid-updating'));
    expect(card.querySelector('svg')?.getAttribute('data-src')).toBe('graph TD; A-->B-->C');
  });
});
