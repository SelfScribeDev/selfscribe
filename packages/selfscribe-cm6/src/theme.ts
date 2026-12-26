// Styles for engine decorations (D50), rules-block tokens, diagnostics, hybrid widgets and
// the editing UI (toolbar, slash menu, completion, hover cards, swatches, error lens, search
// panel, fold markers, focus mode). Every colour is a theme token from docs/design/tokens.md
// (`--syn-*`, `--doc-*`, `--ed-*`, `--ui-*`), falling back to the v1 `--self-*` names and then
// to a fixed colour, so the package also looks right in a host without a theme layer.

import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

type Spec = Record<string, Record<string, string>>;

/** `var(--a, var(--b, ... fallback))`. */
function tok(...names: string[]): string {
  const fallback = names.pop() as string;
  return names.reduceRight((acc, n) => `var(--${n}, ${acc})`, fallback);
}

/** A colour with light and dark raw fallbacks behind the same token chain. */
function both(selector: string, prop: string, names: string[], light: string, dark: string): Spec {
  return {
    [`&light ${selector}`]: { [prop]: tok(...names, light) },
    [`&dark ${selector}`]: { [prop]: tok(...names, dark) },
  };
}

const syntax: [string, string[], string, string][] = [
  ['.self-mark', ['syn-mark', 'self-mark'], '#9aa0a6', '#6f7782'],
  ['.self-escape', ['syn-escape', 'self-escape'], '#b08d57', '#c5a26b'],
  ['.self-directive', ['syn-directive', 'self-directive'], '#8e6bbf', '#b69ae0'],
  ['.self-rb-fence', ['syn-mark', 'self-rb-fence'], '#8a8f98', '#7a818c'],
  ['.self-rb-comment', ['syn-comment', 'self-rb-comment'], '#6a9955', '#7fae6a'],
  ['.self-rb-keyword', ['syn-keyword', 'self-rb-keyword'], '#0b62c4', '#6cb6ff'],
  ['.self-rb-pattern', ['syn-pattern', 'self-rb-pattern'], '#a3113e', '#ff8aa6'],
  ['.self-rb-slot', ['syn-slot', 'self-rb-slot'], '#c05600', '#ffab5c'],
  ['.self-rb-arrow', ['syn-arrow', 'self-rb-arrow'], '#8a8f98', '#7a818c'],
  ['.self-rb-target', ['syn-target', 'self-rb-target'], '#116329', '#7ee2a8'],
  ['.self-rb-attr', ['syn-attr', 'self-rb-attr'], '#6f42c1', '#d2a8ff'],
  ['.self-rb-modifier', ['syn-modifier', 'self-rb-modifier'], '#8a5a00', '#e3b341'],
  ['.self-rb-style', ['syn-style', 'self-rb-style'], '#1f6f8b', '#79c0ff'],
  ['.self-t-h1, .self-t-h2, .self-t-h3, .self-t-h4, .self-t-h5, .self-t-h6', ['syn-heading'], 'inherit', 'inherit'],
  ['.self-t-strong, .self-t-b', ['syn-strong'], 'inherit', 'inherit'],
  ['.self-t-em, .self-t-i', ['syn-emphasis'], 'inherit', 'inherit'],
  ['.self-t-code', ['syn-code'], 'inherit', 'inherit'],
  ['.self-t-a', ['syn-link', 'self-link'], '#0b62c4', '#6cb6ff'],
  ['.self-t-blockquote', ['syn-quote'], 'inherit', 'inherit'],
  ['.self-t-li .self-mark, .self-t-tr .self-mark', ['syn-list', 'syn-mark', 'self-mark'], '#9aa0a6', '#6f7782'],
];

