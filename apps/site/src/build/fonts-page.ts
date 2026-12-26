// The fonts page: text that draws itself. A log typed on the left and drawn on the right (the
// engine and the drawing fonts, src/client/fonts.ts), every drawing on a card of its own, a font
// made from rules in the browser, and how to use the drawings on another page.

import { DRAWINGS, playOf } from 'selfscribe-font';
import { isolatedPreview } from './bodies.ts';
import { escapeAttr, escapeText } from './html.ts';
import { highlightPre, renderExample } from './render.ts';
import { LOG_CSS } from '../shared/fonts-log.ts';

const LOG = `~~~ selfscribe
use markdown
use drawings
~~~
# Boat, week 12

The hull is {bar 70%} done and the deck is {bar ####----}.

{track plan > cut > [glue] > paint > launch}

- Weather {stars 4/5}, wind {line 3 5 4 8 6 9}
- Heater {switch on}, radio {switch off}
- Sailed {metric 26.2 miles}, spent {sum 347 + 589 =}
- Undo with {keys Ctrl+Z}, paint it {swatch #0b7a75}
- The buyer is {cover the harbour master}

The yard is open {hours 9:00-17:30}`;

/** The cards, by what the text is. Every drawing is in one of them (test/fonts.test.ts). */
export const GROUPS: readonly { title: string; names: readonly string[] }[] = [
  { title: 'How much', names: ['bar', 'slider', 'pie', 'ring', 'stars', 'dots', 'tally', 'change'] },
  { title: 'Many numbers', names: ['bars', 'line', 'heat', 'sort'] },
  { title: 'Worked out', names: ['sum', 'metric', 'imperial', 'roman'] },
  { title: 'Where things stand', names: ['tick', 'switch', 'track', 'tabs', 'clock', 'hours', 'cover', 'dice'] },
  { title: 'Things with a shape', names: ['keys', 'swatch', 'chords', 'beats', 'knit', 'morse'] },
];

/** What a card shows first, where another text says more than the drawing's own sample. */
const SHOWN: Readonly<Record<string, string>> = { bar: '70%', pie: '35%', track: 'idea > [draft] > done', tick: '[x] [ ]', sort: '31415926' };

const HINT = { slide: 'Drag it', lift: 'Pull the numbers up and down', press: 'Tap it' } as const;

