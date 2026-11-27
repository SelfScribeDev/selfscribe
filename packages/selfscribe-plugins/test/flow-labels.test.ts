// @vitest-environment happy-dom
// `flow`: long words on links, and boxes placed too close. A machine with a dozen long event
// names was laid out unreadably wide; boxes placed by hand too close together drew stray loops
// round the outside and said nothing.

import { afterEach, describe, expect, it } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import { LINK_LABEL_LINES, LINK_LABEL_W, layoutFlow, linkLabel, measure, type Box } from "../src/client/flow-layout.js";
import { routeFlow } from "../src/client/flow-route.js";
import { createFlowClient, drawFlow } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
async function draw(text: string): Promise<HTMLElement> {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = text;
  document.body.appendChild(el);
  await createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
  await settle();
  return el;
}

// A machine of twelve states, each event a long sentence.
const order = [
  "set start=basket",
  "set direction=LR",
  'node basket "Basket"',
  'node address "Address"',
  'node pay "Payment"',
  'node check "Fraud check"',
  'node held "Held"',
  'node packed "Packed"',
  'node sent "Sent"',
  'node late "Late"',
  'node delivered "Delivered"',
  'node returned "Returned"',
  'node refunded "Refunded"',
  'node closed "Closed"',
  'basket -> address "the customer goes to the checkout with the basket"',
  'address -> pay "the customer confirms the delivery address and the time slot"',
  'pay -> check "the card payment is authorised by the bank"',
  'check -> held "the fraud check flags the order for a person to look at"',
  'held -> packed "a person clears the order after calling the customer"',
  'check -> packed "the fraud check passes without anything to look at"',
  'packed -> sent "the courier collects the parcel from the warehouse"',
  'sent -> late "the courier misses the promised delivery day"',
  'late -> delivered "the parcel arrives a day or more after it was promised"',
  'sent -> delivered "the parcel arrives on the promised day and is signed for"',
  'delivered -> returned "the customer sends the parcel back within thirty days"',
  'returned -> refunded "the warehouse receives the parcel and checks it over"',
  'refunded -> closed "the money is back on the card and the order is closed"',
  'delivered -> closed "thirty days pass with no return asked for"',
].join("\n");

describe("long words on a link", () => {
  it("wrap at a width, at most three lines, the rest cut short with …", () => {
    expect(linkLabel("yes")).toEqual({ lines: ["yes"], cut: false });
    const two = linkLabel("the customer confirms the order");
    expect(two).toEqual({ lines: ["the customer", "confirms the order"], cut: false });
    const long = linkLabel("the customer confirms the delivery address and the time slot, then reads the terms and agrees to them");
    expect(long.cut).toBe(true);
    expect(long.lines).toHaveLength(LINK_LABEL_LINES);
    expect(long.lines[LINK_LABEL_LINES - 1]?.endsWith("…")).toBe(true);
    for (const l of long.lines) expect(measure(l, 12)).toBeLessThanOrEqual(LINK_LABEL_W);
    // One word longer than a line is cut where the line ends; a written \n still breaks.
    expect(linkLabel("Pneumonoultramicroscopicsilicovolcanoconiosis").lines[0]?.endsWith("…")).toBe(true);
    expect(linkLabel("one\ntwo").lines).toEqual(["one", "two"]);
  });

  it("lay out a machine with a dozen long event names with room for the words as wrapped", () => {
    const over = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const text of [order, order.replace("set direction=LR\n", "")]) {
      const { diagram: d, errors } = parseFlow(text);
      expect(errors).toEqual([]);
      const lay = layoutFlow(d);
      const geoms = routeFlow(d, lay);
      const labels = geoms.map((g) => g.label).filter((b): b is NonNullable<typeof b> => !!b);
      expect(labels).toHaveLength(14);
      for (const b of labels) {
        expect(b.w).toBeLessThanOrEqual(LINK_LABEL_W + 14);
        expect(b.lines.length).toBeLessThanOrEqual(LINK_LABEL_LINES);
      }
      // No label lies over a box, and no link goes round in a loop.
      const boxes = [...lay.nodes.values()];
      for (const b of labels) for (const n of boxes) expect(over(b, n)).toBe(false);
      expect(geoms.every((g) => g.pts.length <= 4)).toBe(true);
      if (d.direction === "LR") {
        // Sideways, each gap is as wide as its words wrapped (at most 162), not as one long line:
        // the longest event alone is over 360 wide written out, and the chain is eleven gaps long.
        expect(measure("the customer confirms the delivery address and the time slot", 12)).toBeGreaterThan(360);
        expect(lay.width).toBeLessThan(3000);
      } else {
        // Down the page, the words sit beside the lines in a column no wider than two boxes.
        expect(lay.width).toBeLessThan(400);
        for (const a of labels) for (const b of labels) if (a !== b) expect(over(a, b)).toBe(false);
      }
    }
  });

  it("gives the whole of words cut short as the link's title", async () => {
    const el = await draw('node a "A"\nnode b "B"\na -> b "the customer confirms the delivery address and the time slot, then reads the terms and agrees to them"');
    const label = el.querySelector(".selfp-fl-link-label") as Element;
    expect(label.querySelector("title")?.textContent).toContain("agrees to them");
    expect(label.getAttribute("aria-label")).toContain("agrees to them");
    expect(el.querySelector(".selfp-fl-link > title")?.textContent).toContain("agrees to them");
    expect(label.querySelectorAll("tspan").length).toBe(LINK_LABEL_LINES);
    // Short words have no title of their own.
    const plain = await draw('node a "A"\nnode b "B"\na -> b "yes"');
    expect(plain.querySelector(".selfp-fl-link-label title")).toBeNull();
  });
});

