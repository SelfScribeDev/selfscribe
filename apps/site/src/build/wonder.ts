// Three demos of the front page. A document that slides from its text to its page, word by word
// (`selfscribe/morph`), a card whose screenshot is its file (`selfscribe/paper`, D282), and an
// ordinary text box coloured by nothing but a font made from a document's rules
// (`selfscribe-font`). They are drawn here at build time, the font included, so
// they show from disk and without scripts; src/client/slide.ts and fontbox.ts make them move.

import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { parse } from 'selfscribe/node';
import { compileRules } from 'selfscribe-cm6/pattern';
import { compileFont } from 'selfscribe-font';
import { isolatedPreview } from './bodies.ts';
import { escapeAttr, escapeText } from './html.ts';
import { renderExample } from './render.ts';

const SLIDE = `~~~ selfscribe
use markdown
palette  sea    #0b7a75  dark #5cc9c4
palette  brick  #c2410c  dark #ff8a4c
line     kicker _  -> p.kicker  { label brick }
line     !! _      -> p.warn    { on brick  bold  pad 0.4em 0.8em  round 8px }
inline   {_}       -> b.qty     { brick }
word     @_        -> span.who  keep { sea bold }
~~~
kicker Saturday, for six
# Harbour fish soup

Take {1 kg} of *whatever came in* and {2} leeks.
Ask @marta if in doubt.

!! Mind the bones

- [x] scrub the mussels
- [ ] find the big pot

> The sea does not care about your recipe.`;

/** The rules the text box's font is made from, and what is typed in the box. */
export const FONT_RULES = `line    # _    -> h1        { #c2410c bold }
line    !! _   -> p.warn    { on #c2410c bold }
inline  {_}    -> b.amount  { #c2410c bold }
inline  ==_==  -> mark      { on #ffd24a }
word    @_     -> span.who  keep { #0b7a75 bold }`;

const FONT_TEXT = `# Fish soup for six

Take {1 kg} of whatever came in and {2} leeks.
Ask @marta if in doubt.

!! Mind the bones

Then ==find the big pot==.`;

/** What the font is called, on the page and in a font menu. */
const FAMILY = 'Fish soup';

/** The slider from a text to its page. */
export function slideBand(highlight: (text: string) => string): string {
  const r = renderExample(SLIDE);
  const wrong = r.diagnostics[0];
  if (wrong) throw new Error(`the front page's slider: ${wrong.line}:${wrong.col} ${wrong.message}`);
  return `<section class="band" aria-labelledby="slide-title">
  <div class="band-head"><h2 id="slide-title">Every word is one you typed.</h2><p>Slide from the text to the page and watch each word go to its place. The rules at the top say how it looks, then step aside.</p></div>
  <figure class="slide" data-slide aria-label="A document's text turning into its page">
    <figcaption class="slide-bar" hidden>
      <button type="button" class="cta cta-ghost" data-slide-play>Play</button>
      <label><span>Text</span><input type="range" min="0" max="1000" value="0" aria-label="From the text to the page"><span>Page</span></label>
    </figcaption>
    <div class="slide-stage">
      <div class="slide-text">${highlight(SLIDE)}</div>
      <div class="slide-page">${isolatedPreview(r.html, r.css, r.style, r.vars)}</div>
    </div>
    <noscript><style>.slide-stage > * { position: static; opacity: 1; visibility: visible; }</style></noscript>
  </figure>
</section>`;
}

const SHOT = `~~~ selfscribe
use markdown
palette  leaf   #2f6f3e  dark #8fd19e
palette  brick  #c2410c  dark #ff8a4c
line     ~ _     -> p.note  { muted }
line     !! _    -> p.warn  { on brick  bold  pad 0.4em 0.8em  round 8px }
inline   {_}     -> b.qty   { leaf }
line     // _    -> hidden
~~~
# Lemon and thyme cake
~ From the back of an envelope

{200 g} of flour, {180 g} of butter, {3} eggs and {2} lemons.
Forty minutes at 170, *not one more*.

!! It sinks if you open the door

// Hello! This line is hidden on the page, and the picture carried it.`;