function card(name: string): string {
  const d = DRAWINGS.find((x) => x.name === name);
  if (!d) throw new Error(`the fonts page: no drawing called ${name}`);
  const text = SHOWN[name] ?? d.sample;
  const how = playOf(name);
  const about = escapeText(d.about).replace(/`([^`]+)`/g, '<code>$1</code>');
  return `<li class="fd" data-drawing="${name}">
    <div class="fd-stage"><span class="fd-draw" data-draw="${name}"${how ? ` data-play="${how}"` : ''} style="font-family: 'Selfscribe ${name}', var(--ui)">${escapeText(text)}</span></div>
    <input class="fd-text" type="text" value="${escapeAttr(text)}" aria-label="${escapeAttr(`${d.title}: the text`)}" spellcheck="false" autocapitalize="off" autocomplete="off">
    <h4>${escapeText(d.title)}</h4>
    <p>${about}${how ? ` <span class="fd-how">${HINT[how]}.</span>` : ''}</p>
    <p class="fd-foot"><code>draw ${name}</code><button type="button" class="fontbox-save" data-save-drawing hidden>Save this font</button></p>
  </li>`;
}

/** The rules the page's own font starts from. */
export const MAKE_RULES = `palette  brick  #c2410c  dark #ff8a4c
palette  sea    #0b7a75  dark #5fd0c5
line    # _       -> h1        { size 1.5em bold }
line    - [x] _   -> li  input=checkbox checked { muted strike }
line    - [ ] _   -> li  input=checkbox
inline  {_}       -> b.qty     { brick bold }
inline  ==_==     -> mark      { on #ffd24a }
word    @_        -> span.who  keep { sea bold }
inline  bar[_]    -> span.bar  { draw bar sea }
inline  sum[_]    -> span.sum  { draw sum }
word    asap      -> span.soon { show "as soon as possible" }`;

const MAKE_TEXT = `# Fish soup for six

Take {1 kg} of whatever came in and {2} leeks.
It is important to note that the pot is really quite heavy.
Ask @marta asap, ==before noon==.

- [x] scrub the mussels
- [ ] find the big pot

Simmering bar[70%]
Paid sum[12 + 30 =]`;

const seg = (name: string, label: string, options: readonly (readonly [string, string])[], on: string): string =>
  `<fieldset class="fm-seg"><legend>${label}</legend>${options.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"${v === on ? ' checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>`;

const OWN_PAGE = `<link rel="stylesheet" href="draw.css">

<span style="font-family: 'Selfscribe stars'">4/5</span>
<span style="font-family: 'Selfscribe bar'">70%</span>`;

const IN_RULES = `inline bar[_]   -> span.bar { draw bar }
line   steps: _ -> p.steps  { draw track teal }
word   asap     -> span.now { show "right now" }`;

export function fontsBody(appUrl: string): string {
  const r = renderExample(LOG);
  const wrong = r.diagnostics[0];
  if (wrong) throw new Error(`the fonts page's log: ${wrong.line}:${wrong.col} ${wrong.message}`);
  return `<div class="ex-wrap ft-top">
  <header class="ex-head"><h1>Text that draws itself.</h1><p class="ex-summary">Every drawing here is made by a font. What you see is still the text: select it, copy it, search it. Drag the bar, tap a star, or type on the left.</p></header>
  <div class="ft-log" data-log>
    <div class="ft-side"><label for="ft-log-text">What is typed</label><textarea id="ft-log-text" class="ft-src" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off">${escapeText(LOG)}</textarea></div>
    <div class="ft-side"><p class="ft-label">What it shows</p><div class="ft-page">${isolatedPreview(r.html, r.css + LOG_CSS, r.style, r.vars)}</div></div>
  </div>
</div>
<section class="band" id="drawings" aria-labelledby="all-title">
  <div class="band-head"><h2 id="all-title">Thirty drawings.</h2><p>Each is one font, 15 to 80 KB, and a page loads only the ones it uses. Write <code>use drawings</code> in a document’s rules for all of them, or give a mark of your own a drawing with <code>draw</code>. The app has the same drawings, and you can drag them there too.</p></div>
  ${GROUPS.map((g) => `<h3 class="fd-group">${g.title}</h3><ul class="fd-grid">${g.names.map(card).join('')}</ul>`).join('\n  ')}
</section>
<section class="band" id="make" aria-labelledby="make-title">
  <div class="band-head"><h2 id="make-title">Your own rules, as a font.</h2><p>The box on the right is a plain text box. No script colours it. Change a rule, choose the letters, or drop in a font of your own, and a new font is made here in your browser. Nothing is uploaded.</p></div>
  <div class="fm" data-make>
    <div class="fm-bar">
      ${seg('fm-letters', 'Letters', [['mono', 'Even widths'], ['sans', 'Plain'], ['serif', 'Book'], ['own', 'Your own…']], 'sans')}
      ${seg('fm-marks', 'Marks', [['shown', 'As typed'], ['quiet', 'Quiet'], ['hidden', 'Hidden']], 'quiet')}
      <input type="file" data-make-file accept=".ttf,.otf,.ttc,.otc,.woff" multiple hidden aria-label="Your own font files">
    </div>
    <div class="fontbox">
      <div class="fontbox-side"><label for="fm-rules">The rules</label><textarea id="fm-rules" class="fontbox-rules" rows="13" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off">${escapeText(MAKE_RULES)}</textarea><p class="fontbox-note" data-make-note aria-live="polite"></p></div>
      <div class="fontbox-side"><label for="fm-text">A plain text box</label><textarea id="fm-text" class="fontbox-text fm-text" rows="13" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off">${escapeText(MAKE_TEXT)}</textarea><label class="fm-length" data-make-length hidden>Shorter <input type="range" min="0" max="100" value="0"></label><p class="fontbox-note"><button type="button" class="fontbox-save" data-make-save disabled>Save the font (.ttf)</button> <button type="button" class="fontbox-save" data-make-css disabled>Copy its CSS</button></p></div>
    </div>
  </div>
  <p class="fontbox-foot">Install the .ttf and choose it in any program that draws colour fonts: your marks then look like this as you type them. The slider is in the font too: a design program shows it, and CSS can move it. The app makes a font from any document, under File › Export.</p>
</section>
<section class="band" id="use" aria-labelledby="use-title">
  <div class="band-head"><h2 id="use-title">Use them anywhere.</h2></div>
  <div class="ft-use">
    <div><h3>In a document</h3>${highlightPre(`<pre><code>${escapeText(IN_RULES)}</code></pre>`, IN_RULES, 'selfscribe')}<p><code>draw</code> takes any of the names above, with a colour if you like. <code>show</code> puts other words in place of the ones typed.</p></div>
    <div><h3>On your own page</h3>${highlightPre(`<pre><code>${escapeText(OWN_PAGE)}</code></pre>`, OWN_PAGE, 'html')}<p>No script, no Selfscribe. <a href="assets/selfscribe-drawings.zip" download>Download the drawings (.zip)</a>: all the fonts, the stylesheet and their licence, which lets you use them anywhere.</p></div>
    <div><h3>What a font cannot do</h3><ul class="ticks"><li>It reads one line at a time, so a mark that spans lines looks ordinary.</li><li>Dragging and tapping need a script: this page and the app have one.</li><li>Older programs that do not draw colour fonts show plain letters.</li><li>Sums take whole numbers of up to three digits.</li></ul></div>
  </div>
  <p class="band-more"><a href="${escapeAttr(appUrl)}">Open the app and write with them</a></p>
</section>`;
}
