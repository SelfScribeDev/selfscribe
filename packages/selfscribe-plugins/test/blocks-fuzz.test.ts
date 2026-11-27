// @vitest-environment happy-dom
// Every concept block, fed what it was not written for: nothing, rubbish, markup, another
// block's example, absurd numbers, and a great many lines. None may throw, hang, draw markup
// from the text, or print a number that is not one.

import { afterEach, describe, expect, it } from "vitest";
import type { ClientPlugin } from "selfscribe/client";
import { BLOCKS } from "../src/blocks.js";
import { BLOCK_TEXTS } from "../src/blocks-texts.js";
import { TEXTS } from "../src/catalog-texts.js";
import { anatomy, layers, nest, scale, trail, versus } from "../src/catalog.js";

interface Subject {
  name: string;
  load(): Promise<ClientPlugin>;
}

const older = [trail, anatomy, layers, nest, scale, versus];
const subjects: Subject[] = [...older.map((p) => ({ name: p.name, load: async () => p.create({ settings: {} } as never) })), ...BLOCKS.map((b) => ({ name: b.name, load: b.load }))];

/** The inside of a fenced example. */
const inside = (body: string): string => body.replace(/^```[^\n]*\n/, "").replace(/\n```\s*$/, "");
const examples: Record<string, string[]> = {};
for (const s of subjects) examples[s.name] = (BLOCK_TEXTS[s.name]?.examples ?? TEXTS[s.name]?.examples ?? []).map((e) => inside(e.body.split("\n\n```")[0] ?? e.body));

const MARKUP = '<img src=x onerror="window.__hit=1"><script>window.__hit=1</script><b>bold</b>';
const RUBBISH: Record<string, string> = {
  empty: "",
  blank: "\n   \n\t\n",
  word: "Milk",
  "a title alone": "# Only a title",
  "marks alone": ">\n|\n:\n=>\n-\n*\n+\n",
  markup: `# ${MARKUP}\n${MARKUP}: ${MARKUP} | ${MARKUP}\n> ${MARKUP}: 5 | ${MARKUP}\n| ${MARKUP} | ${MARKUP}\n${MARKUP} -> ${MARKUP}: 3\n  ${MARKUP}: 3\n=> ${MARKUP}`,
  "absurd numbers": "A: 0\nB: -0\nC: 1e308\nD: 999999999999999999999999\nE: -1e308\nF: 0.0000000000001\nG: NaN\nH: Infinity\nI: 1/0\nJ: 0%\nK: 100000%\nL: 0 of 0\nM: 5 to 5\nN: £\n| A | B\nA -> B: 0\nA: 0, 0\nx = 1 / 0\ny = x * 0",
  "odd letters": "# مرحبا 你好 🎉\nالاسم: ١٢٣ | 注意\n名前: 12 | заметка\n> 🎉🎉: 5 | 👩‍👩‍👧‍👦\n\u0000\u0007\u202E: 3\na\u00A0b: 1\u00A0000",
  "one long line": `${"Long name with many words ".repeat(400)}: ${"9".repeat(300)} | ${"note ".repeat(400)}`,
  "deep indent": Array.from({ length: 60 }, (_, i) => `${"  ".repeat(i)}Level ${i}: ${i}`).join("\n"),
  "only colons": ":::::\n: : :\nA:\n:B\nA::B\nA: | | |\n| | |\n",
  "brackets unclosed": "a = (b + (c\n[ { ( < \"\nx [-a [-b [-c\n(vacant\n",
};

const draw = async (client: ClientPlugin, text: string): Promise<HTMLElement> => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  await client.hydrate(pre, {} as never);
  return pre;
};

/** What a reader could see or a screen reader say, and the numbers geometry is made of. */
function said(el: Element): string {
  const parts: string[] = [el.textContent ?? ""];
  for (const n of [el, ...Array.from(el.querySelectorAll("*"))]) {
    for (const a of ["aria-label", "title", "d", "points", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "viewBox", "transform", "style", "value"]) {
      const v = n.getAttribute(a);
      if (v) parts.push(v);
    }
  }
  return parts.join("\n");
}

