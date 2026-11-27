/**
 * `org`: an organisation chart, drawn top down: who reports to whom.
 *
 *   ```org
 *   # Who reports to whom
 *   Maria Okafor | Chief executive
 *     James Lindqvist | Finance
 *       Accounts | 3 people
 *       Payroll
 *     > Priya Nair | Operations
 *       Warehouse | Leeds
 *       Delivery
 *     Tom Hale | Sales
 *     (Head of marketing)
 *   ```
 *
 * One person or post a line, `Name | role`; the lines indented under a line report to it.
 * `>` before a name lights that person. A post in brackets, or with a cell `vacant`, is an
 * unfilled post, drawn dashed. Several lines at the left edge draw side by side as separate
 * charts. A `# Title` line first is a caption.
 *
 * Drawn as an SVG tree of cards, each department in its own tone; a row of people with no
 * reports is stacked under its head when the chart would pass 900 units. It scrolls sideways,
 * prints scaled to the page, and on a phone is an indented list. Without the plugin the block
 * is its own text: an indented list of who reports to whom.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

export interface OrgPost { name: string; role: string; lit: boolean; vacant: boolean; kids: OrgPost[]; line: number }
export interface Org { title: string; roots: OrgPost[]; problems: { line: number; message: string }[] }

const VACANT = /^(vacant|unfilled|to hire|open post)$/i;

/** `> Priya Nair | Operations`, `(Head of marketing)`, `Buyer | vacant`: a post, or null when it has no name. */
export function parsePost(raw: string, line = 0): OrgPost | null {
  let t = raw.trim().replace(/^[-*•]\s+/, "");
  const lit = /^>\s+/.test(t);
  t = t.replace(/^>\s+/, "").replace(/^[-*•]\s+/, "");
  let cells = t.split(/\s*\|\s*/).map((c) => c.trim());
  // `Name: role` reads the same as `Name | role`.
  const colon = cells.length === 1 ? /^(.+?):\s+(.+)$/.exec(t) : null;
  if (colon) cells = [colon[1] as string, colon[2] as string];
  let vacant = false;
  const rest = cells.slice(1).filter((c) => (VACANT.test(c) ? !(vacant = true) : c !== ""));
  let name = cells[0] ?? "";
  const bracket = /^\((.*?)\)?$/.exec(name);
  if (bracket) {
    vacant = true;
    name = (bracket[1] as string).trim();
  }
  if (VACANT.test(name)) {
    vacant = true;
    name = "";
  }
  if (!name && vacant) name = rest.shift() ?? "";
  return name ? { name, role: rest.join(", "), lit, vacant, kids: [], line } : null;
}

export function parseOrg(source: string): Org {
  const out: Org = { title: "", roots: [], problems: [] };
  const open: { indent: number; post: OrgPost }[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && out.roots.length === 0 && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    const post = parsePost(t, line);
    if (!post) {
      out.problems.push({ line, message: `write a person as  Name | role  ("${t}" has no name)` });
      continue;
    }
    const indent = text.length - text.trimStart().length;
    while (open.length && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const boss = open[open.length - 1]?.post;
    (boss ? boss.kids : out.roots).push(post);
    open.push({ indent, post });
  }
  return out;
}

const cut = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const WRAP = 30;

/** A role in at most two lines of about 30 characters, broken between words. */
export function roleLines(p: OrgPost): string[] {
  const text = p.vacant ? (p.role ? `${p.role}, vacant` : "Vacant") : p.role;
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = out[out.length - 1];
    if (last !== undefined && out.length < 2 && `${last} ${word}`.length <= WRAP) out[out.length - 1] = `${last} ${word}`;
    else if (last === undefined || out.length < 2) out.push(word);
    else out[1] = `${last} ${word}`;
  }
  return out.map((l) => cut(l, WRAP));
}

export interface OrgCard { post: OrgPost; x: number; y: number; w: number; branch: number; boss: OrgPost | null; lines: string[] }
export interface OrgLayout { cards: OrgCard[]; links: string[]; width: number; height: number; cardH: number; stacked: OrgPost[] }

/** Room round the chart, between levels, between colleagues, between charts; a stacked report's inset and step; the widest a chart may spread. */
const [PAD, GAP_Y, SIBS, TREES, INSET, STEP, MAX_W] = [4, 40, 14, 36, 24, 10, 900] as const;

