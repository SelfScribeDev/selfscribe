/**
 * `latex` (D74): rendered by the host's local TeX (`PluginHost.latex`, the desktop app).
 * While it compiles the block shows a spinner with the source; the result is one `<img>`
 * per SVG page (an image cannot run or load anything). Errors show TeX's message and the
 * source. Without a host (or without TeX), a math-only body is typeset with KaTeX and
 * anything else shows the source with a note.
 */

import { lazyPeer, type ClientPlugin } from "selfscribe/client";
import type { LatexRequest, LatexResult, PluginHost } from "../types.js";
import { card, h, icon, prepare, sourceOf, trackScheme } from "./dom.js";

interface Katex {
  render(tex: string, element: HTMLElement, options?: Record<string, unknown>): void;
}
type Load = () => Promise<unknown>;
const isKatex = (m: unknown): m is Katex =>
  typeof m === "object" && m !== null && typeof (m as { render?: unknown }).render === "function";
const defaultKatex: Load = () => import("katex");

const MATH_ENVS = "equation|align|gather|multline|flalign|alignat|eqnarray|math|displaymath";

/**
 * The display formulas of a math-only body (`\[…\]`, `$$…$$`, `\begin{equation}` and the
 * other math environments, with only whitespace and `%` comments between them), each ready
 * for KaTeX in display mode; `null` when the body has anything else.
 */
export function mathOnly(source: string): string[] | null {
  let rest = source.replace(/(^|[^\\])%.*$/gm, "$1").trim();
  if (rest === "") return null;
  const out: string[] = [];
  const env = new RegExp(`^\\\\begin\\{(${MATH_ENVS})(\\*?)\\}(\\{\\d+\\})?([\\s\\S]*?)\\\\end\\{\\1\\2\\}`);
  while (rest !== "") {
    let m: RegExpExecArray | null;
    if ((m = /^\\\[([\s\S]*?)\\\]/.exec(rest))) out.push((m[1] ?? "").trim());
    else if ((m = /^\$\$([\s\S]*?)\$\$/.exec(rest))) out.push((m[1] ?? "").trim());
    else if ((m = env.exec(rest))) {
      const name = m[1] ?? "";
      const body = (m[4] ?? "").trim();
      if (name === "equation" || name === "math" || name === "displaymath") out.push(body);
      else if (name === "multline" || name === "gather") out.push(`\\begin{gathered}${body}\\end{gathered}`);
      else if (name === "alignat") out.push(`\\begin{alignedat}${m[3] ?? "{1}"}${body}\\end{alignedat}`);
      else out.push(`\\begin{aligned}${body}\\end{aligned}`);
    } else return null;
    rest = rest.slice(m[0].length).trim();
  }
  return out.length > 0 ? out : null;
}

/** Width of an SVG page in `em` of the surrounding text (TeX's 10 pt is one em). */
export function pageWidthEm(svg: string): number | null {
  const m = /<svg\b[^>]*?\swidth="([\d.]+)(pt|px)?"/.exec(svg);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const pt = m[2] === "px" || m[2] === undefined ? n * 0.75 : n;
  return pt / 10;
}

/** A data URL for SVG markup (percent-encoded UTF-8). */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** The line TeX reported (`l.12`). */
function texLine(message: string): number | undefined {
  const m = /\bl\.(\d+)\b/.exec(message);
  return m ? Number(m[1]) : undefined;
}

const cache = new Map<string, LatexResult>();
const CACHE_MAX = 48;

function remember(key: string, r: LatexResult): void {
  cache.delete(key);
  cache.set(key, r);
  while (cache.size > CACHE_MAX) {
    const first = cache.keys().next().value;
    if (first === undefined) break;
    cache.delete(first);
  }
}

