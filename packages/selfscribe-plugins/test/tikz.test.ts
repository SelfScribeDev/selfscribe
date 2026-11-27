// @vitest-environment happy-dom
// The tikz plugin: TeX scanning, the parser, xcolor, geometry and the SVG it draws.

import { afterEach, describe, expect, it } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { createTikzClient, readCssColor, skippedNote } from "../src/client/tikz.js";
import { contrast, css, cssOf, forPage, newColorCtx, parsePaint, rgbHex, rgbOf, scanColorDefs, type RGB } from "../src/client/tikz/color.js";
import { anchorPoint, buildScene, type NodeG, type PathG } from "../src/client/tikz/geometry.js";
import { dim, evalExpr, findClose, parseOpts, PT, splitTop } from "../src/client/tikz/lex.js";
import { parseCoord, parsePath, parseTikz, type Picture } from "../src/client/tikz/parser.js";
import { applyOpts, baseState, parseArrowKey } from "../src/client/tikz/styles.js";
import { layoutText } from "../src/client/tikz/text.js";
import { tikz } from "../src/index.js";

const ctx: HydrateContext = { name: "tikz", root: document, warnOnce: () => undefined };

function marked(text: string): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "tikz");
  el.textContent = text;
  document.body.append(el);
  return el;
}

function pic(src: string): Picture {
  const r = parseTikz(src);
  if (!r.ok) throw new Error(r.message);
  return r.pic;
}

function scene(src: string) {
  const p = pic(src);
  const colorCtx = newColorCtx(null, false);
  for (const d of p.defs) scanColorDefs(d, colorCtx);
  return buildScene(p, { colorCtx });
}

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("tikz lexer and pgfkeys", () => {
  it("finds closing groups past nested ones, escapes and comments", () => {
    expect(findClose("{a{b}c}d", 0)).toBe(6);
    expect(findClose("{a\\}b}", 0)).toBe(5);
    expect(findClose("[x={a]b}]", 0)).toBe(8);
    expect(findClose("{a % }\n}", 0)).toBe(7);
    expect(findClose("{open", 0)).toBe(-1);
  });

  it("splits option lists at top-level commas only", () => {
    expect(parseOpts("draw=red!50, thick, label={[blue]above:A, B}, shift={(1,2)}")).toEqual([
      { k: "draw", v: "red!50" },
      { k: "thick" },
      { k: "label", v: "{[blue]above:A, B}" },
      { k: "shift", v: "{(1,2)}" },
    ]);
    expect(parseOpts("  fill = blue ,% a comment\n  very thick ")).toEqual([{ k: "fill", v: "blue" }, { k: "very thick" }]);
    expect(splitTop("(a,b),c", ",")).toEqual(["(a,b)", "c"]);
  });

  it("reads TeX lengths into cm and does arithmetic without eval", () => {
    close(dim("2pt"), 2 * PT);
    close(dim("1in"), 2.54);
    close(dim("5mm"), 0.5);
    close(dim("3"), 3);
    close(dim("3", "pt"), 3 * PT);
    close(dim("{2*sin(30)}"), 1);
    close(dim("1cm+2mm"), 1.2);
    close(evalExpr("sin(\\x r)", { "\\x": Math.PI / 2 }), 1);
    close(evalExpr("2^3 - -1"), 9);
    expect(evalExpr("alert(1)")).toBeNaN();
    expect(evalExpr("constructor")).toBeNaN();
    expect(dim("1+")).toBeNaN();
  });

  it("resolves styles, line widths, dashes and arrows", () => {
    const st = applyOpts(parseOpts("my/.style={draw=red, very thick}, my, dashed, ->"), baseState(), { reg: new Map(), colorCtx: newColorCtx(null, false) });
    expect(st.draw).toBe("red");
    close(st.lw, 1.2 * PT);
    expect(st.dash).toEqual([3, 3]);
    expect(st.arrows?.end.map((t) => t.name)).toEqual([">"]);
    expect(parseArrowKey("<->")?.start.map((t) => t.name)).toEqual(["<"]);
    expect(parseArrowKey("-{Stealth[length=3mm]}")?.end[0]).toEqual({ name: "Stealth", o: { length: "3mm" } });
    expect(parseArrowKey("draw=red")).toBeNull();
  });
});