/** A tidy tree: each subtree as wide as its reports together, each head centred over its reports. */
export function layOrg(o: Org): OrgLayout {
  const size = new Map<OrgPost, { w: number; lines: string[] }>();
  const all: OrgPost[] = [];
  const visit = (p: OrgPost): void => {
    const lines = roleLines(p);
    const longest = Math.max(0, ...lines.map((l) => l.length));
    size.set(p, { w: Math.ceil(Math.max(64, 0.6 * 13 * cut(p.name, 30).length, 0.56 * 11.5 * longest) + 24), lines });
    all.push(p);
    p.kids.forEach(visit);
  };
  o.roots.forEach(visit);
  const rows = Math.max(0, ...all.map((p) => (size.get(p) as { lines: string[] }).lines.length));
  const cardH = [36, 46, 60][rows] as number;
  const wOf = (p: OrgPost): number => (size.get(p) as { w: number }).w;
  const stacked = new Set<OrgPost>();
  const span = new Map<OrgPost, number>();
  const measure = (p: OrgPost): number => {
    const kids = stacked.has(p)
      ? INSET + Math.max(...p.kids.map(wOf))
      : p.kids.reduce((n, k) => n + measure(k), 0) + SIBS * Math.max(0, p.kids.length - 1);
    span.set(p, Math.max(wOf(p), kids));
    return span.get(p) as number;
  };
  const total = (): number => o.roots.reduce((n, r) => n + measure(r), 0) + TREES * Math.max(0, o.roots.length - 1);
  // Too wide: stack the widest rows of people with no reports of their own, until it fits.
  const rowsOfLeaves = all.filter((p) => p.kids.length > 1 && p.kids.every((k) => k.kids.length === 0));
  rowsOfLeaves.sort((a, b) => b.kids.reduce((n, k) => n + wOf(k), 0) - a.kids.reduce((n, k) => n + wOf(k), 0));
  for (const p of rowsOfLeaves) {
    if (total() <= MAX_W) break;
    stacked.add(p);
  }
  total();
  const out: OrgLayout = { cards: [], links: [], width: 0, height: 0, cardH, stacked: [...stacked] };
  const row = cardH + GAP_Y;
  let bottom = 0;
  const card = (p: OrgPost, x: number, y: number, branch: number, boss: OrgPost | null): void => {
    out.cards.push({ post: p, x: r1(x), y, w: wOf(p), branch, boss, lines: (size.get(p) as { lines: string[] }).lines });
    bottom = Math.max(bottom, y + cardH);
  };
  /** Lays a post and its reports out in [left, left + span) and returns the x of the post's centre. */
  const place = (p: OrgPost, left: number, depth: number, branch: number, boss: OrgPost | null): number => {
    const w = wOf(p);
    const y = PAD + depth * row;
    const kidBranch = (i: number): number => (depth === 0 ? i : branch);
    if (stacked.has(p)) {
      card(p, left, y, branch, boss);
      const spine = r1(left + INSET / 2);
      let d = "";
      let ky = y + cardH + STEP + 4;
      for (const k of p.kids) {
        card(k, left + INSET, ky, kidBranch(p.kids.indexOf(k)), p);
        d += `M${spine} ${ky + cardH / 2}H${r1(left + INSET)}`;
        ky += cardH + STEP;
      }
      out.links.push(`M${spine} ${y + cardH}V${ky - STEP - cardH / 2}${d}`);
      return left + w / 2;
    }
    const s = span.get(p) as number;
    const kidsW = p.kids.reduce((n, k) => n + (span.get(k) as number), 0) + SIBS * Math.max(0, p.kids.length - 1);
    let kx = left + (s - kidsW) / 2;
    const tops = p.kids.map((k, i) => {
      const at = place(k, kx, depth + 1, kidBranch(i), p);
      kx += (span.get(k) as number) + SIBS;
      return r1(at);
    });
    const want = tops.length ? ((tops[0] as number) + (tops[tops.length - 1] as number)) / 2 - w / 2 : left + (s - w) / 2;
    const x = Math.min(Math.max(want, left), left + s - w);
    card(p, x, y, branch, boss);
    if (tops.length) {
      const from = r1(x + w / 2);
      const bar = y + cardH + GAP_Y / 2;
      let d = `M${from} ${y + cardH}V${bar}M${Math.min(from, ...tops)} ${bar}H${Math.max(from, ...tops)}`;
      for (const t of tops) d += `M${t} ${bar}V${y + row}`;
      out.links.push(d);
    }
    return x + w / 2;
  };
  let left = PAD;
  for (const root of o.roots) {
    place(root, left, 0, -1, null);
    left += (span.get(root) as number) + TREES;
  }
  // Read, and reached with Tab, a department at a time: each head before those who report to them.
  const order = new Map(all.map((p, i) => [p, i]));
  out.cards.sort((a, b) => (order.get(a.post) as number) - (order.get(b.post) as number));
  out.width = Math.ceil(left - TREES + PAD);
  out.height = Math.ceil(bottom + PAD);
  return out;
}

