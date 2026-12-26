/**
 * Style words (D275): the plain words a rule's `{ … }` takes instead of CSS. What each gives
 * is decided by the engine (engine/crates/selfscribe-core/src/rules/style_words.rs) and listed
 * in spec 02 §4.1; this list is what completion, hover cards and Help show. An engine test
 * checks the two name the same words.
 */

/** What a word takes after it, for completion. */
export type StyleWordTakes = 'colour' | 'colour?' | 'size' | 'size?' | 'number' | 'number?' | 'side' | 'side-size' | 'face' | 'text' | 'align' | 'pack' | 'sit' | 'float' | 'line' | 'grid' | 'bullet' | 'drawing' | 'step';

export interface StyleWord {
  word: string;
  /** Other spellings the engine accepts. */
  also?: readonly string[];
  group: 'text' | 'colour' | 'space' | 'lines' | 'layout' | 'ready-made';
  takes?: StyleWordTakes;
  /** What it does, in a sentence. */
  doc: string;
  /** A short use of it, as written in braces. */
  example: string;
  /** The CSS it gives (for the card), with the example's values. */
  css: string;
}

const w = (word: string, group: StyleWord['group'], doc: string, example: string, css: string, extra: Partial<StyleWord> = {}): StyleWord => ({ word, group, doc, example, css, ...extra });

export const STYLE_WORD_GROUPS: readonly { id: StyleWord['group']; title: string; summary: string }[] = [
  { id: 'text', title: 'Text', summary: 'Weight, slant, case, face, size and spacing of the letters.' },
  { id: 'colour', title: 'Colour', summary: 'A palette name or any colour on its own is the text colour; these put colour behind it.' },
  { id: 'space', title: 'Space and size', summary: 'Room inside and around, and how wide or tall.' },
  { id: 'lines', title: 'Lines and corners', summary: 'Borders, lines on one side, rounded corners and shadows.' },
  { id: 'layout', title: 'Layout', summary: 'Rows, columns and grids of what is inside, and how a box sits.' },
  { id: 'ready-made', title: 'Ready-made', summary: 'Several words in one. Words written after them change them.' },
];

