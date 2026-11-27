// @vitest-environment happy-dom
// Plugins of your own (v1.6): definePlugin, pluginFromModule and registerPlugins.

import { afterEach, describe, expect, it } from "vitest";
import { getPlugin } from "selfscribe/client";
import { definePlugin, pluginFromModule, registerPlugins } from "../src/module.js";

let off: (() => void) | null = null;
afterEach(() => {
  off?.();
  off = null;
});

const clock = definePlugin({
  name: "clock",
  title: "Clock",
  rules: ["inline  {{clock}}  -> clock"],
  hydrate(element) {
    element.textContent = "12:00";
  },
});

describe("registerPlugins", () => {
  it("registers the built-ins named in only, and every extra", () => {
    const r = registerPlugins({ only: ["chart"], extra: [pluginFromModule(clock, "clock.js")] });
    off = r.off;
    expect(r.names).toEqual(["chart", "clock"]);
    expect(getPlugin("clock")).toBeDefined();
    expect(getPlugin("chart")).toBeDefined();
  });

  it("off takes them away again", () => {
    const r = registerPlugins({ only: [], extra: [pluginFromModule(clock, "clock.js")] });
    expect(r.names).toEqual(["clock"]);
    r.off();
    expect(getPlugin("clock")).toBeUndefined();
  });

  it("keeps the version and the hosts a plugin contacts", () => {
    const info = pluginFromModule({ ...clock, version: "1.2.0", network: ["tile.openstreetmap.org", "bad host!"], credits: "Uses Leaflet (BSD-2)." }, "map.js");
    expect(info.version).toBe("1.2.0");
    expect(info.reaches).toEqual(["tile.openstreetmap.org"]);
    expect(info.requires.network).toBe(true);
    expect(info.credits).toContain("Leaflet");
    expect(pluginFromModule(clock, "clock.js").reaches).toBeUndefined();
  });

  it("says in plain words what is wrong with a module", () => {
    expect(() => pluginFromModule({} as never, "empty.js")).toThrow(/empty\.js/);
  });
});
