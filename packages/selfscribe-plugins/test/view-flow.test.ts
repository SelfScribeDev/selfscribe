// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// Diagrams from records (D222, D250): a link column of any name, a table of links, names another
// table holds, names found nowhere, the direction, the colours, and a tree laid out as one.
// The new view words are added to the payload here, as the engine writes them (its own test,
// `a_flow_view_has_a_link_and_a_direction`, checks that it does).

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { edgeColumns, flowTextOf, resolveFlow, type FlowStep } from "../src/client/view/plan.js";
import { createViewClient } from "../src/client/view/view.js";
import type { Payload } from "../src/client/view/model.js";
import { parseFlow } from "../src/client/flow-parse.js";
import { autoLayout, layoutFlow, nodeSize, treeLayout, treeRoutes } from "../src/client/flow-layout.js";

beforeAll(async () => {
  await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
});

afterEach(() => {
  document.body.replaceChildren();
});

class FakeHost implements EditHost {
  requests: EditRequest[] = [];
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.requests.push(req);
    this.text = apply(this.text, req.changes);
    return true;
  }
}

function payloadsOf(html: string): { box: HTMLElement; views: HTMLElement[]; payloads: Payload[] } {
  const box = document.createElement("div");
  box.innerHTML = html;
  const views = Array.from(box.querySelectorAll<HTMLElement>("[data-self-plugin=view]"));
  return { box, views, payloads: views.map((v) => JSON.parse(v.querySelector("script.self-view-data")?.textContent ?? "") as Payload) };
}

/** Draws the `last`th view from the end of `text`, its payload changed by `patch` first. */
async function mount(text: string, patch: (p: Payload, all: Payload[]) => void, host?: EditHost, last = 1): Promise<HTMLElement> {
  const doc = parse(text, { path: "doc.self", resolver: () => null });
  let html = "";
  try {
    html = render_html(doc).html;
  } finally {
    doc.free();
  }
  const { box, views, payloads } = payloadsOf(html);
  const at = views.length - last;
  const el = views[at] as HTMLElement;
  const p = payloads[at] as Payload;
  patch(p, payloads);
  (el.querySelector("script.self-view-data") as HTMLElement).textContent = JSON.stringify(p);
  document.body.replaceChildren(box);
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(host ? { edits: host } : {}) });
  // The diagram is drawn once the flow plugin has loaded.
  for (let i = 0; i < 200 && !el.querySelector(".selfp-fl-node"); i++) await new Promise((r) => setTimeout(r, 10));
  return el;
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};
const step = (index: number, title: string, after: string[] = []): FlowStep => ({ index, title, after, status: "", lane: "", note: "" });
const node = (el: HTMLElement, row: number) => el.querySelector(`.selfp-fl-node[data-row="${row}"]`) as Element;

const PEOPLE = "~~~ selfscribe\nuse data\n~~~\n```data people\nname, manager, role, team:choice(kitchen|floor)\nAda, , Owner, floor\nBo, Ada, Chef, kitchen\nCy, Ada, Host, floor\nDi, Bo, Cook, kitchen\n```\n\nview: people as flow\n";

describe("arrows from records", () => {
  it("finds names among the steps, then among another table's names, and says what it cannot find", () => {
    const steps = [step(0, "Ada"), step(1, "Bo")];
    const g = resolveFlow(
      steps,
      [
        { from: "ada", to: 1 },
        { from: "Kitchen", to: 0, label: "runs" },
        { from: "Ghost", to: 1 },
        { from: "ghost", to: 0 },
        { from: "Ada", to: 0 },
        { from: "Hidden", to: 1 },
      ],
      ["Kitchen", "Floor"],
      new Set(["hidden"]),
    );
    expect(g.extra).toEqual([{ id: "x0", title: "Kitchen" }]);
    expect(g.links).toEqual([
      { from: "r0", to: "r1" },
      { from: "x0", to: "r0", label: "runs" },
    ]);
    expect(g.missing).toEqual(["Ghost"]);
  });

  it("reads a table of links by its column names, else in order", () => {
    expect(edgeColumns(["to", "from", "label"])).toEqual({ from: 1, to: 0, label: 2 });
    expect(edgeColumns(["a", "b"])).toEqual({ from: 0, to: 1, label: -1 });
    expect(edgeColumns(["parent", "child", "kind"])).toEqual({ from: 0, to: 1, label: 2 });
  });

  it("writes the other table's names as plain steps, the labels on the arrows, and the direction", () => {
    const steps = [step(0, "Ada")];
    const text = flowTextOf(steps, [], "TB", { extra: [{ id: "x0", title: "Kitchen" }], links: [{ from: "x0", to: "r0", label: "runs" }] });
    expect(text).toBe(['set direction=TB', 'node r0 "Ada"', 'node x0 "Kitchen" color=grey', 'link x0 -> r0 "runs"'].join("\n"));
    expect(parseFlow(text).errors).toEqual([]);
  });
});

