// Site-owned example data, shared by the build (Node), the browser client and the tests:
// the files the spec's examples import, sample bodies for rules-only examples, and a sample
// document for each built-in template. Nothing here changes the spec or the templates; it
// only gives their examples something to render.

/** Canonical key every live example and the playground are parsed as (D17). */
export const EXAMPLE_PATH = 'docs/example.self';

/**
 * Files the spec's examples `use`, as the resolver sees them (keys relative to the root,
 * after joining with `docs/`). They are small stand-ins so the examples render.
 */
export const VIRTUAL_FILES: Readonly<Record<string, string>> = {
  'docs/house-style.self': [
    '~~~ selfscribe',
    '# Stand-in for the house style the spec examples import.',
    'use  markdown',
    'line  // ! _   -> p.critical   { crimson  semibold }',
    'line  // ~ _   -> p.note       { steelblue }',
    'word  TODO:    -> span.todo    { orange  semibold }',
    '~~~',
    '',
  ].join('\n'),
  'docs/theme.self': ['~~~ selfscribe', '# Stand-in theme for the workbook example.', 'use  markdown', '~~~', ''].join('\n'),
  'shared/comments.self': ['~~~ selfscribe', '# Stand-in shared rules for the import example.', 'use  comments', '~~~', ''].join('\n'),
};

/** The resolver for examples: stand-in files only; `..` keys are refused (D67). */
export function resolveVirtual(key: string): string | null {
  if (key.includes('://') || key.split('/').includes('..')) return null;
  return Object.prototype.hasOwnProperty.call(VIRTUAL_FILES, key) ? (VIRTUAL_FILES[key] ?? null) : null;
}

/** Extra data for one live example, found by a substring of its source. */
export interface LiveSample {
  /** A substring that identifies the example's source. */
  match: string;
  /** Body text appended after the rules when the example has no body of its own. */
  body?: string;
  /** Why the example is expected to show error diagnostics (it illustrates one). */
  expectErrors?: string;
}

export const LIVE_SAMPLES: readonly LiveSample[] = [
  {
    match: '...rule lines and directives...',
    expectErrors: 'a schematic of the rules block: its placeholder line is not a directive',
  },
  {
    match: 'block   $$ ... $$         -> math',
    body: [
      '# A heading',
      '',
      'Some **strong**, *emphasis*, ~~deleted~~ and ==marked== text, `code`, and :tada:.',
      'A [link](https://example.com) and TODO: finish the docs.',
      '',
      '- a list item',
      '  - nested under it',
      '- [ ] an open task',
      '- [x] a done task',
      '',
      '1. first',
      '2. second',
      '',
      '> A quotation',
      '',
      '| cell | another |',
      '| more | cells   |',
      '',
      '// ! Ship the parser before Friday',
      '// ~ Then write the docs',
      '',
      '::: spoiler Show me',
      'Hidden until opened.',
      ':::',
      '',
      '```js',
      'const answer = 42;',
      '```',
      '',
      '<!-- this comment renders nothing -->',
      '$$ e^{i\\pi} + 1 = 0 $$',
      '',
      '---',
      '',
    ].join('\n'),
  },
  {
    match: 'rule critical',
    body: ['// ! Ship the parser before Friday', 'An ordinary line.', ''].join('\n'),
  },
  {
    match: 'use https://example.com/team.self',
    body: ['// ! From the shared comment rules', '# And a Markdown heading', ''].join('\n'),
    expectErrors: 'shows that remote imports are off unless the host allows them',
  },
  {
    match: 'off  // ! _',
    body: ['// ! Now rendered by the replacement rule', '// ~ Still the imported note rule', ''].join('\n'),
  },
];

/** The sample entry for a live example's source, if any. */
export function sampleFor(source: string): LiveSample | undefined {
  return LIVE_SAMPLES.find((s) => source.includes(s.match));
}

/** Site-written notes and sample bodies for the six built-in templates (05 §1). */
export interface TemplateInfo {
  name: string;
  label: string;
  /** One paragraph of Markdown shown on the templates page. */
  blurb: string;
  /** Body appended to the template source to show it working. */
  sample: string;
}

