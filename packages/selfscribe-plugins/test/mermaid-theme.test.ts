// @vitest-environment happy-dom
// Mermaid's auto theme follows the page: its colours are bound to CSS variables after drawing.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { bindColors, colorRoles, createMermaidClient, themeVariables } from "../src/client/mermaid.js";
import { MERMAID_ROLES_CSS, MERMAID_VARIABLES, mermaidRoleCss, mermaidRoleName } from "../src/client/mermaid-roles.js";
import { CSS } from "../src/client/styles.js";

const ctx: HydrateContext = { name: "mermaid", root: document, warnOnce: () => undefined };

function marker(text: string): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "mermaid");
  el.textContent = text;
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("mermaid auto theme", () => {
  it("gives every role its own colour, so each colour leads back to one role", () => {
    const el = marker("");
    const vars = themeVariables(el);
    const roles = colorRoles(vars);
    const byRole = new Map<string, string>();
    for (const [key, role] of Object.entries(MERMAID_VARIABLES)) {
      const c = String(vars[key]);
      const name = mermaidRoleName(role);
      expect(byRole.get(name) ?? c, key).toBe(c);
      byRole.set(name, c);
      expect(roles.get(c), key).toBe(name);
    }
  });

  it("defines every role in the stylesheet from the page's tokens", () => {
    expect(CSS).toContain(MERMAID_ROLES_CSS);
    for (const role of Object.values(MERMAID_VARIABLES)) {
      expect(MERMAID_ROLES_CSS).toContain(`--selfp-mm-${mermaidRoleName(role)}:${mermaidRoleCss(role)}`);
    }
    expect(mermaidRoleCss(["accent", "bg", 20])).toBe("color-mix(in srgb,var(--selfp-accent) 20%,var(--selfp-bg))");
  });

  it("reads a dark page's tokens", () => {
    const el = marker("");
    el.style.setProperty("--doc-bg", "#101010");
    el.style.setProperty("--doc-fg", "#f0f0f0");
    el.style.color = "rgb(240, 240, 240)";
    const vars = themeVariables(el);
    expect(vars.darkMode).toBe(true);
    expect(vars.background).toBe("#101010");
    expect(vars.signalTextColor).toBe("#f0f0f0");
  });

  it("binds colours in Mermaid's stylesheet, style attributes and paint attributes, and leaves the rest", () => {
    const el = marker("");
    el.innerHTML =
      '<svg id="m1"><style>#m1 .actor{fill:#F2E1DA;stroke:#ce927a}#face{fill:#123456}#m1 .x{marker-end:url(#ce927a)}</style>' +
      '<rect fill="#f2e1da" stroke="#999999"></rect><path style="fill: rgb(242, 225, 218); stroke: rgba(242, 225, 218, 0.5)"></path></svg>';
    bindColors(
      el,
      new Map([
        ["#f2e1da", "accent-bg-20"],
        ["#ce927a", "accent-bg-62"],
      ]),
    );
    const css = el.querySelector("style")?.textContent ?? "";
    expect(css).toContain("#m1 .actor{fill:var(--selfp-mm-accent-bg-20,#F2E1DA);stroke:var(--selfp-mm-accent-bg-62,#ce927a)}");
    // Selectors and url() references are not colours.
    expect(css).toContain("#face{fill:#123456}");
    expect(css).toContain("url(#ce927a)");
    // A presentation attribute gets a rule of no weight, so Mermaid's own rules still win.
    expect(css).toContain(':where(#m1 [fill="#f2e1da"]){fill:var(--selfp-mm-accent-bg-20,#f2e1da)}');
    expect(css).not.toContain("#999999");
    const style = el.querySelector("path")?.getAttribute("style") ?? "";
    expect(style).toContain("fill: var(--selfp-mm-accent-bg-20,rgb(242, 225, 218))");
    // A see-through colour keeps its own value.
    expect(style).toContain("stroke: rgba(242, 225, 218, 0.5)");
  });

  it("binds a drawn diagram's colours to the page", async () => {
    const api = {
      initialize: vi.fn(),
      render: vi.fn(async () => {
        const vars = (api.initialize.mock.calls.at(-1)?.[0] as { themeVariables: Record<string, string> }).themeVariables;
        return { svg: `<svg id="d1"><style>#d1 .messageText{fill:${vars.signalTextColor}}#d1 .actor-line{stroke:${vars.actorLineColor}}</style><rect fill="${vars.actorBkg}"></rect></svg>` };
      }),
    };
    const el = marker("sequenceDiagram\nA->>B: hi");
    await createMermaidClient({ theme: "auto" }, async () => api).hydrate(el, ctx);
    const css = el.querySelector("style")?.textContent ?? "";
    expect(css).toMatch(/\.messageText\{fill:var\(--selfp-mm-fg,#[0-9a-f]{6}\)\}/);
    expect(css).toMatch(/\.actor-line\{stroke:var\(--selfp-mm-muted,#[0-9a-f]{6}\)\}/);
    expect(css).toMatch(/\[fill="#[0-9a-f]{6}"\]\)\{fill:var\(--selfp-mm-accent-bg-20,/);
  });

  it("leaves Mermaid's own themes alone", async () => {
    const api = { initialize: vi.fn(), render: vi.fn(async () => ({ svg: '<svg id="d2"><style>#d2 .a{fill:#ffffff}</style></svg>' })) };
    const el = marker("graph LR\nA-->B");
    await createMermaidClient({ theme: "forest" }, async () => api).hydrate(el, ctx);
    expect(el.querySelector("style")?.textContent).toBe("#d2 .a{fill:#ffffff}");
  });
});
