// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true,"disableIframePageLoading":true}}
// Client halves: output shape, sanitising, and the D74 policies (embed, html, latex).

import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { catalog, pluginInfo } from "../src/index.js";
import { CSS, ensureStyles, STYLE_ID } from "../src/client/styles.js";
import { createEmbedClient, EMBED_SANDBOX, embedTarget, isAllowed } from "../src/client/embed.js";
import { cleanFragment, createHtmlClient, csp, HTML_SANDBOX, MEASURE_SCRIPT, srcdoc } from "../src/client/html.js";
import { createLatexClient, mathOnly, pageWidthEm, svgDataUrl } from "../src/client/latex.js";
import { createGraphvizClient } from "../src/client/graphviz.js";
import { createUmlClient, preamble } from "../src/client/uml.js";
import { createMusicClient, splitTunes } from "../src/client/music.js";
import { createQrClient, qrPath } from "../src/client/qr.js";
import { createMermaidClient, themeVariables } from "../src/client/mermaid.js";
import { createChartClient } from "../src/client/chart.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };

/** A `data-self-plugin` marker as the engine emits it (content escaped, verbatim). */
function marker(name: string, text: string, tag = "div"): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute("data-self-plugin", name);
  el.textContent = text;
  document.body.appendChild(el);
  return el;
}

/** Third-party output that tries everything the inert sanitizer must remove. */
const EVIL_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" onload="alert(1)">' +
  '<script>alert(1)</script><foreignObject><iframe src="https://evil.example"></iframe></foreignObject>' +
  '<image href="https://evil.example/x.png"/><a href="javascript:alert(1)"><text onclick="alert(1)">hi</text></a>' +
  '<use xlink:href="https://evil.example/s.svg#a"/><style>@import url(https://evil.example/a.css); .x{background:url(https://evil.example/b.png)}</style>' +
  '<rect style="fill:url(https://evil.example/c.png)" width="10" height="10"/></svg>';

function expectInert(root: ParentNode): void {
  expect(root.querySelectorAll("script, iframe, image, img, object, embed, link, meta, base").length).toBe(0);
  for (const el of Array.from(root.querySelectorAll("*"))) {
    for (const a of Array.from(el.attributes)) {
      expect(a.name.toLowerCase().startsWith("on"), `${el.tagName} ${a.name}`).toBe(false);
      if (/href|src/i.test(a.name)) expect(a.value, `${el.tagName} ${a.name}`).not.toMatch(/^(javascript:|https?:)/i);
    }
  }
  const html = (root as Element).innerHTML ?? "";
  expect(html).not.toContain("evil.example");
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("catalog", () => {
  it("every entry creates a ClientPlugin of its own name, lazily", () => {
    for (const p of catalog) {
      const settings = Object.fromEntries(p.settings.map((s) => [s.key, s.default]));
      const plugin = p.create({ settings, host: {} });
      expect(plugin.name).toBe(p.name);
      expect(typeof plugin.hydrate).toBe("function");
    }
  });

  it("has rich descriptions and several examples", () => {
    for (const p of catalog) {
      expect(p.description.length, p.name).toBeGreaterThan(200);
      // The v1.2 catalog has galleries; the track C plugins (D92) at least one example.
      const v12 = ["mermaid", "math", "chart", "view", "graphviz", "uml", "music", "qr", "embed", "html", "latex"];
      expect(p.examples.length, p.name).toBeGreaterThanOrEqual(v12.includes(p.name) ? 4 : 1);
    }
    const kinds = pluginInfo("mermaid")?.examples.map((e) => e.body.split("\n")[1]?.split(/\s/)[0]);
    for (const k of ["flowchart", "sequenceDiagram", "classDiagram", "stateDiagram-v2", "erDiagram", "gantt", "pie", "mindmap", "timeline", "gitGraph"]) {
      expect(kinds).toContain(k);
    }
  });
});

describe("stylesheet", () => {
  it("is injected once per document", () => {
    ensureStyles(document);
    ensureStyles(document);
    expect(document.querySelectorAll(`#${STYLE_ID}`)).toHaveLength(1);
  });

  it("uses theme tokens with fallbacks", () => {
    expect(CSS).toContain("var(--doc-fg,currentColor)");
    expect(CSS).toContain("var(--ui-accent,");
    // No token is used without a fallback in the base variables.
    const base = /\.selfp\{([^}]*)\}/.exec(CSS)?.[1] ?? "";
    for (const m of base.matchAll(/var\(--(doc|ui|font)-[a-z-]+\)/g)) throw new Error(`no fallback: ${m[0]}`);
  });

  it("the chart plugin hydrates a marker", async () => {
    const el = marker("chart", "type: line\nM, A\nJan, 1\nFeb, 2");
    await createChartClient({ palette: "theme" }).hydrate(el, ctx);
    expect(el.classList.contains("selfp")).toBe(true);
    expect(el.querySelector("svg[role=img]")).not.toBeNull();
    expect(document.getElementById(STYLE_ID)).not.toBeNull();
  });
});

