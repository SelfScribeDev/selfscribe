/**
 * `tab`: tabbed content (D92). Consecutive `::: tab Label` blocks, grouped into one element by
 * the rule's `group div`, become one tab set: a tab list (arrow keys, Home and End move
 * between tabs) and one visible panel. Choosing a label chooses it in every tab set of the
 * page that has it (a reader who picks "Python" sees Python everywhere). Without the plugin
 * every panel shows, one after the other.
 */

import type { ClientPlugin } from "selfscribe/client";
import { ensureStyles } from "./styles.js";

const MARK = '[data-self-plugin="tab"]';
/** The label chosen last, per page. */
let preferred: string | null = null;
const sets = new Set<HTMLElement>();
let setCount = 0;

function labelOf(panel: Element, i: number): string {
  return (panel.getAttribute("label") ?? panel.getAttribute("title") ?? "").trim() || `Tab ${i + 1}`;
}

function select(set: HTMLElement, index: number, focus: boolean): void {
  const tabs = Array.from(set.querySelectorAll<HTMLButtonElement>(":scope > .selfp-tablist > .selfp-tab"));
  const panels = Array.from(set.children).filter((c) => c.matches(MARK)) as HTMLElement[];
  tabs.forEach((t, i) => {
    const on = i === index;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  });
  panels.forEach((p, i) => {
    p.hidden = i !== index;
  });
}

function build(set: HTMLElement): void {
  const doc = set.ownerDocument;
  const panels = Array.from(set.children).filter((c) => c.matches(MARK)) as HTMLElement[];
  if (panels.length === 0) return;
  const id = `selfp-tabs-${++setCount}`;
  set.classList.add("selfp", "selfp-tabs");
  set.setAttribute("data-selfp-tabs", id);
  const list = doc.createElement("div");
  list.className = "selfp-tablist";
  list.setAttribute("role", "tablist");
  const labels = panels.map(labelOf);
  panels.forEach((panel, i) => {
    const tab = doc.createElement("button");
    tab.type = "button";
    tab.className = "selfp-tab";
    tab.id = `${id}-tab-${i}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${id}-panel-${i}`);
    tab.textContent = labels[i] ?? "";
    tab.addEventListener("click", (e) => {
      e.preventDefault();
      preferred = labels[i] ?? null;
      select(set, i, false);
      for (const other of sets) if (other !== set && other.isConnected) syncTo(other);
    });
    list.appendChild(tab);
    panel.id = `${id}-panel-${i}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.classList.add("selfp-tabpanel");
    panel.tabIndex = 0;
  });
  list.addEventListener("keydown", (e) => {
    const tabs = Array.from(list.children) as HTMLButtonElement[];
    const at = tabs.indexOf(e.target as HTMLButtonElement);
    if (at < 0) return;
    const next = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const i = (next + tabs.length) % tabs.length;
    preferred = labels[i] ?? null;
    select(set, i, true);
  });
  set.insertBefore(list, set.firstChild);
  sets.add(set);
  const start = preferred !== null ? labels.indexOf(preferred) : -1;
  select(set, start >= 0 ? start : 0, false);
}

function syncTo(set: HTMLElement): void {
  if (preferred === null) return;
  const panels = Array.from(set.children).filter((c) => c.matches(MARK));
  const i = panels.map(labelOf).indexOf(preferred);
  if (i >= 0) select(set, i, false);
}

export function createTabsClient(): ClientPlugin {
  return {
    name: "tab",
    hydrate(element) {
      ensureStyles(element.ownerDocument, element);
      let set = element.parentElement;
      if (!set || set.hasAttribute("data-selfp-tabs")) return;
      // Without `group div` a tab has other siblings (or is a block of its own): it becomes a
      // set of one, in a wrapper of its own.
      const pure = !set.classList.contains("self-block") && Array.from(set.children).every((c) => c.matches(MARK));
      if (!pure) {
        const wrap = element.ownerDocument.createElement("div");
        element.replaceWith(wrap);
        wrap.appendChild(element);
        set = wrap;
      }
      build(set);
    },
  };
}
