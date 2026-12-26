// The fonts behind `draw NAME` (a bar, stars, a small chart: text a document's rules draw). Each is
// a file of its own beside this script, fetched when a document on the page uses it.

declare global {
  interface ImportMeta {
    glob(pattern: string, options: { query: string; import: string; eager: true }): Record<string, unknown>;
  }
}

const FILES = import.meta.glob('../../selfscribe-font/assets/draw/*.woff2', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

const asked = new Set<string>();

/** The drawings the rules of `css` ask for that `page` shows. */
export function drawingsIn(css: string, page: ParentNode): string[] {
  const rules = [...css.matchAll(/([^{}]+)\{[^{}]*--draw: ([a-z]+)[^{}]*\}/g)];
  const shown = rules.filter(([, selector]) => {
    try {
      return page.querySelector((selector ?? '').trim()) !== null;
    } catch {
      return true;
    }
  });
  return [...new Set(shown.map((m) => m[2] as string))];
}

/** Fetches them for the whole page: a font named inside a shadow root is looked for outside it. */
export function loadDrawings(names: readonly string[], doc: Document): void {
  for (const name of names) {
    const file = FILES[`../../selfscribe-font/assets/draw/${name}.woff2`];
    if (!file || asked.has(name) || typeof FontFace === 'undefined' || !doc.fonts) continue;
    asked.add(name);
    const face = new FontFace(`Selfscribe ${name}`, `url("${new URL(file, doc.baseURI).href}") format("woff2")`, { display: 'block' });
    doc.fonts.add(face);
    face.load().catch(() => asked.delete(name));
  }
}

/** Light text means a dark page: the drawings have colours for each. */
export function onDark(el: Element): boolean {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b > 140;
}