function pages(doc: Document, result: LatexResult, source: string): HTMLElement {
  const figure = h(doc, "figure", { class: "selfp-figure selfp-latex-figure" });
  const alt = `LaTeX: ${source.trim().slice(0, 160)}`;
  result.pages.forEach((svg, i) => {
    const img = h(doc, "img", {
      class: "selfp-latex-page",
      src: svgDataUrl(svg),
      alt: result.pages.length > 1 ? `${alt} (page ${i + 1})` : alt,
      draggable: "false",
      decoding: "async",
    });
    const em = pageWidthEm(svg);
    if (em !== null) img.style.width = `${em.toFixed(3)}em`;
    figure.appendChild(h(doc, "div", { class: "selfp-latex-sheet" }, img));
  });
  return figure;
}

async function katexFallback(doc: Document, loadKatex: () => Promise<Katex>, formulas: string[], why: string): Promise<HTMLElement> {
  const katex = await loadKatex();
  const figure = h(doc, "figure", { class: "selfp-figure selfp-latex-figure selfp-latex-katex" });
  for (const tex of formulas) {
    const div = h(doc, "div", { class: "selfp-latex-formula" });
    katex.render(tex, div, { displayMode: true, output: "mathml", throwOnError: false, trust: false, errorColor: "var(--ui-danger, #c62828)" });
    figure.appendChild(div);
  }
  figure.appendChild(h(doc, "figcaption", { class: "selfp-latex-note" }, icon(doc, "sigma"), why));
  return figure;
}

function needsTex(doc: Document, source: string, message: string): HTMLElement {
  return card(doc, {
    tone: "info",
    icon: "monitor",
    title: "LaTeX",
    message,
    source,
  });
}

export function createLatexClient(settings: { engine?: unknown; preamble?: unknown }, host: PluginHost, loadKatex: Load = defaultKatex): ClientPlugin {
  const engine = (["lualatex", "pdflatex", "xelatex"] as const).find((e) => e === settings.engine) ?? "lualatex";
  const preamble = typeof settings.preamble === "string" ? settings.preamble : "";
  const katex = lazyPeer("katex", loadKatex, isKatex);

  const fallback = async (doc: Document, source: string, why: string, noTex: string): Promise<HTMLElement> => {
    const formulas = mathOnly(source);
    if (formulas) {
      try {
        return await katexFallback(doc, katex, formulas, why);
      } catch {
        // no KaTeX either: the note below
      }
    }
    return needsTex(doc, source, noTex);
  };

  return {
    name: "latex",
    async hydrate(element) {
      const doc = prepare(element, "latex");
      const source = sourceOf(element);
      trackScheme(element as HTMLElement);
      if (source.trim() === "") {
        element.replaceChildren(card(doc, { tone: "info", title: "LaTeX", message: "Write LaTeX between the fences: a formula, a TikZ picture, or a whole document." }));
        return;
      }
      if (typeof host.latex !== "function") {
        element.replaceChildren(
          await fallback(doc, source, "Typeset with KaTeX. The desktop app with TeX renders full LaTeX.", "Full LaTeX (TikZ, tables, packages) needs the Selfscribe desktop app and a TeX installation such as MiKTeX or TeX Live. The source is shown instead."),
        );
        return;
      }
      const request: LatexRequest = { source, engine, preamble };
      const key = JSON.stringify(request);
      const hit = cache.get(key);
      if (hit) {
        element.replaceChildren(pages(doc, hit, source));
        return;
      }
      element.replaceChildren(card(doc, { tone: "loading", title: `Compiling with ${engine}…`, source }));
      try {
        const result = await host.latex(request);
        if (result.pages.length === 0) throw new Error("TeX produced no pages.");
        remember(key, result);
        element.replaceChildren(pages(doc, result, source));
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        if (err.name === "NoTexError") {
          element.replaceChildren(
            await fallback(doc, source, "Typeset with KaTeX: no TeX installation was found.", `${err.message} The source is shown instead.`),
          );
          return;
        }
        element.replaceChildren(
          card(doc, {
            tone: "error",
            title: "LaTeX error",
            message: h(doc, "pre", { class: "selfp-card-msg selfp-tex-log" }, err.message.slice(0, 1600)),
            source,
            // The host reports `l.N` relative to the block (it subtracts its own wrapper).
            badLine: texLine(err.message),
          }),
        );
      }
    },
  };
}
