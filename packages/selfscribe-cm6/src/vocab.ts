// The words of the rules block, for autocomplete (assist.ts) and hover cards. Their
// explanations, spec clauses and examples come from the dictionary (dictionary.ts), the one
// source of truth shared with the editor's Help and the site; this file adds what completion
// needs (the text to insert) and the lists the completer offers.

import { entry, STYLE_WORDS, targetTopic } from './dictionary.js';

/** A word of the rule language. */
export interface Word {
  word: string;
  /** What kind of word it is (shown as a chip). */
  kind: 'directive' | 'where' | 'setting' | 'value' | 'modifier' | 'key' | 'hint' | 'target' | 'plugin' | 'reserved' | 'attribute' | 'css' | 'style' | 'symbol';
  doc: string;
  /** Spec clause (`02 §4`, `D43`). */
  spec: string;
  /** Text inserted by autocomplete, when it differs from `word`. */
  insert?: string;
  example?: string;
  /** The dictionary entry that explains the word in full (`openHelp(topic)`). */
  topic?: string;
}

/** What each kind of word is called where people read it (cards, completions). */
export const KIND_WORDS: Record<Word['kind'], string> = {
  directive: 'rules line',
  where: 'rule kind',
  setting: 'setting',
  value: 'value',
  modifier: 'rule option',
  key: 'long-form line',
  hint: 'editor hint',
  target: 'what it becomes',
  plugin: 'plugin',
  reserved: 'built in',
  attribute: 'attribute',
  css: 'CSS',
  style: 'style word',
  symbol: 'symbol',
};

function d(id: string, word: string, kind: Word['kind'], extra: Partial<Word> = {}): Word {
  const e = entry(id);
  if (!e) throw new Error(`vocab: no dictionary entry '${id}'`);
  return { word, kind, doc: e.summary, spec: e.spec, topic: id, ...(e.snippet ? { example: e.snippet } : {}), ...extra };
}

export const WHERE: Word[] = ['inline', 'line', 'block', 'word'].map((x) => d(`word-where-${x}`, x, 'where'));

export const DIRECTIVES: Word[] = [
  ...WHERE,
  d('word-directive-use', 'use', 'directive', { insert: 'use ' }),
  d('word-directive-set', 'set', 'directive', { insert: 'set ' }),
  d('word-directive-off', 'off', 'directive', { insert: 'off ' }),
  d('word-directive-palette', 'palette', 'directive', { insert: 'palette ' }),
  d('word-directive-class', 'class', 'directive', { insert: 'class ' }),
  d('word-directive-scope', 'scope', 'directive', { insert: 'scope ' }),
  d('word-directive-rewrite', 'rewrite', 'directive', { insert: 'rewrite block ', example: 'rewrite block ``` route ... ``` -> flow\n  line  _1 > _2  ->  _1 -> _2 moving' }),
  d('word-directive-rule', 'rule', 'directive', { insert: 'rule ', example: 'rule critical\n  where line\n  match // ! _\n  out   p.critical' }),
];

export const SETTINGS: Word[] = [
  ...['title', 'style', 'font', 'page', 'width', 'source-width', 'line-numbers', 'lang', 'layout', 'theme', 'author', 'description', 'cover', 'date', 'header', 'footer', 'slot', 'indent', 'rules', 'blanklines', 'linebreaks', 'project'].map((x) => d(`word-setting-${x}`, x, 'setting', { insert: `${x} ` })),
  d('word-setting-font', 'heading-font', 'setting', { insert: 'heading-font ' }),
  d('word-setting-font', 'code-font', 'setting', { insert: 'code-font ' }),
];