describe("tikz parser", () => {
  it("reads coordinates: absolute, relative, polar, anchors and perpendiculars", () => {
    expect(parseCoord("1, 2.5")).toMatchObject({ type: "xy", x: 1, y: 2.5, rel: "" });
    expect(parseCoord("10mm,-1pt", "++")).toMatchObject({ type: "xy", rel: "++" });
    expect(parseCoord("30:2cm")).toEqual({ type: "polar", a: 30, r: 2, rel: "" });
    expect(parseCoord("a.north east")).toEqual({ type: "node", name: "a", anchor: "north east", rel: "" });
    expect(parseCoord("a |- b.south")).toMatchObject({ type: "perp", op: "|-", a: { name: "a" }, b: { name: "b", anchor: "south" } });
    expect(parseCoord("$(a)!0.5!(b)$")).toMatchObject({ type: "calc" });
  });

  it("reads paths with operations, nodes on the path and cycles", () => {
    const p = parsePath("[->, thick] (0,0) -- ++(1,0) node[above] {x} |- (a) to[bend left] (b) circle (2pt) -- cycle");
    expect(p?.opts).toEqual([{ k: "->" }, { k: "thick" }]);
    expect(p?.els.map((e) => (e.t === "op" ? e.op : e.t))).toEqual(["c", "--", "c", "node", "|-", "c", "to", "c", "circle", "--", "cycle"]);
    expect(parsePath("(0,0) foo (1,1)")).toBeNull();
  });

  it("takes a bare body, an environment or a whole document", () => {
    expect(pic("\\draw (0,0) -- (1,1);").items).toHaveLength(1);
    const env = pic("\\begin{tikzpicture}[scale=2, >=Stealth]\n\\node (a) at (0,0) {A};\n\\end{tikzpicture}");
    expect(env.picOpts).toEqual([{ k: "scale", v: "2" }, { k: ">", v: "Stealth" }]);
    expect(env.items[0]).toMatchObject({ kind: "node", name: "a", text: "A", line: 2 });
    const full = pic("\\documentclass{standalone}\n\\usepackage{tikz}\n\\definecolor{sea}{HTML}{006699}\n\\begin{document}\n\\begin{tikzpicture}\n\\fill[sea] (0,0) circle (1);\n\\end{tikzpicture}\n\\end{document}");
    expect(full.items).toHaveLength(1);
    expect(full.defs.join("\n")).toContain("\\definecolor{sea}");
  });

  it("reads \\draw, \\fill, nodes, coordinates and scopes", () => {
    const p = pic("\\coordinate (c) at (1,2);\n\\begin{scope}[xshift=1cm]\n\\fill[red] (c) rectangle +(1,1);\n\\end{scope}\n\\node[draw, circle] (n) at (3,0) {$x^2$};");
    expect(p.items.map((i) => i.kind)).toEqual(["coordinate", "path", "node"]);
    expect(p.items[1]).toMatchObject({ kind: "path", cmd: "fill", scope: 0 });
    expect(p.scopes[0]?.opts).toEqual([{ k: "xshift", v: "1cm" }]);
  });

  it("lists what it skips, with lines, and keeps going", () => {
    const p = pic("\\draw (0,0) -- (1,0);\n\\foreach \\x in {1,2,3} {\\draw (\\x,0) circle (1pt);}\n\\matrix {a \\\\ b \\\\};\n\\draw (0,0) -- (0,1);");
    expect(p.items).toHaveLength(2);
    expect(p.skipped).toEqual([
      { what: "\\foreach", line: 2 },
      { what: "\\matrix", line: 3 },
    ]);
    expect(skippedNote(p.skipped)).toBe("Not drawn: \\foreach (line 2), \\matrix (line 3).");
  });

  it("gives real syntax errors with their line", () => {
    expect(parseTikz("\\draw (0,0) -- (1,1);\n\\draw (0,0) -- (2,2)\n")).toEqual({ ok: false, message: expect.stringContaining("no closing ;"), line: 2 });
    expect(parseTikz("\\begin{tikzpicture}\n\\draw (0,0);")).toMatchObject({ ok: false, line: 1 });
    expect(parseTikz("\n\\begin{scope}\n\\draw (0,0);")).toMatchObject({ ok: false, line: 2 });
  });
});