function sound(name: string, what: string, el: HTMLElement, source: string): void {
  // The text went in as text: nothing in it became an element or a handler.
  expect(el.querySelector("script, img, iframe, object, embed, link, meta, style, [onerror], [onclick], [onload]"), `${name} / ${what}: markup drawn`).toBeNull();
  expect((globalThis as { __hit?: number }).__hit, `${name} / ${what}: script ran`).toBeUndefined();
  for (const a of Array.from(el.querySelectorAll("a"))) expect(a.getAttribute("href") ?? "", `${name} / ${what}: a link`).not.toMatch(/^\s*javascript:/i);
  // No number that is not one reaches the page, unless the writer typed that word.
  const out = said(el);
  for (const bad of ["NaN", "Infinity", "undefined", "[object "]) {
    if (source.includes(bad)) continue;
    expect(out.includes(bad), `${name} / ${what}: shows ${bad}: …${out.slice(Math.max(0, out.indexOf(bad) - 60), out.indexOf(bad) + 30)}…`).toBe(false);
  }
}

describe("every concept block, fed what it was not written for", () => {
  // What was drawn is thrown away after each test: 1,500 rows a block would otherwise pile up.
  afterEach(() => {
    document.body.textContent = "";
  });

  for (const s of subjects) {
    it(`${s.name}: its own examples draw, sound and quick`, async () => {
      const client = await s.load();
      expect(examples[s.name]?.length, "has examples").toBeGreaterThan(0);
      for (const ex of examples[s.name] ?? []) {
        const t0 = performance.now();
        const el = await draw(client, ex);
        expect(performance.now() - t0, `${s.name}: an example took too long`).toBeLessThan(1500);
        expect(el.classList.contains(`selfp-${s.name}`), `${s.name}: its example was not drawn`).toBe(true);
        expect(el.getAttribute("contenteditable"), `${s.name}: left editable`).toBe("false");
        sound(s.name, "its example", el, ex);
        // Drawing the same source twice gives the same thing: nothing is kept between blocks.
        const again = await draw(client, ex);
        expect(again.innerHTML.replace(/\b(id|for|aria-\w+|href)="[^"]*"/g, ""), `${s.name}: differs the second time`).toBe(el.innerHTML.replace(/\b(id|for|aria-\w+|href)="[^"]*"/g, ""));
      }
    });

    it(`${s.name}: rubbish and other blocks' text never break it`, async () => {
      const client = await s.load();
      const feeds: [string, string][] = [...Object.entries(RUBBISH), ...subjects.filter((o) => o.name !== s.name).map((o): [string, string] => [`the ${o.name} example`, examples[o.name]?.[0] ?? ""])];
      for (const [what, text] of feeds) {
        let el: HTMLElement | undefined;
        const t0 = performance.now();
        try {
          el = await draw(client, text);
        } catch (e) {
          throw new Error(`${s.name} threw on ${what}: ${(e as Error).stack ?? e}`);
        }
        expect(performance.now() - t0, `${s.name} / ${what}: too slow`).toBeLessThan(1500);
        sound(s.name, what, el, text);
        // Left alone, the text is as it was written.
        if (!el.classList.contains(`selfp-${s.name}`)) expect(el.textContent, `${s.name} / ${what}: changed text it did not draw`).toBe(text);
      }
    });

    it(`${s.name}: a great many lines are drawn in good time`, async () => {
      const client = await s.load();
      const ex = (examples[s.name]?.[0] ?? "").split("\n");
      // Its own example's last line, written 1,500 times over with a number that changes.
      const last = ex[ex.length - 1] ?? "A: 1";
      const many = [...ex, ...Array.from({ length: 1500 }, (_, i) => last.replace(/[A-Za-z]{3,}/, (w) => `${w}${i}`))].join("\n");
      const t0 = performance.now();
      const el = await draw(client, many);
      expect(performance.now() - t0, `${s.name}: 1,500 lines`).toBeLessThan(6000);
      sound(s.name, "many lines", el, many);
    });
  }
});