export const SETTING_VALUES: Record<string, string[]> = {
  rules: ['show', 'hide'],
  blanklines: ['collapse', 'keep'],
  linebreaks: ['collapse', 'keep'],
  'source-width': ['full', 'reading', '80ch', '100ch'],
  'line-numbers': ['on', 'off'],
  project: ['on', 'off'],
  indent: ['2', '4'],
  slot: ['_', '$', '%'],
  // Document style words (04 §6, D79); several may follow `set style`.
  style: [...STYLE_WORDS.map((s) => s.word), 'none'],
  // Page setup (D117) and layouts (D102).
  page: ['A4', 'A5', 'A3', 'Letter', 'Legal', 'portrait', 'landscape', 'margins', 'narrow', 'normal', 'wide'],
  width: ['32em', '40em', '52em', '70ch', 'full'],
  lang: ['en-GB', 'en-US', 'fr', 'de', 'es', 'it', 'pt-PT', 'pt-BR', 'nl', 'pl', 'sv', 'ja', 'zh'],
  layout: ['scroll', 'pages', 'slides'],
  // Built-in themes (D132); the editor's list of themes is the source of truth.
  theme: ['paper', 'snow', 'sepia', 'dusk', 'graphite', 'midnight', 'nord', 'dracula', 'cyber-dark', 'cyber-light', 'twotone', 'solarized-light', 'solarized-dark', 'gruvbox-dark', 'rose-pine', 'catppuccin-latte', 'catppuccin-mocha', 'evergreen'],
  font: ['Literata', 'Source Serif 4', 'EB Garamond', 'Inter', 'Atkinson Hyperlegible Next', 'JetBrains Mono'],
  'heading-font': ['Playfair Display', 'Source Serif 4', 'Inter', 'Fraunces', 'Ruda'],
  'code-font': ['JetBrains Mono', 'Atkinson Hyperlegible Mono', 'Source Code Pro', 'IBM Plex Mono'],
};

export const MODIFIERS: Word[] = [
  d('word-modifier-verbatim', 'verbatim', 'modifier'),
  d('word-modifier-group', 'group', 'modifier', { insert: 'group ' }),
  d('word-modifier-nest', 'nest', 'modifier'),
  d('word-modifier-split', 'split', 'modifier', { insert: 'split "|" td' }),
  d('word-modifier-fold', 'fold', 'modifier', { insert: 'fold ' }),
  d('word-modifier-keep', 'keep', 'modifier'),
  d('word-modifier-bound', 'bound', 'modifier'),
  d('word-modifier-url', 'url', 'modifier'),
  d('word-modifier-input', 'input', 'modifier', { insert: 'input=checkbox' }),
  d('word-modifier-checked', 'checked', 'modifier'),
  d('word-modifier-as', 'as', 'modifier', { insert: 'as ' }),
];

export const KEYS: Word[] = [
  ...['where', 'match', 're', 'out', 'style', 'editor', 'doc'].map((x) => d(`word-key-${x}`, x, 'key', { insert: `${x} ` })),
  ...MODIFIERS.filter((m) => m.word !== 'as' && m.word !== 'checked').map((m) => (m.word === 'input' ? { ...m, insert: 'input checkbox' } : m.word === 'split' ? { ...m, insert: 'split "|" td' } : m)),
];

export const HINTS: Word[] = [
  d('word-hint-colour', 'colour', 'hint', { insert: 'colour ' }),
  d('word-hint-icon', 'icon', 'hint', { insert: 'icon "' }),
  d('word-hint-bold', 'bold', 'hint'),
  d('word-hint-italic', 'italic', 'hint'),
  d('word-hint-hide', 'hide', 'hint'),
];

