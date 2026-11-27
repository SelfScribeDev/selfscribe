// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Client = typeof import("../src/client/index.js");
let client: Client;

beforeEach(async () => {
  vi.resetModules();
  client = await import("../src/client/index.js");
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("registry", () => {
  it("has the built-in client plugins", () => {
    expect(client.plugins()).toEqual(["mermaid", "math"]);
    expect(client.getPlugin("mermaid")?.name).toBe("mermaid");
  });

  it("registers, replaces and unregisters", () => {
    const shout = { name: "shout", hydrate: vi.fn() };
    const off = client.registerPlugin(shout);
    expect(client.plugins()).toContain("shout");
    expect(client.getPlugin("shout")).toBe(shout);

    const again = { name: "shout", hydrate: vi.fn() };
    client.registerPlugin(again);
    expect(client.getPlugin("shout")).toBe(again);
    off(); // stale disposer: does not remove the replacement
    expect(client.getPlugin("shout")).toBe(again);

    expect(client.unregisterPlugin("shout")).toBe(true);
    expect(client.plugins()).not.toContain("shout");
    expect(client.unregisterPlugin("shout")).toBe(false);
  });

  it("a built-in can be replaced by the host", () => {
    const mine = { name: "mermaid", hydrate: vi.fn() };
    client.registerPlugin(mine);
    expect(client.getPlugin("mermaid")).toBe(mine);
    expect(client.plugins().filter((n) => n === "mermaid")).toHaveLength(1);
  });

  it("rejects invalid registrations", () => {
    expect(() => client.registerPlugin({ name: "", hydrate: () => {} })).toThrow(TypeError);
    expect(() => client.registerPlugin({ name: "a b", hydrate: () => {} })).toThrow(TypeError);
    expect(() => client.registerPlugin({ name: "x", hydrate: undefined as never })).toThrow(TypeError);
  });

  it("state is shared by all importers", async () => {
    const again = await import("../src/client/index.js");
    client.registerPlugin({ name: "chart", hydrate: () => {} });
    expect(again.plugins()).toContain("chart");
  });
});

describe("hydrate", () => {
  it("runs the matching plugin once per element", async () => {
    const hydrateFn = vi.fn((el: Element) => {
      el.textContent = (el.textContent ?? "").toUpperCase();
    });
    client.registerPlugin({ name: "shout", hydrate: hydrateFn });
    document.body.innerHTML =
      '<div data-self-plugin="shout">a&lt;</div><p>x <span data-self-plugin="shout">b</span></p>';

    const first = await client.hydrate(document.body);
    expect(hydrateFn).toHaveBeenCalledTimes(2);
    expect(first.hydrated).toHaveLength(2);
    expect(first.failed).toHaveLength(0);
    expect(document.body.innerHTML).toBe(
      '<div data-self-plugin="shout" data-self-hydrated="done">A&lt;</div>' +
        '<p>x <span data-self-plugin="shout" data-self-hydrated="done">B</span></p>',
    );

    const second = await client.hydrate(document.body);
    expect(hydrateFn).toHaveBeenCalledTimes(2);
    expect(second.hydrated).toHaveLength(0);
  });

  it("overlapping calls never run a plugin twice on one element", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const hydrateFn = vi.fn(() => gate);
    client.registerPlugin({ name: "slow", hydrate: hydrateFn });
    document.body.innerHTML = '<div data-self-plugin="slow">x</div>';

    const a = client.hydrate(document.body);
    const b = client.hydrate(document.body);
    expect(document.body.firstElementChild?.getAttribute("data-self-hydrated")).toBe("pending");
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(hydrateFn).toHaveBeenCalledTimes(1);
    expect(ra.hydrated.length + rb.hydrated.length).toBe(1);
  });

  it("passes a context and includes the root itself", async () => {
    const hydrateFn = vi.fn();
    client.registerPlugin({ name: "chart", hydrate: hydrateFn });
    const root = document.createElement("div");
    root.setAttribute("data-self-plugin", "chart");
    root.innerHTML = '<span data-self-plugin="chart">1</span>';
    await client.hydrate(root);
    expect(hydrateFn).toHaveBeenCalledTimes(2);
    expect(hydrateFn.mock.calls[0]?.[0]).toBe(root);
    const ctx = hydrateFn.mock.calls[0]?.[1];
    expect(ctx.name).toBe("chart");
    expect(ctx.root).toBe(root);
    expect(typeof ctx.warnOnce).toBe("function");
  });

  it("defaults to document", async () => {
    const hydrateFn = vi.fn();
    client.registerPlugin({ name: "chart", hydrate: hydrateFn });
    document.body.innerHTML = '<div data-self-plugin="chart"></div>';
    await client.hydrate();
    expect(hydrateFn).toHaveBeenCalledTimes(1);
  });

  it("leaves elements with no registered plugin untouched, for a later call", async () => {
    document.body.innerHTML = '<div data-self-plugin="later">x</div>';
    const r = await client.hydrate(document.body);
    expect(r.hydrated).toHaveLength(0);
    expect(document.body.innerHTML).toBe('<div data-self-plugin="later">x</div>');

    const hydrateFn = vi.fn();
    client.registerPlugin({ name: "later", hydrate: hydrateFn });
    await client.hydrate(document.body);
    expect(hydrateFn).toHaveBeenCalledTimes(1);
  });

  it("honours `only`", async () => {
    const a = vi.fn();
    const b = vi.fn();
    client.registerPlugin({ name: "aa", hydrate: a });
    client.registerPlugin({ name: "bb", hydrate: b });
    document.body.innerHTML = '<i data-self-plugin="aa"></i><i data-self-plugin="bb"></i>';
    await client.hydrate(document.body, { only: ["bb"] });
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("a failing plugin keeps the static output and reports through onError", async () => {
    const boom = new Error("boom");
    client.registerPlugin({
      name: "bad",
      hydrate: async () => {
        throw boom;
      },
    });
    client.registerPlugin({ name: "good", hydrate: (el) => void (el.textContent = "ok") });
    document.body.innerHTML = '<div data-self-plugin="bad">static</div><div data-self-plugin="good">x</div>';
    const onError = vi.fn();
    const r = await client.hydrate(document.body, { onError });
    expect(onError).toHaveBeenCalledWith(document.body.firstElementChild, boom, "bad");
    expect(r.failed).toHaveLength(1);
    expect(r.hydrated).toHaveLength(1);
    expect(document.body.innerHTML).toBe(
      '<div data-self-plugin="bad" data-self-hydrated="error">static</div>' +
        '<div data-self-plugin="good" data-self-hydrated="done">ok</div>',
    );
  });

  it("default onError is a console warning; hydrate never rejects", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    client.registerPlugin({
      name: "bad",
      hydrate: () => {
        throw new Error("sync boom");
      },
    });
    document.body.innerHTML = '<div data-self-plugin="bad">static</div>';
    await expect(client.hydrate(document.body)).resolves.toMatchObject({ hydrated: [] });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("hands the host's edit API to plugins only when given (D83)", async () => {
    const seen: unknown[] = [];
    client.registerPlugin({ name: "grid", hydrate: (_el, ctx) => void seen.push(ctx.edits) });
    const edits = { read: async () => "", propose: async () => true };
    document.body.innerHTML = '<div data-self-plugin="grid"></div><div data-self-plugin="grid"></div>';
    const [a, b] = Array.from(document.body.children);
    await client.hydrate(a as Element, { edits });
    await client.hydrate(b as Element);
    expect(seen).toEqual([edits, undefined]);
  });

  it("does nothing without a DOM root", async () => {
    await expect(client.hydrate(null as never)).resolves.toEqual({ hydrated: [], failed: [] });
  });
});

describe("selector plugins (D84)", () => {
  it("claims ordinary output once, and says which blocks need hydration", async () => {
    const seen: string[] = [];
    client.registerPlugin({
      name: "highlight",
      selector: "pre > code",
      hint: "<pre><code",
      hydrate: (el) => {
        seen.push(el.textContent ?? "");
      },
    });
    document.body.innerHTML = '<pre><code lang="js">let a</code></pre><p><code>inline</code></p><pre><code>b</code></pre>';
    const r = await client.hydrate(document.body);
    expect(seen).toEqual(["let a", "b"]);
    expect(r.hydrated).toHaveLength(2);
    expect(document.querySelector("pre code")?.getAttribute(client.HYDRATED_ATTR)).toBe("done");
    await client.hydrate(document.body);
    expect(seen).toHaveLength(2);
    expect(client.needsHydration('<pre><code lang="js">x</code></pre>')).toBe(true);
    expect(client.needsHydration("<p>plain</p>")).toBe(false);
    expect(client.needsHydration('<div data-self-plugin="x"></div>')).toBe(true);
  });

  it("respects `only` and ignores a bad selector", async () => {
    const hydrate = vi.fn();
    client.registerPlugin({ name: "bad", selector: "::nope((", hydrate });
    client.registerPlugin({ name: "code2", selector: "code", hydrate });
    document.body.innerHTML = "<code>x</code>";
    await client.hydrate(document.body, { only: ["bad"] });
    expect(hydrate).not.toHaveBeenCalled();
    await client.hydrate(document.body);
    expect(hydrate).toHaveBeenCalledTimes(1);
  });
});

describe("clean-up (v1.6)", () => {
  it("dispose() runs what hydrate returned, once, and lets hydrate draw again", async () => {
    const stop = vi.fn();
    const hydrate = vi.fn(() => stop);
    client.registerPlugin({ name: "clock", hydrate });
    document.body.innerHTML = '<div id="a"><pre data-self-plugin="clock">12:00</pre></div>';
    await client.hydrate(document.body);
    expect(hydrate).toHaveBeenCalledTimes(1);
    expect(client.dispose(document.getElementById("a") as Element)).toBe(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(client.dispose(document.body)).toBe(0);
    await client.hydrate(document.body);
    expect(hydrate).toHaveBeenCalledTimes(2);
  });
});
