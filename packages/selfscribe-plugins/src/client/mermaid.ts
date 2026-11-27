/**
 * `mermaid`: wraps the built-in client plugin from `selfscribe/client` and adds the `theme`
 * setting. `auto` draws with Mermaid's `base` theme coloured from the page's tokens (light or
 * dark), then binds each of those colours to a CSS variable (see `mermaid-roles.ts`), so the
 * diagram follows the page it is on: a theme change, an export in another theme, a thumbnail.
 * It is also drawn again when the theme changes or when the block first enters the page, for
 * the few colours Mermaid works out itself. The other choices are Mermaid's own themes.
 */

import { createMermaidPlugin, type ClientPlugin, type HydrateContext } from "selfscribe/client";
import { errorCard, firstFamily, isDark, layoutWidth, mix, onThemeChange, parseColor, prepare, toHex, token, whenConnected } from "./dom.js";
import { MERMAID_VARIABLES, mermaidRoleName, type MermaidBase } from "./mermaid-roles.js";

type Load = () => Promise<unknown>;

const sources = new WeakMap<Element, string>();
const signatures = new WeakMap<Element, string>();
/** The configuration each element was last drawn with (set just before Mermaid draws it). */
const drawnWith = new WeakMap<Element, Record<string, unknown>>();
let active: { plugin: ClientPlugin; theme: string; configure: (el: Element) => Record<string, unknown> } | null = null;
const watched = new WeakSet<Document>();

/** A token as lower-case `#rrggbb`, or `fallback` when it is missing or not a colour we read. */
function hex(el: Element, name: string, fallback: string): string {
  const c = parseColor(token(el, name, ""));
  return c ? toHex(c) : fallback;
}

/** The page's colours around `el`, read the way the stylesheet reads them (`mermaid-roles.ts`). */
function baseColors(el: Element): Record<MermaidBase, string> {
  const dark = isDark(el);
  const bg = hex(el, "--doc-bg", dark ? "#1c1e22" : "#ffffff");
  const fg = hex(el, "--doc-fg", dark ? "#dde1e7" : "#1f2328");
  const accent = hex(el, "--ui-accent", hex(el, "--doc-link", dark ? "#7ea6ff" : "#3b6fd8"));
  return {
    bg,
    fg,
    muted: hex(el, "--doc-muted", mix(fg, bg, 0.62)),
    border: hex(el, "--doc-border", mix(fg, bg, 0.18)),
    code: hex(el, "--doc-code-bg", mix(fg, bg, 0.05)),
    accent,
    teal: hex(el, "--syn-style", "#28698a"),
    purple: hex(el, "--syn-directive", "#7a4a9a"),
    success: hex(el, "--ui-success", "#2f7d4a"),
    warning: hex(el, "--ui-warning", "#a86b00"),
    danger: hex(el, "--ui-danger", "#c62828"),
    info: hex(el, "--ui-info", accent),
  };
}

/** `c`, or the nearest colour no other role has taken: each colour must lead back to one role. */
function distinct(c: string, taken: ReadonlySet<string>): string {
  const rgb = parseColor(c);
  if (!rgb || !taken.has(c)) return c;
  for (let d = 1; d < 16; d++) {
    for (const step of [d, -d]) {
      const next = toHex([rgb[0], rgb[1], rgb[2] + step]);
      if (!taken.has(next)) return next;
    }
  }
  return c;
}

/** Mermaid `base` theme variables from the tokens around `el`. */
export function themeVariables(el: Element): Record<string, unknown> {
  const base = baseColors(el);
  const byRole = new Map<string, string>();
  const taken = new Set<string>();
  const vars: Record<string, unknown> = {
    darkMode: isDark(el),
    fontFamily: `${firstFamily(token(el, "--font-ui", ""), "system-ui")}, system-ui, sans-serif`,
    fontSize: "14px",
    pieStrokeWidth: "2px",
    pieOuterStrokeWidth: "1px",
    pieOpacity: "0.92",
  };
  for (const [key, role] of Object.entries(MERMAID_VARIABLES)) {
    const name = mermaidRoleName(role);
    let c = byRole.get(name);
    if (c === undefined) {
      c = distinct(typeof role === "string" ? base[role] : mix(base[role[0]], base[role[1]], role[2] / 100), taken);
      taken.add(c);
      byRole.set(name, c);
    }
    vars[key] = c;
  }
  return vars;
}

