/**
 * A document's own values inside a concept block: `{{name}}` in a block's text shows what the
 * document sets (`set name Harbour Trust`), as it does in ordinary text. A template filled from
 * a table row by row (a mail merge) can so carry the row's values in its boxes, tables and
 * pictures, not only in its sentences.
 *
 * The page that draws the document says what the values are (`setFields` on the element the
 * blocks are in, or on any element around them); a block's text is filled just before the block
 * is drawn. A name the document does not set is left as written.
 */

export const FIELDS_ATTR = "data-self-fields";

/** Says what `{{name}}` shows for the blocks inside `root`: the document's `set` values (the last of a name wins). */
export function setFields(root: Element, values: Iterable<readonly [string, string]> | null | undefined): void {
  const map: Record<string, string> = {};
  for (const [k, v] of values ?? []) map[k.toLowerCase()] = v;
  if (Object.keys(map).length === 0) root.removeAttribute(FIELDS_ATTR);
  else root.setAttribute(FIELDS_ATTR, JSON.stringify(map));
}

/** `text` with each `{{name}}` the values know replaced (names are matched whatever their case). */
export function fillText(text: string, values: Readonly<Record<string, string>>): string {
  if (!text.includes("{{")) return text;
  return text.replace(/\{\{\s*([^{}\n]+?)\s*\}\}/g, (whole, name: string) => {
    const v = Object.prototype.hasOwnProperty.call(values, name.toLowerCase()) ? values[name.toLowerCase()] : undefined;
    // One line: a value must not start a new line of the block's notation.
    return typeof v === "string" ? v.replace(/\s*[\r\n]+\s*/g, " ") : whole;
  });
}

/** Fills the fields in a block's text, from the values said for the nearest element around it. */
export function fillFields(element: Element): void {
  const text = element.textContent ?? "";
  if (!text.includes("{{")) return;
  const raw = element.closest(`[${FIELDS_ATTR}]`)?.getAttribute(FIELDS_ATTR);
  if (!raw) return;
  let values: unknown;
  try {
    values = JSON.parse(raw);
  } catch {
    return;
  }
  if (typeof values !== "object" || values === null) return;
  const filled = fillText(text, values as Record<string, string>);
  if (filled !== text) element.textContent = filled;
}
