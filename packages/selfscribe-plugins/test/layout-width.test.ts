// @vitest-environment happy-dom
// Renderers size their drawing to the width a block is laid out at, not its size on screen: a
// card's picture is the page scaled down with a transform, and must look like the page.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { layoutWidth } from "../src/client/dom.js";
import { createMusicClient } from "../src/client/music.js";
import { createMermaidClient } from "../src/client/mermaid.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };

/** A block laid out 700px wide but drawn at a quarter of that (a scaled picture). */
function scaled(name: string, text: string, tag = "div"): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute("data-self-plugin", name);
  el.textContent = text;
  document.body.appendChild(el);
  Object.defineProperty(el, "offsetWidth", { configurable: true, get: () => 700 });
  el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 175, bottom: 50, width: 175, height: 50, toJSON: () => ({}) });
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("layout width", () => {
  it("is the laid-out width, not the scaled one, with the screen width as a fallback", () => {
    expect(layoutWidth(scaled("x", ""))).toBe(700);
    const plain = document.createElement("div");
    plain.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 320, bottom: 0, width: 320, height: 0, toJSON: () => ({}) });
    expect(layoutWidth(plain)).toBe(320);
  });

  it("a tune is engraved for the page's column in a scaled picture", async () => {
    const renderAbc = vi.fn((targets: HTMLElement[], _code: string, _params?: Record<string, unknown>) => {
      for (const t of targets) t.innerHTML = '<svg width="600" height="100"></svg>';
      return targets.map(() => ({}));
    });
    await createMusicClient(async () => ({ renderAbc })).hydrate(scaled("music", "X:1\nK:G\nGAG"), ctx);
    const params = renderAbc.mock.calls[0]?.[2] as { staffwidth: number };
    expect(params.staffwidth).toBe(676);
  });

  it("a Gantt chart is laid out for the page's column in a scaled picture", async () => {
    const api = { initialize: vi.fn(), render: vi.fn(async () => ({ svg: "<svg></svg>" })) };
    await createMermaidClient({ theme: "default" }, async () => api).hydrate(scaled("mermaid", "gantt\n", "pre"), ctx);
    const config = api.initialize.mock.calls[0]?.[0] as { gantt: { useWidth: number } };
    expect(config.gantt.useWidth).toBe(656);
  });
});
