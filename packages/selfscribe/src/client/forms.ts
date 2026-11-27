/**
 * Forms: `bind` and `collect` (04 §5, D45).
 *
 * The engine renders the `input=KIND` modifier as an `<input type="KIND">` prepended as the
 * first child of the rule's element (`label`, `li`, `p`, ...), `disabled` unless the host
 * parsed with `forms` enabled. There is no `name` attribute: a control's key is the text
 * of the element it was prepended to, trimmed. Disabled controls are read and written too.
 */

import type { FormControl, FormValues } from "./types.js";

const KINDS = new Set<FormControl["kind"]>(["checkbox", "radio", "text"]);

/**
 * Block-level children are not part of a label's text: with `nest`, a list item's nested
 * list follows its text inside the same `<li>` and belongs to other controls.
 */
const BLOCK_TAGS = new Set([
  "address", "article", "aside", "blockquote", "details", "dialog", "div", "dl", "dd", "dt",
  "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hgroup", "hr", "li", "main", "menu", "nav", "ol", "p", "pre", "section",
  "summary", "table", "ul",
]);

/** Every `input=` control under `root`, in document order. */
export function formControls(root: ParentNode): FormControl[] {
  const controls: FormControl[] = [];
  if (root == null || typeof root.querySelectorAll !== "function") return controls;
  for (const input of Array.from(root.querySelectorAll("input"))) {
    const kind = controlKind(input);
    const label = input.parentElement;
    if (kind === undefined || label === null || !isLeadingChild(input)) continue;
    const key = labelText(label);
    if (key !== "") controls.push({ key, kind, input, label });
  }
  return controls;
}

/**
 * Fill controls from `data`, keyed by label text. Checkbox and radio take a boolean
 * (strings `""`, `"false"`, `"0"`, `"off"` and the number 0 are false); text takes a
 * string (numbers and booleans are stringified, `null` clears). Keys missing from `data`
 * and `undefined` values leave the control as it is. Every control sharing a key is set.
 * Returns the number of controls written.
 */
export function bind(root: ParentNode, data: Readonly<Record<string, unknown>>): number {
  let written = 0;
  for (const { key, kind, input } of formControls(root)) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
    const value = data[key];
    if (value === undefined) continue;
    if (kind === "text") {
      input.value = value === null ? "" : String(value);
    } else {
      input.checked = truthy(value);
    }
    written++;
  }
  return written;
}

/**
 * Read every control back: checkbox and radio as booleans, text as strings. When two
 * controls share a label text, the later one in document order wins.
 */
export function collect(root: ParentNode): FormValues {
  const values: FormValues = {};
  for (const { key, kind, input } of formControls(root)) {
    values[key] = kind === "text" ? input.value : input.checked;
  }
  return values;
}

function controlKind(input: HTMLInputElement): FormControl["kind"] | undefined {
  const type = (input.getAttribute("type") ?? "text").trim().toLowerCase();
  return KINDS.has(type as FormControl["kind"]) ? (type as FormControl["kind"]) : undefined;
}

/** The engine prepends the control: nothing but whitespace may come before it. */
function isLeadingChild(input: Element): boolean {
  for (let n = input.previousSibling; n !== null; n = n.previousSibling) {
    if (n.nodeType === 3 && (n.textContent ?? "").trim() === "") continue;
    if (n.nodeType === 8) continue;
    return false;
  }
  return true;
}

function labelText(label: Element): string {
  let text = "";
  for (const node of Array.from(label.childNodes)) {
    if (node.nodeType === 3) {
      text += node.textContent ?? "";
    } else if (node.nodeType === 1) {
      const el = node as Element;
      if (el.localName === "input" || BLOCK_TAGS.has(el.localName) || el.querySelector("input")) continue;
      text += el.textContent ?? "";
    }
  }
  return text.trim();
}

function truthy(value: unknown): boolean {
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    return v !== "" && v !== "false" && v !== "0" && v !== "off";
  }
  return Boolean(value);
}
