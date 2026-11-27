// Tiny HTML helpers for the build. Every value that goes into markup passes through these.

export function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;');
}

/** JSON for a `<script type="application/json">`: `<` is escaped so the tag cannot close early. */
export function jsonScript(id: string, data: unknown): string {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<script type="application/json" id="${escapeAttr(id)}">${json}</script>`;
}

/** A URL-safe id from heading text. */
export function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .replace(/[`'"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s === '' ? 'section' : s;
}