export const STYLE_WORD_LIST: readonly StyleWord[] = [
  // ---- text
  w('bold', 'text', 'Heavy letters.', 'bold', 'font-weight: 700'),
  w('semibold', 'text', 'Letters a little less heavy than bold.', 'semibold', 'font-weight: 600'),
  w('medium', 'text', 'Letters a little heavier than normal.', 'medium', 'font-weight: 500'),
  w('heavy', 'text', 'Letters heavier than bold.', 'heavy', 'font-weight: 800'),
  w('light', 'text', 'Thin letters.', 'light', 'font-weight: 300'),
  w('regular', 'text', 'Letters of normal weight, where something made them bold.', 'regular', 'font-weight: 400'),
  w('italic', 'text', 'Slanted letters.', 'italic', 'font-style: italic'),
  w('upright', 'text', 'Upright letters, where something made them italic.', 'upright', 'font-style: normal'),
  w('underline', 'text', 'A line under the text.', 'underline', 'text-decoration: underline'),
  w('strike', 'text', 'A line through the text.', 'strike', 'text-decoration: line-through'),
  w('no-underline', 'text', 'No line under the text (links).', 'no-underline', 'text-decoration: none'),
  w('caps', 'text', 'Capital letters, whatever was typed.', 'caps', 'text-transform: uppercase', { also: ['uppercase'] }),
  w('no-caps', 'text', 'Letters as typed, where something made them capitals.', 'no-caps', 'text-transform: none'),
  w('lowercase', 'text', 'Small letters, whatever was typed.', 'lowercase', 'text-transform: lowercase'),
  w('capitalise', 'text', 'A capital at the start of each word.', 'capitalise', 'text-transform: capitalize', { also: ['capitalize'] }),
  w('small-caps', 'text', 'Small capital letters.', 'small-caps', 'font-variant: small-caps'),
  w('serif', 'text', 'A book face, with serifs.', 'serif', 'font-family: "Source Serif 4 Variable", "Source Serif 4", Charter, "Iowan Old Style", Georgia, serif'),
  w('sans', 'text', 'A clean face without serifs.', 'sans', 'font-family: "Inter Variable", Inter, system-ui, "Segoe UI", Roboto, sans-serif'),
  w('mono', 'text', 'A typewriter face, every letter as wide.', 'mono', 'font-family: var(--doc-font-mono, ui-monospace, "Cascadia Code", Menlo, Consolas, monospace)'),
  w('font', 'text', 'A face: `ui` (the face of labels and buttons), `heading` or `body` (the page’s, from `set font`; `font body mono` falls back to a typewriter face), `serif`, `sans`, `mono`, `hand`, or names in quotes.', 'font ui', 'font-family: var(--doc-font-ui, system-ui, sans-serif)', { takes: 'face' }),
  w('tiny', 'text', 'Much smaller text.', 'tiny', 'font-size: 0.75em'),
  w('small', 'text', 'Smaller text.', 'small', 'font-size: 0.85em'),
  w('large', 'text', 'Larger text.', 'large', 'font-size: 1.15em'),
  w('big', 'text', 'Much larger text.', 'big', 'font-size: 1.4em'),
  w('huge', 'text', 'Twice the size.', 'huge', 'font-size: 2em'),
  w('size', 'text', 'Any size: 1.2em is a fifth bigger than the text around it.', 'size 1.2em', 'font-size: 1.2em', { takes: 'size' }),
  w('spaced', 'text', 'Space between the letters; good with capitals. A size after it says how much.', 'spaced 0.12em', 'letter-spacing: 0.12em', { takes: 'size?' }),
  w('tight', 'text', 'Letters a little closer, for big headings.', 'tight', 'letter-spacing: -0.02em'),
  w('snug', 'text', 'Lines closer together.', 'snug', 'line-height: 1.2'),
  w('airy', 'text', 'Lines further apart, for reading.', 'airy', 'line-height: 1.75'),
  w('line-height', 'text', 'The space between lines, as a multiple of the text size.', 'line-height 1.4', 'line-height: 1.4', { takes: 'number' }),
  w('left', 'text', 'Lines to the left.', 'left', 'text-align: left'),
  w('centre', 'text', 'Lines in the middle.', 'centre', 'text-align: center', { also: ['center', 'centred', 'centered'] }),
  w('right', 'text', 'Lines to the right.', 'right', 'text-align: right'),
  w('justify', 'text', 'Lines to both edges.', 'justify', 'text-align: justify', { also: ['justified'] }),
  w('nowrap', 'text', 'Keeps the text on one line.', 'nowrap', 'white-space: nowrap', { also: ['no-wrap'] }),
  w('balanced', 'text', 'Lines of a heading of about the same length.', 'balanced', 'text-wrap: balance'),
  w('tabular', 'text', 'Figures of the same width, so numbers line up.', 'tabular', 'font-variant-numeric: tabular-nums'),
  w('muted', 'text', 'Quieter: a little see-through.', 'muted', 'opacity: 0.7'),
  w('faint', 'text', 'Much quieter: half see-through.', 'faint', 'opacity: 0.5'),
  w('opacity', 'text', 'How see-through, from 0 (invisible) to 1.', 'opacity 0.8', 'opacity: 0.8', { takes: 'number' }),
  w('text', 'text', 'What a `::before` or `::after` class shows: text in quotes, `counter(NAME)`, `attr(NAME)` or `var(--NAME)`.', 'text " › "', 'content: " › "', { takes: 'text' }),
  // ---- colour
  w('colour', 'colour', 'The text colour. A colour on its own says the same; use this for a palette name that is also a style word.', 'colour teal', 'color: teal', { also: ['color'], takes: 'colour' }),
  w('on', 'colour', 'A background colour, with the text in the shade that reads on it. `to` and another colour make a gradient (add `down` or `diagonal`).', 'on crimson', 'color: #ffffff; background: crimson', { takes: 'colour' }),
  w('background', 'colour', 'A background colour or gradient, keeping the text colour.', 'background #fff7d6', 'background: #fff7d6', { takes: 'colour' }),
  w('tint', 'colour', 'A faint background in a colour (the text colour if none is named); a percentage says how strong.', 'tint teal 10%', 'background: color-mix(in srgb, teal 10%, transparent)', { takes: 'colour?' }),
  // ---- space and size
  w('pad', 'space', 'Room inside the edge: one size for all sides, two for top-bottom and left-right, or four; or a side and a size (`pad left 2em`).', 'pad 0.4em 1em', 'padding: 0.4em 1em', { also: ['padding'], takes: 'side-size' }),
  w('margin', 'space', 'Room around it, pushing others away; sizes as for `pad`, or a side and a size (`margin right 0.4em`).', 'margin 0 0 1em', 'margin: 0 0 1em', { takes: 'side-size' }),
  w('above', 'space', 'Room above it.', 'above 2em', 'margin-top: 2em', { takes: 'size' }),
  w('below', 'space', 'Room below it.', 'below 0.5em', 'margin-bottom: 0.5em', { takes: 'size' }),
  w('indent', 'space', 'Moves the whole block in from the left.', 'indent 2em', 'margin-left: 2em', { takes: 'size?' }),
  w('first-indent', 'space', 'Indents the first line of a paragraph, as in books.', 'first-indent 1.5em', 'text-indent: 1.5em', { takes: 'size?' }),
  w('hang', 'space', 'A hanging indent: the first line out to the left, the rest in (a numbered clause, a reference).', 'hang 1.5em', 'padding-left: 1.5em; text-indent: -1.5em', { takes: 'size?' }),
  w('gap', 'space', 'Room between the things in a row or grid.', 'gap 1em', 'gap: 1em', { takes: 'size' }),
  w('width', 'space', 'A set width.', 'width 20em', 'width: 20em', { takes: 'size' }),
  w('max-width', 'space', 'The widest it may be.', 'max-width 34em', 'max-width: 34em', { takes: 'size' }),
  w('min-width', 'space', 'The narrowest it may be.', 'min-width 8em', 'min-width: 8em', { takes: 'size' }),
  w('height', 'space', 'A set height.', 'height 3em', 'height: 3em', { takes: 'size' }),
  w('min-height', 'space', 'The shortest it may be.', 'min-height 1.5em', 'min-height: 1.5em', { takes: 'size' }),
  w('max-height', 'space', 'The tallest it may be (add `scroll` for the rest).', 'max-height 20em', 'max-height: 20em', { takes: 'size' }),
  w('middle', 'space', 'Puts a box with a width in the middle of the page.', 'middle', 'margin-left: auto; margin-right: auto'),
  // ---- lines and corners
  w('border', 'lines', 'A line all round: any of a width, `solid` `dashed` `dotted` or `double`, and a colour; faint and thin when left out. `border none` takes one away.', 'border dashed teal', 'border: 1px dashed teal', { takes: 'line' }),
  w('line', 'lines', 'A line on one side or more: `above`, `below`, `left`, `right` or `around`, then as for `border`.', 'line left 4px teal', 'border-left: 4px solid teal', { takes: 'side' }),
  w('round', 'lines', 'Rounded corners; a size says how round.', 'round 8px', 'border-radius: 8px', { also: ['rounded'], takes: 'size?' }),
  w('pill', 'lines', 'Fully rounded ends.', 'pill', 'border-radius: 999px'),
  w('circle', 'lines', 'A circle, for a box as wide as it is tall.', 'circle', 'border-radius: 50%'),
  w('shadow', 'lines', 'A soft shadow under it, in a colour when one is named.', 'shadow', 'box-shadow: 0 1px 2px rgb(0 0 0 / 0.08), 0 8px 24px -12px rgb(0 0 0 / 0.3)', { takes: 'colour?' }),
  // ---- layout
  w('row', 'layout', 'What is inside side by side, wrapping onto the next line when it runs out of room; `row nowrap` keeps it on one line.', 'row', 'display: flex; flex-wrap: wrap; align-items: center; gap: 0.5em'),
  w('column', 'layout', 'What is inside one under another, with a little room between.', 'column', 'display: flex; flex-direction: column; gap: 0.4em', { also: ['stack'] }),
  w('grid', 'layout', 'What is inside in a grid: as many columns as fit (`grid fit 12em` says how wide), a number of equal columns, or the column widths.', 'grid 3', 'display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1em', { takes: 'grid' }),
  w('columns', 'layout', 'Text flowing in columns, like a newspaper.', 'columns 2', 'columns: 2; column-gap: 2em', { takes: 'number' }),
  w('spread', 'layout', 'The things in a row pushed to both ends.', 'spread', 'justify-content: space-between'),
  w('pack', 'layout', 'Where the things in a row go along it: `left`, `middle`, `right` or `spread`.', 'pack middle', 'justify-content: center', { takes: 'pack' }),
  w('sit', 'layout', 'Where this one thing sits in the column or row around it: `left`, `middle`, `right` or `stretch` (a chat bubble to the right).', 'sit right', 'align-self: end', { takes: 'sit' }),
  w('align', 'layout', 'How the things in a row or grid line up: `top`, `middle`, `bottom`, `baseline` or `stretch`.', 'align baseline', 'align-items: baseline', { takes: 'align' }),
  w('raise', 'layout', 'Lifts something in a line of text off the baseline (a badge, a mark); less than 0 lowers it.', 'raise 0.2em', 'vertical-align: 0.2em', { takes: 'size?' }),
  w('grow', 'layout', 'Takes a share of the room left in a row; a number says how big a share. With a width, it wraps under the others below that width.', 'grow 2', 'flex-grow: 2', { takes: 'number?' }),
  w('inline', 'layout', 'A box that sits in a line of text.', 'inline', 'display: inline-block'),
  w('block', 'layout', 'A box on its own line.', 'block', 'display: block'),
  w('hide', 'layout', 'Not shown.', 'hide', 'display: none'),
  w('float', 'layout', 'To the `left` or `right`, with the text flowing round it.', 'float right', 'float: right', { takes: 'float' }),
  w('tilt', 'layout', 'Turns it a few degrees, like a note pinned on a board; less than 0 turns it the other way.', 'tilt -2', 'transform: rotate(-2deg)', { takes: 'number' }),
  w('clip', 'layout', 'Cuts off what would stick out (round corners on a picture).', 'clip', 'overflow: hidden'),
  w('scroll', 'layout', 'Scrolls what does not fit.', 'scroll', 'overflow: auto'),
  w('no-bullets', 'layout', 'A list without bullets or its indent.', 'no-bullets', 'list-style: none; padding-left: 0'),
  w('bullet', 'layout', 'The mark before each item of a list, in quotes.', 'bullet "→ "', 'list-style-type: "→ "', { takes: 'bullet' }),
  w('keep-together', 'layout', 'Not split between two pages when printed.', 'keep-together', 'break-inside: avoid'),
  w('new-page', 'layout', 'Starts a new page when printed.', 'new-page', 'break-before: page'),
  // ---- pictures and other words, by fonts (selfscribe-font)
  w('draw', 'ready-made', 'The text draws itself: a bar, a chart, a switch, keys, a sum with its answer. It stays the text you typed, to select, copy and edit.', 'draw bar', '--draw: bar; font-family: var(--draw-bar, "Selfscribe bar"), var(--doc-font, system-ui), sans-serif; letter-spacing: 0; font-feature-settings: "calt"; white-space: nowrap', { takes: 'drawing' }),
  w('show', 'ready-made', 'Shows other words in place of those typed, in quotes. Copying gives what was typed.', 'show "as soon as possible"', '--show: "as soon as possible"; display: inline-grid; grid-template-columns: max-content 0; white-space: nowrap; overflow: clip', { takes: 'text' }),
  w('drop', 'ready-made', 'When it goes as a reader makes the page shorter: 1 first, 5 last, or `never`. Until then nothing changes.', 'drop 2', '--drop: 2', { takes: 'step' }),
  // ---- ready-made
  w('card', 'ready-made', 'A card: room inside, rounded corners, a faint border and background, in a colour when one is named.', 'card teal', 'padding: 1em 1.2em; border-radius: 0.6em; border: 1px solid color-mix(in srgb, teal 18%, transparent); background: color-mix(in srgb, teal 4%, transparent)', { takes: 'colour?' }),
  w('chip', 'ready-made', 'A small rounded label in a line of text, in a colour when one is named.', 'chip teal', 'display: inline-block; padding: 0.1em 0.6em; border-radius: 999px; font-size: 0.85em; background: color-mix(in srgb, teal 13%, transparent); color: teal', { takes: 'colour?' }),
  w('label', 'ready-made', 'Small bold spaced capitals in the face of labels, in a colour when one is named.', 'label teal', 'font: 700 0.75em/1.3 var(--doc-font-ui, system-ui, sans-serif); letter-spacing: 0.12em; text-transform: uppercase; color: teal', { takes: 'colour?' }),
  w('callout', 'ready-made', 'A box with a thick line on the left and a faint background, in a colour when one is named.', 'callout teal', 'padding: 0.7em 1em; border-left: 4px solid teal; border-radius: 0.3em; background: color-mix(in srgb, teal 8%, transparent)', { takes: 'colour?' }),
];

