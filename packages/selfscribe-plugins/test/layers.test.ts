// @vitest-environment happy-dom
// `layers`: stacks side by side, and paths down and up through them. (The single stack and the
// pyramid are tested in concept-blocks.test.ts.)

import { afterEach, describe, expect, it } from "vitest";
import { TEXTS } from "../src/catalog-texts.js";
import { createLayersClient, parseLayers } from "../src/client/layers.js";

afterEach(() => {
  document.body.innerHTML = "";
});

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createLayersClient().hydrate(pre, {} as never);
  return pre;
};
const legs = (text: string, i = 0) => parseLayers(text).paths[i]?.legs.map((g) => [g.stack, g.from, g.to, g.stops.join(",")]);

const net = "Application | HTTP\nTransport | TCP\nNetwork | IP\nLink | Wi-Fi";
const two = `# A web request, end to end\nLaptop:\n${net}\nServer:\n${net.replace("Wi-Fi", "Ethernet")}\npath Request: Application > Transport > Network > Link > Network > Transport > Application`;

describe("reading stacks and paths", () => {
  it("reads a path down one stack, its name, and the layers in the order written", () => {
    const l = parseLayers(`${net}\npath Request: Application > Transport > Network > Link`);
    expect(l.problems).toEqual([]);
    expect(l.stacks).toEqual([""]);
    expect(l.rows).toHaveLength(4);
    expect(l.paths.map((p) => [p.name, p.steps.join("/")])).toEqual([["Request", "Application/Transport/Network/Link"]]);
    expect(legs(`${net}\npath Request: Application > Transport > Network > Link`)).toEqual([[0, 0, 3, "0,1,2,3"]]);
    // No name, arrows written other ways, odd spacing and case.
    expect(legs(`${net}\npath application->LINK  →  network`)).toEqual([
      [0, 0, 3, "0,3"],
      [0, 3, 2, "2"],
    ]);
  });

  it("reads stacks by their names, and a path that goes down one and up the next where it turns", () => {
    const l = parseLayers(two);
    expect(l.problems).toEqual([]);
    expect(l.title).toBe("A web request, end to end");
    expect(l.stacks).toEqual(["Laptop", "Server"]);
    expect(l.rows.map((r) => r.stack)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(legs(two)).toEqual([
      [0, 0, 3, "0,1,2,3"],
      [1, 3, 0, "2,1,0"],
    ]);
    // The same layer twice crosses on its row.
    expect(legs(two.replace("Link > Network", "Link > Link > Network"))).toEqual([
      [0, 0, 3, "0,1,2,3"],
      [1, 3, 0, "3,2,1,0"],
    ]);
  });

  it("lines stacks up by their bottoms, and goes up and down a router between two machines", () => {
    const src = "Laptop:\nApplication\nTransport\nNetwork\nLink\nRouter:\nNetwork\nLink\nServer:\nApplication\nTransport\nNetwork\nLink\npath Packet: Application > Transport > Network > Link > Network > Link > Network > Transport > Application";
    expect(parseLayers(src).problems).toEqual([]);
    expect(legs(src)).toEqual([
      [0, 0, 3, "0,1,2,3"],
      [1, 3, 2, "2"],
      [1, 2, 3, "3"],
      [2, 3, 0, "2,1,0"],
    ]);
  });

  it("starts in the stack a path names first, and crosses away from it", () => {
    const reply = two.replace(/path .*/, "path Reply: Server Application > Transport > Network > Link > Link > Network > Transport > Application");
    expect(parseLayers(reply).problems).toEqual([]);
    expect(legs(reply)).toEqual([
      [1, 0, 3, "0,1,2,3"],
      [0, 3, 0, "3,2,1,0"],
    ]);
  });

  it("says in words what it cannot follow, and draws the rest", () => {
    const a = parseLayers("Application\nLink\npath Application > Nowhere > Link");
    expect(a.problems).toEqual([{ line: 3, message: '"Nowhere" is not a layer: a path names layers as they are written, such as Application, Link' }]);
    expect(a.paths[0]?.legs[0]?.stops).toEqual([0, 1]);
    expect(parseLayers("Application\nLink\npath Application > Application > Link").problems[0]?.message).toBe('"Application" comes twice in a row: name the next layer down or up');
    expect(parseLayers("Application\nLink\npath Lonely > Application").problems.map((p) => p.message)).toEqual([
      '"Lonely" is not a layer: a path names layers as they are written, such as Application, Link',
      "a path names at least two layers, with > between them: path Request: Application > Link",
    ]);
    const pyramid = parseLayers("pyramid\nTop\nBottom\npath Top > Bottom");
    expect(pyramid.paths).toEqual([]);
    expect(pyramid.problems[0]?.message).toContain("not a pyramid");
    const empty = parseLayers("Laptop:\nServer:\nApplication");
    expect(empty.stacks).toEqual(["Server"]);
    expect(empty.rows[0]?.stack).toBe(0);
    expect(empty.problems).toEqual([{ line: 1, message: '"Laptop:" has no layers under it: write them one a line below it' }]);
    // A layer called Path, and a line with a colon in it, are still layers.
    expect(parseLayers("Path | /usr/bin\nNote: kept").rows.map((r) => r.name)).toEqual(["Path", "Note: kept"]);
  });
});

describe("drawing stacks and paths", () => {
  it("leaves a stack with no path or names drawn as it always was", () => {
    const el = draw(net);
    const box = el.querySelector(".selfp-ly-box") as HTMLElement;
    expect(box.classList.contains("is-route")).toBe(false);
    expect(box.getAttribute("style")).toBeNull();
    expect(el.querySelector(".selfp-ly-band")?.getAttribute("style")).toBe("--ly-c:#2f6fde");
    expect(el.querySelector(".selfp-ly-wire, .selfp-ly-paths, .selfp-problem")).toBeNull();
  });

  it("draws a path down one stack in a rail beside it, an arrowhead at each layer, and names it below", () => {
    const el = draw(`${net}\npath Request: Application > Transport > Network > Link`);
    const box = el.querySelector(".selfp-ly-box") as HTMLElement;
    expect(box.style.getPropertyValue("--ly-cols")).toBe("[s0] max-content minmax(0,1fr) max-content [e0 w0] 20px [w0x]");
    expect(box.style.getPropertyValue("--ly-cols-n")).toBe("[s0] minmax(0,1fr) [e0 w0] 20px [w0x]");
    const wires = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ly-wire"));
    expect(wires.map((w) => w.style.gridRow)).toEqual(["1", "2", "3", "4"]);
    expect(el.querySelectorAll(".selfp-ly-start")).toHaveLength(1);
    expect(el.querySelectorAll(".selfp-ly-tip.is-down")).toHaveLength(3);
    // The line runs from the middle of the first row to the middle of the last.
    const runs = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ly-run"));
    expect(runs.map((r) => /top:([^;]*);bottom:([^;]*)/.exec(r.getAttribute("style") ?? "")?.slice(1))).toEqual([
      ["calc(50% + 0px)", "-2px"],
      ["-2px", "-2px"],
      ["-2px", "-2px"],
      ["-2px", "calc(50% - 0px)"],
    ]);
    const key = el.querySelector(".selfp-ly-key") as HTMLElement;
    expect(key.getAttribute("aria-label")).toBe("Request: Application, Transport, Network, Link");
    expect(key.querySelector(".selfp-ly-pname")?.textContent).toBe("Request");
    expect(key.querySelector(".selfp-ly-route")?.textContent).toBe("Application → Transport → Network → Link");
  });

  it("draws two stacks side by side, rows level, the path across between them and up the second", () => {
    const el = draw(two);
    const box = el.querySelector(".selfp-ly-box") as HTMLElement;
    expect(box.classList.contains("is-stacks")).toBe(true);
    expect(box.style.getPropertyValue("--ly-cols")).toBe("[s0] max-content minmax(0,1fr) [e0 w0] 44px [w0x s1] max-content minmax(0,1fr) [e1]");
    expect(Array.from(el.querySelectorAll(".selfp-ly-stack")).map((s) => s.textContent)).toEqual(["Laptop", "Server"]);
    const bands = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ly-band"));
    expect(bands.map((b) => /grid-column:([^;]*);grid-row:(\d+)/.exec(b.getAttribute("style") ?? "")?.slice(1).join(" "))).toEqual(["s0/e0 2", "s0/e0 3", "s0/e0 4", "s0/e0 5", "s1/e1 2", "s1/e1 3", "s1/e1 4", "s1/e1 5"]);
    expect(bands[4]?.getAttribute("aria-label")).toBe("Server, Application: HTTP");
    // The same layer has the same colour in both stacks.
    expect(bands[2]?.style.getPropertyValue("--ly-c")).toBe(bands[6]?.style.getPropertyValue("--ly-c"));
    // Down on the left of the gap, across the bottom row, up on the right.
    const across = el.querySelector<HTMLElement>(".selfp-ly-across") as HTMLElement;
    expect([across.style.left, across.style.width, (across.parentElement as HTMLElement).style.gridRow]).toEqual(["10px", "24px", "5"]);
    expect(Array.from(el.querySelectorAll<HTMLElement>(".selfp-ly-tip.is-up")).map((t) => t.style.left)).toEqual(["34px", "34px", "34px"]);
    expect(el.querySelector(".selfp-ly-key")?.getAttribute("aria-label")).toBe("Request: Application, Transport, Network, Link on Laptop; then Network, Transport, Application on Server");
  });

  it("gives a second path its own lanes, colour and dashes, and an arrowhead where it comes across", () => {
    const el = draw(`${two}\npath Reply: Server Application > Transport > Network > Link > Link > Network > Transport > Application`);
    const keys = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ly-key"));
    expect(keys.map((k) => k.classList.contains("is-dashed"))).toEqual([false, true]);
    expect(keys[1]?.style.getPropertyValue("--ly-p")).toBe("var(--selfp-accent)");
    expect((el.querySelector(".selfp-ly-box") as HTMLElement).style.getPropertyValue("--ly-cols")).toContain("[e0 w0] 68px [w0x s1]");
    const left = el.querySelector<HTMLElement>(".selfp-ly-tip.is-left") as HTMLElement;
    expect([left.style.left, left.style.getPropertyValue("--ly-dy")]).toEqual(["22px", "5px"]);
  });

  it("shows the first problem, and examples in the catalogue draw with none", () => {
    const el = draw("Application\nLink\npath Application > Nowhere > Link\npath Link > Link");
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 3: "Nowhere" is not a layer: a path names layers as they are written, such as Application, Link. (2 more)');
    for (const ex of TEXTS.layers?.examples ?? []) {
      const body = ex.body.replace(/^```[^\n]*\n/, "").replace(/\n```\s*$/, "");
      expect(parseLayers(body).problems, ex.title).toEqual([]);
    }
  });
});
