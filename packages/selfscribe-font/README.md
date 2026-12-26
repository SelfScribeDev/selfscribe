# selfscribe-font

Compiles the rules of a [Selfscribe](https://selfscribe.dev) document into a colour font. Text set
in the font is coloured by the document's own rules, with no plugin and no script: `!! mind the
bones` turns red in a plain `<textarea>` because the font knows what `!!` means.

- **The document's rules, not a fixed language.** Line, inline and word rules, rules inside rules,
  headings, tick boxes, escapes, the palette and its dark colours.
- **Text that draws itself.** `draw bar`, `draw stars`, `draw line`, `draw sum`: thirty drawings made
  of nothing but letters and substitutions. `show "…"` puts other words in place.
- **Any letters.** Three sets are included; `makeWith` builds on a `.ttf`, `.otf`, `.ttc` or `.woff` file.
- **Exact.** The tests shape thousands of random lines and compare every letter's colour with
  what the rules say.
- **One function, arrays in and a `.ttf` out.** It runs in a browser, in Node, or in a worker.

```js
import { readFile, writeFile } from "node:fs/promises";
import { init, parse } from "selfscribe/node";
import { compileRules } from "selfscribe-cm6/pattern";
import { compileFont } from "selfscribe-font";

await init();
const text = await readFile("soup.self", "utf8");
const doc = parse(text);
const base = await readFile(new URL(import.meta.resolve("selfscribe-font/assets/mono.bin")));

const font = compileFont({
  rules: compileRules(doc.rules, text),
  palette: doc.palette,
  classes: doc.classStyles,
  base,                       // assets/mono.bin, assets/sans.bin or assets/serif.bin
  family: "Fish soup",        // its name in a font menu
  sample: text,               // letters beyond Western Europe it should colour too
  marks: "quiet",             // or "shown", "hidden"
});
await writeFile("soup.ttf", font.bytes);
console.log(font.left);       // rules it could not follow, each with a reason
```

For a web page, `await toWoff(font.bytes)` packs the font to a third or less, and `fontCss(family, url)`
gives its stylesheet.

## A slider that makes text shorter

With `length`, the font has a variable axis, `SHRT` ("Shorten", 0 to 100). Moving it takes words out of
the line and closes the gap: filler first, then asides, then small words.

```js
import { LENGTH_WORDS } from "selfscribe/length";

const font = compileFont({ /* as above */ length: LENGTH_WORDS });
```

```css
p { font-family: "Fish soup"; font-variation-settings: "SHRT" 40; }
```

The words are English. What a rule marks goes at the step its style names (`drop 1` to `drop 5`), and
`length: "rules"` leaves it at that. `font.slider` is false when there was nothing to take out.
`fontCss(family, url, true)` adds the axis as a CSS variable, `--shorter`.

## The drawings on their own

`assets/draw/` has each drawing as a small web font, and `assets/draw.css` names them. No script:

```html
<link rel="stylesheet" href="draw.css">
<span style="font-family: 'Selfscribe stars'">4/5</span>
<span style="font-family: 'Selfscribe bar'">70%</span>
```

`drawFont` makes one from letters of your choice, and `DRAWINGS` lists them with an example each. On a
dark page, set `font-palette: dark` beside `color-scheme: dark`.

A font cannot be dragged. `selfscribe-font/play` has what a script needs for it: `holds(name, text, at)`
says which letters are the drawing, and `play(name, text, from, to)` gives the text after a press or a
drag on them, for the page to write back.

## What a font cannot do

- It sees one line at a time, so the lines between two fences are ordinary text.
- When a browser wraps a long line, a rule for the whole line stops at the end of the first row.
- An emoji or a tab ends the line as far as the rules go.
- Sums take whole numbers of up to three digits.
- A font holds 65,535 glyphs. With very many rules, those the `sample` does not use are left out and
  listed in `left`.

The program has to draw colour fonts (COLR) and apply contextual alternates (`calt`). Browsers
and programs that draw text with DirectWrite, Core Text or HarfBuzz can. Others show the letters
in one colour.

## How it works

Each letter is followed by two invisible glyphs that hold what the rules know at that point. Chains
of substitutions (`calt`) carry that state along the line, one pass forwards and one back, and the
last pass picks the coloured letter. `src/machine.ts` turns the rules into the passes, `src/gsub.ts`
writes them, `src/colour.ts` and `src/font.ts` make the rest of the file. `test/shaper.ts` is a
small text shaper that the tests run the font through.

## Licences

The code is MIT. The letters in `assets/` come from Geist Mono, Inter and Literata, under the SIL Open
Font License (`assets/OFL.txt`), and so is every font made from them.
