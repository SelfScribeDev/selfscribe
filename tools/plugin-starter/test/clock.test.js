import { describe, expect, it } from "vitest";
import plugin from "../src/index.js";

// What the engine draws for a `clock` block: the plugin receives this element.
function block(text) {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "clock");
  el.textContent = text;
  document.body.append(el);
  return el;
}

describe("clock", () => {
  it("has a rule that makes a clock block", () => {
    expect(plugin.rules.some((r) => r.includes("-> clock"))).toBe(true);
  });

  it("draws one card per zone and stops its timer on clean-up", () => {
    const el = block("Europe/Lisbon\nAsia/Tokyo");
    const stop = plugin.hydrate(el, { name: "clock", root: document.body, warnOnce() {} });
    expect(el.querySelectorAll(".selfx-clock div")).toHaveLength(2);
    expect(el.textContent).toContain("Lisbon");
    expect(typeof stop).toBe("function");
    stop();
  });
});
