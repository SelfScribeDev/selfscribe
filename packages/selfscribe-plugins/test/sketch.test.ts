// @vitest-environment happy-dom
// `sketch` (D248): the text of a drawing, the picture, and drawing on it in place.

import { beforeEach, describe, expect, it } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import { boxOf, hits, itemLine, moved, parseSketch, simplify, sketchText, wrap } from "../src/client/sketch-parse.js";
import { createSketchClient, drawSketch, penPath, signedOn } from "../src/client/sketch.js";
import { forgetSketchEditors, locateSketch, stamp } from "../src/client/sketch-editor.js";

const NAPKIN = ["size 560x260", 'box 30,40 150x70 "Quay" blue', "arrow 180,75 380,75", "pen orange 4: 200,120 226,138 254,128", 'note 210,160 "Two sailings\\nin winter"', 'text 30,230 "Ferry plan" grey'].join("\n");

describe("sketch: the text", () => {
  it("reads every kind of thing, and writes the same text back", () => {
    const { sketch, errors } = parseSketch(NAPKIN);
    expect(errors).toEqual([]);
    expect([sketch.w, sketch.h]).toEqual([560, 260]);
    expect(sketch.items.map((i) => i.kind)).toEqual(["box", "arrow", "pen", "note", "text"]);
    expect(sketch.items[0]).toMatchObject({ at: { x: 30, y: 40 }, w: 150, h: 70, text: "Quay", tone: "blue", width: 2 });
    expect(sketch.items[2]).toMatchObject({ tone: "orange", width: 4, pts: [{ x: 200, y: 120 }, { x: 226, y: 138 }, { x: 254, y: 128 }] });
    expect(sketch.items[3]).toMatchObject({ text: "Two sailings\nin winter", tone: "yellow" });
    expect(sketchText(sketch)).toBe(NAPKIN);
  });

  it("says what is wrong with a line in plain words, draws the rest, and keeps the line", () => {
    const { sketch, errors } = parseSketch("line 0,0 10,10\nblob 3\nbox 1,1 nope\npen: 1,1 2,2\n# mine\nline 0,0 9,9 pink");
    expect(sketch.items.map((i) => i.kind)).toEqual(["line", "pen"]);
    expect(errors).toEqual([
      { line: 2, message: '"blob" is not something a sketch draws: write pen, line, arrow, box, oval, note or text' },
      { line: 3, message: "a box has a place and a size, like box 40,40 160x80" },
      { line: 6, message: '"pink" is not a colour or a width: the colours are ink, red, orange, yellow, green, blue, purple, grey' },
    ]);
    const again = sketchText(sketch);
    for (const kept of ["blob 3", "box 1,1 nope", "# mine", "line 0,0 9,9 pink"]) expect(again).toContain(kept);
  });

  it("is a signature with set mode=signature: its own size, a name and when it was signed", () => {
    const { sketch, errors } = parseSketch('set mode=signature\nname "Ada Lovelace"\npen 3: 30,90 60,70 90,95\nsigned 2026-11-21 14:05');
    expect(errors).toEqual([]);
    expect(sketch).toMatchObject({ mode: "signature", w: 420, h: 150, name: "Ada Lovelace", signed: "2026-11-21 14:05" });
    expect(sketchText(sketch)).toBe('set mode=signature\nname "Ada Lovelace"\npen 3: 30,90 60,70 90,95\nsigned 2026-11-21 14:05');
    expect(signedOn("2026-11-21 14:05")).toBe("21 Nov 2026");
    expect(stamp(new Date(2026, 10, 21, 14, 5))).toBe("2026-11-21 14:05");
  });

  it("keeps a drawn line short: points it does not need are taken out", () => {
    const straight = Array.from({ length: 50 }, (_, i) => ({ x: i * 2 + 0.3, y: 10 + (i % 2) * 0.4 }));
    expect(simplify(straight)).toEqual([{ x: 0, y: 10 }, { x: 98, y: 10 }]);
    const corner = simplify([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 10, y: 10 }]);
    expect(corner).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
    expect(itemLine({ kind: "pen", pts: corner, tone: "ink", width: 2 })).toBe("pen: 0,0 10,0 10,10");
  });

  it("finds a thing under a place, and moves it", () => {
    const { sketch } = parseSketch(NAPKIN);
    const [box, arrow, pen, note] = sketch.items;
    expect(hits(arrow!, { x: 280, y: 78 })).toBe(true);
    expect(hits(arrow!, { x: 280, y: 110 })).toBe(false);
    expect(hits(pen!, { x: 213, y: 129 })).toBe(true);
    expect(hits(box!, { x: 100, y: 75 })).toBe(true);
    expect(hits(note!, { x: 250, y: 190 })).toBe(true);
    expect(boxOf(note!)).toMatchObject({ x: 210, y: 160, w: 150 });
    expect(itemLine(moved(arrow!, 10, -5))).toBe("arrow 190,70 390,70");
    expect(wrap("Two sailings a day in winter", 12)).toEqual(["Two sailings", "a day in", "winter"]);
  });
});

