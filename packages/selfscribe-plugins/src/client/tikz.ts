/**
 * `tikz`: a TikZ picture drawn as SVG in the page, with no TeX installation (ported from
 * NuaLatex, the owner's TikZ editor). The block holds a picture body, a `tikzpicture`
 * environment, or a whole LaTeX document; only the picture is drawn.
 *
 * What the port does not model (`\foreach`, `\matrix`, `\pic`…) is left out and named in a
 * quiet note under the picture. A syntax error shows the error card with its line. Black and
 * white follow the page's text and background colours unless the Theme setting picks one of
 * NuaLatex's diagram themes. Node text only ever becomes SVG text nodes.
 *
 * The drawing itself is `tikz/draw.ts`, which stands alone (pages that embed only TikZ load
 * only that); this file is the block around it.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { errorCard, h, lineLabel, onThemeChange, prepare, sourceOf, whenConnected } from "./dom.js";
import { DIAGRAM_THEMES, newColorCtx, scanColorDefs } from "./tikz/color.js";
import { canvasMeasure, pageColors } from "./tikz/draw.js";
import { buildScene } from "./tikz/geometry.js";
import { parseTikz } from "./tikz/parser.js";
import { renderScene } from "./tikz/render.js";

export { drawTikz, readCssColor, type TikzDrawn } from "./tikz/draw.js";

/** "\foreach (line 3), \matrix (line 7)": what was left out, once per kind and line. */
/** `label` names a line: a rewritten block names the line written (D255). */
export function skippedNote(skipped: readonly { what: string; line: number }[], label: (line: number) => string = (n) => `Line ${n}`): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const k of skipped) {
    const named = label(k.line);
    const p = k.line > 0 ? `${k.what} (${named.charAt(0).toLowerCase()}${named.slice(1)})` : k.what;
    if (seen.has(p)) continue;
    seen.add(p);
    parts.push(p);
  }
  return parts.length ? `Not drawn: ${parts.join(", ")}.` : "";
}

export function createTikzClient(settings: PluginSettings = {}): ClientPlugin {
  const themeName = typeof settings["theme"] === "string" ? settings["theme"] : "auto";
  const theme = DIAGRAM_THEMES[themeName] ?? null;
  return {
    name: "tikz",
    hydrate(element) {
      const doc = prepare(element, "tikz");
      const src = sourceOf(element);
      element.setAttribute("contenteditable", "false");
      const parsed = parseTikz(src);
      if (!parsed.ok) {
        element.replaceChildren(errorCard(doc, "TikZ", parsed.line > 0 ? `${lineLabel(element, parsed.line)}: ${parsed.message}` : parsed.message, src, parsed.line));
        return;
      }
      const pic = parsed.pic;
      const colorCtx = newColorCtx(theme, theme === null);
      for (const d of pic.defs) scanColorDefs(d, colorCtx);
      let scene: ReturnType<typeof buildScene>;
      try {
        scene = buildScene(pic, { colorCtx, measure: canvasMeasure(doc) });
      } catch (e) {
        element.replaceChildren(errorCard(doc, "TikZ", `Could not draw this picture: ${e instanceof Error ? e.message : String(e)}`, src));
        return;
      }
      if (scene.items.length === 0) {
        const note = skippedNote(pic.skipped, (n) => lineLabel(element, n));
        element.replaceChildren(errorCard(doc, "TikZ", `Nothing to draw. Write \\draw, \\node or \\fill commands, each ending in ;.${note ? ` ${note}` : ""}`, src));
        return;
      }
      const canvas = h(doc, "div", { class: "selfp-canvas selfp-tikz-canvas" });
      if (theme) canvas.setAttribute("style", `background:${theme.bg};color:${theme.fg}`);
      const figure = h(doc, "figure", { class: "selfp-figure selfp-tikz-fig" }, canvas);
      const note = skippedNote(pic.skipped, (n) => lineLabel(element, n));
      if (note) figure.appendChild(h(doc, "figcaption", { class: "selfp-tikz-note", role: "note" }, note));
      element.replaceChildren(figure);
      // In the auto theme the colours are worked out against the page's own colours, so dark
      // colours can be lifted on a dark page; they are worked out again when the theme changes.
      const draw = () => {
        if (!theme) colorCtx.page = pageColors(canvas);
        canvas.replaceChildren(renderScene(doc, scene, { colorCtx, label: "TikZ picture" }));
      };
      draw();
      if (!theme) {
        const cancel = whenConnected(element, draw);
        // Stop listening once the block has been in the page and left it (not before it arrives);
        // the host's dispose (a block unmounted or replaced) stops both at once.
        let seen = element.isConnected;
        const stop = onThemeChange(doc, () => {
          if (element.isConnected) {
            seen = true;
            draw();
          } else if (seen) stop();
        });
        return () => {
          stop();
          cancel();
        };
      }
      return undefined;
    },
  };
}
