/**
 * CSS in plain words (v1.5 X25): the properties a rule's `{ … }` block, a ```style block or a
 * project's selfscribe.css can use, grouped, each with what it does and values worth trying. The
 * Help window lists them with a live sample, completion shows the words, and the style builder
 * offers them.
 */

export interface CssValue {
  value: string;
  /** What this value looks like, when it is not obvious. */
  note?: string;
}

export interface CssProperty {
  prop: string;
  /** What it changes, in a sentence. */
  what: string;
  values: readonly CssValue[];
  /** How to show a sample: on a line of text, or on a box. */
  sample: 'text' | 'box';
}

export interface CssGroup {
  id: string;
  title: string;
  summary: string;
  props: readonly CssProperty[];
}

const v = (value: string, note?: string): CssValue => (note ? { value, note } : { value });

export const CSS_GUIDE: readonly CssGroup[] = [
  {
    id: 'text',
    title: 'Text',
    summary: 'The letters: their face, size, weight and spacing.',
    props: [
      { prop: 'font-family', what: 'The typeface. List several; the first one installed is used.', sample: 'text', values: [v('Georgia, serif', 'a book face'), v('system-ui, sans-serif', 'the system face'), v('ui-monospace, monospace', 'typewriter'), v('"Iowan Old Style", serif'), v('inherit', 'the same as around it')] },
      { prop: 'font-size', what: 'How big the letters are. em is relative to the text around it (1.25em is a quarter bigger).', sample: 'text', values: [v('0.85em', 'smaller'), v('1.25em', 'bigger'), v('2em', 'twice'), v('18px'), v('smaller')] },
      { prop: 'font-weight', what: 'How heavy the strokes are: 400 is normal, 700 bold.', sample: 'text', values: [v('300', 'light'), v('500', 'medium'), v('600', 'semibold'), v('700', 'bold'), v('900', 'black')] },
      { prop: 'font-style', what: 'Italic or upright.', sample: 'text', values: [v('italic'), v('normal')] },
      { prop: 'font-variant', what: 'Small capitals and other alternate letters.', sample: 'text', values: [v('small-caps'), v('normal')] },
      { prop: 'letter-spacing', what: 'Space between letters. Small positive values suit capitals.', sample: 'text', values: [v('0.02em'), v('0.08em', 'airy, for capitals'), v('-0.01em', 'tighter, for big headings')] },
      { prop: 'line-height', what: 'Space between lines, as a multiple of the size.', sample: 'text', values: [v('1.2', 'tight, for headings'), v('1.5'), v('1.75', 'airy, for reading')] },
      { prop: 'text-transform', what: 'Changes the case of the letters as shown (the text stays as written).', sample: 'text', values: [v('uppercase'), v('lowercase'), v('capitalize', 'First Letters'), v('none')] },
      { prop: 'text-align', what: 'Lines to the left, the centre, the right, or both edges.', sample: 'box', values: [v('left'), v('center'), v('right'), v('justify')] },
      { prop: 'text-decoration', what: 'Lines under, over or through the text.', sample: 'text', values: [v('underline'), v('underline dotted'), v('underline wavy'), v('line-through'), v('none')] },
      { prop: 'text-underline-offset', what: 'How far below the letters an underline sits.', sample: 'text', values: [v('0.2em'), v('3px')] },
      { prop: 'font-feature-settings', what: 'OpenType features of the font: small caps, figures of even width, ligatures.', sample: 'text', values: [v('"smcp"', 'small caps'), v('"tnum"', 'tabular figures'), v('"onum"', 'old-style figures')] },
      { prop: 'white-space', what: 'Whether lines wrap and spaces collapse.', sample: 'text', values: [v('nowrap', 'one line'), v('pre-wrap', 'keep spaces and breaks'), v('normal')] },
    ],
  },
  {
    id: 'colour',
    title: 'Colour',
    summary: 'Ink and background. Any colour name, #hex, rgb() or a mix of two.',
    props: [
      { prop: 'color', what: 'The colour of the text (and of lines that follow it, such as underlines).', sample: 'text', values: [v('crimson'), v('#0f766e', 'teal'), v('rgb(37 99 235)', 'blue'), v('color-mix(in srgb, currentColor 60%, transparent)', 'faded ink')] },
      { prop: 'background', what: 'What is behind the element: a colour or a gradient.', sample: 'box', values: [v('#fff7d6', 'pale yellow'), v('color-mix(in srgb, teal 12%, transparent)', 'a tint of teal'), v('linear-gradient(90deg, #fde68a, #fca5a5)', 'a gradient')] },
      { prop: 'background-color', what: 'Only the background colour.', sample: 'box', values: [v('#f1f5f9'), v('lavender'), v('transparent')] },
      { prop: 'opacity', what: 'How see-through the whole element is, from 0 to 1.', sample: 'text', values: [v('0.6'), v('0.85'), v('1')] },
      { prop: 'accent-color', what: 'The colour of checkboxes, radio buttons and sliders inside.', sample: 'box', values: [v('teal'), v('#c2410c')] },
    ],
  },
  {
    id: 'space',
    title: 'Space',
    summary: 'Room inside (padding) and outside (margin). One value for all sides, two for top-bottom and left-right, four for top, right, bottom, left.',
    props: [
      { prop: 'padding', what: 'Room between the edge and the content.', sample: 'box', values: [v('0.2em 0.5em', 'a pill'), v('0.75em 1em', 'a card'), v('0 0 0 1em', 'only on the left')] },
      { prop: 'margin', what: 'Room around the element, pushing others away.', sample: 'box', values: [v('0'), v('1em 0', 'above and below'), v('2em auto', 'centred with room')] },
      { prop: 'max-width', what: 'The widest it may be; ch is the width of a character.', sample: 'box', values: [v('36em'), v('65ch', 'a comfortable line'), v('100%')] },
      { prop: 'width', what: 'A set width.', sample: 'box', values: [v('auto'), v('50%'), v('20em')] },
      { prop: 'text-indent', what: 'Indents the first line of a paragraph.', sample: 'box', values: [v('1.5em'), v('0')] },
    ],
  },
  {
    id: 'lines',
    title: 'Lines and corners',
    summary: 'Borders, rounded corners and outlines. A border is a width, a style and a colour.',
    props: [
      { prop: 'border', what: 'A line all round.', sample: 'box', values: [v('1px solid #d0d7de'), v('2px dashed currentColor'), v('none')] },
      { prop: 'border-left', what: 'A line on the left only: the classic quote or callout bar.', sample: 'box', values: [v('4px solid teal'), v('3px solid color-mix(in srgb, currentColor 30%, transparent)')] },
      { prop: 'border-bottom', what: 'A line underneath, for headings and rules.', sample: 'box', values: [v('1px solid currentColor'), v('2px solid teal'), v('1px dashed #bbb')] },
      { prop: 'border-radius', what: 'Rounded corners. 999px makes a pill.', sample: 'box', values: [v('4px'), v('10px'), v('999px', 'a pill')] },
      { prop: 'outline', what: 'A line outside the border that takes no room.', sample: 'box', values: [v('2px solid teal'), v('none')] },
    ],
  },
  {
    id: 'effects',
    title: 'Effects',
    summary: 'Shadows, filters and the pointer.',
    props: [
      { prop: 'box-shadow', what: 'A shadow under the box: across, down, blur, colour.', sample: 'box', values: [v('0 1px 2px rgb(0 0 0 / 0.12)', 'subtle'), v('0 8px 24px -12px rgb(0 0 0 / 0.35)', 'lifted'), v('inset 0 0 0 1px teal', 'an inner line')] },
      { prop: 'text-shadow', what: 'A shadow behind the letters.', sample: 'text', values: [v('0 1px 0 white'), v('0 0 8px rgb(255 200 0 / 0.8)', 'a glow')] },
      { prop: 'filter', what: 'Changes the look of the element: grey, blur, brightness.', sample: 'box', values: [v('grayscale(1)'), v('brightness(0.9)'), v('saturate(1.4)')] },
      { prop: 'cursor', what: 'The pointer over the element.', sample: 'box', values: [v('pointer'), v('help'), v('text')] },
    ],
  },
  {
    id: 'layout',
    title: 'Layout',
    summary: 'How an element sits: on its own line or in the text, and columns.',
    props: [
      { prop: 'display', what: 'Block (its own line), inline (in the text), inline-block (in the text, with room), or none (hidden).', sample: 'box', values: [v('block'), v('inline-block'), v('inline'), v('none')] },
      { prop: 'vertical-align', what: 'How an inline element lines up with the text.', sample: 'text', values: [v('middle'), v('super'), v('sub'), v('0.15em')] },
      { prop: 'columns', what: 'Flows the text in columns of about this width.', sample: 'box', values: [v('2'), v('18em')] },
      { prop: 'float', what: 'Sets the element to one side, text flowing round it.', sample: 'box', values: [v('right'), v('left'), v('none')] },
    ],
  },
];

