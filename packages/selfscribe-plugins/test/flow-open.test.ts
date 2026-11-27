// @vitest-environment happy-dom
// `set open=NAME` (D247): the view a diagram opens on, in the text, on the page and from the editor.

import { describe, expect, it } from "vitest";
import { removeView, setOpen } from "../src/client/flow-edit.js";
import { parseFlow } from "../src/client/flow-parse.js";
import { drawReading } from "../src/client/flow.js";

const ferry = ["diagram booking", "set direction=LR", 'node rider "Passenger" at 20,40', 'node api "Booking service" at 360,45', "rider -> api", "view front at 0,10 size 320x110", "view back at 330,-10 size 380x150"].join("\n");

describe("flow: set open=", () => {
  it("reads the view to open on, and says what is wrong with a name that is no view", () => {
    expect(parseFlow(`${ferry}\nset open=front`).diagram.open).toBe("front");
    expect(parseFlow(ferry).diagram.open).toBeUndefined();
    const bad = parseFlow(`${ferry}\nset open=side`);
    expect(bad.diagram.open).toBeUndefined();
    expect(bad.errors).toEqual([{ line: 8, message: 'no view called "side": the views are front, back' }]);
    expect(parseFlow("node a\nset open=front").errors[0]?.message).toBe('no view called "front": add one with a line like view front at 0,0 size 300x200');
    expect(parseFlow("node a\nset open=fr/ont").errors[0]?.message).toBe("open names a view of this diagram, like set open=front");
  });

  it("writes the line, changes it and takes it away", () => {
    const t = setOpen(ferry, "front");
    expect(t.split("\n").slice(0, 3)).toEqual(["diagram booking", "set direction=LR", "set open=front"]);
    expect(parseFlow(setOpen(t, "back")).diagram.open).toBe("back");
    expect(setOpen(t, null)).toBe(ferry);
    // Taking away the view it opens on takes the line with it; another view leaves it.
    const gone = removeView(t, "front");
    expect(gone).not.toContain("set open");
    expect(parseFlow(gone).errors).toEqual([]);
    expect(removeView(t, "back")).toContain("set open=front");
  });

  it("lets a block that shows one view of it do its own cropping", () => {
    const el = document.createElement("div");
    drawReading(document, el, `${ferry}\nset open=front`, false, { open: null });
    expect(el.querySelector("svg.selfp-fl-svg")?.classList.contains("is-window")).toBe(false);
    expect(el.querySelector('[data-testid="flow-show-all"]')).toBeNull();
    const other = document.createElement("div");
    drawReading(document, other, `${ferry}\nset open=front`, false, { open: "back" });
    expect(other.querySelector("svg.selfp-fl-svg")?.getAttribute("width")).toBe("380");
  });

  it("draws that view's window on the page, and all of it without the line", () => {
    const whole = document.createElement("div");
    drawReading(document, whole, ferry, true);
    const all = whole.querySelector("svg.selfp-fl-svg");
    expect(all?.classList.contains("is-window")).toBe(false);
    const el = document.createElement("div");
    drawReading(document, el, `${ferry}\nset open=front`, false);
    const print = document.createElement("div");
    drawReading(document, print, `${ferry}\nset open=front`, true);
    expect(print.querySelector("svg")?.getAttribute("width")).toBe("320");
    expect(print.querySelector('[data-testid="flow-show-all"]')).toBeNull();
    const svg = el.querySelector("svg.selfp-fl-svg");
    expect(svg?.classList.contains("is-window")).toBe(true);
    expect(svg?.getAttribute("width")).toBe("320");
    expect(svg?.getAttribute("height")).toBe("110");
    const [, , w, h] = (svg?.getAttribute("viewBox") ?? "").split(" ").map(Number);
    expect([w, h]).toEqual([320, 110]);
    // Smaller than the whole drawing.
    expect(Number(all?.getAttribute("width"))).toBeGreaterThan(320);
    // The reader's button shows all of it and goes back (a copy for print, above, has none).
    expect(whole.querySelector('[data-testid="flow-show-all"]')).toBeNull();
    const more = el.querySelector('[data-testid="flow-show-all"]') as HTMLButtonElement;
    more.click();
    expect(svg?.classList.contains("is-window")).toBe(false);
    expect(svg?.getAttribute("width")).toBe(all?.getAttribute("width"));
    expect(more.textContent).toBe("Back to “front”");
    more.click();
    expect(svg?.getAttribute("width")).toBe("320");
    expect(more.textContent).toBe("Show all of it");
  });
});