/** What `draw` can draw, with a text to try. The font package draws them and a test there checks the names. */
export const STYLE_DRAWINGS: readonly { name: string; title: string; sample: string }[] = [
  { name: 'bar', title: 'Progress bar', sample: '#####---' },
  { name: 'slider', title: 'Slider', sample: '40%' },
  { name: 'pie', title: 'Pie', sample: '40%' },
  { name: 'ring', title: 'Ring', sample: '3/4' },
  { name: 'bars', title: 'Bar chart', sample: '7 6 8 5 7 4 9' },
  { name: 'line', title: 'Line chart', sample: '3 5 4 8 6 9' },
  { name: 'heat', title: 'Heat map', sample: '1 4 2 8 5 7' },
  { name: 'change', title: 'Change', sample: '+12%' },
  { name: 'stars', title: 'Stars', sample: '4/5' },
  { name: 'dots', title: 'Dots', sample: '7/10' },
  { name: 'tick', title: 'Tick boxes', sample: '[x] [ ] (o) ( )' },
  { name: 'switch', title: 'Switch', sample: 'on' },
  { name: 'track', title: 'Track', sample: 'idea > [draft] > done' },
  { name: 'tabs', title: 'Tabs', sample: '[Day] Week Month' },
  { name: 'keys', title: 'Keys', sample: 'Ctrl+Shift+P' },
  { name: 'swatch', title: 'Colour', sample: '#0b7a75' },
  { name: 'cover', title: 'Cover', sample: 'the butler' },
  { name: 'tally', title: 'Tally', sample: '13' },
  { name: 'beats', title: 'Beats', sample: 'x--x--x-' },
  { name: 'chords', title: 'Chords', sample: 'Am C G' },
  { name: 'knit', title: 'Knitting', sample: 'kkppkkoo' },
  { name: 'dice', title: 'Dice', sample: '5 3' },
  { name: 'clock', title: 'Clock', sample: '14:30' },
  { name: 'hours', title: 'Hours', sample: '9:00-17:30' },
  { name: 'sum', title: 'Sum', sample: '347 + 589 =' },
  { name: 'metric', title: 'Metric', sample: '26.2 miles' },
  { name: 'imperial', title: 'Imperial', sample: '42 km' },
  { name: 'roman', title: 'Roman numerals', sample: '2 14 99' },
  { name: 'morse', title: 'Morse', sample: 'sos' },
  { name: 'sort', title: 'Sort', sample: '31415926' },
];