/** Every property of the guide, by name. */
export const CSS_PROPERTIES: ReadonlyMap<string, CssProperty> = new Map(CSS_GUIDE.flatMap((g) => g.props.map((p) => [p.prop, p] as const)));

/**
 * The page's own colours and sizes, as custom properties a document or project style can set
 * (`.self-doc { --doc-link: teal }`): what the built-in styles are drawn with.
 */
export const DOC_TOKENS: readonly { token: string; what: string; example: string }[] = [
  { token: '--doc-bg', what: 'The page background', example: '#fdfbf6' },
  { token: '--doc-fg', what: 'The text colour', example: '#27231e' },
  { token: '--doc-heading', what: 'Headings', example: '#0f3d3a' },
  { token: '--doc-link', what: 'Links', example: '#0f766e' },
  { token: '--doc-muted', what: 'Quiet text: captions, notes', example: '#6a6257' },
  { token: '--doc-border', what: 'Lines of tables and rules', example: '#ddd4c4' },
  { token: '--doc-code-bg', what: 'Behind code', example: '#f2ede2' },
  { token: '--doc-code-fg', what: 'Code text', example: '#2a251f' },
  { token: '--doc-quote-bar', what: 'The bar beside quotes', example: '#14b8a6' },
  { token: '--doc-mark-bg', what: 'Highlighted text', example: '#fde68a' },
  { token: '--doc-table-head', what: 'Table header rows', example: '#f4efe4' },
  { token: '--doc-font', what: 'The text face', example: 'Georgia, serif' },
  { token: '--doc-font-heading', what: 'The heading face', example: 'system-ui, sans-serif' },
];