/** The HTML element allowlist (D43), with a few words each. */
export const ELEMENTS: Record<string, string> = {
  a: 'link', abbr: 'abbreviation', address: 'contact information', article: 'self-contained composition', aside: 'aside',
  b: 'bold text', bdi: 'bidirectional isolate', bdo: 'bidirectional override', blockquote: 'block quotation', br: 'line break',
  caption: 'table caption', cite: 'title of a work', code: 'code', col: 'table column', colgroup: 'table column group',
  data: 'machine-readable value', dd: 'description details', del: 'deleted text', details: 'disclosure widget', dfn: 'definition',
  div: 'generic block', dl: 'description list', dt: 'description term', em: 'emphasis', figcaption: 'figure caption', figure: 'figure',
  footer: 'footer', h1: 'heading level 1', h2: 'heading level 2', h3: 'heading level 3', h4: 'heading level 4', h5: 'heading level 5',
  h6: 'heading level 6', header: 'header', hgroup: 'heading group', hr: 'thematic break', i: 'alternate voice', img: 'image',
  input: 'input control', ins: 'inserted text', kbd: 'keyboard input', label: 'label', li: 'list item', main: 'main content',
  mark: 'highlight', nav: 'navigation', ol: 'ordered list', p: 'paragraph', pre: 'preformatted text', q: 'inline quotation',
  rp: 'ruby fallback parenthesis', rt: 'ruby text', ruby: 'ruby annotation', s: 'no longer accurate', samp: 'sample output',
  section: 'section', small: 'side comment', span: 'generic inline', strong: 'strong importance', sub: 'subscript',
  summary: 'details summary', sup: 'superscript', table: 'table', tbody: 'table body', td: 'table cell', tfoot: 'table footer',
  th: 'table header cell', thead: 'table header', time: 'date or time', tr: 'table row', u: 'unarticulated annotation',
  ul: 'unordered list', wbr: 'line break opportunity',
};

export const PLUGINS: Word[] = ['emoji', 'mermaid', 'math', 'csv', 'tsv', 'var', 'include'].map((x) => d(`word-target-${x}`, x, 'plugin'));

export const RESERVED: Word[] = [d('word-target-hidden', 'hidden', 'reserved'), d('word-target-text', 'text', 'reserved')];

export const REFUSED = ['script', 'iframe', 'object', 'embed', 'style', 'link', 'meta', 'base', 'form'];

const ATTR_INSERT: Record<string, string> = { style: 'style="' };

export const ATTRIBUTES: Word[] = ['href', 'src', 'alt', 'title', 'lang', 'class', 'id', 'cite', 'summary', 'style', 'target', 'rel', 'datetime'].map((x) =>
  d(`word-attribute-${x}`, x, 'attribute', { insert: ATTR_INSERT[x] ?? `${x}=` }),
);

export const GROUP_TARGETS = ['ul', 'ol', 'table', 'blockquote', 'dl', 'div', 'section', 'details'];
export const CELL_TARGETS = ['td', 'th', 'li', 'span', 'dd'];
export const BUILTIN_TEMPLATES = ['markdown', 'data', 'bbcode', 'comments', 'form', 'plain', 'workbook', 'drawings', 'wording'];

/** CSS properties offered inside `{ }` and `style`, with common values. */
export const CSS: Record<string, string[]> = {
  color: [],
  background: [],
  'background-color': [],
  'font-weight': ['400', '500', '600', '700', 'bold', 'normal'],
  'font-style': ['italic', 'normal'],
  'font-size': ['0.875em', '1.25em', '1.5em', 'smaller', 'larger'],
  'font-family': ['serif', 'sans-serif', 'monospace', 'inherit'],
  'font-variant': ['small-caps', 'normal'],
  'text-decoration': ['underline', 'line-through', 'none', 'underline dotted'],
  'text-transform': ['uppercase', 'lowercase', 'capitalize', 'none'],
  'text-align': ['left', 'center', 'right', 'justify'],
  'letter-spacing': ['0.02em', '0.05em', 'normal'],
  'line-height': ['1.4', '1.6', 'normal'],
  opacity: ['0.6', '0.8', '1'],
  border: ['1px solid ', 'none'],
  'border-left': ['3px solid ', '4px solid '],
  'border-bottom': ['1px solid ', '1px dashed '],
  'border-color': [],
  'border-radius': ['4px', '6px', '8px', '999px'],
  padding: ['0.2em 0.5em', '0.5em 1em', '0 0 0 0.8em'],
  'padding-left': ['0.8em', '1em'],
  margin: ['0', '0.5em 0', '1em 0'],
  display: ['block', 'inline-block', 'inline', 'none'],
  'white-space': ['pre-wrap', 'nowrap', 'normal'],
  'font-feature-settings': ['"smcp"', '"tnum"'],
  'box-shadow': ['0 1px 2px rgba(0,0,0,.12)'],
  outline: ['1px solid '],
  width: ['auto', '100%'],
  'max-width': ['100%', '72ch'],
  'vertical-align': ['baseline', 'middle', 'super', 'sub'],
  cursor: ['pointer', 'help', 'text'],
};