describe("tikz colours (xcolor)", () => {
  it("mixes exactly as xcolor does", () => {
    expect(rgbOf("blue!80!black")).toEqual([0, 0, 0.8]);
    expect(rgbHex(rgbOf("blue!80!black") ?? [])).toBe("#0000cc");
    expect(rgbOf("red!50")).toEqual([1, 0.5, 0.5]);
    expect(rgbOf("-red")).toEqual([0, 1, 1]);
    expect(rgbOf("orange!50!blue")).toEqual([0.5, 0.25, 0.5]);
    // green!30!black is [0, 0.3, 0]; !50 then mixes that half and half with white.
    expect(rgbHex(rgbOf("green!30!black!50") ?? [])).toBe("#80a680");
    expect(rgbOf("{rgb,255:red,255;green,0;blue,51}")).toEqual([1, 0, 0.2]);
    expect(rgbHex(rgbOf("ForestGreen") ?? [])).toBe("#009b55");
    expect(rgbOf("nonsense")).toBeNull();
  });

  it("reads \\definecolor and \\colorlet", () => {
    const c = newColorCtx(null, false);
    scanColorDefs("\\definecolor{sea}{RGB}{0,102,204}\n\\colorlet{light}{sea!50}", c);
    expect(rgbHex(rgbOf("light", c) ?? [])).toBe("#80b3e6");
  });

  it("maps black and white to the page's colours in the auto theme", () => {
    const live = newColorCtx(null, true);
    expect(cssOf(parsePaint("black", live)!)).toBe("currentColor");
    expect(cssOf(parsePaint("white", live)!)).toBe("var(--selfp-bg,Canvas)");
    expect(cssOf(parsePaint("blue!20", live)!)).toBe("color-mix(in srgb,#0000ff 20%,var(--selfp-bg,Canvas))");
    expect(cssOf(parsePaint("red", live)!)).toBe("#ff0000");
  });
});

describe("tikz colours on a dark page", () => {
  const dark: RGB = [0x1e / 255, 0x1f / 255, 0x24 / 255];
  const light: RGB = [1, 1, 1];
  const onPage = (bg: RGB, fg: RGB) => {
    const c = newColorCtx(null, true);
    c.page = { fg, bg };
    return c;
  };
  const rgb = (hex: string | null) => [1, 3, 5].map((i) => parseInt((hex ?? "").slice(i, i + 2), 16) / 255);

  it("lifts dark lines and text to 4.5:1 and keeps their hue", () => {
    const c = onPage(dark, [0.9, 0.9, 0.9]);
    for (const expr of ["blue!70!black", "red", "blue", "black!80", "ForestGreen", "purple"]) {
      const out = rgb(css(expr, c, null, "line"));
      expect(contrast(out, dark), expr).toBeGreaterThanOrEqual(4.5);
    }
    const blue = rgb(css("blue!70!black", c, null, "line"));
    expect(blue[2]).toBeGreaterThan(blue[0] ?? 1);
    expect(blue[2]).toBeGreaterThan(blue[1] ?? 1);
    // A faint tint line (a grid) keeps about the contrast it had on white, not 4.5:1.
    const grid = contrast(rgb(css("gray!40", c, null, "line")), dark);
    expect(grid).toBeGreaterThan(1.2);
    expect(grid).toBeLessThan(2.5);
    // Colours that are already light enough are left alone.
    expect(css("yellow", c, null, "line")).toBe("#ffff00");
  });

  it("keeps tints subtle and lifts solid dark fills only to 3:1", () => {
    const c = onPage(dark, [0.9, 0.9, 0.9]);
    const tint = rgb(css("blue!15", c, null, "fill"));
    expect(contrast(tint, dark)).toBeLessThan(1.5);
    const dot = rgb(css("blue!70!black", c, null, "fill"));
    expect(contrast(dot, dark)).toBeGreaterThanOrEqual(3);
    expect(contrast(dot, dark)).toBeLessThan(4.5);
  });

  it("changes nothing on a light page", () => {
    const c = onPage(light, [0, 0, 0]);
    expect(css("blue!70!black", c, null, "line")).toBe("#0000b3");
    expect(css("blue!15", c, null, "fill")).toBe("#d9d9ff");
    expect(forPage([0, 0, 0.7], light, "line")).toEqual([0, 0, 0.7]);
  });

  it("draws with lifted colours when the page around it is dark", () => {
    document.body.setAttribute("style", "background-color: rgb(30, 31, 36); color: rgb(230, 230, 230)");
    const el = marked("\\draw[blue!70!black] (0,0) -- (1,0);\n\\fill[blue!15] (0,0) rectangle (1,1);");
    createTikzClient().hydrate(el, ctx);
    document.body.removeAttribute("style");
    const [line, area] = Array.from(el.querySelectorAll("path"));
    expect(contrast(rgb(line?.getAttribute("stroke") ?? null), dark)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(area?.getAttribute("fill") ?? null), dark)).toBeLessThan(1.5);
  });

  it("reads the page's colours when hydrated before it is in the page, and redraws once it is", () => {
    // A stand-in IntersectionObserver whose callback the test fires by hand.
    const seen: (() => void)[] = [];
    const real = window.IntersectionObserver;
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      constructor(private cb: () => void) {}
      observe() {
        seen.push(this.cb);
      }
      disconnect() {}
    };
    try {
      document.body.setAttribute("style", "background-color: rgb(30, 31, 36); color: rgb(230, 230, 230)");
      const el = document.createElement("pre");
      el.textContent = "\\draw[blue!70!black] (0,0) -- (1,0);";
      const holder = document.createElement("div");
      holder.append(el);
      createTikzClient().hydrate(el, ctx);
      const stroke = () => el.querySelector("path")?.getAttribute("stroke") ?? null;
      // Detached: the body's dark background is used, so the line is already lifted.
      expect(contrast(rgb(stroke()), dark)).toBeGreaterThanOrEqual(4.5);
      // Attached inside a light box: redrawn against it, where nothing is lifted.
      holder.setAttribute("style", "background-color: rgb(255, 255, 255); color: rgb(0, 0, 0)");
      document.body.append(holder);
      expect(seen).toHaveLength(1);
      seen[0]?.();
      expect(stroke()).toBe("#0000b3");
    } finally {
      (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = real;
      document.body.removeAttribute("style");
    }
  });

  it("reads computed CSS colours", () => {
    expect(readCssColor("rgb(30, 31, 36)")).toEqual([30 / 255, 31 / 255, 36 / 255]);
    expect(readCssColor("rgba(0, 0, 0, 0)")).toBeNull();
    expect(readCssColor("color(srgb 0.1 0.2 0.3)")).toEqual([0.1, 0.2, 0.3]);
  });
});

