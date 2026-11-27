// @vitest-environment happy-dom
// `flow` paths: a named way through a diagram, box by box. Shown, its boxes and links are lit
// and the rest dimmed; a reader picks one with the buttons under the diagram, or a step shows it.

import { afterEach, describe, expect, it } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import { removeNode, renameStep } from "../src/client/flow-edit.js";
import { legsOf, pathHeldAt, pathShown, showPath } from "../src/client/flow-path.js";
import { createFlowClient, drawFlow } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

const net = [
  'node wire "Arrives" :start',
  'node pre "PREROUTING"',
  'node route "For us?" :decision',
  'node input "INPUT"',
  'node fwd "FORWARD"',
  'node post "POSTROUTING"',
  'node app "A program"',
  "wire -> pre -> route",
  'route -> input "yes"',
  'route -> fwd "no"',
  "fwd -> post",
  "input -> app",
  "post <- app",
  'path incoming "For this machine": wire pre route input app color=green',
  'path through "Passing through": wire, pre, route, fwd, post color=orange speed=fast',
  "path out: app -> post",
].join("\n");

async function draw(text: string): Promise<HTMLElement> {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = text;
  document.body.appendChild(el);
  await createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
  await settle();
  return el;
}

describe("a path line", () => {
  it("names a way through the diagram, with a title, a colour and a pace", () => {
    const { diagram: d, errors } = parseFlow(net);
    expect(errors).toEqual([]);
    expect(d.paths.map((p) => [p.name, p.title, p.stops.join(" "), p.color, p.speed])).toEqual([
      ["incoming", "For this machine", "wire pre route input app", "green", undefined],
      ["through", "Passing through", "wire pre route fwd post", "orange", "fast"],
      ["out", "", "app post", undefined, undefined],
    ]);
  });

  it("says what is wrong: an unknown box, boxes no link joins, a colour it has not got, a name used twice", () => {
    const problems = (text: string) => parseFlow(text).errors.map((e) => e.message);
    expect(problems("node a\nnode b\na -> b\npath p: a nowhere")).toEqual(['path p: no node called "nowhere"']);
    expect(problems("node a\nnode b\nnode c\na -> b\npath p: a b c")[0]).toContain('no link between "b" and "c"');
    expect(problems("node a\nnode b\na -> b\npath p: a b color=blue")[0]).toContain("accent, green");
    expect(problems("node a\nnode b\na -> b\npath p: a b\npath p: b a")[0]).toContain("already");
    expect(problems("node a\nnode b\na -> b\npath p: a")[0]).toContain("at least two");
    expect(problems("node a\nnode b\na -> b\nset path=nope")[0]).toContain('no path called "nope"');
    expect(problems('node a\nnode b\na -> b\npath p: a b\nstep "x" path=q')[0]).toContain("the paths here are p");
  });

  it("finds the link of each hop, and runs one written the other way round backwards", () => {
    const d = parseFlow(net).diagram;
    const legs = legsOf(d, d.paths[2] as (typeof d.paths)[number]);
    expect(legs.map((l) => [l.from, l.to, l.link?.from, l.back])).toEqual([["app", "post", "post", true]]);
    const first = legsOf(d, d.paths[0] as (typeof d.paths)[number]);
    expect(first.every((l) => l.link && !l.back)).toBe(true);
    expect(first).toHaveLength(4);
  });
});

