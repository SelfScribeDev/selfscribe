// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseLayout, sectionOf } from "../src/client/layout-parse.js";
import { createLayoutClient } from "../src/client/layout.js";
import type { PluginHost } from "../src/types.js";

describe("layout", () => {
  it("puts two documents side by side from one line", () => {
    const l = parseLayout("intro.self | notes.self");
    expect(l.cells.map((c) => [c.path, c.row, c.col])).toEqual([
      ["intro.self", 1, 1],
      ["notes.self", 1, 2],
    ]);
    expect(l.areas).toEqual(["c1 c2"]);
    expect(l.columns).toEqual(["minmax(0, 1fr)", "minmax(0, 1fr)"]);
    expect(l.notes).toEqual([]);
  });

  it("reads options, spans, empty cells and sections", () => {
    const l = parseLayout("title Monday\ncolumns 2 300px\ngap wide\nheight screen\nlook split\nplan.self | todo.self\nplan.self | budget.self#Totals // money\n. | budget.self#Totals");
    expect(l.title).toBe("Monday");
    expect(l.columns).toEqual(["minmax(0, 2fr)", "300px"]);
    expect(l.gap).toBe("32px");
    expect(l.height).toBe("85vh");
    expect(l.look).toBe("split");
    const plan = l.cells.find((c) => c.path === "plan.self");
    expect(plan).toMatchObject({ row: 1, col: 1, rowEnd: 3, colEnd: 2 });
    const budget = l.cells.find((c) => c.path === "budget.self");
    expect(budget).toMatchObject({ fragment: "Totals", row: 2, rowEnd: 4 });
    expect(l.areas[2]?.split(" ")[0]).toBe(".");
  });

  it("does not merge cells that are not a rectangle, and says so", () => {
    const l = parseLayout("a.self | b.self\nb.self | b.self\nc.self | c.self");
    expect(l.cells.filter((c) => c.path === "b.self")).toHaveLength(3);
    expect(l.notes[0]).toContain("rectangle");
    expect(parseLayout("columns 1fr").notes[0]).toContain("No documents");
    expect(parseLayout("look fancy\na.self").notes[0]).toContain("look");
    expect(parseLayout("columns 3\na.self").columns).toHaveLength(1);
  });

  it("finds a section by heading text or id", () => {
    const root = document.createElement("div");
    root.innerHTML = "<h1>Plan</h1><p>a</p><h2 id=\"totals\">Totals</h2><p>b</p><h3>Sub</h3><p>c</p><h2>Next</h2><p>d</p>";
    expect(sectionOf(root, "Totals")?.map((e) => e.textContent)).toEqual(["Totals", "b", "Sub", "c"]);
    expect(sectionOf(root, "totals")?.length).toBe(4);
    expect(sectionOf(root, "missing")).toBeNull();
  });

  it("draws cells with each document's title, content and an Open button", async () => {
    const opened: string[] = [];
    const host: PluginHost = {
      loadDocument: async (_el, path) => (path === "gone.self" ? null : { key: path, title: path.toUpperCase(), html: `<h1>${path}</h1><h2>Totals</h2><p>42</p>`, css: ".x { color: red }", classes: "self-s-paper" }),
      openDocument: (key) => opened.push(key),
    };
    const el = document.createElement("pre");
    el.textContent = "a.self | b.self#Totals\ngone.self | gone.self";
    document.body.append(el);
    void createLayoutClient(host).hydrate(el, { name: "layout", root: document.body, warnOnce: () => undefined });
    await new Promise((r) => setTimeout(r, 0));
    const cells = el.querySelectorAll(".selfp-layout-cell");
    expect(cells).toHaveLength(3);
    expect(cells[0]?.querySelector(".selfp-layout-title")?.textContent).toBe("A.SELF");
    expect(cells[1]?.querySelector(".selfp-layout-doc")?.textContent).toBe("Totals42");
    expect(cells[2]?.textContent).toContain("There is no gone.self");
    (cells[0]?.querySelector(".selfp-layout-open") as HTMLButtonElement).click();
    expect(opened).toEqual(["a.self"]);
  });
});