describe("tikz geometry", () => {
  it("places anchors on a node's border", () => {
    const sc = scene("\\node[draw, minimum width=2cm, minimum height=1cm, outer sep=0] (a) at (1,1) {};");
    const a = sc.nodes.get("a") as NodeG;
    expect(anchorPoint(a, "north")).toEqual({ x: 1, y: 1.5 });
    expect(anchorPoint(a, "south west")).toEqual({ x: 0, y: 0.5 });
    const east = anchorPoint(a, "0");
    close(east?.x ?? 0, 2);
    const circ = scene("\\node[circle, draw, minimum size=2cm, outer sep=0] (c) at (0,0) {};").nodes.get("c") as NodeG;
    const ne = anchorPoint(circ, "north east");
    close(ne?.x ?? 0, Math.SQRT1_2);
    close(ne?.y ?? 0, Math.SQRT1_2);
  });

  it("routes |- and -| through a corner, and clips lines at node borders", () => {
    const route = scene("\\draw (0,0) |- (2,3);").items[0]?.geom as PathG;
    expect(route.subpaths[0]?.pieces).toEqual([
      { k: "L", a: { x: 0, y: 0 }, b: { x: 0, y: 3 } },
      { k: "L", a: { x: 0, y: 3 }, b: { x: 2, y: 3 } },
    ]);
    const sc = scene("\\node[draw, minimum size=1cm, inner sep=0, outer sep=0] (a) at (0,0) {};\n\\node[draw, minimum size=1cm, inner sep=0, outer sep=0] (b) at (4,0) {};\n\\draw (a) -- (b);");
    const piece = (sc.items[2]?.geom as PathG).subpaths[0]?.pieces[0];
    close(piece?.a.x ?? 0, 0.5);
    close(piece?.b.x ?? 0, 3.5);
    close(piece?.b.y ?? 1, 0);
  });

  it("follows relative, polar and named coordinates", () => {
    const g = scene("\\coordinate (m) at (5,5);\n\\draw (1,1) -- ++(1,0) -- +(0,1) -- ++(1,0) -- (90:2) -- (m);").items[0]?.geom as PathG;
    const ends = g.subpaths[0]?.pieces.map((p) => p.b) ?? [];
    expect(ends[0]).toEqual({ x: 2, y: 1 });
    expect(ends[1]).toEqual({ x: 2, y: 2 });
    expect(ends[2]).toEqual({ x: 3, y: 1 });
    close(ends[3]?.x ?? 1, 0);
    close(ends[3]?.y ?? 0, 2);
    expect(ends[4]).toEqual({ x: 5, y: 5 });
  });

  it("positions nodes with right=of and scales the picture", () => {
    const sc = scene("\\begin{tikzpicture}[node distance=1cm, scale=2]\n\\node[minimum size=1cm, inner sep=0, outer sep=0] (a) at (1,0) {};\n\\node[minimum size=1cm, inner sep=0, outer sep=0, right=of a] (b) {};\n\\end{tikzpicture}");
    expect((sc.nodes.get("a") as NodeG).cx).toBe(2);
    close((sc.nodes.get("b") as NodeG).cx, 2 + 0.5 + 1 + 0.5);
  });

  it("puts arrow tips at the ends and shortens the line under them", () => {
    const g = scene("\\draw[->] (0,0) -- (2,0);").items[0]?.geom as PathG;
    expect(g.ends).toHaveLength(1);
    expect(g.ends[0]?.at).toEqual({ x: 2, y: 0 });
    expect(g.subpaths[0]?.pieces[0]?.b.x).toBeLessThan(2);
  });

  it("lays out node text with line breaks and sizes", () => {
    const lay = layoutText("One\\\\\\textbf{Two} $x^2$", { fam: "rm", series: "m", shape: "n", size: 10, bskip: 12, sc: false });
    expect(lay.lines).toHaveLength(2);
    expect(lay.lines[1]?.runs.filter((r) => r.t === "txt").map((r) => r.s)).toEqual(["Two", "x", "2"]);
    expect(lay.lines[1]?.runs.find((r) => r.s === "Two")?.f?.series).toBe("b");
  });
});