function say(p: OrgPost, boss: OrgPost | null): string {
  const n = p.kids.length;
  return [p.name, p.role, p.vacant ? "vacant post" : "", boss ? `reports to ${boss.name}` : "", n ? `${n} report${n > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
}

/** The phone's view: the same chart as an indented list, the reports of each post nested under it. */
function listOf(doc: Document, posts: OrgPost[], label?: string): HTMLElement {
  const ul = h(doc, "ul", { class: label ? "selfp-og-list" : undefined, "aria-label": label });
  for (const p of posts) {
    const item = h(doc, "span", { class: ["selfp-og-item", p.lit && "is-lit", p.vacant && "is-vacant"].filter(Boolean).join(" ") }, h(doc, "b", undefined, p.name));
    const role = p.vacant ? (p.role ? `${p.role}, vacant` : "vacant") : p.role;
    if (role) item.append(" ", h(doc, "span", { class: "selfp-og-lrole" }, role));
    ul.appendChild(h(doc, "li", undefined, item, p.kids.length ? listOf(doc, p.kids) : null));
  }
  return ul;
}

export function drawOrg(doc: Document, element: Element, o: Org): void {
  element.textContent = "";
  if (o.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, o.title));
  const lay = layOrg(o);
  const label = o.title || "An organisation chart";
  const svg = s(doc, "svg", { class: "selfp-og-svg", width: lay.width, height: lay.height, viewBox: `0 0 ${lay.width} ${lay.height}`, role: "list", "aria-label": label });
  const lines = s(doc, "g", { "aria-hidden": "true" });
  for (const d of lay.links) lines.appendChild(s(doc, "path", { class: "selfp-og-link", d }));
  svg.appendChild(lines);
  for (const c of lay.cards) {
    const p = c.post;
    const cls = ["selfp-og-post", p.lit && "is-lit", p.vacant && "is-vacant"].filter(Boolean).join(" ");
    const g = s(doc, "g", { class: cls, transform: `translate(${c.x} ${c.y})`, style: `--og-c:${c.branch < 0 ? "var(--selfp-fg)" : tone(c.branch)}`, role: "listitem", tabindex: "0", "aria-label": say(p, c.boss) });
    g.appendChild(s(doc, "rect", { class: "selfp-og-card", width: c.w, height: lay.cardH, rx: 8 }));
    // Each card's own lines sit in the middle of a card as tall as the tallest.
    const own = [36, 46, 60][c.lines.length] as number;
    const top = (lay.cardH - own) / 2;
    const mid = r1(c.w / 2);
    g.appendChild(s(doc, "text", { class: "selfp-og-name", x: mid, y: r1(top + (c.lines.length ? 19 : 22.5)), "text-anchor": "middle" }, cut(p.name, 30)));
    c.lines.forEach((l, i) => g.appendChild(s(doc, "text", { class: "selfp-og-role", x: mid, y: r1(top + 34 + 14 * i), "text-anchor": "middle" }, l)));
    svg.appendChild(g);
  }
  element.appendChild(h(doc, "div", { class: "selfp-og-wrap" }, svg));
  element.appendChild(listOf(doc, o.roots, label));
  if (o.problems.length) {
    const first = o.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${o.problems.length > 1 ? ` (${o.problems.length - 1} more)` : ""}`));
  }
}

export function createOrgClient(): ClientPlugin {
  return {
    name: "org",
    hydrate(element) {
      const o = parseOrg(sourceOf(element));
      // No one reports to anyone: this is not a chart, and the text stays as it was written.
      if (!o.roots.some((r) => r.kids.length > 0)) return;
      const doc = prepare(element, "org");
      element.setAttribute("contenteditable", "false");
      drawOrg(doc, element, o);
    },
  };
}
