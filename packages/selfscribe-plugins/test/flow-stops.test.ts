// @vitest-environment happy-dom
// `flow` machines driven over a detailed drawing (`move` lines): the stops and the events that
// move between them are named, the reader presses an event, a packet travels the boxes between
// along their links, the stop reached is lit, and a trail is kept.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import { removeNode } from "../src/client/flow-edit.js";
import { movesFrom, stopName } from "../src/client/flow-interact.js";
import { pathShown } from "../src/client/flow-path.js";
import { createFlowClient } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

const map = [
  'node wire "Arrives" :start',
  'group pre "PREROUTING" {',
  '  node raw "raw"',
  '  node nat "nat"',
  "}",
  'node route "For this machine?" :decision',
  'group input "INPUT" {',
  '  node filter "filter"',
  "}",
  'node app "A program"',
  'node drop "Dropped" color=red',
  'node orders "Orders" :table',
  "  id | int",
  "  total | money",
  "wire -> raw -> nat -> route",
  'route -> filter "yes"',
  "filter -> app",
  "filter -> drop",
  "app -> orders",
  "set start=wire",
  'move "arrives": wire raw nat route',
  'move "for this machine": route -> filter',
  'move "accepted": filter app speed=fast',
  'move "dropped by a rule": filter, drop',
  "move: app orders",
  'path incoming "For us": wire raw nat route filter app color=green',
].join("\n");

function hydrated(text: string): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = text;
  document.body.appendChild(el);
  void createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
  return el;
}
const events = (el: Element) => Array.from(el.querySelectorAll(".selfp-fl-m-event")).map((b) => b.textContent);
const now = (el: Element) => el.querySelector(".selfp-fl-m-state")?.textContent;
const trail = (el: Element) => el.querySelector(".selfp-fl-m-trail")?.textContent;
const current = (el: Element) => Array.from(el.querySelectorAll(".selfp-fl-node.is-current")).map((n) => n.getAttribute("data-id"));
/** The problem card under a drawing, if any (boxes placed too close are found only when drawn). */
const problemsOf = (el: Element) => Array.from(el.children).filter((c) => !c.matches("figure")).map((c) => c.textContent).join(" ");
const press = (el: Element, label: string) => (Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).find((b) => b.textContent === label) as HTMLButtonElement).click();

describe("move lines", () => {
  it("name the event and the boxes from stop to stop, written as a path's are", () => {
    const { diagram: d, errors } = parseFlow(map);
    expect(errors).toEqual([]);
    expect(d.moves?.map((m) => [m.text, m.stops.join(" "), m.speed])).toEqual([
      ["arrives", "wire raw nat route", undefined],
      ["for this machine", "route filter", undefined],
      ["accepted", "filter app", "fast"],
      ["dropped by a rule", "filter drop", undefined],
      ["", "app orders", undefined],
    ]);
    // The events from a stop are the moves that begin there; the boxes between are passed.
    expect(movesFrom(d, "wire").map((m) => [m.label, m.to, m.via?.join(" "), m.link?.id])).toEqual([["arrives", "route", "wire raw nat route", "l1"]]);
    expect(movesFrom(d, "filter").map((m) => `${m.label}:${m.to}`)).toEqual(["accepted:app", "dropped by a rule:drop"]);
    expect(movesFrom(d, "app").map((m) => m.label)).toEqual(["Go to Orders"]);
    // No move leaves a box passed on the way: it is not a stop.
    expect(movesFrom(d, "raw")).toEqual([]);
    // A stop in a group is called by the group's title too.
    expect(stopName(d, "filter")).toBe("INPUT filter");
    expect(stopName(d, "app")).toBe("A program");
  });

  it("says in words what is wrong", () => {
    const problems = (text: string) => parseFlow(text).errors.map((e) => `${e.line} ${e.message}`);
    const base = 'node a\nnode b\nnode c\ngroup g "G" {\n  node d\n}\na -> b\nb -> c\nc -> d';
    expect(problems(`${base}\nset start=a\nmove "go": a nowhere`)).toEqual(['11 move "go": no node called "nowhere"']);
    expect(problems(`${base}\nset start=a\nmove "go": a g`)).toEqual(['11 move "go": no node called "g": a move goes from box to box, not to a group']);
    expect(problems(`${base}\nset start=a\nmove "go": a c`)).toEqual(['11 move "go": there is no link between "a" and "c", so the packet jumps there']);
    expect(problems(`${base}\nmove "go": a b`)).toEqual(["10 move lines make a machine the reader drives over the drawing: say where the packet starts, like set start=a"]);
    expect(problems(`${base}\nset start=c\nmove "go": a b`)).toEqual(['10 the packet starts at "c", and no move leaves it: begin a move line there, like move "go": c …']);
    expect(problems(`${base}\nset start=a\nmove "go": a`)[0]).toContain("at least two");
    expect(problems(`${base}\nset start=a\nmove "go": a b color=red`)[0]).toBe('11 unexpected "color=red" in a move: it can say speed=');
    // Without set start=, the first move's first box is where it starts, so it still runs.
    expect(parseFlow(`${base}\nmove "go": a b`).diagram.start).toBe("a");
  });

  it("goes with a box taken away in the editor, as a path's boxes do", () => {
    const text = removeNode(map, "drop");
    expect(text).not.toContain("dropped by a rule");
    expect(text).toContain('move "accepted": filter app speed=fast');
    expect(parseFlow(text).errors).toEqual([]);
    expect(removeNode(map, "nat")).toContain('move "arrives": wire raw route');
  });
});

