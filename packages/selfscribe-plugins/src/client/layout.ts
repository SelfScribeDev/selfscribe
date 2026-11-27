/**
 * `layout` (v1.5 X24): other documents of the project side by side or in a grid, each drawn
 * with its own rules and styles, with its title and an Open button. The grid is written as a
 * picture of itself (see `layout-parse.ts`). On a narrow screen the cells stack in reading
 * order. Without a host that can load documents (a page on its own), the cells name the files.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginHost } from "../types.js";
import { errorCard, h, icon, prepare, sourceOf } from "./dom.js";
import { parseLayout, sectionOf, type LayoutCell } from "./layout-parse.js";
import { scopeCss } from "./css-scope.js";

let scopes = 0;

function cellFrame(doc: Document, cell: LayoutCell): HTMLElement {
  return h(doc, "section", { class: "selfp-layout-cell", "data-self-layout-cell": cell.path, style: `grid-area:${cell.area}` });
}

async function fillCell(el: HTMLElement, cell: LayoutCell, host: PluginHost, anchor: Element): Promise<void> {
  const doc = el.ownerDocument;
  const name = `${cell.path}${cell.fragment ? `#${cell.fragment}` : ""}`;
  const head = h(doc, "header", { class: "selfp-layout-head" });
  const title = h(doc, "span", { class: "selfp-layout-title" }, name);
  const path = h(doc, "span", { class: "selfp-layout-path" });
  head.append(title, path);
  const body = h(doc, "div", { class: "selfp-layout-body" });
  el.replaceChildren(head, body);
  if (!host.loadDocument) {
    body.append(h(doc, "p", { class: "selfp-layout-missing" }, "Open this document in a Selfscribe folder or workbook to see it here."));
    return;
  }
  body.append(h(doc, "p", { class: "selfp-layout-loading" }, "Loading…"));
  // A document that shows itself (directly or through another layout) would never end.
  const chain: string[] = [];
  for (let at = anchor.closest("[data-self-layout-key]"); at; at = at.parentElement?.closest("[data-self-layout-key]") ?? null) chain.push(at.getAttribute("data-self-layout-key") ?? "");
  let loaded;
  try {
    loaded = await host.loadDocument(anchor, cell.path);
  } catch {
    loaded = null;
  }
  if (!loaded) {
    body.replaceChildren(h(doc, "p", { class: "selfp-layout-missing" }, `There is no ${cell.path} next to this document.`));
    el.classList.add("selfp-layout-cell-missing");
    return;
  }
  if (chain.includes(loaded.key) || chain.length >= 3) {
    body.replaceChildren(h(doc, "p", { class: "selfp-layout-missing" }, chain.includes(loaded.key) ? `${loaded.key} is already on this page (a layout cannot show itself).` : "Layouts inside layouts stop at three levels."));
    return;
  }
  el.setAttribute("data-self-layout-key", loaded.key);
  title.textContent = loaded.title;
  path.textContent = name;
  if (host.openDocument) {
    const open = h(doc, "button", { type: "button", class: "selfp-btn selfp-layout-open", title: `Open ${loaded.key}`, "aria-label": `Open ${loaded.title}` });
    open.append(icon(doc, "external"), doc.createTextNode("Open"));
    open.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      host.openDocument?.(loaded.key, cell.fragment);
    });
    head.append(open);
  }
  if (host.readDocument && host.writeDocument) {
    const edit = h(doc, "button", { type: "button", class: "selfp-btn selfp-layout-edit", title: `Edit ${loaded.key} here`, "aria-label": `Edit ${loaded.title}` });
    edit.append(icon(doc, "pencil"), doc.createTextNode("Edit"));
    edit.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void editCell(el, cell, host, anchor, loaded.key);
    });
    head.append(edit);
  }
  const id = `selfp-layout-${++scopes}`;
  el.id = id;
  const article = h(doc, "div", { class: `self-doc selfp-layout-doc ${loaded.classes}`.trim() });
  article.innerHTML = loaded.html;
  if (cell.fragment) {
    const part = sectionOf(article, cell.fragment);
    if (part) article.replaceChildren(...part);
    else article.prepend(h(doc, "p", { class: "selfp-layout-missing" }, `No heading “${cell.fragment}” in ${loaded.key}; showing all of it.`));
  }
  const style = scopeCss(loaded.css, `#${id} .selfp-layout-doc`, doc).css;
  body.replaceChildren(article);
  if (style) body.prepend(h(doc, "style", {}, style));
  host.hydrateIn?.(article);
}

/** Where the heading `fragment` starts in `text` (a Markdown-style `#` heading), else 0. */
export function headingOffset(text: string, fragment: string): number {
  const want = fragment.trim().toLowerCase().replace(/[-\s]+/g, " ");
  if (!want) return 0;
  const re = /^#{1,6}[ \t]+(.+?)[ \t#]*$/gm;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if ((m[1] ?? "").trim().toLowerCase().replace(/[-\s]+/g, " ") === want) return m.index;
  }
  return 0;
}