export const TEMPLATE_INFO: readonly TemplateInfo[] = [
  {
    name: 'markdown',
    label: 'Markdown',
    blurb:
      'The default rules of any file without a rules block (D40): the Markdown most people write, not full CommonMark. Tables, task lists and fenced code are rules like any other.',
    sample: [
      '# Release notes',
      '',
      'This release makes **parsing** faster and *rendering* simpler. See [the spec](https://example.com).',
      '',
      '## Changes',
      '',
      '- Faster `parse`',
      '  - fewer allocations',
      '- [x] Conformance suite passes',
      '- [ ] Write the migration guide',
      '',
      '| Target | Budget |',
      '|--------|--------|',
      '| native | 5 ms   |',
      '| wasm   | 20 ms  |',
      '',
      '> Every rule is data.',
      '',
      '```',
      'self render notes.self > notes.html',
      '```',
      '',
    ].join('\n'),
  },
  {
    name: 'bbcode',
    label: 'BBCode',
    blurb:
      'Forum-style square-bracket markup. It shows attribute slots (`[url=_]`), a slot used both as attribute and content (`[url]_[/url]`, D22) and quoted attribute interpolation (`style="color: _1"`, D23).',
    sample: [
      '[b]Bold[/b], [i]italic[/i], [u]underlined[/u] and [s]struck[/s].',
      'A [url=https://example.com]named link[/url] and a bare [url]https://example.com[/url].',
      '[color=crimson]Coloured[/color] and [size=1.3em]larger[/size] text.',
      '',
      '[quote]',
      'Quoted text.',
      '[/quote]',
      '',
      '[list]',
      '[*] first item',
      '[*] second item',
      '[/list]',
      '',
      '[code]',
      '  preformatted, kept as is',
      '[/code]',
      '',
    ].join('\n'),
  },
  {
    name: 'comments',
    label: 'Colour comments',
    blurb:
      'Colour-coded comment lists, the origin of Selfscribe. Each line rule carries its own CSS; word rules highlight `TODO:`, `FIXME:` and `NOTE:` anywhere in text.',
    sample: [
      '// ! Ship the parser before Friday',
      '// ? Do we need regex rules at all?',
      '// ~ The kernel fits on one page',
      '// * Longest pattern wins',
      '// - Write the spec',
      '// A plain comment. TODO: link the decisions. NOTE: they are numbered.',
      '',
    ].join('\n'),
  },
  {
    name: 'form',
    label: 'Form',
    blurb:
      'Markdown plus a `form` scope: `?` lines become text inputs, `[ ]` checkboxes, `( )` radios, and `{{name}}` reads a variable. Controls are disabled unless the host enables forms (D45).',
    sample: [
      '# Sign-up',
      '',
      '@scope form',
      '? Your name',
      '[ ] Subscribe to the newsletter',
      '( ) Weekly',
      '( ) Monthly',
      'Hello {{who}}, welcome.',
      '@end',
      '',
    ].join('\n'),
  },
  {
    name: 'drawings',
    label: 'Drawings',
    blurb: 'Text that draws itself (D287): a name in braces and the text to draw. It stays the text you typed, to copy, search and edit. The [fonts page](fonts.html) has all thirty to play with.',
    sample: ['The hull is {bar 70%} done, the weather {stars 4/5}.', '', '{track plan > cut > [glue] > paint}', '', 'Paid {sum 347 + 589 =} for {metric 26.2 miles}, by {cover the captain}.', ''].join('\n'),
  },
  {
    name: 'wording',
    label: 'Wording',
    blurb: 'Marks what weakens a text: worn-out phrases, long ways to say short things (rest the pointer on one for the short way) and words that hedge. Nothing is changed.',
    sample: ['At the end of the day, we basically did this in order to save time.', '', 'It is really a win-win, due to the fact that a large number of people asked for it.', ''].join('\n'),
  },
  {
    name: 'plain',
    label: 'Plain',
    blurb:
      'No rules at all: every line is text and consecutive lines merge into paragraphs. Use it as a clean base for your own rules.',
    sample: ['Nothing here is **markup**.', 'Lines merge into one paragraph.', '', 'A blank line starts the next one.', ''].join('\n'),
  },
  {
    name: 'workbook',
    label: 'Workbook',
    blurb:
      'The root file of a workbook (05 §3). `doc` is a plugin target of the workbook host; outside one it renders as an unknown target with a warning, which is what you see here.',
    sample: '',
  },
];

/** Host data for the `var` target (D49), so the form sample's `{{who}}` has a value. */
export const EXAMPLE_VARS: Readonly<Record<string, string>> = { who: 'reader' };

/** A template's source followed by its sample body. */
export function templateDocument(source: string, sample: string): string {
  const src = source.endsWith('\n') ? source : `${source}\n`;
  return sample === '' ? src : `${src}\n${sample}`;
}