const BY_NAME = new Map<string, StyleWord>();
for (const s of STYLE_WORD_LIST) {
  BY_NAME.set(s.word, s);
  for (const a of s.also ?? []) BY_NAME.set(a, s);
}

/** The style word `name` (any accepted spelling), if it is one. */
export function styleWord(name: string): StyleWord | undefined {
  return BY_NAME.get(name.toLowerCase());
}

/** Every accepted spelling. */
export function styleWordNames(): string[] {
  return [...BY_NAME.keys()];
}

/** What may follow `word` in braces, for completion: the values it takes. */
export function valuesAfter(word: string): readonly string[] {
  switch (styleWord(word)?.takes) {
    case 'face':
      return ['ui', 'heading', 'body', 'serif', 'sans', 'mono', 'hand'];
    case 'side':
      return ['above', 'below', 'left', 'right', 'around'];
    case 'side-size':
      return ['left', 'right', 'above', 'below'];
    case 'align':
      return ['top', 'middle', 'bottom', 'baseline', 'stretch'];
    case 'pack':
      return ['left', 'middle', 'right', 'spread'];
    case 'sit':
      return ['left', 'middle', 'right', 'stretch'];
    case 'grid':
      return ['fit'];
    case 'float':
      return ['left', 'right'];
    case 'drawing':
      return STYLE_DRAWINGS.map((d) => d.name);
    case 'step':
      return ['1', '2', '3', '4', '5', 'never'];
    case 'line':
      return ['solid', 'dashed', 'dotted', 'double', 'none'];
    default:
      return [];
  }
}

/** Whether a colour (a palette name) is a good next word after `word`. */
export function takesColour(word: string): boolean {
  const t = styleWord(word)?.takes;
  return t === 'colour' || t === 'colour?' || t === 'line' || word === 'to' || word === 'dark' || ['above', 'below', 'left', 'right', 'around', 'solid', 'dashed', 'dotted', 'double'].includes(word);
}