/** Swaps a cell's content for its document's text; Save writes it back through the host. */
async function editCell(el: HTMLElement, cell: LayoutCell, host: PluginHost, anchor: Element, key: string): Promise<void> {
  const doc = el.ownerDocument;
  const text = await host.readDocument?.(key);
  if (text == null) return;
  el.classList.add("is-editing");
  const body = el.querySelector<HTMLElement>(".selfp-layout-body");
  if (!body) return;
  const area = h(doc, "textarea", { class: "selfp-layout-editor", spellcheck: "false", "aria-label": `Text of ${key}` }) as HTMLTextAreaElement;
  area.value = text;
  const save = h(doc, "button", { type: "button", class: "selfp-btn selfp-layout-save" }, "Save");
  const cancel = h(doc, "button", { type: "button", class: "selfp-btn" }, "Cancel");
  const status = h(doc, "span", { class: "selfp-layout-hint" }, cell.fragment ? `All of ${key} · Ctrl+Enter saves · Esc cancels` : "Ctrl+Enter saves · Esc cancels");
  const bar = h(doc, "div", { class: "selfp-layout-editbar" });
  bar.append(status, cancel, save);
  body.replaceChildren(area, bar);
  const close = (): void => {
    el.classList.remove("is-editing");
    void fillCell(el, cell, host, anchor);
  };
  const commit = async (): Promise<void> => {
    if (area.value === text) return close();
    save.setAttribute("disabled", "");
    const ok = await host.writeDocument?.(key, area.value);
    if (ok) return close();
    save.removeAttribute("disabled");
    status.textContent = `Could not save ${key}.`;
  };
  save.addEventListener("click", () => void commit());
  cancel.addEventListener("click", close);
  area.addEventListener("keydown", (e) => {
    const k = e as KeyboardEvent;
    const mod = k.ctrlKey || k.metaKey;
    if (k.key === "Escape") close();
    else if (mod && (k.key === "Enter" || k.key.toLowerCase() === "s")) void commit();
    else return;
    k.preventDefault();
    k.stopPropagation();
  });
  area.focus();
  const at = cell.fragment ? headingOffset(text, cell.fragment) : 0;
  area.setSelectionRange(at, at);
  if (at) area.scrollTop = Math.max(0, (text.slice(0, at).split("\n").length - 2) * 18);
}

export function createLayoutClient(host: PluginHost): ClientPlugin {
  return {
    name: "layout",
    hydrate(element) {
      const doc = prepare(element, "layout");
      const src = sourceOf(element);
      const layout = parseLayout(src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (layout.cells.length === 0) {
        element.replaceChildren(errorCard(doc, "Layout", "Write file names separated by | , one row per line: intro.self | notes.self. Repeat a name to make it span; . is an empty cell.", src));
        return;
      }
      // Two or more columns leave the text's measure for the width of the page.
      element.classList.toggle("selfp-layout-wide", layout.cols > 1);
      const root = h(doc, "div", { class: `selfp-layout-root selfp-layout-${layout.look}` });
      if (layout.title) root.append(h(doc, "div", { class: "selfp-layout-caption" }, layout.title));
      const grid = h(doc, "div", {
        class: "selfp-layout-grid",
        role: "group",
        "aria-label": layout.title || `${layout.cells.length} documents`,
        style: [
          `grid-template-columns:${layout.columns.join(" ")}`,
          `grid-template-areas:${layout.areas.map((a) => `"${a}"`).join(" ")}`,
          layout.rowSizes.length ? `grid-template-rows:${layout.rowSizes.join(" ")}` : layout.height ? `grid-auto-rows:minmax(0,1fr)` : "",
          `gap:${layout.look === "split" ? "0" : layout.gap}`,
          layout.height ? `height:${layout.height}` : "",
        ]
          .filter(Boolean)
          .join(";"),
      });
      if (layout.height) root.classList.add("selfp-layout-fixed");
      const frames: [HTMLElement, LayoutCell][] = [];
      for (const cell of layout.cells) {
        const el = cellFrame(doc, cell);
        grid.append(el);
        frames.push([el, cell]);
        void fillCell(el, cell, host, element);
      }
      // A document changed by the host (an edit in a cell, a view writing to it) is drawn again.
      const off = host.onDocumentChange?.((key) => {
        if (!element.isConnected || !grid.isConnected) return off?.();
        for (const [el, cell] of frames) if (el.getAttribute("data-self-layout-key") === key && !el.classList.contains("is-editing")) void fillCell(el, cell, host, element);
      });
      root.append(grid);
      for (const n of layout.notes) root.append(h(doc, "p", { class: "selfp-layout-note" }, n));
      element.replaceChildren(root);
      // The host's dispose (the block unmounted or drawn again) stops listening.
      return () => off?.();
    },
  };
}