const MONO = tok('font-mono', 'ed-mono', `'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace`);
const PROSE = tok('font-prose', `'Source Serif 4 Variable', 'Source Serif 4', Charter, Georgia, 'Times New Roman', serif`);
const UI = tok('font-ui', 'ed-ui', `'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif`);
const RADIUS = tok('radius', '8px');
const RADIUS_SM = tok('radius-sm', '6px');
const DUR = tok('dur', '160ms');
const EASE = tok('ease', 'cubic-bezier(.2,.8,.2,1)');
const ELEVATED = tok('ui-bg-elevated', 'ed-chrome', '#ffffff');
const SUNKEN = tok('ui-bg-sunken', 'ed-chrome-2', '#f3f4f6');
const HOVER = tok('ui-bg-hover', 'ed-chrome-2', 'rgba(127,127,127,0.12)');
const BORDER = tok('ui-border', 'ed-border', 'rgba(127,127,127,0.25)');
const BORDER_STRONG = tok('ui-border-strong', 'ed-border', 'rgba(127,127,127,0.4)');
const FG = tok('ui-fg', 'ed-fg', 'inherit');
const MUTED = tok('ui-fg-muted', 'ed-muted', '#6e7781');
const SUBTLE = tok('ui-fg-subtle', 'ed-muted', '#8c959f');
const ACCENT = tok('ui-accent', 'ed-accent', '#2f6feb');
const ACCENT_SOFT = tok('ui-accent-soft', 'ed-selection', 'rgba(47,111,235,0.14)');
const SHADOW = tok('ui-shadow', 'ed-shadow', '0 8px 28px rgba(20,24,31,0.16)');
const CODE_BG = tok('doc-code-bg', 'syn-code-bg', 'self-code-bg', 'rgba(127,127,127,0.12)');
const DOC_BORDER = tok('doc-border', 'self-border', 'rgba(127,127,127,0.35)');
const ERROR = tok('syn-error', 'ui-danger', 'ed-error', '#d1242f');
const WARNING = tok('syn-warning', 'ui-warning', 'ed-warning', '#9a6700');
const INFO = tok('ui-info', '#0969da');

