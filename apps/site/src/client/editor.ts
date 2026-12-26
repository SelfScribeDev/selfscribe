// A CodeMirror editor wired to the engine through selfscribe-cm6 (highlighting, folding,
// diagnostics and hybrid widgets all come from the engine's result).

import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { foldKeymap, indentUnit } from '@codemirror/language';
import { lintKeymap } from '@codemirror/lint';
import { colourSwatches, type EngineResult, selfscribe, selfscribeTheme, type Mode } from 'selfscribe-cm6';
import { parseExample } from './engine.ts';
import { isDark, onThemeChange } from './theme.ts';

/** Colours come from the site's CSS variables, so light and dark follow the page. */
const shellTheme = EditorView.theme({
  '&': { color: 'var(--fg)', backgroundColor: 'var(--code-bg)', fontSize: '13.5px' },
  '&.cm-focused': { outline: '2px solid var(--accent)', outlineOffset: '-2px' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.55', fontVariantLigatures: 'none' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '10px 0' },
  '.cm-line': { padding: '0 12px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'var(--selection)',
  },
  '.cm-activeLine': { backgroundColor: 'var(--active-line)' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--muted)', border: 'none', borderRight: '1px solid var(--border)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--active-line)', color: 'var(--fg)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--muted)' },
  '.cm-tooltip': { backgroundColor: 'var(--surface)', color: 'var(--fg)', border: '1px solid var(--border)' },
  '.cm-hybrid-block, .self-hybrid-block': { fontFamily: 'var(--sans)' },
});

export interface EditorOptions {
  parent: HTMLElement;
  doc: string;
  mode: Mode;
  /** Accessible name of the editing surface. */
  label: string;
  onResult: (result: EngineResult, view: EditorView) => void;
  /** Soft-wrap long lines (default true; live examples keep rule columns unwrapped). */
  wrap?: boolean;
  /** Called after every document change. */
  onChange?: (view: EditorView) => void;
  /** Line numbers in the gutter (default true). */
  lineNumbers?: boolean;
  /** How the text is parsed (default: as the site's example document). */
  parse?: (source: string) => Promise<EngineResult>;
}

export function createEditor(opts: EditorOptions): EditorView {
  const dark = new Compartment();
  const view = new EditorView({
    parent: opts.parent,
    state: EditorState.create({
      doc: opts.doc,
      extensions: [
        opts.lineNumbers === false ? [] : [lineNumbers(), highlightActiveLineGutter()],
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        highlightActiveLine(),
        indentUnit.of('  '),
        opts.wrap === false ? [] : EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'false', 'aria-label': opts.label }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, ...lintKeymap]),
        // The site is where people learn the rules: every rule shows whole, never start … end.
        selfscribe({ parse: opts.parse ?? parseExample, onResult: opts.onResult, mode: opts.mode, shortenRules: false }),
        // A swatch beside each colour, as in the app; a click chooses another.
        colourSwatches,
        selfscribeTheme,
        shellTheme,
        dark.of(EditorView.darkTheme.of(isDark())),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) opts.onChange?.(u.view);
        }),
      ],
    }),
  });
  onThemeChange((d) => view.dispatch({ effects: dark.reconfigure(EditorView.darkTheme.of(d)) }));
  return view;
}