/** A page that a screenshot carries whole: src/client/shot.ts draws the layer and reads pictures. */
export function shotBand(): string {
  const r = renderExample(SHOT);
  const wrong = r.diagnostics[0];
  if (wrong) throw new Error(`the front page's screenshot: ${wrong.line}:${wrong.col} ${wrong.message}`);
  return `<section class="band" aria-labelledby="shot-title">
  <div class="band-head"><h2 id="shot-title">A screenshot can be the file.</h2><p>This card looks like any other. Its colours are off by a step or two in 255, too little to see, and those steps spell the whole document, rules and all. Take a screenshot of the card, then paste it here.</p></div>
  <div class="shot" data-shot>
    <div class="shot-card" data-shot-card><div class="shot-page">${isolatedPreview(r.html, r.css, r.style, r.vars)}</div></div>
    <div class="shot-in" data-shot-in>
      <p class="shot-say" data-shot-say role="status">This part needs the site from a web server, with scripts on.</p>
      <p class="shot-do" data-shot-do hidden><button type="button" class="cta cta-ghost" data-shot-pick>Choose a picture…</button><button type="button" class="cta cta-ghost" data-shot-show aria-pressed="false">Show what is hidden</button><input type="file" accept="image/*" multiple hidden></p>
      <pre class="shot-text" data-shot-text tabindex="0" aria-label="The document the picture carried" hidden></pre>
      <p class="shot-more" data-shot-more hidden><a href="playground.html">Open it in the playground</a></p>
    </div>
  </div>
  <pre data-shot-source hidden>${escapeText(SHOT)}</pre>
  <p class="fontbox-foot">In the app: View › Screenshots carry this document. It is off until you turn it on, because such a picture shows more than it seems to. A PNG screenshot carries several pages. A good JPEG carries a short document.</p>
</section>`;
}

/** The text box coloured by its font. */
export function fontBand(): string {
  return `<section class="band" aria-labelledby="font-title">
  <div class="band-head"><h2 id="font-title">Your rules fit in a font.</h2><p>One of these is a plain text box. No script colours it: its font was made from the rules, and the font knows what they mean. Type in the box, or change a rule.</p></div>
  <div class="fontbox" data-fontbox data-family="${escapeAttr(FAMILY)}">
    <div class="fontbox-side"><label for="fontbox-rules">The rules</label><textarea id="fontbox-rules" class="fontbox-rules" rows="9" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off">${escapeText(FONT_RULES)}</textarea><p class="fontbox-note" data-fontbox-note aria-live="polite"></p></div>
    <div class="fontbox-side"><label for="fontbox-text">A plain text box</label><textarea id="fontbox-text" class="fontbox-text" rows="9" spellcheck="false" autocapitalize="off" autocomplete="off">${escapeText(FONT_TEXT)}</textarea><p class="fontbox-note"><button type="button" class="fontbox-save" data-fontbox-save hidden>Save the font (.ttf)</button></p></div>
  </div>
  <p class="fontbox-foot">The app makes a font from any document: File › Export › A font from its rules. Install it, and programs that draw colour fonts show your marks as you type them.</p>
</section>`;
}

/** The box's font as WOFF (the tables of the .ttf, each deflated), for site.css. */
export async function fontBoxFont(): Promise<Uint8Array> {
  const text = `~~~ selfscribe\n${FONT_RULES}\n~~~\n${FONT_TEXT}\n`;
  const doc = parse(text);
  const base = await readFile(new URL('../../../../packages/selfscribe-font/assets/mono.bin', import.meta.url));
  const made = compileFont({ rules: compileRules(doc.rules, text), palette: doc.palette, classes: doc.classStyles, base, family: FAMILY, sample: text });
  if (made.left.length > 0) throw new Error(`the front page's font leaves out a rule: ${made.left.map((l) => l.why).join('; ')}`);
  return woffOf(made.bytes);
}

/** A .ttf in WOFF 1.0: the same tables, compressed one by one. */
function woffOf(ttf: Uint8Array): Uint8Array {
  const src = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength);
  const count = src.getUint16(4);
  const tables: { head: number; data: Uint8Array }[] = [];
  let size = 44 + count * 20;
  for (let i = 0; i < count; i++) {
    const head = 12 + i * 16;
    const plain = ttf.subarray(src.getUint32(head + 8), src.getUint32(head + 8) + src.getUint32(head + 12));
    const packed = deflateSync(plain, { level: 9 });
    const data = packed.length < plain.length ? packed : plain;
    tables.push({ head, data });
    size += (data.length + 3) & ~3;
  }
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x774f4646); // wOFF
  v.setUint32(4, src.getUint32(0));
  v.setUint32(8, size);
  v.setUint16(12, count);
  v.setUint32(16, ttf.length);
  v.setUint16(20, 1);
  let at = 44 + count * 20;
  tables.forEach(({ head, data }, i) => {
    const e = 44 + i * 20;
    v.setUint32(e, src.getUint32(head));
    v.setUint32(e + 4, at);
    v.setUint32(e + 8, data.length);
    v.setUint32(e + 12, src.getUint32(head + 12));
    v.setUint32(e + 16, src.getUint32(head + 4));
    out.set(data, at);
    at += (data.length + 3) & ~3;
  });
  return out;
}
