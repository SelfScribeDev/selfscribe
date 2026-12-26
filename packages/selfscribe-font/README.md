# selfscribe-font

Compiles the rules of a [Selfscribe](https://selfscribe.dev) document into a colour font. Text set
in the font is coloured by the document's own rules, with no plugin and no script: `!! mind the
bones` turns red in a plain `<textarea>` because the font knows what `!!` means.

- **The document's rules, not a fixed language.** Line, inline and word rules, rules inside rules,
  headings, tick boxes, escapes, the palette and its dark colours.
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
  base,                       // assets/mono.bin or assets/serif.bin
  family: "Fish soup",        // its name in a font menu
  sample: text,               // letters beyond Western Europe it should colour too
  marks: "quiet",             // or "shown", "hidden"
});
await writeFile("soup.ttf", font.bytes);
console.log(font.left);       // rules it could not follow, each with a reason
```

`fontCss(family, url)` gives the stylesheet for a web page.

## What a font cannot do

- It sees one line at a time, so the lines between two fences are ordinary text.
- When a browser wraps a long line, a rule for the whole line stops at the end of the first row.
- An emoji or a tab ends the line as far as the rules go.
- A sum, a chart or a table stays the text it is written as.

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

The code is MIT. The letters in `assets/` come from Geist Mono and Literata, under the SIL Open
Font License (`assets/OFL.txt`), and so is every font made from them.
