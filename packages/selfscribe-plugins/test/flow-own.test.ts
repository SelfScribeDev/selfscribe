// @vitest-environment happy-dom
// `flow` shapes of the writer's own (`type valve draw="…"`, `icon=`) and motion (`motion=spin`),
// on a node, from its type, or switched by a state.

import { describe, expect, it } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import { removeNode, setNodeColor } from "../src/client/flow-edit.js";
import { applyState } from "../src/client/flow-state.js";
import { drawFlow } from "../src/client/flow.js";

const plant = [
  'type valve draw="M0 0 L100 100 L100 0 L0 100 Z" size 60x40 color=teal',
  'type fan draw="M50 50 L50 0 A50 50 0 0 1 100 50 Z M50 50 L50 100 A50 50 0 0 1 0 50 Z" motion=spin',
  'type server icon="🖥"',
  'node v1 "Inlet" :valve',
  'node f1 "Cooling fan" :fan',
  'node f2 "Spare fan" :fan motion=none',
  'node s1 "Controller" :server',
  'node lamp "Alarm" motion=blink color=red',
  "v1 -> f1 -> s1",
  "state stopped {",
  "  f1 motion=none color=grey",
  "  lamp motion=pulse",
  "}",
].join("\n");

describe("a type with a shape of its own", () => {
  it("gives its nodes the drawing, a size, a colour, their text under them, and its motion", () => {
    const { diagram: d, errors } = parseFlow(plant);
    expect(errors).toEqual([]);
    const of = (id: string) => d.nodes.find((n) => n.id === id);
    expect(of("v1")).toMatchObject({ draw: "M0 0 L100 100 L100 0 L0 100 Z", w: 60, h: 40, color: "teal", labelBelow: true, kind: "valve" });
    expect(of("f1")).toMatchObject({ motion: "spin", w: 64, h: 56, labelBelow: true });
    // `motion=none` on the node leaves its type's motion off.
    expect(of("f2")?.motion).toBeUndefined();
    expect(of("s1")).toMatchObject({ icon: "🖥", labelBelow: true });
    expect(of("lamp")).toMatchObject({ motion: "blink", color: "red" });
    expect(of("lamp")?.draw).toBeUndefined();
  });

  it("refuses a drawing that is not path data, a long icon and a motion there is none of", () => {
    const first = (text: string) => parseFlow(text).errors[0]?.message ?? "";
    expect(first('type x draw="<script>"')).toContain("SVG path letters");
    expect(first('type x draw="url(evil)"')).toContain("SVG path letters");
    expect(first('type x draw="100 100"')).toContain("SVG path letters");
    expect(first('type x icon="far too long"')).toContain("one sign");
    expect(first("type x motion=wobble")).toContain("spin, pulse, blink, float");
    expect(first("node a motion=wobble")).toContain("spin, pulse, blink, float");
    expect(first("type x size wide")).toContain("WxH");
  });

  it("is drawn as its own path in a box 100 by 100, with the text under the box", () => {
    const d = parseFlow(plant).diagram;
    const { svg } = drawFlow(document, d);
    const v1 = Array.from(svg.querySelectorAll(".selfp-fl-node")).find((n) => n.getAttribute("data-id") === "v1") as SVGElement;
    const frame = v1.querySelector("svg.selfp-fl-own") as SVGElement;
    expect(frame.getAttribute("viewBox")).toBe("0 0 100 100");
    expect(frame.getAttribute("width")).toBe("60");
    expect(frame.querySelector("path")?.getAttribute("d")).toBe("M0 0 L100 100 L100 0 L0 100 Z");
    // The text is outside the drawing's group, below the box.
    expect(v1.querySelector(".selfp-fl-drawn text")).toBeNull();
    expect(Number(v1.querySelector("text.selfp-fl-label tspan")?.getAttribute("y"))).toBeGreaterThan(40);
    const s1 = Array.from(svg.querySelectorAll(".selfp-fl-node")).find((n) => n.getAttribute("data-id") === "s1") as SVGElement;
    expect(s1.querySelector(".selfp-fl-icon")?.textContent).toBe("🖥");
    expect(s1.querySelector(".selfp-fl-body")).toBeNull();
  });

  it("moves what says so, and a state switches motion on, off or over", () => {
    const d = parseFlow(plant).diagram;
    const classOf = (dd: typeof d, id: string) => Array.from(drawFlow(document, dd).svg.querySelectorAll(".selfp-fl-node")).find((n) => n.getAttribute("data-id") === id)?.getAttribute("class") ?? "";
    expect(classOf(d, "f1")).toContain("is-motion-spin");
    expect(classOf(d, "f2")).not.toContain("is-moving");
    expect(classOf(d, "lamp")).toContain("is-motion-blink");
    const stopped = applyState(d, "stopped");
    expect(classOf(stopped, "f1")).not.toContain("is-moving");
    expect(classOf(stopped, "lamp")).toContain("is-motion-pulse");
  });
});

describe("the editor and types of the writer's own", () => {
  it("leaves the type lines and a node's motion alone when it changes something else", () => {
    const coloured = setNodeColor(plant, "lamp", "green");
    expect(coloured).toContain('type valve draw="M0 0 L100 100 L100 0 L0 100 Z" size 60x40 color=teal');
    expect(coloured).toMatch(/node lamp "Alarm".*motion=blink/);
    expect(parseFlow(coloured).errors).toEqual([]);
    const fewer = removeNode(plant, "f2");
    expect(fewer).toContain("type fan draw=");
    expect(parseFlow(fewer).errors).toEqual([]);
  });
});
