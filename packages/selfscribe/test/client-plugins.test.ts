// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The default plugins' `import('mermaid')` and `import('katex')` are served by mocks
// (whether or not the optional peers are installed); the factories count how often they
// run, which is how many times the peer was actually imported.
const peers = vi.hoisted(() => ({
  mermaidImports: 0,
  katexImports: 0,
  mermaidFails: false,
  mermaid: {
    initialize: (_config: Record<string, unknown>) => {},
    render: async (id: string, text: string) => ({ svg: `<svg id="${id}"><text>${text}</text></svg>` }),
  },
  katex: {
    render: (tex: string, el: HTMLElement, opts: Record<string, unknown>) => {
      el.innerHTML = `<math data-display="${String(opts.displayMode)}"><mi>${tex}</mi></math>`;
    },
  },
}));


type Client = typeof import("../src/client/index.js");
let client: Client;

// Expected engine output, read from the conformance suite at transform time (Vite glob).
type Glob = (pattern: string, options: { query: string; import: string; eager: true }) => Record<string, string>;
const FIXTURES = (import.meta as unknown as { glob: Glob }).glob("../../../spec/conformance/*.html", {
  query: "?raw",
  import: "default",
  eager: true,
});
const fixture = (name: string): string => {
  const html = FIXTURES[`../../../spec/conformance/${name}`];
  if (html === undefined) throw new Error(`missing fixture ${name}`);
  return html;
};

beforeEach(async () => {
  vi.resetModules();
  peers.mermaidImports = 0;
  peers.katexImports = 0;
  peers.mermaidFails = false;
  // Registered afresh per test so each test sees its own (lazy) peer imports.
  vi.doMock("mermaid", () => {
    peers.mermaidImports++;
    if (peers.mermaidFails) throw new Error("Cannot find package 'mermaid'");
    return { default: peers.mermaid };
  });
  vi.doMock("katex", () => {
    peers.katexImports++;
    return { default: peers.katex };
  });
  client = await import("../src/client/index.js");
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("lazy peers", () => {
  it("imports nothing when the document has no markers", async () => {
    document.body.innerHTML = fixture("083-use-form.html");
    await client.hydrate(document.body);
    expect(peers.mermaidImports).toBe(0);
    expect(peers.katexImports).toBe(0);
  });

  it("imports only the peer whose marker is present", async () => {
    document.body.innerHTML = '<p>Inline <span class="self-math" data-self-plugin="math">x &lt; y</span> here.</p>';
    await client.hydrate(document.body);
    expect(peers.katexImports).toBe(1);
    expect(peers.mermaidImports).toBe(0);
  });

  it("imports each peer once for many elements and many calls", async () => {
    document.body.innerHTML = fixture("086-mermaid-math.html") + fixture("065-block-single-line.html");
    await client.hydrate(document.body);
    document.body.insertAdjacentHTML("beforeend", fixture("067-block-longest-opener.html"));
    await client.hydrate(document.body);
    expect(peers.mermaidImports).toBe(1);
    expect(peers.katexImports).toBe(1);
  });

  it("importing selfscribe/client does not import any peer", () => {
    expect(peers.mermaidImports + peers.katexImports).toBe(0);
  });
});

describe("mermaid", () => {
  it("renders fixture 086's block to SVG, from the unescaped source", async () => {
    const render = vi.spyOn(peers.mermaid, "render");
    const initialize = vi.spyOn(peers.mermaid, "initialize");
    document.body.innerHTML = fixture("086-mermaid-math.html");
    const r = await client.hydrate(document.body, { only: ["mermaid"] });

    expect(r.hydrated).toHaveLength(1);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0]?.[1]).toBe("a --> b & <c>\n");
    const pre = document.querySelector("pre.mermaid");
    expect(pre?.getAttribute("data-self-hydrated")).toBe("done");
    expect(pre?.classList.contains("self-mermaid-rendered")).toBe(true);
    expect(pre?.querySelector("svg")).not.toBeNull();

    expect(initialize).toHaveBeenCalledTimes(1);
    const config = initialize.mock.calls[0]?.[0] ?? {};
    expect(config.startOnLoad).toBe(false);
    expect(config.securityLevel).toBe("strict");
    expect(config.secure).toEqual(expect.arrayContaining(["securityLevel", "themeCSS", "fontFamily"]));
  });

  it("renders one diagram at a time", async () => {
    let active = 0;
    let maxActive = 0;
    vi.spyOn(peers.mermaid, "render").mockImplementation(async (id: string) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return { svg: `<svg id="${id}"></svg>` };
    });
    document.body.innerHTML = '<pre class="mermaid" data-self-plugin="mermaid">a</pre>'.repeat(3);
    const r = await client.hydrate(document.body);
    expect(r.hydrated).toHaveLength(3);
    expect(maxActive).toBe(1);
  });

  it("strips anything in the SVG that would fetch a resource (04 §4)", async () => {
    vi.spyOn(peers.mermaid, "render").mockResolvedValue({
      svg:
        '<svg id="s"><style>@import url(https://evil.example/x.css); .a{fill:url(https://evil.example/p)} .b{marker-end:url(#arrow)}</style>' +
        '<image href="https://evil.example/i.png"></image><use href="https://evil.example/u.svg#x"></use>' +
        '<use href="#local"></use><g style="background:url(https://evil.example/b)" onclick="alert(1)"></g>' +
        '<foreignObject><div><img src="https://evil.example/f.png"></div></foreignObject>' +
        '<a href="javascript:alert(1)"><text>j</text></a><a href="https://example.org/"><text>k</text></a></svg>',
    });
    document.body.innerHTML = '<pre class="mermaid" data-self-plugin="mermaid">x</pre>';
    await client.hydrate(document.body);
    const html = document.body.innerHTML;
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("@import");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("url(#arrow)");
    expect(html).toContain('href="#local"');
    expect(html).toContain('href="https://example.org/"');
  });

  it("a diagram error keeps the <pre> and reports it", async () => {
    vi.spyOn(peers.mermaid, "render").mockRejectedValue(new Error("Parse error on line 1"));
    document.body.innerHTML = '<pre class="mermaid" data-self-plugin="mermaid">graph ???</pre>';
    const onError = vi.fn();
    const r = await client.hydrate(document.body, { onError });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(r.failed).toHaveLength(1);
    expect(document.body.innerHTML).toBe(
      '<pre class="mermaid" data-self-plugin="mermaid" data-self-hydrated="error">graph ???</pre>',
    );
  });

  it("host config is passed to mermaid.initialize", async () => {
    const initialize = vi.fn();
    const plugin = client.createMermaidPlugin({
      load: async () => ({ default: { initialize, render: async () => ({ svg: "<svg></svg>" }) } }),
      config: { theme: "dark", secure: ["custom"] },
    });
    client.registerPlugin(plugin);
    document.body.innerHTML = '<pre class="mermaid" data-self-plugin="mermaid">a</pre>';
    await client.hydrate(document.body);
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ theme: "dark", secure: expect.arrayContaining(["custom", "themeCSS"]) }),
    );
    expect(peers.mermaidImports).toBe(0);
  });

  it("hydrates the generic JS-plugin marker too (D48)", async () => {
    document.body.innerHTML = '<div data-self-plugin="mermaid">graph TD; A--&gt;B</div>';
    const r = await client.hydrate(document.body);
    expect(r.hydrated).toHaveLength(1);
    expect(document.querySelector("svg")).not.toBeNull();
  });
});