describe("scoped CSS", () => {
  it("puts selectors inside a scope, the page's roots becoming the scope", async () => {
    const { scopeSelector } = await import("../src/client/css-scope.js");
    const S = "[data-s]";
    expect(scopeSelector("h1, p a", S)).toBe("[data-s] h1, [data-s] p a");
    expect(scopeSelector(":root", S)).toBe(S);
    expect(scopeSelector(".self-doc", S)).toBe(S);
    expect(scopeSelector("html body .self-doc h2", S)).toBe("[data-s] h2");
    expect(scopeSelector(".self-doc.self-s-dark h1", S)).toBe("[data-s].self-s-dark h1");
    expect(scopeSelector(".self-doc > p", S)).toBe("[data-s] > p");
    expect(scopeSelector(".self-docs p", S)).toBe("[data-s] .self-docs p");
  });

  it("keeps a document's palette and class rules (`:where(.self-doc, .self-palette) .NAME`) on the embedded page", async () => {
    const { scopeSelector } = await import("../src/client/css-scope.js");
    const S = "[data-s]";
    expect(scopeSelector(":where(.self-doc, .self-palette) .facts", S)).toBe("[data-s] .facts");
    expect(scopeSelector(":where(.self-doc, .self-palette)", S)).toBe(S);
    expect(scopeSelector(":is(.self-doc) > p, h1", S)).toBe("[data-s] > p, [data-s] h1");
    // A comma inside brackets does not cut the list.
    expect(scopeSelector(":is(h1, h2) a, [title='a,b'] p", S)).toBe("[data-s] :is(h1, h2) a, [data-s] [title='a,b'] p");
    expect(scopeSelector(":where(.self-doc, .card) p", S)).toBe("[data-s] :where(.self-doc, .card) p");
    expect(scopeSelector(":where(.self-docs) p", S)).toBe("[data-s] :where(.self-docs) p");
  });

  it("keeps a shorthand written with var() and a longhand after it as written", async () => {
    const { scopeCss } = await import("../src/client/css-scope.js");
    const css = ".a { font: 600 1.1em/1.2 var(--f); /* bold */ font-weight: 700 }\n@media (min-width: 1px) { .b > p, .c { margin: 0; font: var(--g); font-size: 2em } }\n.d { font: var(--f) }";
    // What Chrome's CSSOM makes of it: the shorthand cannot be written back, its longhands read empty.
    const lost = "font-style: ; font-size: ; line-height: ; font-family: ;";
    class ChromeSheet {
      cssRules: unknown[] = [];
      replaceSync(text: string): void {
        const one = /^(.+) \{\}$/s.exec(text);
        if (one) {
          this.cssRules = [{ selectorText: (one[1] ?? "").trim().replace(/\s+/g, " "), style: { cssText: "" } }];
          return;
        }
        expect(text).toBe(css);
        const media = { selectorText: ".b > p, .c", style: { cssText: `margin: 0px; ${lost} font-weight: ; font-size: 2em;` } };
        this.cssRules = [
          { selectorText: ".a", style: { cssText: `${lost} font-weight: 700;` } },
          { conditionText: "(min-width: 1px)", cssRules: [media], cssText: "@media (min-width: 1px) { … }" },
          { selectorText: ".d", style: { cssText: "font: var(--f);" } },
        ];
      }
    }
    const doc = { defaultView: { CSSStyleSheet: ChromeSheet } } as unknown as Document;
    expect(scopeCss(css, "#x", doc).css).toBe(
      "#x .a { font: 600 1.1em/1.2 var(--f); font-weight: 700 }\n@media (min-width: 1px) {\n#x .b > p, #x .c { margin: 0; font: var(--g); font-size: 2em }\n}\n#x .d { font: var(--f) }",
    );
    // The rules as written still go through the safe filter.
    const unsafe = ".a { font: var(--f); background: url(https://x.example/a.png); font-weight: 700 }";
    class UnsafeSheet extends ChromeSheet {
      override replaceSync(text: string): void {
        if (text === unsafe) this.cssRules = [{ selectorText: ".a", style: { cssText: `${lost} font-weight: 700;` } }];
        else super.replaceSync(text);
      }
    }
    const out = scopeCss(unsafe, "#x", { defaultView: { CSSStyleSheet: UnsafeSheet } } as unknown as Document, true);
    expect(out.css).toBe("#x .a { font: var(--f); font-weight: 700 }");
    expect(out.dropped).toEqual(["background in .a"]);
    // The real parser of the tests' page gives the same rule, whatever it serialises.
    const real = scopeCss(".a { font: 600 1em/1.2 var(--f); font-weight: 700 }", "#x", document).css;
    expect(real).toMatch(/var\(--f\)/);
    expect(real).toContain("font-weight: 700");
  });

  it("reads the rules as written: comments, strings and nested rules", async () => {
    const { writtenRules } = await import("../src/client/css-scope.js");
    const css = '/* a } { */ .a { content: "}{"; color: red; .x { color: blue } margin: 0 }\n@font-face { font-family: X }\n@media print { .b { color: green } }\n.c{}';
    expect(writtenRules(css)).toEqual([
      { prelude: ".a", body: ' content: "}{"; color: red; margin: 0 ' },
      { prelude: ".b", body: " color: green " },
      { prelude: ".c", body: "" },
    ]);
  });
});

describe("style declarations", () => {
  it("splits on semicolons outside brackets and quotes", async () => {
    const { splitDeclarations } = await import("../src/client/css-scope.js");
    expect(splitDeclarations('background: var(--a) linear-gradient(red, blue); content: "a;b"; color: red;')).toEqual(["background: var(--a) linear-gradient(red, blue)", 'content: "a;b"', "color: red"]);
  });
});
