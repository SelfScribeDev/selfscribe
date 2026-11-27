// The editing experience bundle (UX v2 track E): rule-driven formatting (toolbar, shortcuts,
// wrap-on-delimiter), the slash menu, smart list keys, and rules-block assistance, all derived
// from the document's own rule table. `selfscribeEditing()` installs everything; each part is
// also exported on its own.

import { type Completion, type CompletionSource, autocompletion, closeCompletion, completionStatus, selectedCompletion } from '@codemirror/autocomplete';
import { type EditorState, type Extension, Prec } from '@codemirror/state';
import { EditorView, type KeyBinding, keymap } from '@codemirror/view';
import { type AssistOptions, type WordCompletion, rulesAssist, rulesCompletionSource } from './assist.js';
import { type InlineFormat, applyFormat, cmKey, formatsOf, formatForTyped, isFormatActive, paletteColour } from './format.js';
import { turnInto, turnIntoItems } from './blocks.js';
import { resultField } from './state.js';
import { smartLists } from './lists.js';
import { inRulesBody, rulesBlockField, inRulesBlock } from './rulesblock.js';
import { type HostSlashCommand, type SampleRenderer, type SlashCompletion, slashContext, slashSource } from './slash.js';
import { formatToolbar, promptFormat } from './toolbar.js';

/** Runs format `f` from a command or shortcut: prompts for its values when it needs any. */
export function runFormat(view: EditorView, f: InlineFormat): boolean {
  if (view.state.readOnly || inRulesBlock(view.state, view.state.selection.main.head)) return false;
  if (f.params.length > 0 && !isFormatActive(view.state, f)) {
    promptFormat(view, f);
    return true;
  }
  return applyFormat(view, f);
}

/** Runs the format with rule id `id` in `view` (the `edit.format.<id>` command). */
export function runFormatById(view: EditorView, id: number): boolean {
  const f = formatsOf(view.state).find((x) => x.id === id);
  return f ? runFormat(view, f) : false;
}

/** Shortcuts that stay the app's whatever a rule says (D122). */
const RESERVED = new Set(['Mod-s', 'Mod-z', 'Mod-y', 'Mod-Shift-z', 'Mod-c', 'Mod-x', 'Mod-v', 'Mod-a', 'Mod-f', 'Mod-h', 'Mod-k', 'Mod-p', 'Mod-w', 'Mod-n', 'Mod-o', 'Mod-Tab']);

/** Runs a line or block rule on the selected lines, or turns them back to plain text. */
function runTurn(view: EditorView, id: number): boolean {
  const state = view.state;
  const sel = state.selection.main;
  if (state.readOnly || inRulesBlock(state, sel.head)) return false;
  const item = turnIntoItems(state).find((x) => x.id === id);
  if (!item) return false;
  const spec = turnInto(state, sel.from, sel.to, item) ?? turnInto(state, sel.from, sel.to, 'plain');
  if (spec) view.dispatch(spec);
  return true;
}

/**
 * The document's shortcuts (D122), CodeMirror names to what they run: each rule's `key`, then
 * Ctrl-B, -I and -E for its bold, italic and code where no rule gives those keys. When two rules
 * give one shortcut, the later wins; the app's own few (`RESERVED`) are never taken.
 */
export function ruleShortcuts(state: EditorState): Map<string, (view: EditorView) => boolean> {
  const out = new Map<string, { id: number; run: (view: EditorView) => boolean }>();
  const put = (key: string, id: number, run: (view: EditorView) => boolean): void => {
    if (RESERVED.has(key)) return;
    const prev = out.get(key);
    if (!prev || prev.id < id) out.set(key, { id, run });
  };
  for (const f of formatsOf(state)) if (f.key) put(f.key, f.rule.editor.key ? f.id : -1, (view) => runFormat(view, f));
  for (const item of turnIntoItems(state)) {
    if (item.rule.editor.key) put(cmKey(item.rule.editor.key), item.id, (view) => runTurn(view, item.id));
  }
  return new Map([...out].map(([k, v]) => [k, v.run]));
}

/** The document's shortcuts as the app writes them (`Mod+Alt+Shift+KEY`), for its own key map. */
function appNames(state: EditorState): string {
  const names = [...ruleShortcuts(state).keys()].map((k) =>
    k
      .split('-')
      .map((p) => (p.length === 1 ? p.toUpperCase() : p))
      .join('+'),
  );
  return names.join(' ');
}

/**
 * Every rule's shortcut (D122), and Ctrl/Cmd-B, -I, -E for the document's bold, italic and code
 * when no rule claims them. The editor lists them in `data-local-keys`, so they reach it before
 * the app's own shortcuts.
 */
export function formatKeymap(): Extension {
  return [
    Prec.high(
      keymap.compute([resultField], (state): readonly KeyBinding[] =>
        [...ruleShortcuts(state)].map(([key, run]) => ({ key, run, preventDefault: false })),
      ),
    ),
    EditorView.editorAttributes.compute([resultField], (state) => {
      const names = appNames(state);
      const attrs: Record<string, string> = names ? { 'data-local-keys': names } : {};
      return attrs;
    }),
  ];
}