describe("math", () => {
  it("typesets fixture 086: inline and display mode", async () => {
    const render = vi.spyOn(peers.katex, "render");
    document.body.innerHTML = fixture("086-mermaid-math.html");
    await client.hydrate(document.body, { only: ["math"] });
    expect(render).toHaveBeenCalledTimes(2);
    expect(render.mock.calls[0]?.[0]).toBe("x < y");
    expect(render.mock.calls[0]?.[2]).toMatchObject({ displayMode: false, output: "mathml", throwOnError: false, trust: false });
    expect(render.mock.calls[1]?.[0]).toBe("E = mc^2");
    expect(render.mock.calls[1]?.[2]).toMatchObject({ displayMode: true });
    expect(document.querySelectorAll("math")).toHaveLength(2);
    // mermaid was not asked for
    expect(document.querySelector("pre.mermaid")?.hasAttribute("data-self-hydrated")).toBe(false);
  });

  it("host KaTeX options apply, displayMode stays the element's", async () => {
    const render = vi.fn();
    client.registerPlugin(
      client.createMathPlugin({ load: async () => ({ render }), katex: { output: "html", displayMode: true, macros: { "\\R": "\\mathbb{R}" } } }),
    );
    document.body.innerHTML = '<span class="self-math" data-self-plugin="math">\\R</span>';
    await client.hydrate(document.body);
    expect(render).toHaveBeenCalledWith("\\R", expect.anything(), expect.objectContaining({ output: "html", displayMode: false }));
  });
});

describe("missing optional peer", () => {
  it("default mermaid: static output stays, one console warning", async () => {
    peers.mermaidFails = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const html = '<pre class="mermaid" data-self-plugin="mermaid">a --&gt; b</pre>';
    document.body.innerHTML = html + html;
    const r = await client.hydrate(document.body);
    document.body.insertAdjacentHTML("beforeend", html);
    await client.hydrate(document.body);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("'mermaid'");
    expect(r.failed).toHaveLength(2);
    expect(r.failed[0]?.error).toBeInstanceOf(client.MissingPeerError);
    for (const pre of document.querySelectorAll("pre")) {
      expect(pre.getAttribute("data-self-hydrated")).toBe("missing");
      expect(pre.textContent).toBe("a --> b");
    }
  });

  it("a rejecting loader is tried once and onError is not called for it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const load = vi.fn(() => Promise.reject(new Error("not installed")));
    client.registerPlugin(client.createMathPlugin({ load }));
    document.body.innerHTML = '<span class="self-math" data-self-plugin="math">a</span><span class="self-math" data-self-plugin="math">b</span>';
    const onError = vi.fn();
    await client.hydrate(document.body, { onError });
    expect(load).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toBe("ab");
  });

  it("a module of the wrong shape counts as missing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    client.registerPlugin(client.createMathPlugin({ load: async () => ({ default: {} }) }));
    document.body.innerHTML = '<span class="self-math" data-self-plugin="math">a</span>';
    const r = await client.hydrate(document.body);
    expect(r.failed[0]?.error).toBeInstanceOf(client.MissingPeerError);
  });
});
