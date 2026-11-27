// Real engine results for tests, built exactly as `selfscribe/worker` builds them
// (worker-core `collect`), plus small editor helpers.

import { readFileSync } from 'node:fs';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { decorations, init, parse, render_html, type ParseOptions } from 'selfscribe/node';
import type { EngineResult } from '../src/index.js';
import { setResultEffect } from '../src/state.js';

// happy-dom replaces the global URL, which Node's fs does not accept: hand init the bytes.
// Vitest runs in the package directory.
export const ready = init(readFileSync(`${process.cwd()}/node_modules/selfscribe/wasm/selfscribe_wasm_bg.wasm`));

/** Parses `source` with `files` as the resolver, the way the worker does. */
export function engineResult(source: string, files: Record<string, string> = {}, options: ParseOptions = {}): EngineResult {
  const doc = parse(source, { ...options, resolver: (key) => files[key] ?? null });
  try {
    const out = render_html(doc);
    return {
      html: out.html,
      css: out.css,
      blocks: out.blocks,
      decorations: decorations(doc),
      folds: doc.folds,
      diagnostics: doc.diagnostics,
      rules: doc.rules,
      settings: doc.settings,
      imports: doc.imports,
      palette: doc.palette,
      classStyles: doc.classStyles,
    };
  } finally {
    doc.free();
  }
}

/** A state with `extensions` and the result for its text applied. */
export function stateWith(doc: string, extensions: Extension, opts: { result?: boolean; cursor?: number } = {}): EditorState {
  let state = EditorState.create({
    doc,
    extensions,
    selection: EditorSelection.cursor(opts.cursor ?? 0),
  });
  if (opts.result !== false) state = state.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
  return state;
}

/** A mounted view (happy-dom). Call `view.destroy()` when done. */
export function mount(doc: string, extensions: Extension): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  return new EditorView({ parent, state: EditorState.create({ doc, extensions }) });
}

/** A parse function whose promises the test settles by hand. */
export function manualParse() {
  const calls: { source: string; resolve: (r: EngineResult) => void; reject: (e: unknown) => void }[] = [];
  const parseFn = (source: string) =>
    new Promise<EngineResult>((resolve, reject) => {
      calls.push({ source, resolve, reject });
    });
  return { calls, parse: parseFn };
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Waits until `cond` holds (polling), failing after `ms`. */
export async function until(cond: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await tick(2);
  }
}

/** A document that imports one rule and overrides another (02 §6). */
export const OVERRIDE = {
  files: { 'base.self': '~~~ selfscribe\nline ! _ -> p.a\ninline **_** -> strong\n~~~\n' },
  source: `~~~ selfscribe
use base.self
line ! _ -> p.b
rule
  where inline
  match **_**
  out b
  editor colour red, bold, hide
line # _ -> h1 fold 1
~~~
# Title
! hello **world** x

para line
two

# Next
text
`,
};