describe("a tree drawn down", () => {
  const layout = (text: string) => {
    const d = parseFlow(text).diagram;
    const size = new Map(d.nodes.map((n) => [n.id, nodeSize(n)]));
    return { d, size, boxes: autoLayout(d, d.nodes, size) };
  };
  const mid = (b: { x: number; w: number } | undefined) => (b ? b.x + b.w / 2 : NaN);

  it("puts each parent centred over its children, a level each", () => {
    const { boxes } = layout("node a \"Ada\"\nnode b \"Bo\"\nnode c \"Cy\"\nnode d \"Di\"\nnode e \"Ed\"\na -> b\na -> c\nb -> d\nb -> e");
    const [a, b, c, d, e] = ["a", "b", "c", "d", "e"].map((id) => boxes.get(id));
    expect(mid(a)).toBeCloseTo((mid(b) + mid(c)) / 2, 5);
    expect(mid(b)).toBeCloseTo((mid(d) + mid(e)) / 2, 5);
    expect(a!.y).toBeLessThan(b!.y);
    expect(b!.y).toBe(c!.y);
    expect(d!.y).toBeGreaterThan(b!.y);
    // Siblings and cousins do not overlap.
    expect(b!.x + b!.w).toBeLessThanOrEqual(c!.x);
    expect(d!.x + d!.w).toBeLessThanOrEqual(e!.x);
    expect(e!.x + e!.w).toBeLessThanOrEqual(c!.x + 1e-9 + c!.w + 1000);
  });

  it("links each parent to its children as one elbow: bottom centre, across at one height, top centre", () => {
    const d = parseFlow("node a \"Ada\"\nnode b \"Bo\"\nnode c \"Cy\"\nnode e \"Ed\"\na -> b\na -> c\nb -> e").diagram;
    const lay = layoutFlow(d);
    const box = (id: string) => lay.nodes.get(id)!;
    const route = (from: string, to: string) => lay.routes.get(d.links.find((l) => l.from === from && l.to === to)!.id)!;
    for (const [from, to] of [["a", "b"], ["a", "c"], ["b", "e"]] as const) {
      const r = route(from, to);
      const p = box(from);
      const c = box(to);
      expect(r[0]).toEqual({ x: p.x + p.w / 2, y: p.y + p.h });
      expect(r[r.length - 1]).toEqual({ x: c.x + c.w / 2, y: c.y });
      // Down, across, down: no point leaves the space between the two.
      for (let i = 1; i < r.length; i++) expect(r[i - 1]!.x === r[i]!.x || r[i - 1]!.y === r[i]!.y).toBe(true);
    }
    // Ada's two links cross over at the same height.
    expect(route("a", "b")[1]!.y).toBe(route("a", "c")[1]!.y);
    // A flow that is no tree is routed as before: the layout gives no routes.
    const two = parseFlow("set direction=TB\na -> c\nb -> c\na -> b\na -> d").diagram;
    expect(layoutFlow(two).routes.size).toBe(0);
    // And the drawing uses them: the link from Ada to Bo ends in Bo's top.
    expect(treeRoutes(new Map([["p", { x: 0, y: 0, w: 40, h: 20 }], ["k", { x: 0, y: 60, w: 40, h: 20 }]]), [{ id: "l", from: "p", to: "k" }]).get("l")).toEqual([{ x: 20, y: 20 }, { x: 20, y: 60 }]);
  });

  it("is not used for a node with two parents, a sideways flow, or a chain", () => {
    const two = parseFlow("a -> c\nb -> c\na -> b\na -> d").diagram;
    const size = new Map(two.nodes.map((n) => [n.id, nodeSize(n)]));
    expect(treeLayout(two, two.nodes, two.links, size)).toBeNull();
    const side = parseFlow("set direction=LR\na -> b\na -> c").diagram;
    expect(treeLayout(side, side.nodes, side.links, new Map(side.nodes.map((n) => [n.id, nodeSize(n)])))).toBeNull();
    const chain = parseFlow("a -> b -> c").diagram;
    expect(treeLayout(chain, chain.nodes, chain.links, new Map(chain.nodes.map((n) => [n.id, nodeSize(n)])))).toBeNull();
  });
});