/** Whether a key press is one of the document's rule shortcuts (for hosts that route keys). */
export function isRuleShortcut(state: EditorState, e: KeyboardEvent): boolean {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  // Shift turns a digit into a symbol (`!` for 1): digits go by the key's place.
  const k = /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return ruleShortcuts(state).has([...parts, k].join('-'));
}

/** Typing an inline rule's opening delimiter over a selection wraps the selection. */
export const wrapOnType: Extension = EditorView.inputHandler.of((view, from, to, text) => {
  const state = view.state;
  if (text.length !== 1 || from === to || state.selection.ranges.length !== 1 || state.readOnly) return false;
  const sel = state.selection.main;
  if (sel.from !== from || sel.to !== to || inRulesBlock(state, from)) return false;
  const f = formatForTyped(formatsOf(state), text);
  if (!f) return false;
  // Inline rules never cross lines.
  if (state.doc.lineAt(from).number !== state.doc.lineAt(to).number) return false;
  return applyFormat(view, f, {}, true);
});

function tile(completion: Completion, state: EditorState): Node | null {
  const doc = document;
  const span = doc.createElement('span');
  span.className = 'self-tile';
  const slash = (completion as SlashCompletion).slash;
  const glyph = (completion as { glyph?: string }).glyph;
  if (!slash && glyph) {
    span.classList.add('self-tile-slash');
    span.textContent = glyph;
    return span;
  }
  if (slash) {
    span.classList.add('self-tile-slash');
    span.textContent = slash.glyph;
    if (slash.colour) span.style.setProperty('--self-tile-colour', paletteColour(slash.colour, state));
    return span;
  }
  const word = completion as WordCompletion;
  if (word.colour) {
    span.classList.add('self-tile-colour');
    span.style.setProperty('--self-swatch', paletteColour(word.colour, state));
    return span;
  }
  const kind = (completion.type ?? '').replace(/^self-/, '');
  span.dataset.kind = kind;
  const letters: Record<string, string> = {
    directive: 'D',
    where: 'W',
    setting: 'S',
    value: 'v',
    modifier: 'M',
    key: 'K',
    hint: 'H',
    target: '<>',
    plugin: 'P',
    reserved: 'R',
    attribute: '=',
    css: '{}',
    use: 'U',
    name: 'N',
  };
  span.textContent = letters[kind] ?? '·';
  return span;
}

/**
 * In the rules block and on data lines, Enter after a word typed in full (`p`, `nest`,
 * `table`) starts a new line instead of accepting the identical completion.
 */
const enterAfterWord = Prec.highest(
  keymap.of([
    {
      key: 'Enter',
      run: (view) => {
        const state = view.state;
        if (completionStatus(state) !== 'active') return false;
        const head = state.selection.main.head;
        const picked = selectedCompletion(state);
        // Also on a data line (`view: t as table`): its words are offered as values, and one
        // typed in full has nothing left to complete. The slash menu keeps its Enter.
        if (!inRulesBody(state, head) && picked?.type !== 'self-value') return false;
        const line = state.doc.lineAt(head);
        const word = /[\w#.%=-]*$/.exec(state.sliceDoc(line.from, head))?.[0] ?? '';
        if (!picked || picked.label !== word) return false;
        closeCompletion(view);
        return false;
      },
    },
  ]),
);

/** Autocompletion for the slash menu and the rules block (one `autocompletion` instance). */
export function selfscribeCompletion(
  opts: AssistOptions & { render?: SampleRenderer; slashCommands?: readonly HostSlashCommand[] | (() => readonly HostSlashCommand[]); sources?: readonly CompletionSource[] } = {},
): Extension {
  return [enterAfterWord, autocompletion({
    override: [slashSource(opts.render, opts.slashCommands), rulesCompletionSource(opts), ...(opts.sources ?? [])],
    icons: false,
    addToOptions: [{ render: tile, position: 20 }],
    tooltipClass: (state) => (slashContext(state, state.selection.main.head) ? 'self-complete self-slash-menu' : 'self-complete'),
    maxRenderedOptions: 80,
    activateOnTypingDelay: 60,
    closeOnBlur: true,
  })];
}

/** Options of the editing bundle. */
export interface EditingOptions extends AssistOptions {
  /** Renders slash-menu previews; normally the editor's parse function. */
  render?: SampleRenderer;
  /** Slash-menu entries of the host that are not rules (`/emoji`, D92). */
  slashCommands?: readonly HostSlashCommand[] | (() => readonly HostSlashCommand[]);
  /**
   * More completion sources of the host, in the same menu (the editor's `[[links]]`, `#tags`
   * and `@mentions`). Each decides where it applies; a completion's `glyph` shows on its tile.
   */
  sources?: readonly CompletionSource[];
  /** Parts to leave out (all on by default). */
  toolbar?: boolean;
  completion?: boolean;
  lists?: boolean;
  assist?: boolean;
}

/** Everything track E adds to the editor, derived from the document's rules. */
export function selfscribeEditing(opts: EditingOptions = {}): Extension {
  return [
    rulesBlockField,
    opts.toolbar === false ? [] : formatToolbar(),
    formatKeymap(),
    wrapOnType,
    opts.lists === false ? [] : smartLists(),
    opts.completion === false ? [] : selfscribeCompletion(opts),
    opts.assist === false ? [] : rulesAssist(opts),
  ];
}