describe("a path shown", () => {
  it("lights its boxes and links and dims nothing else by name", () => {
    const d = parseFlow(net).diagram;
    const { svg } = drawFlow(document, d);
    document.body.appendChild(svg);
    showPath(document, svg, d, "through", true);
    expect(pathShown(svg)).toBe("through");
    expect(svg.classList.contains("has-path")).toBe(true);
    expect(svg.classList.contains("is-path-orange")).toBe(true);
    const lit = Array.from(svg.querySelectorAll(".selfp-fl-node.is-on-path")).map((n) => n.getAttribute("data-id"));
    expect(lit.sort()).toEqual(["fwd", "post", "pre", "route", "wire"]);
    const links = Array.from(svg.querySelectorAll(".selfp-fl-link.is-on-path")).map((l) => `${l.getAttribute("data-from")}>${l.getAttribute("data-to")}`);
    expect(links.sort()).toEqual(["fwd>post", "pre>route", "route>fwd", "wire>pre"]);
    // Another path takes its place; none clears it.
    showPath(document, svg, d, "incoming", true);
    expect(svg.classList.contains("is-path-orange")).toBe(false);
    expect(svg.querySelectorAll(".selfp-fl-node.is-on-path")).toHaveLength(5);
    showPath(document, svg, d, null, true);
    expect(svg.classList.contains("has-path")).toBe(false);
    expect(svg.querySelectorAll(".is-on-path")).toHaveLength(0);
  });

  it("has a button a path under the diagram: press to follow, press again for the whole diagram", async () => {
    const el = await draw(net);
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-path-btn"));
    expect(buttons.map((b) => b.textContent)).toEqual(["For this machine", "Passing through", "out"]);
    const svg = el.querySelector("svg.selfp-fl-svg") as SVGElement;
    expect(svg.classList.contains("has-path")).toBe(false);
    buttons[1]?.click();
    expect(pathShown(svg)).toBe("through");
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    buttons[0]?.click();
    expect(pathShown(svg)).toBe("incoming");
    buttons[0]?.click();
    expect(pathShown(svg)).toBeNull();
    expect(buttons.every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
  });

  it("walks the path picked a hop at a time: next, back, the stop it is on, and going round again", async () => {
    const el = await draw(net);
    const svg = el.querySelector("svg.selfp-fl-svg") as SVGElement;
    const walk = el.querySelector(".selfp-fl-path-walk") as HTMLElement;
    const next = walk.querySelector(".selfp-fl-step-btn.is-next") as HTMLButtonElement;
    const back = walk.querySelector(".selfp-fl-step-btn.is-prev") as HTMLButtonElement;
    const play = walk.querySelector(".selfp-fl-step-btn.is-play") as HTMLButtonElement;
    const said = () => walk.querySelector(".selfp-fl-step-text")?.textContent;
    const nowOn = () => Array.from(svg.querySelectorAll(".selfp-fl-node.is-path-now")).map((n) => n.getAttribute("data-id"));
    // Nothing picked: nothing to walk.
    expect(walk.hidden).toBe(true);
    (el.querySelector('.selfp-fl-path-btn[data-path="through"]') as HTMLButtonElement).click();
    expect(walk.hidden).toBe(false);
    expect(pathHeldAt(svg)).toBeNull();
    expect(said()).toBe("5 stopsGoing round");
    expect(back.disabled).toBe(true);
    // Next holds the packet on the first box, then a hop at a time.
    next.click();
    expect(pathHeldAt(svg)).toBe(0);
    expect(said()).toBe("Stop 1 of 5Arrives");
    expect(nowOn()).toEqual(["wire"]);
    next.click();
    next.click();
    expect(said()).toBe("Stop 3 of 5For us?");
    expect(nowOn()).toEqual(["route"]);
    expect(svg.querySelectorAll(".selfp-fl-packet")).toHaveLength(1);
    back.click();
    expect(pathHeldAt(svg)).toBe(1);
    expect(nowOn()).toEqual(["pre"]);
    // The arrow keys walk it too, and it stops at the end.
    walk.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(said()).toBe("Stop 5 of 5POSTROUTING");
    expect(next.disabled).toBe(true);
    walk.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(pathHeldAt(svg)).toBe(3);
    // Play lets it go round again; another path starts going round; pressing it again shows all.
    play.click();
    expect(pathHeldAt(svg)).toBeNull();
    expect(pathShown(svg)).toBe("through");
    next.click();
    (el.querySelector('.selfp-fl-path-btn[data-path="incoming"]') as HTMLButtonElement).click();
    expect(pathShown(svg)).toBe("incoming");
    expect(pathHeldAt(svg)).toBeNull();
    (el.querySelector('.selfp-fl-path-btn[data-path="incoming"]') as HTMLButtonElement).click();
    expect(pathShown(svg)).toBeNull();
    expect(walk.hidden).toBe(true);
  });

  it("is shown from the start with set path=, and by the steps that name one", async () => {
    const el = await draw(`${net}\nset path=incoming`);
    expect(pathShown(el.querySelector("svg.selfp-fl-svg") as SVGElement)).toBe("incoming");
    document.body.innerHTML = "";
    const stepped = await draw(`${net}\nstep "The map"\nstep "For us" path=incoming\nstep "Through" path=through`);
    const svg = stepped.querySelector("svg.selfp-fl-svg") as SVGElement;
    // The steps drive the paths: no second row of buttons.
    expect(stepped.querySelector(".selfp-fl-paths")).toBeNull();
    expect(pathShown(svg)).toBeNull();
    (stepped.querySelector(".selfp-fl-step-btn.is-next") as HTMLButtonElement).click();
    expect(pathShown(svg)).toBe("incoming");
    (stepped.querySelector(".selfp-fl-step-btn.is-next") as HTMLButtonElement).click();
    expect(pathShown(svg)).toBe("through");
    (stepped.querySelector(".selfp-fl-step-btn.is-prev") as HTMLButtonElement).click();
    (stepped.querySelector(".selfp-fl-step-btn.is-prev") as HTMLButtonElement).click();
    expect(pathShown(svg)).toBeNull();
  });
});

describe("the editor and paths", () => {
  it("a box deleted leaves the paths that passed it, and a path with one box left goes", () => {
    const text = removeNode(net, "route");
    expect(text).toContain('path incoming "For this machine": wire pre input app color=green');
    expect(text).toContain('path through "Passing through": wire pre fwd post color=orange speed=fast');
    const gone = removeNode(net, "post");
    expect(gone).not.toContain("path out");
    expect(gone).toContain("path incoming");
  });

  it("a step renamed keeps the path and the state it shows", () => {
    const text = `${net}\nstate night {\n  app color=grey\n}\nstep "For us" path=incoming state=night`;
    const renamed = renameStep(text, 0, "A packet for us");
    expect(renamed).toContain('step "A packet for us":');
    expect(renamed).toContain("path=incoming");
    expect(renamed).toContain("state=night");
    expect(parseFlow(renamed).errors).toEqual([]);
  });
});
