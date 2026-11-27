// @vitest-environment happy-dom
// A concept block's own stylesheet: added once a page (and once a shadow root), marked so an
// exported page collects it, and carrying the rules that keep a block whole on paper.

import { describe, expect, it } from "vitest";
import { ensureBlockStyle, printRules, styled } from "../src/client/block-style.js";

describe("a block's own stylesheet", () => {
  it("is added once, marked for export, with the print rules after the block's own", () => {
    const a = document.createElement("pre");
    const b = document.createElement("pre");
    document.body.append(a, b);
    ensureBlockStyle(a, "demo", ".selfp-demo{color:red}");
    ensureBlockStyle(b, "demo", ".selfp-demo{color:red}");
    const styles = document.querySelectorAll('style[data-selfscribe-plugins="demo"]');
    expect(styles).toHaveLength(1);
    expect(styles[0]?.id).toBe("selfscribe-plugins-block-demo");
    expect(styles[0]?.textContent).toBe(`.selfp-demo{color:red}${printRules("demo")}`);
  });

  it("keeps a block whole on a page, with its caption and with the sentence before it", () => {
    const css = printRules("risks");
    expect(css).toBe("@media print{.selfp-risks{break-inside:avoid;break-before:avoid}.selfp-risks .selfp-cap{break-after:avoid}}");
  });

  it("goes into the shadow root a block is drawn in, as well as the page", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    const pre = document.createElement("pre");
    root.append(pre);
    ensureBlockStyle(pre, "shadowed", ".selfp-shadowed{color:blue}");
    expect(root.querySelectorAll("style#selfscribe-plugins-block-shadowed")).toHaveLength(1);
    expect(document.head.querySelectorAll("style#selfscribe-plugins-block-shadowed")).toHaveLength(1);
  });

  it("is in place before the block draws", async () => {
    const seen: number[] = [];
    const client = styled("ordered", ".selfp-ordered{color:green}", {
      name: "ordered",
      hydrate() {
        seen.push(document.querySelectorAll('style[data-selfscribe-plugins="ordered"]').length);
      },
    });
    const pre = document.createElement("pre");
    document.body.append(pre);
    await client.hydrate(pre, {} as never);
    expect(seen).toEqual([1]);
  });
});