const spec: Spec = {
  // ---- source shapes of common targets (colours come from the syntax tokens below)
  '.self-t-h1': { fontWeight: '700', fontSize: '1.6em' },
  '.self-t-h2': { fontWeight: '700', fontSize: '1.35em' },
  '.self-t-h3': { fontWeight: '650', fontSize: '1.15em' },
  '.self-t-h4, .self-t-h5, .self-t-h6': { fontWeight: '650' },
  '.self-t-strong, .self-t-b': { fontWeight: 'bold' },
  '.self-t-em, .self-t-i': { fontStyle: 'italic' },
  '.self-t-del, .self-t-s': { textDecoration: 'line-through' },
  '.self-t-u': { textDecoration: 'underline' },
  '.self-t-a': { textDecoration: 'underline', textDecorationThickness: '1px', textUnderlineOffset: '2px' },
  '.self-t-mark': { backgroundColor: tok('doc-mark-bg', 'rgba(255, 214, 0, 0.35)'), borderRadius: '2px' },
  '.self-t-code': { backgroundColor: tok('syn-code-bg', 'self-code-bg', 'rgba(127,127,127,0.12)'), borderRadius: '3px' },
  '.self-t-code, .self-t-pre, .self-t-kbd, .self-t-samp, .self-t-mermaid, .self-t-math, .self-t-csv, .self-t-tsv': { fontFamily: MONO },
  '.self-directive': { fontStyle: 'italic' },
  '.self-rb-comment': { fontStyle: 'italic' },
  '.self-rb-keyword': { fontWeight: '600' },
  '.self-rb-slot': { fontWeight: '600' },
  '.self-rb-fence': { fontWeight: '600' },

  // ---- the rules block reads as a quiet card, in the mono font in every mode
  '.cm-line.self-rb-line': {
    fontFamily: MONO,
    backgroundColor: tok('ui-bg-sunken', 'syn-code-bg', 'rgba(127,127,127,0.06)'),
  },
  '.cm-line.self-rb-first': { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS },
  '.cm-line.self-rb-last': { borderBottomLeftRadius: RADIUS, borderBottomRightRadius: RADIUS },

  // ---- hybrid mode: prose font and document tokens, with metrics that match the source,
  // so a block keeps its height when it switches between widget and source.
  // A document style's font (`set style serif|sans|mono`, D79) comes first.
  '&.self-hybrid .cm-content': { fontFamily: `var(--doc-font, ${PROSE})` },
  '.self-hybrid-block': {
    // Holds its children's margins inside: CodeMirror measures a block widget's own box, and a
    // margin escaping it (a table's, a nested heading's) put clicks below it off by that much.
    display: 'flow-root',
    whiteSpace: 'normal',
    cursor: 'text',
    padding: '0 2px 0 6px',
    borderRadius: RADIUS_SM,
    color: tok('doc-fg', 'inherit'),
    fontFamily: 'inherit',
    lineHeight: 'inherit',
    minHeight: 'calc(var(--self-lines, 1) * 1lh)',
    transition: `background-color ${DUR} ${EASE}`,
  },
  '.self-hybrid-block > :first-child': { marginTop: '0' },
  '.self-hybrid-block > :last-child': { marginBottom: '0' },
  '.self-hybrid-block p': { margin: '0', whiteSpace: 'pre-line' },
  '.self-hybrid-block h1, .self-hybrid-block h2, .self-hybrid-block h3, .self-hybrid-block h4, .self-hybrid-block h5, .self-hybrid-block h6': {
    margin: '0',
    lineHeight: 'inherit',
    color: tok('doc-heading', 'inherit'),
  },
  '.self-hybrid-block h1': { fontSize: '1.6em', fontWeight: '700' },
  '.self-hybrid-block h2': { fontSize: '1.35em', fontWeight: '700' },
  '.self-hybrid-block h3': { fontSize: '1.15em', fontWeight: '650' },
  '.self-hybrid-block h4, .self-hybrid-block h5, .self-hybrid-block h6': { fontSize: '1em', fontWeight: '650' },
  // Lists indent unless something else says otherwise: inside :where() this weighs one class,
  // so a document's own list (`{ no-bullets }` on a to-do list) and a plugin's (a poll's
  // options) keep their own, as they do in preview.
  ':where(.self-hybrid-block ul), :where(.self-hybrid-block ol)': { margin: '0', paddingLeft: '1.6em' },
  '.self-hybrid-block li': { margin: '0' },
  '.self-hybrid-block li::marker': { color: tok('doc-muted', 'self-muted', 'currentColor') },
  '.self-hybrid-block a': { color: tok('doc-link', 'self-link', '#0b62c4'), textDecorationThickness: '1px', textUnderlineOffset: '2px' },
  '.self-hybrid-block mark': { backgroundColor: tok('doc-mark-bg', 'rgba(255, 214, 0, 0.35)'), color: 'inherit', borderRadius: '2px', padding: '0 1px' },
  '.self-hybrid-block code, .self-hybrid-block kbd, .self-hybrid-block samp': {
    fontFamily: MONO,
    fontSize: '0.92em',
    backgroundColor: CODE_BG,
    color: tok('doc-code-fg', 'inherit'),
    borderRadius: '4px',
    padding: '0.05em 0.3em',
  },
  // A code block is as tall as its source: one line of padding stands in for each fence.
  '.self-hybrid-block pre': {
    margin: '0',
    padding: '1lh 0.9em',
    fontFamily: MONO,
    lineHeight: 'inherit',
    whiteSpace: 'pre',
    overflowX: 'auto',
    backgroundColor: CODE_BG,
    color: tok('doc-code-fg', 'inherit'),
    borderRadius: RADIUS,
  },
  '.self-hybrid-block pre code': { background: 'none', padding: '0', fontSize: '1em', borderRadius: '0' },
  '.self-hybrid-block img': { maxWidth: '100%', borderRadius: RADIUS_SM },
  '.self-hybrid-block hr': { border: 'none', borderTop: `1px solid ${DOC_BORDER}`, margin: 'calc(0.5lh - 0.5px) 0' },
  // Table lines are shadows, so rows stay exactly one line tall like their source.
  '.self-hybrid-block table': { borderCollapse: 'collapse', boxShadow: `0 0 0 1px ${DOC_BORDER}`, borderRadius: '2px' },
  '.self-hybrid-block td, .self-hybrid-block th': {
    border: 'none',
    padding: '0 0.75em',
    boxShadow: `inset -1px -1px 0 ${DOC_BORDER}`,
  },
  '.self-hybrid-block thead, .self-hybrid-block th': { backgroundColor: tok('doc-table-head', 'transparent') },
  '.self-hybrid-block blockquote': {
    margin: '0',
    padding: '0 0 0 0.9em',
    borderLeft: `3px solid ${tok('doc-quote-bar', 'self-border', 'rgba(127, 127, 127, 0.5)')}`,
    color: tok('doc-muted', 'self-muted', 'inherit'),
  },
  '.self-hybrid-block blockquote > p': { margin: '0' },
  '.self-hybrid-block details, .self-hybrid-block summary': { margin: '0' },
  '.self-hybrid-block:hover': { backgroundColor: tok('ed-widget-hover', 'self-block-hover', 'rgba(47,111,235,0.05)') },
  // Hydrated plugin output (D75): a rendered diagram drops the code look of its static form.
  '.self-hybrid-block pre.self-mermaid-rendered': {
    background: 'none',
    padding: '0.5lh 0',
    textAlign: 'center',
    whiteSpace: 'normal',
    fontFamily: 'inherit',
  },
  '.self-hybrid-block pre.self-mermaid-rendered svg': { maxWidth: '100%', height: 'auto' },
  '.self-hybrid-block .self-math-display': { textAlign: 'center', overflowX: 'auto' },

  // ---- show syntax (D75): every line is source dressed like the rendered document;
  // delimiters stay visible, small and quiet, in the mono font.
  '&.self-syntax .self-mark, &.self-syntax .self-escape': {
    fontFamily: MONO,
    fontSize: '0.8em',
    fontWeight: '450',
    fontStyle: 'normal',
    letterSpacing: '0',
    textDecoration: 'none',
  },
  '&.self-syntax .cm-line.self-sl-code': {
    fontFamily: MONO,
    fontSize: '0.88em',
    backgroundColor: CODE_BG,
    color: tok('doc-code-fg', 'inherit'),
  },
  '&.self-syntax .cm-line.self-sl-code .self-mark': { fontSize: '1em' },
  '&.self-syntax .cm-line.self-sl-code.self-sl-first': { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS },
  '&.self-syntax .cm-line.self-sl-code.self-sl-last': { borderBottomLeftRadius: RADIUS, borderBottomRightRadius: RADIUS },
  '&.self-syntax .cm-line.self-sl-quote': {
    color: tok('doc-muted', 'self-muted', 'inherit'),
    backgroundImage: `linear-gradient(${tok('doc-quote-bar', 'self-border', 'rgba(127,127,127,0.5)')}, ${tok('doc-quote-bar', 'self-border', 'rgba(127,127,127,0.5)')})`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: '3px 100%',
    backgroundPosition: 'max(0px, calc(var(--self-line-pad, 6px) - 12px)) 0',
  },
  '&.self-syntax .cm-line.self-sl-table': { fontFamily: MONO, fontSize: '0.88em' },
  '&.self-syntax .cm-line.self-sl-table .self-mark': { fontSize: '1em' },
  '&.self-syntax .cm-line.self-sl-hr, &.self-syntax .cm-line.self-sl-hidden': { fontFamily: MONO, fontSize: '0.88em' },
  '&.self-syntax .cm-line.self-sl-hr .self-mark, &.self-syntax .cm-line.self-sl-hidden .self-mark': { fontSize: '1em' },
  '&.self-syntax .cm-line.self-sl-hidden': { opacity: '0.7' },
  '&.self-syntax .cm-line.self-sl-h1': { paddingTop: '0.5em' },
  '&.self-syntax .cm-line.self-sl-h2': { paddingTop: '0.35em' },
  '&.self-syntax .cm-line.self-sl-h3': { paddingTop: '0.2em' },
  '&.self-syntax .self-t-h1, &.self-syntax .self-t-h2, &.self-syntax .self-t-h3, &.self-syntax .self-t-h4, &.self-syntax .self-t-h5, &.self-syntax .self-t-h6': {
    color: tok('doc-heading', 'syn-heading', 'inherit'),
  },
  '&.self-syntax .self-t-a': { color: tok('doc-link', 'syn-link', 'self-link', '#0b62c4') },

  // The rendered widget under a block's source: a quiet card labelled "Rendered".
  // Full column width, like the code and rules cards, so a block's source and its rendering pair up.
  '.self-hybrid-block.self-hybrid-below': { minHeight: '0', padding: '10px 0 8px', cursor: 'default' },
  '.self-hybrid-block.self-hybrid-below:hover': { backgroundColor: 'transparent' },
  '.self-hybrid-card': {
    position: 'relative',
    padding: '12px 16px',
    borderRadius: RADIUS,
    border: `1px solid ${tok('doc-border', 'self-border', 'rgba(127,127,127,0.28)')}`,
    backgroundColor: tok('doc-bg', 'ed-bg', 'transparent'),
    transition: `opacity ${DUR} ${EASE}`,
  },
  '.self-hybrid-card::before': {
    content: '"Rendered"',
    position: 'absolute',
    top: '-0.8em',
    left: '12px',
    padding: '0 6px',
    fontFamily: UI,
    fontSize: '10px',
    fontWeight: '600',
    fontStyle: 'normal',
    lineHeight: '1.6',
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    color: SUBTLE,
    backgroundColor: tok('ed-bg', 'doc-bg', '#ffffff'),
    borderRadius: '4px',
  },
  '.self-hybrid-card > *': { maxWidth: '100%' },
  '.self-hybrid-card > :first-child': { marginTop: '0' },
  '.self-hybrid-card > :last-child': { marginBottom: '0' },
  '.self-hybrid-bare .self-hybrid-card': { padding: '0', border: 'none', background: 'none' },
  '.self-hybrid-bare .self-hybrid-card::before': { display: 'none' },
  '.self-hybrid-bare.self-hybrid-below': { paddingTop: '2px', paddingBottom: '2px' },
  '.self-hybrid-updating .self-hybrid-card': { opacity: '0.55' },
  '.self-hybrid-strip': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 24px' },

  '.self-hybrid-fold': {
    display: 'inline-block',
    marginLeft: '0.4em',
    padding: '0 0.45em',
    borderRadius: '999px',
    fontSize: '0.8em',
    lineHeight: '1.4',
    verticalAlign: 'middle',
    fontFamily: UI,
    color: MUTED,
    backgroundColor: SUNKEN,
  },

  // ---- fold gutter: quiet chevrons that appear on hover (folded ones stay visible)
  '.self-foldGutter .cm-gutterElement': { display: 'flex', alignItems: 'flex-start', justifyContent: 'center' },
  '.self-foldGutter .self-foldMarker': {
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '16px',
    height: '1lh',
    borderRadius: '4px',
    color: SUBTLE,
    opacity: '0',
    transition: `opacity ${DUR} ${EASE}, background-color ${DUR} ${EASE}`,
  },
  '.cm-gutters:hover .self-foldGutter .self-foldMarker, .self-foldGutter .self-foldMarker.self-folded': { opacity: '1' },
  '.self-foldGutter .self-foldMarker:hover': { backgroundColor: HOVER, color: FG },
  '.cm-foldPlaceholder': {
    backgroundColor: SUNKEN,
    border: `1px solid ${BORDER}`,
    color: MUTED,
    borderRadius: '999px',
    padding: '0 0.5em',
    margin: '0 0.3em',
    fontFamily: UI,
    fontSize: '0.8em',
  },

  // ---- diagnostics: wavy underlines in the theme's colours, and the error lens
  '.cm-lintRange': {
    backgroundImage: 'none',
    textDecorationLine: 'underline',
    textDecorationStyle: 'wavy',
    textDecorationThickness: '1px',
    textUnderlineOffset: '3px',
    textDecorationSkipInk: 'none',
  },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecorationColor: ERROR },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecorationColor: WARNING },
  '.cm-lintRange-info': { backgroundImage: 'none', textDecorationColor: INFO },
  '.cm-diagnostic-error': { borderLeftColor: ERROR },
  '.cm-diagnostic-warning': { borderLeftColor: WARNING },
  '.cm-diagnostic-info': { borderLeftColor: INFO },
  // "Fix all like this…" sits after a problem's fixes as a quiet link, not another button.
  '.cm-diagnosticAction.cm-fixAllLink': {
    background: 'none',
    color: ACCENT,
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
    padding: '1px 2px',
  },
  '.self-lens': {
    marginLeft: '2.5ch',
    fontFamily: UI,
    fontSize: '0.78em',
    fontStyle: 'normal',
    fontWeight: '400',
    padding: '0.05em 0.6em',
    borderRadius: '999px',
    whiteSpace: 'nowrap',
    verticalAlign: '0.1em',
    opacity: '0.85',
  },
  '.self-lens-error': { color: ERROR, backgroundColor: `color-mix(in srgb, ${ERROR} 9%, transparent)` },
  '.self-lens-warning': { color: WARNING, backgroundColor: `color-mix(in srgb, ${WARNING} 10%, transparent)` },
  '.self-lens-info': { color: INFO, backgroundColor: `color-mix(in srgb, ${INFO} 9%, transparent)` },

  // ---- colour swatches in the rules block
  '.self-swatch': {
    display: 'inline-block',
    width: '0.8em',
    height: '0.8em',
    margin: '0 0.3em 0 0.1em',
    verticalAlign: '-0.05em',
    borderRadius: '3px',
    background: 'var(--self-swatch)',
    boxShadow: `0 0 0 1px ${BORDER_STRONG}`,
    cursor: 'pointer',
    transition: `transform ${DUR} ${EASE}`,
  },
  '.self-swatch:hover': { transform: 'scale(1.25)' },

  // ---- focus mode and typewriter scrolling
  '&.self-focus-mode .cm-line, &.self-focus-mode .self-hybrid-block': {
    opacity: tok('ed-dim', '0.32'),
    transition: `opacity ${DUR} ${EASE}`,
  },
  '&.self-focus-mode .cm-line.self-focus-active': { opacity: '1' },
  // The text starts at the top like any page; the room below lets the caret line stay in the
  // middle once the writing reaches it.
  '&.self-typewriter .cm-content': { paddingBottom: '50vh' },

  // ---- floating UI shared by the toolbar, menus and cards
  '.cm-tooltip.self-float, .cm-tooltip.cm-tooltip-hover, .cm-tooltip.self-complete, .cm-tooltip.cm-completionInfo': {
    border: `1px solid ${BORDER}`,
    backgroundColor: ELEVATED,
    color: FG,
    borderRadius: RADIUS,
    boxShadow: SHADOW,
    fontFamily: UI,
    fontSize: tok('size-ui', '13px'),
  },
  '.cm-tooltip.self-float, .cm-tooltip.self-complete': { animation: `self-pop ${DUR} ${EASE}` },

  // Toolbar
  '.self-toolbar': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px', padding: '4px', maxWidth: '460px' },
  '.cm-tooltip.self-float.cm-tooltip-above': { marginTop: '-8px' },
  '.self-tb-btn': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    minWidth: '28px',
    height: '28px',
    padding: '0 6px',
    border: 'none',
    borderRadius: RADIUS_SM,
    background: 'transparent',
    color: FG,
    font: 'inherit',
    cursor: 'pointer',
    transition: `background-color ${DUR} ${EASE}, color ${DUR} ${EASE}`,
  },
  '.self-tb-btn:hover': { backgroundColor: HOVER },
  '.self-tb-btn:focus-visible': { outline: `2px solid ${ACCENT}`, outlineOffset: '-1px' },
  '.self-tb-btn[aria-pressed="true"]': { backgroundColor: ACCENT_SOFT, color: ACCENT },
  '.self-tb-text': { padding: '0 8px', fontSize: '12.5px', fontWeight: '500' },
  '.self-tb-text > span:last-child': { color: 'var(--self-tb-colour, inherit)' },
  '.self-tb-dot': { width: '8px', height: '8px', borderRadius: '999px', boxShadow: `0 0 0 1px ${BORDER}` },
  '.self-tb-sep': { width: '1px', alignSelf: 'stretch', margin: '4px 3px', backgroundColor: BORDER },
  '.self-icon': { display: 'inline-flex', lineHeight: '0' },
  '.self-tb-prompt': { display: 'flex', alignItems: 'center', gap: '4px' },
  '.self-tb-prompt label': { display: 'flex', alignItems: 'center', gap: '6px', color: MUTED, fontSize: '12px', paddingLeft: '4px' },
  '.self-tb-prompt input': {
    width: '220px',
    height: '28px',
    padding: '0 8px',
    border: `1px solid ${BORDER_STRONG}`,
    borderRadius: RADIUS_SM,
    backgroundColor: SUNKEN,
    color: FG,
    font: 'inherit',
    outline: 'none',
  },
  '.self-tb-prompt input:focus': { borderColor: ACCENT, boxShadow: `0 0 0 3px ${ACCENT_SOFT}` },

  // Completion menus (rules block and slash menu)
  '.cm-tooltip.cm-tooltip-autocomplete.self-complete > ul': { fontFamily: UI, maxHeight: '18em', padding: '4px', minWidth: '200px' },
  '.cm-tooltip.cm-tooltip-autocomplete.self-complete > ul > li': {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '3px 8px',
    borderRadius: RADIUS_SM,
    lineHeight: '1.5',
  },
  '.cm-tooltip.cm-tooltip-autocomplete.self-complete > ul > li[aria-selected]': { backgroundColor: ACCENT_SOFT, color: FG },
  '.cm-tooltip.cm-tooltip-autocomplete.self-complete > ul > completion-section': {
    display: 'block',
    padding: '6px 8px 2px',
    border: 'none',
    color: SUBTLE,
    fontSize: '11px',
    fontWeight: '600',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
  },
  '.self-complete .cm-completionLabel': { flex: '1', whiteSpace: 'nowrap' },
  '.self-complete .cm-completionMatchedText': { textDecoration: 'none', color: ACCENT, fontWeight: '600' },
  '.self-complete .cm-completionDetail': { marginLeft: 'auto', paddingLeft: '12px', fontStyle: 'normal', color: SUBTLE, fontSize: '11.5px' },
  '.self-tile': {
    flex: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '20px',
    height: '20px',
    padding: '0 3px',
    borderRadius: '5px',
    backgroundColor: SUNKEN,
    color: MUTED,
    fontFamily: MONO,
    fontSize: '10.5px',
    fontWeight: '600',
    boxSizing: 'border-box',
  },
  '.self-tile[data-kind="where"], .self-tile[data-kind="directive"]': { color: tok('syn-keyword', 'self-rb-keyword', '#0b62c4') },
  '.self-tile[data-kind="target"], .self-tile[data-kind="plugin"], .self-tile[data-kind="reserved"]': { color: tok('syn-target', 'self-rb-target', '#116329') },
  '.self-tile[data-kind="modifier"], .self-tile[data-kind="key"]': { color: tok('syn-modifier', 'self-rb-modifier', '#8a5a00') },
  '.self-tile[data-kind="attribute"]': { color: tok('syn-attr', 'self-rb-attr', '#6f42c1') },
  '.self-tile[data-kind="css"]': { color: tok('syn-style', 'self-rb-style', '#1f6f8b') },
  '.self-tile.self-tile-colour': {
    background: 'var(--self-swatch)',
    boxShadow: `inset 0 0 0 1px ${BORDER_STRONG}`,
    minWidth: '16px',
    width: '16px',
    height: '16px',
    borderRadius: '4px',
  },
  '.cm-tooltip.cm-tooltip-autocomplete.self-slash-menu > ul': { minWidth: '270px', maxHeight: '24em' },
  '.cm-tooltip.cm-tooltip-autocomplete.self-slash-menu > ul > li': { padding: '5px 8px' },
  '.self-tile.self-tile-slash': {
    width: '34px',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    height: '26px',
    fontSize: '11.5px',
    color: 'var(--self-tile-colour, currentColor)',
    border: `1px solid ${BORDER}`,
    backgroundColor: ELEVATED,
  },
  '.self-slash-menu .cm-completionDetail': { fontFamily: MONO },
  '.cm-tooltip.cm-completionInfo': { padding: '0', maxWidth: '360px', overflow: 'hidden' },
  '.self-slash-info': { width: '300px', fontFamily: UI },
  '.self-slash-preview': {
    padding: '14px 16px',
    fontFamily: PROSE,
    fontSize: tok('size-editor', '15px'),
    lineHeight: tok('line-editor', '1.65'),
    backgroundColor: tok('doc-bg', 'ed-bg', 'transparent'),
    color: tok('doc-fg', 'inherit'),
    minHeight: '0',
    borderRadius: '0',
    pointerEvents: 'none',
  },
  '.self-slash-preview.self-hybrid-block:hover': { backgroundColor: tok('doc-bg', 'ed-bg', 'transparent') },
  '.self-slash-meta': { padding: '8px 12px', borderTop: `1px solid ${BORDER}`, color: MUTED, fontSize: '11.5px', backgroundColor: SUNKEN },
  '.self-slash-meta code': { fontFamily: MONO, whiteSpace: 'pre-wrap', fontVariantLigatures: 'none' },

  // Hover cards and completion info
  '.self-hover-card': { maxWidth: '380px' },
  '.self-card': { padding: '10px 12px', fontFamily: UI, fontSize: '12.5px', lineHeight: '1.5', maxWidth: '380px' },
  '.self-card-head': { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' },
  '.self-card-head > code': { fontFamily: MONO, fontWeight: '600', fontSize: '13px' },
  '.self-card-kind': {
    padding: '0 7px',
    borderRadius: '999px',
    backgroundColor: ACCENT_SOFT,
    color: ACCENT,
    fontSize: '10.5px',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  '.self-card-doc': { margin: '0', color: FG },
  '.self-card-doc code, .self-card-example, .self-card-head > code': { fontVariantLigatures: 'none' },
  '.self-card-doc code, .self-card-example': { fontFamily: MONO, fontSize: '0.92em', backgroundColor: SUNKEN, borderRadius: '4px', padding: '0 0.3em' },
  '.self-card-example': { margin: '8px 0 0', padding: '6px 8px', whiteSpace: 'pre', overflowX: 'auto' },
  '.self-card-spec': { marginTop: '6px', color: SUBTLE, fontSize: '11px' },

  // Search panel
  '.cm-panels': { fontFamily: UI },
  '.cm-panel.cm-search': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 44px 8px 12px',
    fontSize: tok('size-ui', '13px'),
    backgroundColor: ELEVATED,
    color: FG,
  },
  '.cm-panel.cm-search br': { display: 'none' },
  '.cm-panel.cm-search input.cm-textfield': {
    height: '28px',
    minWidth: '200px',
    margin: '0',
    padding: '0 10px',
    border: `1px solid ${BORDER_STRONG}`,
    borderRadius: RADIUS_SM,
    backgroundColor: SUNKEN,
    color: FG,
    font: 'inherit',
    outline: 'none',
  },
  '.cm-panel.cm-search input.cm-textfield:focus': { borderColor: ACCENT, boxShadow: `0 0 0 3px ${ACCENT_SOFT}` },
  '.cm-panel.cm-search .cm-button': {
    height: '28px',
    margin: '0',
    padding: '0 10px',
    border: `1px solid ${BORDER}`,
    borderRadius: RADIUS_SM,
    backgroundImage: 'none',
    backgroundColor: ELEVATED,
    color: FG,
    font: 'inherit',
    cursor: 'pointer',
  },
  '.cm-panel.cm-search .cm-button:hover': { backgroundColor: HOVER },
  '.cm-panel.cm-search .cm-button:active': { backgroundImage: 'none', backgroundColor: tok('ui-bg-active', 'ed-chrome-2', 'rgba(127,127,127,0.2)') },
  '.cm-panel.cm-search label': { display: 'inline-flex', alignItems: 'center', gap: '5px', margin: '0 4px', color: MUTED, fontSize: '12px', cursor: 'pointer' },
  '.cm-panel.cm-search input[type=checkbox]': { accentColor: ACCENT, margin: '0' },
  '.cm-panel.cm-search [name=close]': {
    position: 'absolute',
    top: '10px',
    right: '10px',
    width: '24px',
    height: '24px',
    padding: '0',
    border: 'none',
    borderRadius: RADIUS_SM,
    background: 'transparent',
    color: MUTED,
    fontSize: '18px',
    lineHeight: '22px',
    cursor: 'pointer',
  },
  '.cm-panel.cm-search [name=close]:hover': { backgroundColor: HOVER, color: FG },
  '.cm-searchMatch': { backgroundColor: tok('ed-match', 'rgba(255, 196, 0, 0.3)'), borderRadius: '2px' },
  '.cm-searchMatch-selected': { backgroundColor: tok('ed-match', 'rgba(255, 150, 0, 0.45)'), boxShadow: `0 0 0 2px ${ACCENT}` },
  '.cm-selectionMatch': { backgroundColor: tok('ed-match', 'rgba(127,127,127,0.18)') },
};

for (const [sel, names, light, dark] of syntax) Object.assign(spec, both(sel, 'color', names, light, dark));

const motion = EditorView.baseTheme({
  '@keyframes self-pop': { from: { opacity: '0', transform: 'translateY(4px) scale(0.98)' }, to: { opacity: '1', transform: 'none' } },
  '@media (prefers-reduced-motion: reduce)': {
    '.cm-tooltip, .self-hybrid-block, .self-hybrid-card, .cm-line, .self-tb-btn, .self-foldMarker, .self-swatch, .cm-cursor': { animation: 'none !important', transition: 'none !important' },
  },
});

/** Base styles for marks, rules-block tokens, diagnostics, hybrid widgets and the editing UI. */
export const selfscribeTheme: Extension = [EditorView.baseTheme(spec), motion];