/** Which role each colour of `vars` stands for: `#rrggbb` to role name. */
export function colorRoles(vars: Record<string, unknown>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, role] of Object.entries(MERMAID_VARIABLES)) {
    const v = vars[key];
    const c = typeof v === "string" ? opaqueHex(v) : null;
    if (c && !out.has(c)) out.set(c, mermaidRoleName(role));
  }
  return out;
}

/** A colour written as hex or `rgb()`, as `#rrggbb`; null when it is not opaque or not one. */
function opaqueHex(value: string): string | null {
  const v = value.trim().toLowerCase();
  if ((/^#[0-9a-f]{4}$/.test(v) && !v.endsWith("f")) || (/^#[0-9a-f]{8}$/.test(v) && !v.endsWith("ff"))) return null;
  const rgba = /^rgba?\(\s*[\d.]+[\s,]+[\d.]+[\s,]+[\d.]+\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(v);
  if (rgba?.[1] !== undefined && Number(rgba[1]) < (rgba[2] ? 100 : 1)) return null;
  const c = parseColor(v);
  return c ? toHex(c) : null;
}

const COLOR_OR_URL = /url\([^)]*\)|#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;
const PAINT = ["fill", "stroke", "stop-color", "flood-color", "lighting-color"];

/**
 * Binds the colours of a drawn diagram to the page: each colour of `roles` becomes
 * `var(--selfp-mm-ROLE, colour)` in Mermaid's stylesheet and in style attributes, and a
 * presentation attribute (`fill="#…"`) gets a rule of no weight that does the same, so
 * Mermaid's own rules still win over it as they did over the attribute.
 */
export function bindColors(element: Element, roles: ReadonlyMap<string, string>): void {
  const svg = element.querySelector("svg");
  if (!svg || roles.size === 0) return;
  const swap = (css: string): string =>
    css.replace(COLOR_OR_URL, (m) => {
      if (m.startsWith("url(")) return m;
      const c = opaqueHex(m);
      const role = c ? roles.get(c) : undefined;
      return role ? `var(--selfp-mm-${role},${m})` : m;
    });
  const sheets = Array.from(svg.querySelectorAll("style"));
  // Only declarations change: a selector such as `#face` is left alone.
  for (const s of sheets) s.textContent = (s.textContent ?? "").replace(/\{([^{}]*)\}/g, (_, body: string) => `{${swap(body)}}`);
  for (const el of [svg, ...Array.from(svg.querySelectorAll("[style]"))]) {
    const style = el.getAttribute("style");
    if (style) el.setAttribute("style", swap(style));
  }
  const id = svg.getAttribute("id") ?? "";
  if (!/^[A-Za-z][\w-]*$/.test(id)) return;
  const rules = new Set<string>();
  for (const el of Array.from(svg.querySelectorAll("*"))) {
    for (const prop of PAINT) {
      const value = el.getAttribute(prop);
      if (!value || !/^[#\w(),.%\s]+$/.test(value)) continue;
      const c = opaqueHex(value);
      const role = c ? roles.get(c) : undefined;
      if (role) rules.add(`:where(#${id} [${prop}="${value}"]){${prop}:var(--selfp-mm-${role},${value})}`);
    }
  }
  if (rules.size === 0) return;
  const css = [...rules].join("\n");
  const first = sheets[0];
  if (first) first.textContent = `${css}\n${first.textContent ?? ""}`;
  else {
    const style = element.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "style");
    style.textContent = css;
    svg.insertBefore(style, svg.firstChild);
  }
}

/** Gantt charts are drawn at a fixed width: use the column's, so text keeps its size. */
function layout(el: Element): Record<string, unknown> {
  const w = Math.round(layoutWidth(el));
  const width = Math.max(420, Math.min(1400, (w || 720) - 44));
  return { gantt: { useWidth: width, barHeight: 22, barGap: 6, topPadding: 48, leftPadding: 90, fontSize: 12, sectionFontSize: 12, gridLineStartPadding: 30 } };
}

function configFor(theme: string, el: Element): Record<string, unknown> {
  if (theme !== "auto") return { theme, ...layout(el) };
  return { theme: "base", themeVariables: themeVariables(el), ...layout(el) };
}

/** Redraws `auto`-themed diagrams whose colours no longer match the page. */
function redrawAll(doc: Document): void {
  const current = active;
  if (!current || current.theme !== "auto") return;
  for (const el of Array.from(doc.querySelectorAll('[data-self-plugin="mermaid"].self-mermaid-rendered, [data-self-plugin="mermaid"].selfp-failed'))) redraw(current, el);
}

/** Draws `el` again when the colours around it are not the ones it was drawn with. */
function redraw(current: NonNullable<typeof active>, el: Element): void {
  const source = sources.get(el);
  if (source === undefined) return;
  const sig = JSON.stringify(current.configure(el));
  if (signatures.get(el) === sig) return;
  void draw(current.plugin, el, source, sig);
}

async function draw(plugin: ClientPlugin, element: Element, source: string, sig: string, ctx?: HydrateContext): Promise<void> {
  element.textContent = source;
  element.classList.remove("self-mermaid-rendered", "selfp-failed");
  signatures.set(element, sig);
  try {
    await plugin.hydrate(element, ctx ?? { name: "mermaid", root: element.ownerDocument, warnOnce: () => undefined });
    const vars = drawnWith.get(element)?.themeVariables;
    if (vars && typeof vars === "object") bindColors(element, colorRoles(vars as Record<string, unknown>));
  } catch (error) {
    if (error instanceof Error && error.name === "MissingPeerError") throw error;
    element.classList.add("selfp-failed");
    const msg = error instanceof Error ? error.message : String(error);
    const line = /line (\d+)/i.exec(msg);
    element.replaceChildren(errorCard(element.ownerDocument, "Mermaid", tidy(msg), source, line ? Number(line[1]) : undefined));
  }
}

/** Mermaid's parse errors carry a long "Expecting ..." list; keep the useful part. */
function tidy(msg: string): string {
  const cut = msg.split(/\nExpecting /)[0] ?? msg;
  return cut.replace(/^Parse error on line (\d+):/, "Line $1:").trim().slice(0, 600);
}

export function createMermaidClient(settings: { theme?: unknown }, load?: Load): ClientPlugin {
  const theme = typeof settings.theme === "string" ? settings.theme : "auto";
  const configure = (el: Element) => configFor(theme, el);
  const inner = createMermaidPlugin({
    load,
    configure: (el) => {
      const config = configure(el);
      drawnWith.set(el, config);
      return config;
    },
    config: { flowchart: { curve: "basis", padding: 12 }, htmlLabels: false },
  });
  const current = { plugin: inner, theme, configure };
  const plugin: ClientPlugin = {
    name: "mermaid",
    async hydrate(element, ctx) {
      const doc = prepare(element, "mermaid");
      const source = element.textContent ?? "";
      sources.set(element, source);
      if (!watched.has(doc)) {
        watched.add(doc);
        onThemeChange(doc, () => redrawAll(doc));
      }
      // A block drawn before it is in the page read no page colours: draw it again on arrival.
      const cancel = theme === "auto" ? whenConnected(element, () => redraw(current, element)) : () => undefined;
      try {
        await draw(inner, element, source, JSON.stringify(configure(element)), ctx);
      } catch (error) {
        cancel();
        throw error;
      }
      return cancel;
    },
  };
  active = current;
  return plugin;
}