describe("a machine driven over the drawing", () => {
  let real: typeof window.matchMedia;
  const reduce = (on: boolean) => {
    window.matchMedia = ((q: string) => ({ matches: on && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  };
  beforeEach(() => {
    real = window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
    vi.useRealTimers();
  });

  it("offers the events from the stop it is on, lights the stop, and keeps a trail of stops", async () => {
    reduce(true);
    const el = hydrated(map);
    await settle();
    expect(now(el)).toBe("Arrives");
    expect(current(el)).toEqual(["wire"]);
    expect(events(el)).toEqual(["arrives"]);
    // The link it leaves by is lit, and can be clicked.
    expect(Array.from(el.querySelectorAll(".selfp-fl-link.is-option")).map((x) => x.getAttribute("data-link"))).toEqual(["l1"]);
    press(el, "arrives");
    expect(now(el)).toBe("For this machine?");
    expect(current(el)).toEqual(["route"]);
    press(el, "for this machine");
    expect(now(el)).toBe("INPUT filter");
    expect(events(el)).toEqual(["accepted", "dropped by a rule"]);
    el.querySelector('.selfp-fl-link.is-option[data-to="drop"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(now(el)).toBe("Dropped");
    expect(trail(el)).toBe("Arrives → For this machine? → INPUT filter → Dropped");
    expect(el.querySelector(".selfp-fl-m-end")?.textContent).toBe("No way on from here.");
    el.querySelector<HTMLButtonElement>(".selfp-fl-m-reset")!.click();
    expect(trail(el)).toBe("Arrives");
    // The tables and groups of the detailed drawing are still drawn.
    expect(el.querySelectorAll(".selfp-fl-group")).toHaveLength(2);
    expect(el.querySelector('.selfp-fl-node[data-id="orders"]')?.classList.contains("selfp-fl-table")).toBe(true);
  });

  it("sends the packet along the boxes between, lighting each it rests on, and stays on the stop reached", async () => {
    reduce(false);
    vi.useFakeTimers();
    const el = hydrated(map);
    await vi.advanceTimersByTimeAsync(10);
    const svg = el.querySelector("svg.selfp-fl-svg") as SVGElement;
    // A path shown makes way for the packet.
    (el.querySelector('.selfp-fl-path-btn[data-path="incoming"]') as HTMLButtonElement).click();
    expect(pathShown(svg)).toBe("incoming");
    press(el, "arrives");
    expect(pathShown(svg)).toBeNull();
    expect(el.querySelector('.selfp-fl-path-btn[data-path="incoming"]')?.getAttribute("aria-pressed")).toBe("false");
    // On its way: one packet on the drawing, the buttons wait, the trail has not moved yet.
    expect(svg.querySelectorAll(".selfp-fl-packet.is-token")).toHaveLength(1);
    expect(Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).every((b) => b.disabled)).toBe(true);
    expect(now(el)).toBe("Arrives");
    await vi.advanceTimersByTimeAsync(20000);
    expect(now(el)).toBe("For this machine?");
    expect(current(el)).toEqual(["route"]);
    expect(trail(el)).toBe("Arrives → For this machine?");
    // It rests where it arrived until the next event; Reset takes it away.
    expect(svg.querySelectorAll(".selfp-fl-packet.is-token")).toHaveLength(1);
    el.querySelector<HTMLButtonElement>(".selfp-fl-m-reset")!.click();
    expect(svg.querySelectorAll(".selfp-fl-packet.is-token")).toHaveLength(0);
    expect(now(el)).toBe("Arrives");
  });

  it("drives a packet over the Netfilter lesson's map, its journeys still there", async () => {
    reduce(true);
    // Tests run from the package's folder.
    const lesson = readFileSync("../../examples/netfilter-lesson.self", "utf8").replace(/\r\n/g, "\n");
    const blocks = [...lesson.matchAll(/```flow\n([\s\S]*?)\n```/g)].map((m) => m[1] as string);
    // One diagram now: the map and the machine joined.
    expect(blocks).toHaveLength(1);
    const text = blocks[0] as string;
    expect(parseFlow(text).errors).toEqual([]);
    const el = hydrated(text);
    await settle();
    expect(el.querySelectorAll(".selfp-fl-path-btn")).toHaveLength(3);
    expect(now(el)).toBe("Arrives");
    for (const e of ["arrives", "passes", "for this machine", "accepted", "the program replies", "accepted", "leaves"]) press(el, e);
    expect(trail(el)).toBe("Arrives → PREROUTING nat → For this machine? → INPUT filter → A program here → OUTPUT filter → POSTROUTING nat → Leaves");
    expect(el.querySelector(".selfp-fl-m-end")).not.toBeNull();
    el.querySelector<HTMLButtonElement>(".selfp-fl-m-reset")!.click();
    for (const e of ["arrives", "passes", "for another machine", "dropped by a rule"]) press(el, e);
    expect(trail(el)).toBe("Arrives → PREROUTING nat → For this machine? → FORWARD filter → Dropped");
    expect(problemsOf(el)).toBe("");
  });

  it("leaves a machine without move lines as it was: every box a state, every link an event", () => {
    const d = parseFlow('set start=a\nnode a "A"\nnode b "B"\na -> b "go"').diagram;
    expect(d.moves).toBeUndefined();
    expect(movesFrom(d, "a").map((m) => [m.label, m.via])).toEqual([["go", undefined]]);
  });
});