describe("a flow view of records", () => {
  it("draws arrows from a link column of any name, down, with fields under the title", async () => {
    const el = await mount(PEOPLE, (p) => Object.assign(p.view, { link: "manager", direction: "down", columns: ["name", "role"] }));
    expect(el.querySelectorAll(".selfp-fl-node[data-row]").length).toBe(4);
    const arrows = Array.from(el.querySelectorAll(".selfp-fl-links [data-from]")).map((a) => `${a.getAttribute("data-from")}>${a.getAttribute("data-to")}`);
    expect(arrows.sort()).toEqual(["r0>r1", "r0>r2", "r1>r3"]);
    expect(node(el, 1).textContent).toContain("Chef");
    // Down: the owner above the people who report to her, centred over them.
    const at = (row: number) => (/translate\(([-\d.]+) ([-\d.]+)\)/.exec(node(el, row).getAttribute("transform") ?? "") ?? []).slice(1).map(Number) as [number, number];
    expect(at(0)[1]).toBeLessThan(at(1)[1]);
    expect(at(1)[1]).toBe(at(2)[1]);
    expect(at(3)[1]).toBeGreaterThan(at(1)[1]);
    expect(el.querySelector("[data-testid=flow-missing]")).toBeNull();
  });

  it("colours steps by the first choice column when the view names none", async () => {
    const el = await mount(PEOPLE, (p) => Object.assign(p.view, { by: null, link: "manager" }));
    // The legend every view of these records shows (D259): a value and how many hold it.
    expect(Array.from(el.querySelectorAll(".v-legend-item")).map((i) => i.getAttribute("data-value"))).toEqual(["kitchen", "floor"]);
  });

  it("lists the names it finds nowhere, instead of dropping their arrows quietly", async () => {
    const el = await mount(PEOPLE.replace("Di, Bo, Cook", "Di, Bob, Cook"), (p) => Object.assign(p.view, { link: "manager" }));
    expect(el.querySelector("[data-testid=flow-missing]")?.textContent).toBe("No record is called “Bob”, so its arrow is left out.");
  });

  it("says so when the link names neither a column nor a table", async () => {
    const el = await mount(PEOPLE, (p) => Object.assign(p.view, { link: "boss" }));
    expect(el.querySelector("[data-testid=flow-missing]")?.textContent).toContain("no column or table called “boss”");
  });

  it("joins two people through a one-name column by setting it", async () => {
    const host = new FakeHost(PEOPLE.replace("name, manager", "name, manager:choice(Ada|Bo|Cy|Di)"));
    const el = await mount(host.text, (p) => Object.assign(p.view, { link: "manager" }), host);
    (el.querySelector(".v-g-tools .v-btn") as HTMLElement).click();
    (node(el, 2) as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    (node(el, 3) as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settle();
    expect(host.requests.length).toBe(1);
    expect(host.text).toContain("Di, Cy, Cook");
    expect(el.querySelector(".v-status")?.textContent).toBe("“Di” now has “Cy” as its manager.");
  });

  it("draws arrows from a table of links, labelled, and Join adds a record to it", async () => {
    const text = `${PEOPLE.replace("view: people as flow\n", "")}\n\`\`\`data legs\nfrom, to, label\nAda, Bo, hires\nBo, Di, trains\nCy, Nobody, helps\n\`\`\`\n\nview: people as flow\n`;
    const host = new FakeHost(text);
    const el = await mount(
      text,
      (p, all) => {
        const legs = all.find((x) => x.source.name === "legs") as Payload;
        Object.assign(p.view, { link: "legs" });
        p.related = [{ name: "legs", via: "from", key: "name", payload: legs }];
      },
      host,
      1,
    );
    expect(el.querySelector("[data-testid=flow-missing]")?.textContent).toBe("No record is called “Nobody”, so its arrow is left out.");
    expect(el.textContent).toContain("hires");
    (el.querySelector(".v-g-tools .v-btn") as HTMLElement).click();
    (node(el, 2) as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    (node(el, 3) as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settle();
    expect(host.requests.length).toBe(1);
    expect(host.text).toContain("Cy, Nobody, helps\nCy, Di");
  });
});
