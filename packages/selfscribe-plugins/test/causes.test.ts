// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createCausesClient, layoutFishbone, parseCauses, wrap } from "../src/client/causes.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createCausesClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const late = "# Why orders ship late\nOrders ship late\nPeople: new starters not trained, one packer on Mondays\nProcess: orders printed twice a day\nSupplier: boxes arrive Thursday\nSystems: stock count wrong";
const num = (el: Element | null | undefined, attr: string) => Number(el?.getAttribute(attr));

describe("causes", () => {
  it("reads the effect and each group's causes, on one line or indented under the name", () => {
    const c = parseCauses(`${late}\nKitchen\n  - oven runs 20 degrees low\n  > scales not checked\n> Money: late payments; a grant, not yet paid`);
    expect(c.problems).toEqual([]);
    expect(c.title).toBe("Why orders ship late");
    expect(c.effect).toBe("Orders ship late");
    expect(c.groups.map((g) => [g.name, g.causes.map((k) => k.text), g.lit])).toEqual([
      ["People", ["new starters not trained", "one packer on Mondays"], false],
      ["Process", ["orders printed twice a day"], false],
      ["Supplier", ["boxes arrive Thursday"], false],
      ["Systems", ["stock count wrong"], false],
      ["Kitchen", ["oven runs 20 degrees low", "scales not checked"], false],
      // A semicolon splits instead of a comma when the line has one.
      ["Money", ["late payments", "a grant, not yet paid"], true],
    ]);
    expect(c.groups[4]?.causes.map((k) => k.lit)).toEqual([false, true]);
  });

  it("takes groups indented under the effect, and names a group with no causes", () => {
    const c = parseCauses("Flat loaves\n  Method:   proved too short ,  oven opened early\n  Equipment\n    oven runs cold\n  Weather");
    expect(c.groups.map((g) => [g.name, g.causes.length])).toEqual([["Method", 2], ["Equipment", 1], ["Weather", 0]]);
    expect(c.groups[0]?.causes.map((k) => k.text)).toEqual(["proved too short", "oven opened early"]);
    expect(c.problems).toEqual([{ line: 5, message: '"Weather" has no causes: write  Weather: a cause, another cause' }]);
    expect(wrap("Footbridge three months late on the river path", 22)).toEqual(["Footbridge three", "months late on the", "river path"]);
  });

  it("lays the bones out from the text alone: alternately above and below, each clear of the one before", () => {
    const f = layoutFishbone(parseCauses(late));
    if (!f) throw new Error("expected a fishbone");
    expect([f.width, f.height, f.spine]).toEqual([601, 190, 94]);
    // People above, Process below on the first bone; Supplier above and Systems below on the next.
    expect(f.bones.map((b) => Math.sign(b.tipY - f.spine))).toEqual([-1, 1, -1, 1]);
    expect(f.bones[0]?.x).toBe(f.bones[1]?.x);
    expect((f.bones[2]?.x ?? 0) > (f.bones[0]?.x ?? 0)).toBe(true);
    // Every cause starts inside the drawing, and right of the bone before it at the same height.
    for (const b of f.bones) for (const k of b.causes) expect(k.x1).toBeGreaterThanOrEqual(12);
    const supplier = f.bones[2]?.causes[0];
    const peopleAtSameHeight = (f.bones[0]?.x ?? 0) - (f.spine - (supplier?.y ?? 0)) * 0.5;
    expect((supplier?.x1 ?? 0) - peopleAtSameHeight).toBeGreaterThanOrEqual(10);
    // The effect sits right of the last bone, centred on the spine.
    expect(f.effect.x).toBeGreaterThan(f.bones[3]?.x ?? 0);
    expect(f.effect.y + f.effect.h / 2).toBe(f.spine);
  });

  it("gives up the fishbone for cards past six groups or with long causes", () => {
    const seven = `Late\n${Array.from({ length: 7 }, (_, i) => `Group ${i + 1}: a cause`).join("\n")}`;
    expect(layoutFishbone(parseCauses(seven))).toBeNull();
    expect(layoutFishbone(parseCauses("Late\nPeople: a cause that is much too long to set on a bone"))).toBeNull();
    expect(layoutFishbone(parseCauses("Late\nPeople: one"))?.height).toBeLessThan(120);
    const el = draw(seven);
    expect(el.querySelector(".selfp-cau-svg")).toBeNull();
    expect(el.querySelector(".selfp-cau-root")?.className).toBe("selfp-cau-root");
    expect(el.querySelectorAll(".selfp-cau-cards.is-top .selfp-cau-card")).toHaveLength(4);
    expect(el.querySelectorAll(".selfp-cau-cards.is-bottom .selfp-cau-card")).toHaveLength(3);
  });

  it("draws the fishbone with a coloured bone a group, and the cards beside it for a phone", () => {
    const el = draw(late);
    expect(el.classList.contains("selfp-causes")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Why orders ship late");
    const svg = el.querySelector(".selfp-cau-svg") as Element;
    expect(svg.getAttribute("viewBox")).toBe("0 0 601 190");
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Orders ship late. Its causes: People: new starters not trained, one packer on Mondays; Process: orders printed twice a day; Supplier: boxes arrive Thursday; Systems: stock count wrong.");
    expect(texts(svg, ".selfp-cau-label")).toEqual(["People", "Process", "Supplier", "Systems"]);
    expect(texts(svg, ".selfp-cau-cause")).toEqual(["new starters not trained", "one packer on Mondays", "orders printed twice a day", "boxes arrive Thursday", "stock count wrong"]);
    const tones = Array.from(svg.querySelectorAll<SVGElement>(".selfp-cau-bone")).map((b) => b.getAttribute("style"));
    expect(new Set(tones).size).toBe(4);
    // Each cause's words end where its line meets the bone.
    const tick = svg.querySelector(".selfp-cau-tick");
    expect(num(svg.querySelector(".selfp-cau-cause"), "x")).toBe(num(tick, "x2") - 12);
    expect(texts(svg, ".selfp-cau-etext tspan")).toEqual(["Orders ship late"]);
    expect(el.querySelector(".selfp-cau-root")?.className).toBe("selfp-cau-root is-bone");
    expect(el.querySelector(".selfp-cau-card")?.getAttribute("aria-label")).toBe("People: new starters not trained, one packer on Mondays");
    expect(el.querySelector(".selfp-cau-effect")?.textContent).toBe("Orders ship late");
  });

  it("lights a group or a cause, and leaves plain text alone", () => {
    const el = draw("Flat loaves\n> Kitchen: cold mornings, > draughty door\nMethod: proved too short");
    expect(el.querySelectorAll(".selfp-cau-bone.is-lit")).toHaveLength(1);
    expect(texts(el, ".selfp-cau-cause.is-lit")).toEqual(["draughty door"]);
    expect(el.querySelector(".selfp-cau-card.is-lit")).not.toBeNull();
    for (const text of ["Milk\nEggs\nBread", "Just one line"]) {
      const plain = draw(text);
      expect(plain.classList.contains("selfp-causes")).toBe(false);
      expect(plain.textContent).toBe(text);
    }
  });

  it("reads every example in the catalogue, and draws the first two as fishbones and the third as cards", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/causes.json", "utf8")) as { examples: { body: string }[] };
    const shapes = meta.examples.map((e) => {
      const c = parseCauses(e.body);
      expect(c.problems).toEqual([]);
      return layoutFishbone(c) ? "fishbone" : "cards";
    });
    expect(shapes).toEqual(["fishbone", "fishbone", "cards"]);
  });
});
