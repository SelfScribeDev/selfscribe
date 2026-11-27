// @vitest-environment happy-dom
// A block written in a notation of the document's own (`data-self-rewrite`, D255): plugins draw
// it but offer no editing of their own, and a problem names the line the person wrote.

import { afterEach, describe, expect, it } from "vitest";
import type { EditHost, HydrateContext } from "selfscribe/client";
import { editsFor, lineLabel, REWRITTEN_NOTE } from "../src/client/dom.js";
import { createFlowClient } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";
import { parseFlow } from "../src/client/flow-parse.js";
import { createPollClient } from "../src/client/poll.js";
import { createSketchClient } from "../src/client/sketch.js";
import { createTikzClient } from "../src/client/tikz.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});

const asked: unknown[] = [];
const edits: EditHost = {
  read: async () => "",
  propose: async (_el, req) => {
    asked.push(req);
    return true;
  },
};
const ctx = (name: string, withEdits = true): HydrateContext => ({ name, root: document, warnOnce: () => undefined, ...(withEdits ? { edits } : {}) });

/** A block as the engine draws it: its text, and the line map when it was rewritten. */
function block(name: string, text: string, map?: string): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("data-self-plugin", name);
  if (map !== undefined) el.setAttribute("data-self-rewrite", map);
  el.textContent = text;
  document.body.append(el);
  return el;
}

const q = (el: ParentNode, id: string) => el.querySelector(`[data-testid="${id}"]`);

describe("editsFor", () => {
  it("gives the host to an ordinary block, nothing to a rewritten one, and marks it", () => {
    const plain = block("flow", "");
    expect(editsFor(plain, { edits })).toBe(edits);
    expect(plain.hasAttribute("data-selfp-rewritten")).toBe(false);
    const inner = document.createElement("span");
    block("flow", "", "1").append(inner);
    expect(editsFor(inner, { edits })).toBeUndefined();
    expect(inner.hasAttribute("data-selfp-rewritten")).toBe(true);
    expect(inner.getAttribute("aria-description")).toBe(REWRITTEN_NOTE);
    // No host (an export, a picture): nothing to refuse, nothing to say.
    const copy = block("flow", "", "1");
    expect(editsFor(copy, {})).toBeUndefined();
    expect(copy.hasAttribute("data-selfp-rewritten")).toBe(false);
  });
});

describe("lineLabel", () => {
  it("names the line written through the map, a line the notation adds, or the line itself", () => {
    expect(lineLabel(block("tikz", ""), 3)).toBe("Line 3");
    const el = block("tikz", "", "0 1 2 4 0");
    expect(lineLabel(el, 4)).toBe("Line 4 as written");
    expect(lineLabel(el, 2)).toBe("Line 1 as written");
    expect(lineLabel(el, 1)).toBe("A line your notation adds");
    expect(lineLabel(el, 9)).toBe("Line 9");
  });
});

const flowText = ['set direction=LR', 'node pier "Ferry pier"', 'node island "Island quay"', "pier -> island moving"].join("\n");

describe("plugin editors on a rewritten block", () => {
  it("flow draws the diagram with no Edit, and still offers it on a plain block", () => {
    const rewritten = block("flow", flowText, "0 1 2 3");
    createFlowClient().hydrate(rewritten, ctx("flow"));
    expect(rewritten.querySelector("svg")).not.toBeNull();
    expect(q(rewritten, "flow-edit")).toBeNull();
    expect(rewritten.hasAttribute("data-selfp-rewritten")).toBe(true);
    const plain = block("flow", flowText);
    createFlowClient().hydrate(plain, ctx("flow"));
    expect(q(plain, "flow-edit")).not.toBeNull();
    expect(plain.hasAttribute("data-selfp-rewritten")).toBe(false);
  });

  it("sketch offers no Draw", () => {
    const rewritten = block("sketch", "", "");
    void createSketchClient().hydrate(rewritten, ctx("sketch"));
    expect(q(rewritten, "sketch-draw")).toBeNull();
    const plain = block("sketch", "");
    void createSketchClient().hydrate(plain, ctx("sketch"));
    expect(q(plain, "sketch-draw")).not.toBeNull();
  });

  it("a poll shows its counts with no buttons to vote", () => {
    const rewritten = block("poll", "Where?\n- Café (2)\n- Noodles (1)", "1 2 3");
    createPollClient().hydrate(rewritten, ctx("poll"));
    expect(rewritten.querySelectorAll(".selfp-poll-opt")).toHaveLength(2);
    expect(rewritten.querySelectorAll("button")).toHaveLength(0);
    const plain = block("poll", "Where?\n- Café (2)\n- Noodles (1)");
    createPollClient().hydrate(plain, ctx("poll"));
    expect(plain.querySelectorAll("button")).toHaveLength(2);
  });
});

describe("problems name the line written", () => {
  it("flow", () => {
    const text = `${flowText}\npier -> -> island`;
    const bad = parseFlow(text).errors[0];
    expect(bad).toBeDefined();
    // The written body was one line shorter: `first` added the direction.
    const map = text.split("\n").map((_, i) => String(i)).join(" ");
    const el = block("flow", text, map);
    createFlowClient().hydrate(el, ctx("flow", false));
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain(`Line ${(bad?.line ?? 0) - 1} as written:`);
  });

  it("tikz, for a syntax error and for what it skips", () => {
    const err = block("tikz", "\\draw (0,0) -- (1,1);\n\\node at (0,0) {A}\n", "3 7");
    createTikzClient().hydrate(err, ctx("tikz", false));
    expect(err.querySelector(".selfp-card-error")?.textContent).toContain("Line 7 as written:");
    const skip = block("tikz", "\\draw (0,0) -- (1,1);\n\\foreach \\i in {1,2} \\draw (\\i,0) circle (2pt);", "1 5");
    createTikzClient().hydrate(skip, ctx("tikz", false));
    expect(skip.querySelector(".selfp-tikz-note")?.textContent).toBe("Not drawn: \\foreach (line 5 as written).");
  });
});
