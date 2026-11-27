/**
 * `style` (v1.5 X25): a ```style block holds CSS for the document it is in. The rules apply
 * only inside that document (its `.self-doc`): `h1 { color: teal }` colours its headings, and
 * `.self-doc { --doc-link: teal }` sets a page colour. What could fetch or escape is left out
 * (D42). The block itself shows only as a small label while writing.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginHost } from "../types.js";
import { h, icon, prepare, sourceOf } from "./dom.js";
import { scopeCss } from "./css-scope.js";

let next = 0;

export function createStyleClient(host: PluginHost): ClientPlugin {
  return {
    name: "style",
    hydrate(element) {
      const doc = prepare(element, "style");
      const src = sourceOf(element);
      const page = element.closest(".self-doc") ?? element.parentElement;
      if (!page) return;
      let id = page.getAttribute("data-self-style-scope");
      if (!id) {
        id = `s${++next}`;
        page.setAttribute("data-self-style-scope", id);
      }
      const { css, dropped } = scopeCss(src, `[data-self-style-scope="${id}"]`, doc, true);
      const rules = css ? css.split("\n").filter((l) => l.includes("{")).length : 0;
      const label = h(doc, "span", { class: "selfp-style-label" });
      label.append(icon(doc, "palette"), doc.createTextNode(rules ? `Custom style · ${rules} rule${rules === 1 ? "" : "s"}` : "Custom style (empty)"));
      if (dropped.length) label.append(h(doc, "span", { class: "selfp-style-dropped", title: dropped.join("\n") }, ` · ${dropped.length} left out`));
      const children: Node[] = [label];
      if (host.editStyle) {
        const edit = h(doc, "button", { type: "button", class: "selfp-btn selfp-style-edit" }, "Edit style…");
        edit.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          host.editStyle?.(element);
        });
        children.push(edit);
      }
      const sheet = h(doc, "style", { "data-self-style": id }, css);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      element.replaceChildren(sheet, ...children);
    },
  };
}