describe("mermaid", () => {
  const fake = (svg: string) => {
    const api = { initialize: vi.fn(), render: vi.fn(async () => ({ svg })) };
    return { api, load: async () => api };
  };

  it("sanitises Mermaid's SVG", async () => {
    const { load } = fake(EVIL_SVG);
    const el = marker("mermaid", "graph LR\nA-->B", "pre");
    await createMermaidClient({ theme: "auto" }, load).hydrate(el, ctx);
    expect(el.querySelector("svg")).not.toBeNull();
    expectInert(el);
  });

  it("passes the theme setting; auto uses the base theme with page colours", async () => {
    const forest = fake("<svg></svg>");
    await createMermaidClient({ theme: "forest" }, forest.load).hydrate(marker("mermaid", "graph LR\nA-->B", "pre"), ctx);
    expect(forest.api.initialize.mock.calls[0]?.[0]).toMatchObject({ theme: "forest", securityLevel: "strict" });
    const auto = fake("<svg></svg>");
    await createMermaidClient({ theme: "auto" }, auto.load).hydrate(marker("mermaid", "graph LR\nA-->B", "pre"), ctx);
    const config = auto.api.initialize.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(config.theme).toBe("base");
    expect(config.secure).toContain("themeVariables");
    expect((config.themeVariables as Record<string, unknown>).primaryTextColor).toMatch(/^#/);
  });

  it("dark pages get dark theme variables", () => {
    const el = marker("mermaid", "", "pre");
    el.style.color = "rgb(230, 230, 230)";
    expect(themeVariables(el).darkMode).toBe(true);
    el.style.color = "rgb(20, 20, 20)";
    expect(themeVariables(el).darkMode).toBe(false);
  });

  it("shows a parse error as a card with the source", async () => {
    const api = { initialize: vi.fn(), render: vi.fn(async () => Promise.reject(new Error("Parse error on line 2:\n...\nExpecting 'A', 'B'"))) };
    const el = marker("mermaid", "graph LR\nA-->", "pre");
    await createMermaidClient({ theme: "default" }, async () => api).hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain("Line 2:");
    expect(el.querySelector(".selfp-line-bad")?.textContent).toBe("A-->");
  });
});

describe("graphviz", () => {
  it("renders DOT with the real WebAssembly Graphviz, labels as text", async () => {
    const el = marker("graphviz", 'digraph { a [label="<script>alert(1)</script>"]; a -> b [URL="javascript:alert(1)"] }');
    await createGraphvizClient().hydrate(el, ctx);
    const svg = el.querySelector("svg");
    expect(svg?.getAttribute("role")).toBe("img");
    expect(el.textContent).toContain("<script>alert(1)</script>");
    expectInert(el);
  });

  it("gives text on a filled box ink that reads on that fill, and leaves explicit font colours", async () => {
    const el = marker("graphviz", 'digraph { a [style=filled, fillcolor="#f3f0ff", URL="#a"]; b [style=filled, fillcolor="#1b1464"]; c [style=filled, fillcolor="#f3f0ff", fontcolor="red"]; d }');
    await createGraphvizClient().hydrate(el, ctx);
    const ink = (id: string): string | null | undefined => Array.from(el.querySelectorAll("g.node")).find((g) => g.querySelector("title")?.textContent === id)?.querySelector("text")?.getAttribute("fill");
    expect(ink("a")).toBe("#1c1b22");
    expect(ink("b")).toBe("#f4f3f8");
    expect(ink("c")).toBe("red");
    // An unfilled node keeps the theme's colour (the stylesheet recolours black text).
    expect(ink("d") ?? "black").toMatch(/^(black|#000000)$/);
  });

  it("shows Graphviz errors in a card", async () => {
    const el = marker("graphviz", "digraph { a -> }");
    await createGraphvizClient().hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error")).not.toBeNull();
  });

  it("sanitises whatever the renderer returns", async () => {
    const el = marker("graphviz", "x");
    const load = async () => ({ instance: async () => ({ renderString: () => EVIL_SVG }) });
    await createGraphvizClient(load).hydrate(el, ctx);
    expect(el.querySelector("svg")).not.toBeNull();
    expectInert(el);
  });
});

describe("uml", () => {
  it("renders nomnoml with the real library", async () => {
    const el = marker("uml", "[Document|text;rules|parse()]\n[Document]->[<script>x</script>]");
    await createUmlClient().hydrate(el, ctx);
    expect(el.querySelector("svg[role=img]")).not.toBeNull();
    expect(el.querySelector("desc")).toBeNull();
    expectInert(el);
  });

  it("drops #import and maps error lines past the preamble", async () => {
    const calls: string[] = [];
    const load = async () => ({
      renderSvg: (src: string) => {
        calls.push(src);
        throw new Error(`Parse error at line ${preamble("x").length + 2}`);
      },
    });
    const el = marker("uml", "#import: secret.nomnoml\n[A]->");
    await createUmlClient(load).hydrate(el, ctx);
    expect(calls[0]).not.toContain("secret");
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain("line 2");
  });

  it("sanitises the renderer's output", async () => {
    const el = marker("uml", "[A]");
    await createUmlClient(async () => ({ renderSvg: () => EVIL_SVG })).hydrate(el, ctx);
    expectInert(el);
  });
});

describe("music", () => {
  it("splits tunes at X: lines", () => {
    expect(splitTunes("X:1\nK:C\nC\nX:2\nK:G\nG")).toHaveLength(2);
    expect(splitTunes("K:C\nCDE")).toHaveLength(1);
  });

  it("copies abcjs' drawing through the sanitizer and lists warnings", async () => {
    const load = async () => ({
      renderAbc(targets: HTMLElement[]) {
        for (const t of targets) t.innerHTML = EVIL_SVG;
        return targets.map(() => ({ warnings: ["Unknown <span>char</span> &amp; ignored"] }));
      },
    });
    const el = marker("music", "X:1\nK:C\nC\nX:2\nK:C\nD");
    await createMusicClient(load).hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-score-page svg")).toHaveLength(2);
    expect(el.querySelector(".selfp-warnings li")?.textContent).toBe("Unknown char & ignored");
    expectInert(el);
    // The scratch box is gone.
    expect(document.body.children).toHaveLength(1);
  });

  it("explains an empty drawing", async () => {
    const el = marker("music", "nothing here");
    await createMusicClient(async () => ({ renderAbc: () => [] })).hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain("K:");
  });
});

describe("qr", () => {
  it("draws the modules as one path, with the text as caption", async () => {
    const el = marker("qr", "https://example.com/a?b=1");
    await createQrClient({ level: "M", size: "168" }).hydrate(el, ctx);
    const svg = el.querySelector("svg");
    expect(svg?.getAttribute("aria-label")).toBe("QR code: https://example.com/a?b=1");
    expect(svg?.querySelector("path")?.getAttribute("d")).toMatch(/^M\d+,\d+h\d+v1h-\d+z/);
    expect(el.querySelector("figcaption a")?.getAttribute("href")).toBe("https://example.com/a?b=1");
  });

  it("keeps other text as text", async () => {
    const el = marker("qr", '<img src=x onerror="alert(1)"> javascript:alert(1)');
    await createQrClient({}).hydrate(el, ctx);
    expect(el.querySelector("figcaption a")).toBeNull();
    expect(el.querySelector("figcaption")?.textContent).toContain("<img");
    expectInert(el);
  });

  it("encodes UTF-8 and reports text that is too long", async () => {
    const path = qrPath({ getModuleCount: () => 2, isDark: (r: number, c: number) => r === c } as never, 1);
    expect(path).toEqual({ d: "M1,1h1v1h-1zM2,2h1v1h-1z", size: 4 });
    const el = marker("qr", "é".repeat(4000));
    await createQrClient({ level: "H" }).hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain("too long");
  });
});

describe("embed (D74)", () => {
  it("rewrites known sites to their embed form", () => {
    expect(embedTarget("https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=1m30s")?.src).toBe("https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?start=90");
    expect(embedTarget("https://youtu.be/aqz-KE-bpKQ")?.src).toBe("https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ");
    expect(embedTarget("https://www.youtube.com/shorts/aqz-KE-bpKQ")?.provider).toBe("YouTube");
    expect(embedTarget("https://vimeo.com/76979871")?.src).toBe("https://player.vimeo.com/video/76979871");
    expect(embedTarget("https://www.openstreetmap.org/#map=13/51.5074/-0.1278")?.src).toMatch(/^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=/);
    expect(embedTarget("https://codepen.io/team/codepen/pen/PNaGbb")?.src).toBe("https://codepen.io/team/codepen/embed/PNaGbb?default-tab=result");
    expect(embedTarget("https://www.figma.com/file/abc/Name")?.src).toContain("https://www.figma.com/embed?embed_host=selfscribe&url=");
    expect(embedTarget("https://www.loom.com/share/0123456789abcdef0123")?.src).toBe("https://www.loom.com/embed/0123456789abcdef0123");
    expect(embedTarget("https://example.org/page")).toMatchObject({ src: "https://example.org/page", provider: "example.org" });
  });

  it("refuses everything but https", () => {
    for (const bad of ["http://example.org", "javascript:alert(1)", "data:text/html,<b>x</b>", "ftp://x", "https://user:pw@example.org", "https://a b", ""]) {
      expect(embedTarget(bad), bad).toBeNull();
    }
  });

  it("never creates an iframe before a click", async () => {
    const el = marker("embed", "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
    await createEmbedClient({ allow: [], height: "360" }, {}).hydrate(el, ctx);
    expect(el.querySelector("iframe")).toBeNull();
    expect(el.textContent).toContain("Nothing is loaded from www.youtube-nocookie.com");
    el.querySelector<HTMLButtonElement>("button")?.click();
    await new Promise((r) => setTimeout(r, 0));
    const frame = el.querySelector("iframe");
    expect(frame?.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ");
    expect(frame?.getAttribute("sandbox")).toBe(EMBED_SANDBOX);
    expect(EMBED_SANDBOX).toBe("allow-scripts allow-same-origin allow-popups allow-presentation");
    expect(frame?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(frame?.getAttribute("loading")).toBe("lazy");
  });

  it("loads allowed hosts straight away, by exact host name", async () => {
    const t = embedTarget("https://www.openstreetmap.org/#map=13/51.5/-0.1");
    expect(t && isAllowed(t, ["www.openstreetmap.org"])).toBe(true);
    expect(t && isAllowed(t, ["openstreetmap.org"])).toBe(false);
    const el = marker("embed", "https://www.openstreetmap.org/#map=13/51.5/-0.1");
    await createEmbedClient({ allow: ["www.openstreetmap.org"] }, {}).hydrate(el, ctx);
    expect(el.querySelector("iframe")).not.toBeNull();
  });

  it("asks the host when it offers confirmEmbed", async () => {
    const confirmEmbed = vi.fn(async () => false);
    const el = marker("embed", "https://example.org/");
    await createEmbedClient({}, { confirmEmbed }).hydrate(el, ctx);
    el.querySelector<HTMLButtonElement>("button")?.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(confirmEmbed).toHaveBeenCalledWith("https://example.org/", "example.org");
    expect(el.querySelector("iframe")).toBeNull();
  });

  it("keeps a non-https line as text", async () => {
    const el = marker("embed", "javascript:alert(1)");
    await createEmbedClient({}, {}).hydrate(el, ctx);
    expect(el.querySelector("iframe, a, button")).toBeNull();
    expect(el.textContent).toBe("javascript:alert(1)");
  });
});

describe("html (D74)", () => {
  it("renders in an opaque sandbox with a CSP and a nonce for the measuring script only", async () => {
    const el = marker("html", '<p onclick="alert(1)">Hi</p><script>alert(1)</script><img src="https://evil.example/x.png">');
    await createHtmlClient({ scripts: false }).hydrate(el, ctx);
    const frame = el.querySelector("iframe");
    expect(frame?.getAttribute("sandbox")).toBe(HTML_SANDBOX);
    expect(HTML_SANDBOX).toBe("allow-scripts");
    expect(frame?.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame?.hasAttribute("src")).toBe(false);
    const doc = frame?.getAttribute("srcdoc") ?? "";
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(doc);
    const nonce = /script-src 'nonce-([A-Za-z0-9_-]+)'/.exec(meta?.[1] ?? "")?.[1];
    expect(meta?.[1]).toBe(`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${nonce}'`);
    expect(nonce?.length).toBeGreaterThanOrEqual(16);
    // The CSP comes before any content; only the host's script carries the nonce.
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf("<body>"));
    expect(doc.match(/nonce="/g)).toHaveLength(1);
    expect(doc).toContain(`<script nonce="${nonce}">${MEASURE_SCRIPT}</script>`);
  });

  it("uses a new nonce for every render", () => {
    const a = csp("a", false);
    expect(a).toContain("'nonce-a'");
    const docs = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const el = marker("html", "<b>x</b>");
      void createHtmlClient({}).hydrate(el, ctx);
      docs.add(/nonce-([^']+)/.exec(el.querySelector("iframe")?.getAttribute("srcdoc") ?? "")?.[1] ?? "");
    }
    expect(docs.size).toBe(5);
  });

  it("allows inline document scripts only with the setting", async () => {
    expect(csp("n", true)).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'unsafe-inline'");
    const el = marker("html", "<script>1</script>");
    await createHtmlClient({ scripts: true }).hydrate(el, ctx);
    expect(el.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts");
  });

  it("removes meta and base from the fragment", () => {
    const out = cleanFragment(document, '<meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/"><p>ok</p>');
    expect(out).toBe("<p>ok</p>");
    expect(srcdoc(out, { nonce: "n", scripts: false, color: "#000", font: "serif", dark: false })).toContain("<body><p>ok</p></body>");
  });

  // The desktop app is not in the public repository: there this has nothing to check.
  const DESKTOP_CONF = "../../apps/desktop/src-tauri/tauri.conf.json";
  it.skipIf(!existsSync(DESKTOP_CONF))("the desktop CSP allows the measuring script by hash", () => {
    const conf = JSON.parse(readFileSync(DESKTOP_CONF, "utf8"));
    const hash = `'sha256-${createHash("sha256").update(MEASURE_SCRIPT, "utf8").digest("base64")}'`;
    expect(conf.app.security.csp["script-src"]).toContain(hash);
    expect(conf.app.security.csp["frame-src"]).toBe("https:");
  });
});

describe("latex (D74)", () => {
  const katex = () => {
    const render = vi.fn((tex: string, el: HTMLElement) => {
      el.textContent = `katex:${tex}`;
    });
    return { render, load: async () => ({ render }) };
  };

  it("finds math-only bodies", () => {
    expect(mathOnly("\\[ a \\]\n% c\n$$ b $$")).toEqual(["a", "b"]);
    expect(mathOnly("\\begin{align*} x &= 1 \\end{align*}")).toEqual(["\\begin{aligned}x &= 1\\end{aligned}"]);
    expect(mathOnly("\\begin{equation} E = mc^2 \\end{equation}")).toEqual(["E = mc^2"]);
    expect(mathOnly("Text and \\[ a \\]")).toBeNull();
    expect(mathOnly("\\begin{tikzpicture}\\end{tikzpicture}")).toBeNull();
    expect(mathOnly("")).toBeNull();
  });

  it("without a host: KaTeX for math, a note with the source otherwise", async () => {
    const k = katex();
    const math = marker("latex", "\\[ x^2 \\]");
    await createLatexClient({}, {}, k.load).hydrate(math, ctx);
    expect(k.render).toHaveBeenCalledWith("x^2", expect.anything(), expect.objectContaining({ displayMode: true, trust: false }));
    expect(math.textContent).toContain("desktop app with TeX");
    const tikz = marker("latex", "\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}");
    await createLatexClient({}, {}, k.load).hydrate(tikz, ctx);
    expect(tikz.querySelector(".selfp-card-info")?.textContent).toContain("needs the Selfscribe desktop app");
    expect(tikz.querySelector(".selfp-source")?.textContent).toContain("\\draw (0,0)");
  });

  it("with a host: a spinner while compiling, then one image per SVG page", async () => {
    let resolve: (v: { pages: string[]; ms: number; cached: boolean }) => void = () => undefined;
    const latex = vi.fn(() => new Promise<{ pages: string[]; ms: number; cached: boolean }>((r) => (resolve = r)));
    const el = marker("latex", "\\[ \\int_0^1 x\\,dx \\] % unique-1");
    const job = createLatexClient({ engine: "pdflatex", preamble: "\\usepackage{x}" }, { latex }).hydrate(el, ctx);
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelector(".selfp-card-loading .selfp-spinner")).not.toBeNull();
    expect(el.textContent).toContain("Compiling with pdflatex");
    expect(latex).toHaveBeenCalledWith({ source: "\\[ \\int_0^1 x\\,dx \\] % unique-1", engine: "pdflatex", preamble: "\\usepackage{x}" });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="42pt" height="12pt"><script>alert(1)</script></svg>';
    resolve({ pages: [svg, svg], ms: 10, cached: false });
    await job;
    const imgs = el.querySelectorAll("img.selfp-latex-page");
    expect(imgs).toHaveLength(2);
    expect(imgs[0]?.getAttribute("src")).toBe(svgDataUrl(svg));
    expect(imgs[0]?.getAttribute("src")).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect((imgs[0] as HTMLElement).style.width).toBe("4.2em");
    expect(el.querySelector("script, svg")).toBeNull();
    // Cached in the page: a second block with the same source does not call the host.
    await createLatexClient({ engine: "pdflatex", preamble: "\\usepackage{x}" }, { latex }).hydrate(marker("latex", "\\[ \\int_0^1 x\\,dx \\] % unique-1"), ctx);
    expect(latex).toHaveBeenCalledTimes(1);
  });

  it("shows TeX's message and the source line", async () => {
    const latex = vi.fn(async () => Promise.reject(new Error("! Undefined control sequence.\nl.2 \\foo")));
    const el = marker("latex", "fine\n\\foo");
    await createLatexClient({}, { latex }).hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error .selfp-tex-log")?.textContent).toContain("Undefined control sequence");
    expect(el.querySelector(".selfp-line-bad")?.textContent).toBe("\\foo");
  });

  it("falls back like the web when the host has no TeX", async () => {
    const err = Object.assign(new Error("No TeX installation was found."), { name: "NoTexError" });
    const k = katex();
    const el = marker("latex", "$$ y $$");
    await createLatexClient({}, { latex: async () => Promise.reject(err) }, k.load).hydrate(el, ctx);
    expect(k.render).toHaveBeenCalled();
    expect(el.textContent).toContain("no TeX installation");
  });

  it("sizes pages from the SVG width", () => {
    expect(pageWidthEm('<svg width="100pt" height="1pt">')).toBe(10);
    expect(pageWidthEm('<svg width="40" height="1">')).toBe(3);
    expect(pageWidthEm("<svg>")).toBeNull();
  });
});