describe("tikz plugin", () => {
  it("draws an <svg> with the node text", () => {
    const el = marked("\\begin{tikzpicture}\n\\node[draw] (a) {Harbour};\n\\draw[->] (a) -- ++(2,0) node[right] {Ferry};\n\\end{tikzpicture}");
    createTikzClient().hydrate(el, ctx);
    const svg = el.querySelector("svg");
    expect(svg).not.toBeNull();
    const texts = Array.from(el.querySelectorAll("text")).map((t) => t.textContent);
    expect(texts).toEqual(["Harbour", "Ferry"]);
    expect(Number(svg?.getAttribute("width"))).toBeGreaterThan(90);
    expect(el.querySelector(".selfp-tikz-note")).toBeNull();
    // Black follows the page: the default stroke is currentColor.
    expect(el.querySelector("rect")?.getAttribute("stroke")).toBe("currentColor");
  });

  it("shows a quiet note for what it skipped", () => {
    const el = marked("\\draw (0,0) -- (1,1);\n\\foreach \\i in {1,2} \\draw (\\i,0) circle (2pt);");
    createTikzClient().hydrate(el, ctx);
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.querySelector(".selfp-tikz-note")?.textContent).toBe("Not drawn: \\foreach (line 2).");
  });

  it("shows the error card with the line for a syntax error", () => {
    const el = marked("\\draw (0,0) -- (1,1);\n\\node at (0,0) {A}\n");
    createTikzClient().hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain("Line 2:");
    expect(el.querySelector(".selfp-line-bad")?.textContent).toBe("\\node at (0,0) {A}");
  });

  it("never turns node text into markup", () => {
    const el = marked('\\node {<img src=x onerror="alert(1)"> \\textbf{<script>x()</script>}};\n\\node[draw=<b>] at (2,0) {<svg onload=alert(2)>};');
    createTikzClient().hydrate(el, ctx);
    expect(el.querySelector("img, script, b, svg svg")).toBeNull();
    const texts = Array.from(el.querySelectorAll("text")).map((t) => t.textContent ?? "");
    expect(texts.join(" ")).toContain('<img src=x onerror="alert(1)">');
    expect(texts.join(" ")).toContain("<script>x()</script>");
    for (const node of Array.from(el.querySelectorAll("*"))) {
      for (const a of Array.from(node.attributes)) expect(a.name.toLowerCase().startsWith("on")).toBe(false);
    }
  });

  it("draws with a fixed diagram theme when one is chosen", () => {
    const el = marked("\\draw (0,0) -- (1,0);");
    createTikzClient({ theme: "nord" }).hydrate(el, ctx);
    expect(el.querySelector("path")?.getAttribute("stroke")).toBe("#eceff4");
    expect(el.querySelector(".selfp-tikz-canvas")?.getAttribute("style")).toContain("#2e3440");
  });

  it("renders every catalog example without a note", () => {
    for (const ex of tikz.examples) {
      const body = ex.body.replace(/^```tikz\n|\n```$/g, "");
      const el = marked(body);
      createTikzClient().hydrate(el, ctx);
      expect(el.querySelector("svg"), ex.title).not.toBeNull();
      expect(el.querySelector(".selfp-tikz-note, .selfp-card"), ex.title).toBeNull();
    }
  });
});