describe("sketch: the picture", () => {
  it("draws each thing, and a problem under it", () => {
    const el = document.createElement("div");
    drawSketch(document, el, `${NAPKIN}\nblob`);
    const svg = el.querySelector("svg.selfp-sk-svg");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 560 260");
    expect(el.querySelectorAll(".selfp-sk-item").length).toBe(5);
    expect(el.querySelector(".is-note")?.textContent).toBe("Two sailingsin winter");
    expect(el.querySelector(".is-box.selfp-sk-blue rect")).not.toBeNull();
    expect(el.textContent).toContain("Line 7");
    expect(penPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])).toBe("M0 0Q10 0 10 5L10 10");
  });

  it("draws a signature's line, name and date", () => {
    const el = document.createElement("div");
    drawSketch(document, el, 'set mode=signature\nname "Ada Lovelace"\npen 3: 30,90 60,70\nsigned 2026-11-21 14:05');
    expect(el.querySelector("svg")?.getAttribute("aria-label")).toBe("Signature of Ada Lovelace, signed 21 Nov 2026");
    expect(el.querySelector(".selfp-sk-under")?.textContent).toBe("Ada Lovelace · Signed 21 Nov 2026");
  });
});

/** A page of one document, drawn again after every accepted change, as the editor does. */
function page(text: string): { root: HTMLElement; text: () => string; block: () => Element; settle: () => Promise<void> } {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  const client = createSketchClient();
  let doc = text;
  const edits: EditHost = {
    read: async () => doc,
    propose: async (_el: Element, r: EditRequest) => {
      const bytes = new TextEncoder().encode(doc);
      const dec = new TextDecoder();
      const c = r.changes[0]!;
      if (dec.decode(bytes.slice(c.from, c.to)) !== c.expect) return false;
      doc = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
      draw();
      return true;
    },
  };
  const draw = (): void => {
    const m = /```sketch\n([\s\S]*?)```/.exec(doc);
    const el = document.createElement("div");
    el.setAttribute("data-self-plugin", "sketch");
    el.textContent = (m?.[1] ?? "").replace(/\n$/, "");
    root.replaceChildren(el);
    void client.hydrate(el, { name: "sketch", root, warnOnce: () => undefined, edits } as HydrateContext);
  };
  draw();
  return { root, text: () => doc, block: () => root.firstElementChild as Element, settle: () => new Promise((r) => setTimeout(r, 0)) };
}

const pointer = (el: Element, type: string, x: number, y: number): void => {
  const E = (window as unknown as { PointerEvent?: typeof PointerEvent }).PointerEvent ?? MouseEvent;
  el.dispatchEvent(new E(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true } as PointerEventInit));
};

/** happy-dom lays nothing out: the picture is given a box the size of the sketch. */
const sized = (svg: Element, w: number, h: number): void => {
  (svg as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h, x: 0, y: 0 });
};