/** CSS named colours (CSS Color 4), for swatches and colour completions. */
export const NAMED_COLOURS = (
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue ' +
  'chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey ' +
  'darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray ' +
  'darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen ' +
  'fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
  'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen ' +
  'lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime ' +
  'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue ' +
  'mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive ' +
  'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
  'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver ' +
  'skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
  'whitesmoke yellow yellowgreen'
).split(' ');

const namedSet = new Set(NAMED_COLOURS);

/** True when `word` is a CSS named colour. */
export function isNamedColour(word: string): boolean {
  return namedSet.has(word.toLowerCase());
}

/** Colours offered first in colour completions. */
export const COMMON_COLOURS = ['crimson', 'steelblue', 'seagreen', 'darkorange', 'rebeccapurple', 'gray', 'goldenrod', 'tomato', '#2f80ed', 'currentColor', 'inherit', 'transparent'];

/** Properties whose values are colours. */
export function isColourProperty(prop: string): boolean {
  return /(^|-)(color|colour)$|^background$|^fill$|^stroke$|^outline$|^border(-(left|right|top|bottom))?$|^box-shadow$|^text-decoration$/.test(prop);
}

const ALL: Word[] = [...DIRECTIVES, ...SETTINGS, ...MODIFIERS, ...KEYS, ...HINTS, ...PLUGINS, ...RESERVED, ...ATTRIBUTES];

/** Looks up a word by its kind (the first definition when `kind` is omitted). */
export function lookup(word: string, kind?: Word['kind']): Word | null {
  return ALL.find((x) => x.word === word && (kind === undefined || x.kind === kind)) ?? null;
}

/** An explanation of a target name: reserved, plugin, allowlisted element, refused or unknown. */
export function describeTargetWord(name: string, plugins: readonly string[] = []): Word {
  const base = name.split('.')[0] ?? name;
  const reserved = RESERVED.find((r) => r.word === base);
  if (reserved) return reserved;
  const plugin = PLUGINS.find((p) => p.word === base);
  if (plugin) return plugin;
  const topic = targetTopic(base);
  if (plugins.includes(base)) {
    const known = entry(`word-target-${base}`);
    return known && known.kind === 'plugin'
      ? d(known.id, base, 'plugin')
      : { word: base, kind: 'plugin', doc: 'A plugin: the app draws it (a chart, a diagram, a data view…).', spec: '04 §2, D48', topic: 'concept-plugin' };
  }
  const el = ELEMENTS[base];
  const classes = name.includes('.') ? ` Classes: ${name.split('.').slice(1).join(', ')}.` : '';
  if (el) return { word: base, kind: 'target', doc: `The HTML \`<${base}>\` element (${el}).${classes}`, spec: '02 §4, D43', topic };
  if (REFUSED.includes(base)) return { word: base, kind: 'target', doc: `\`<${base}>\` is refused unless the host enables unsafe HTML; it renders as unknown.`, spec: 'D43', topic };
  return { word: base, kind: 'target', doc: `Not an element or a registered plugin: renders as \`<div class="self-unknown">\` with a warning.`, spec: '04 §1, D44', topic };
}