describe("boxes placed too close", () => {
  const route = (text: string) => {
    const d = parseFlow(text).diagram;
    return routeFlow(d, layoutFlow(d));
  };

  it("draw their links straight across, side by side when there are two, and say so", async () => {
    const two = route('node a "A" at 0,0\nnode b "B" at 110,0\na -> b "go"\nb -> a "back"');
    expect(two.map((g) => g.pts.length)).toEqual([2, 2]);
    expect(two.map((g) => g.cramped?.gap)).toEqual([14, 14]);
    // Two lines, at a third and two thirds of what the sides share: not on top of each other.
    expect(two[0]?.pts[0]?.y).not.toBe(two[1]?.pts[0]?.y);
    const el = await draw('node a "A" at 0,0\nnode b "B" at 110,0\na -> b "go"\nb -> a "back"');
    expect(el.querySelector(".selfp-error, [role=alert]")?.textContent ?? el.textContent).toContain('"a" and "b" are only 14 apart, too close for the link between them to find its way: it is drawn straight across; put them at least 40 apart');
  });

  it("join a side to a side written with the link, and say when boxes overlap", async () => {
    const ports = route('node a "A" at 0,0\nnode b "B" at 0,55\na.s -> b.n\nb -> a');
    expect(ports.map((g) => g.pts.length)).toEqual([2, 2]);
    expect(ports.every((g) => g.cramped?.gap === 13)).toBe(true);
    const el = await draw('node a "A" at 0,0\nnode b "B" at 40,10\na -> b');
    expect(el.textContent).toContain('"a" and "b" overlap, so the link between them has no room: move one of them');
  });

  it("leave links that find their way alone: far enough apart, corner to corner, kept in a row, or repeated", () => {
    expect(route('node a "A" at 0,0\nnode b "B" at 160,0\na -> b\nb -> a').every((g) => !g.cramped)).toBe(true);
    expect(route('node a "A" at 0,0\nnode b "B" at 105,50\na -> b').every((g) => !g.cramped)).toBe(true);
    expect(route('node x "X" at 0,0\nnode y "Y" at 0,0\nkeep x y in-a-row gap=20\nx -> y').every((g) => !g.cramped)).toBe(true);
    expect(route('block cell "Cell" {\n  node a "A"\n}\nrepeat cell as c 3 at 0,0 gap 20 joined').every((g) => !g.cramped)).toBe(true);
  });
});

describe("drawn", () => {
  it("keeps a label's lines in its box", () => {
    const { svg } = drawFlow(document, parseFlow(order).diagram);
    const label = svg.querySelector(".selfp-fl-link-label") as Element;
    expect(label.querySelectorAll("tspan").length).toBeGreaterThan(1);
  });
});