describe("sketch: drawing in place", () => {
  beforeEach(() => forgetSketchEditors());

  it("locates a block by its text, and an empty one by its fence", () => {
    expect(locateSketch("a\n```sketch\nline 0,0 1,1\n```\n", "line 0,0 1,1")).toEqual({ from: 12, to: 24 });
    expect(locateSketch("a\n```sketch\n```\n", "")).toEqual({ from: 12, to: 12 });
  });

  it("writes a pen stroke as one line of the text, and keeps its tools open when the page is drawn again", async () => {
    const p = page("# Plan\n\n```sketch\nsize 200x100\n```\n");
    (p.block().querySelector('[data-testid="sketch-draw"]') as HTMLElement).click();
    expect(p.block().querySelector(".selfp-ske.is-editing")).not.toBeNull();
    const svg = p.block().querySelector("svg.selfp-sk-svg")!;
    sized(svg, 200, 100);
    pointer(svg, "pointerdown", 10, 10);
    pointer(svg, "pointermove", 50, 10);
    pointer(svg, "pointermove", 50, 60);
    pointer(svg, "pointerup", 50, 60);
    await p.settle();
    expect(p.text()).toBe("# Plan\n\n```sketch\nsize 200x100\npen: 10,10 50,10 50,60\n```\n");
    // The page was drawn again from the new text: the same tools are on the new element.
    expect(p.block().querySelector(".selfp-ske.is-editing")).not.toBeNull();
    expect(p.block().querySelectorAll(".selfp-sk-item").length).toBe(1);
    // Undo takes the stroke out of the text again.
    (p.block().querySelector('[data-testid="sketch-undo"]') as HTMLElement).click();
    await p.settle();
    expect(p.text()).toBe("# Plan\n\n```sketch\nsize 200x100\n```\n");
  });

  it("draws a box in the colour chosen, picks it, recolours it and deletes it", async () => {
    const p = page("```sketch\nsize 200x100\n```\n");
    const q = (id: string) => p.block().querySelector(`[data-testid="${id}"]`) as HTMLElement;
    q("sketch-draw").click();
    q("sketch-tool-box").click();
    q("sketch-tone-blue").click();
    let svg = p.block().querySelector("svg.selfp-sk-svg")!;
    sized(svg, 200, 100);
    pointer(svg, "pointerdown", 20, 20);
    pointer(svg, "pointermove", 120, 70);
    pointer(svg, "pointerup", 120, 70);
    await p.settle();
    expect(p.text()).toContain("box 20,20 100x50 blue");
    q("sketch-tool-select").click();
    svg = p.block().querySelector("svg.selfp-sk-svg")!;
    sized(svg, 200, 100);
    pointer(svg, "pointerdown", 20, 40);
    pointer(svg, "pointerup", 20, 40);
    expect(p.block().querySelector(".selfp-ske-frame")).not.toBeNull();
    q("sketch-tone-red").click();
    await p.settle();
    expect(p.text()).toContain("box 20,20 100x50 red");
    q("sketch-delete").click();
    await p.settle();
    expect(p.text()).toBe("```sketch\nsize 200x100\n```\n");
  });

  it("is signed on directly: the strokes and the date are written, and Clear takes them away", async () => {
    const p = page('```sketch\nset mode=signature\nname "Ada Lovelace"\n```\n');
    expect(p.block().querySelector('[data-testid="sketch-draw"]')).toBeNull();
    expect(p.block().textContent).toContain("Sign here");
    const svg = p.block().querySelector("svg.selfp-sk-svg")!;
    sized(svg, 420, 150);
    pointer(svg, "pointerdown", 40, 100);
    pointer(svg, "pointermove", 80, 60);
    pointer(svg, "pointermove", 140, 100);
    pointer(svg, "pointerup", 140, 100);
    await p.settle();
    expect(p.text()).toMatch(/^```sketch\nset mode=signature\nname "Ada Lovelace"\npen 3: 40,100 80,60 140,100\nsigned \d{4}-\d\d-\d\d \d\d:\d\d\n```\n$/);
    (p.block().querySelector('[data-testid="sketch-clear"]') as HTMLElement).click();
    await p.settle();
    expect(p.text()).toBe('```sketch\nset mode=signature\nname "Ada Lovelace"\n```\n');
  });

  it("is a picture where nothing can be changed", () => {
    const el = document.createElement("div");
    el.setAttribute("data-self-plugin", "sketch");
    el.textContent = NAPKIN;
    void createSketchClient().hydrate(el, { name: "sketch", root: document, warnOnce: () => undefined } as HydrateContext);
    expect(el.querySelector('[data-testid="sketch-draw"]')).toBeNull();
    expect(el.querySelectorAll(".selfp-sk-item").length).toBe(5);
  });
});
