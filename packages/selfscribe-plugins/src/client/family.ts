/**
 * `family`: a family tree, couples side by side and each generation a row under its parents.
 *
 *   ```family
 *   # The Hendersons
 *   Margaret (1921 to 2004) + Arthur (1919 to 1988)
 *     Jean (1946) + Tom
 *       Sarah (1972)
 *       > David (1975) + Priya
 *         Anil (2003)
 *     Robert (1949)
 *   ```
 *
 * A person is a name with details in brackets after it if you like; ` + ` joins a couple, and
 * the lines indented under a couple (or a person) are their children, the first name on each
 * line being the child. `>` before a name lights that person. A name ending in `†`, or details
 * holding two years, shows someone who has died. A line that says `pedigree` draws a medical
 * pedigree: squares for people marked `(m)`, circles for `(f)`, filled for those marked `*`.
 * Someone who married twice is written twice, once with each partner; the second card has a
 * dashed edge. A `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: an indented list of who descends from whom.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

/** `again`: named before with another partner, so drawn again as a separate card. */
export interface FamilyPerson { name: string; details: string; died: boolean; sex: "m" | "f" | ""; affected: boolean; lit: boolean; again: boolean }
/** One person, or a couple (the first is the child of the unit above), and their children. */
export interface FamilyUnit { people: FamilyPerson[]; kids: FamilyUnit[]; line: number }
export interface Family { title: string; pedigree: boolean; roots: FamilyUnit[]; problems: { line: number; message: string }[] }

const SEX = /(^|[\s,;]+)(m|f|male|female)(?=$|[\s,;])/gi;

/** `Jean (1946)`, `Tom †`, `> Ann (f, 1950) *`: a person, or null when there is no name. */
export function parsePerson(raw: string): FamilyPerson | null {
  let t = raw.trim();
  const lit = /^>\s+/.test(t);
  t = t.replace(/^>\s+/, "");
  const affected = t.includes("*");
  let died = t.includes("†");
  t = t.replace(/[*†]/g, " ").trim();
  const at = t.indexOf("(");
  const name = (at < 0 ? t : t.slice(0, at)).replace(/\s+/g, " ").trim();
  let details = at < 0 ? "" : t.slice(at).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  let sex: FamilyPerson["sex"] = "";
  details = details.replace(SEX, (_all, _sep, word: string) => {
    sex = word[0]?.toLowerCase() === "m" ? "m" : "f";
    return "";
  }).replace(/^[\s,;]+|[\s,;]+$/g, "");
  // Two years joined (`1921 to 2004`, `1921-2004`) are a life from birth to death.
  if (/\b\d{3,4}\s*(?:to|-|–|—)\s*\d{3,4}\b/.test(details) || /\b(died|d\.)/i.test(details)) died = true;
  return name ? { name, details, died, sex, affected, lit, again: false } : null;
}

export function parseFamily(source: string): Family {
  const out: Family = { title: "", pedigree: false, roots: [], problems: [] };
  const open: { indent: number; unit: FamilyUnit }[] = [];
  const partners = new Map<string, string>();
  const key = (p: FamilyPerson) => `${p.name}|${p.details}`.toLowerCase();
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && out.roots.length === 0 && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    if (/^pedigree$/i.test(t)) {
      out.pedigree = true;
      continue;
    }
    const parts = t.split(/(?:^|\s+)\+(?:\s+|$)/);
    const people = parts.map(parsePerson);
    if (people.some((p) => !p)) {
      out.problems.push({ line, message: `write a person as  Name (details)  and a couple as  Name + Name  ("${t}" is missing a name)` });
      continue;
    }
    if (people.length > 2) out.problems.push({ line, message: `write one partner a line ("${t}" has ${people.length - 1}): name the person again on a line of its own with the next partner` });
    const unit: FamilyUnit = { people: (people as FamilyPerson[]).slice(0, 2), kids: [], line };
    const [a, b] = unit.people;
    if (a && b) {
      for (const [p, q] of [[a, b], [b, a]] as const) {
        const before = partners.get(key(p));
        if (before && before !== key(q)) p.again = true;
        else partners.set(key(p), key(q));
      }
    }
    const indent = text.length - text.trimStart().length;
    while (open.length && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const parent = open[open.length - 1]?.unit;
    (parent ? parent.kids : out.roots).push(unit);
    open.push({ indent, unit });
  }
  return out;
}

export interface FamilyCard { person: FamilyPerson; x: number; y: number; w: number; depth: number; unit: FamilyUnit }
/** Lines as path data: `bonds` join couples, `links` run down from a couple to a bar over its children. */
export interface FamilyLayout { cards: FamilyCard[]; bonds: string[]; links: string[]; width: number; height: number; cardH: number }

const PAD = 4;
const GAP_Y = 48;
const COUPLE = 22;
const SIBS = 16;
const TREES = 34;
const r1 = (v: number): number => Math.round(v * 10) / 10;
const cut = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
const shownName = (p: FamilyPerson): string => `${cut(p.name, 24)}${p.died ? " †" : ""}`;

/** A simple tidy tree: a family's width is its children's widths added up, and each couple sits centred over its children. */
export function layFamily(f: Family): FamilyLayout {
  const cardH = f.pedigree ? 62 : 42;
  const row = cardH + GAP_Y;
  const widthOf = (p: FamilyPerson): number =>
    f.pedigree
      ? Math.ceil(Math.max(40, 0.6 * 12.5 * shownName(p).length, 0.56 * 11 * cut(p.details, 30).length) + 10)
      : Math.ceil(Math.max(64, 0.6 * 13 * shownName(p).length, 0.56 * 11.5 * cut(p.details, 30).length) + 22);
  const unitW = (u: FamilyUnit) => u.people.reduce((sum, p) => sum + widthOf(p), 0) + COUPLE * (u.people.length - 1);
  const span = new Map<FamilyUnit, number>();
  const measure = (u: FamilyUnit): number => {
    const kids = u.kids.reduce((sum, k) => sum + measure(k), 0) + SIBS * Math.max(0, u.kids.length - 1);
    const w = Math.max(unitW(u), kids);
    span.set(u, w);
    return w;
  };
  const out: FamilyLayout = { cards: [], bonds: [], links: [], width: 0, height: 0, cardH };
  let deepest = 0;
  /** Lays a unit out in [left, left + its span) and returns the x of the top of its first person. */
  const place = (u: FamilyUnit, left: number, depth: number): number => {
    deepest = Math.max(deepest, depth);
    const w = span.get(u) as number;
    const kidsW = u.kids.reduce((sum, k) => sum + (span.get(k) as number), 0) + SIBS * Math.max(0, u.kids.length - 1);
    let x = left + (w - kidsW) / 2;
    const tops = u.kids.map((k) => {
      const at = place(k, x, depth + 1);
      x += (span.get(k) as number) + SIBS;
      return at;
    });
    const uw = unitW(u);
    const first = widthOf(u.people[0] as FamilyPerson);
    // Where the line down to the children leaves from: between a couple, or under one person.
    const off = u.people.length > 1 ? first + COUPLE / 2 : first / 2;
    const want = tops.length ? ((tops[0] as number) + (tops[tops.length - 1] as number)) / 2 - off : left + (w - uw) / 2;
    const ux = Math.min(Math.max(want, left), left + w - uw);
    const y = PAD + depth * row;
    let cx = ux;
    for (const p of u.people) {
      out.cards.push({ person: p, x: r1(cx), y, w: widthOf(p), depth, unit: u });
      cx += widthOf(p) + COUPLE;
    }
    const mid = f.pedigree ? y + 13 : y + cardH / 2;
    if (u.people.length > 1) out.bonds.push(`M${r1(ux + first - (f.pedigree ? first / 2 - 13 : 0))} ${mid}H${r1(ux + first + COUPLE + (f.pedigree ? widthOf(u.people[1] as FamilyPerson) / 2 - 13 : 0))}`);
    if (tops.length) {
      const from = r1(ux + off);
      const bar = y + cardH + GAP_Y / 2;
      const xs = [from, ...tops.map(r1)];
      let d = `M${from} ${u.people.length > 1 ? mid : y + cardH}V${bar}M${Math.min(...xs)} ${bar}H${Math.max(...xs)}`;
      for (const t of tops) d += `M${r1(t)} ${bar}V${y + row}`;
      out.links.push(d);
    }
    return ux + first / 2;
  };
  let left = PAD;
  for (const root of f.roots) {
    measure(root);
    place(root, left, 0);
    left += (span.get(root) as number) + TREES;
  }
  // Read (and reached with Tab) a generation at a time, left to right.
  out.cards.sort((a, b) => a.y - b.y || a.x - b.x);
  out.width = Math.ceil(left - TREES + PAD);
  out.height = PAD * 2 + (deepest + 1) * row - GAP_Y;
  return out;
}

function say(c: FamilyCard, parents: Map<FamilyUnit, FamilyUnit>, pedigree: boolean): string {
  const p = c.person;
  const partner = c.unit.people.find((q) => q !== p);
  const above = c.unit.people[0] === p ? parents.get(c.unit) : undefined;
  return [
    p.name,
    p.details,
    pedigree && p.sex ? (p.sex === "m" ? "male" : "female") : "",
    pedigree && p.affected ? "affected" : "",
    p.died ? "died" : "",
    partner ? `partner of ${partner.name}` : "",
    above ? `child of ${above.people.map((q) => q.name).join(" and ")}` : "",
    p.again ? "shown again with a second partner" : "",
  ].filter(Boolean).join(", ");
}

export function drawFamily(doc: Document, element: Element, f: Family): void {
  element.textContent = "";
  if (f.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, f.title));
  const lay = layFamily(f);
  const parents = new Map<FamilyUnit, FamilyUnit>();
  const walk = (u: FamilyUnit): void => {
    for (const k of u.kids) {
      parents.set(k, u);
      walk(k);
    }
  };
  f.roots.forEach(walk);
  const svg = s(doc, "svg", { class: `selfp-fm-svg${f.pedigree ? " is-pedigree" : ""}`, width: lay.width, height: lay.height, viewBox: `0 0 ${lay.width} ${lay.height}`, role: "list", "aria-label": f.title || (f.pedigree ? "A pedigree" : "A family tree") });
  const lines = s(doc, "g", { "aria-hidden": "true" });
  for (const d of lay.links) lines.appendChild(s(doc, "path", { class: "selfp-fm-link", d }));
  for (const d of lay.bonds) lines.appendChild(s(doc, "path", { class: "selfp-fm-bond", d }));
  svg.appendChild(lines);
  for (const c of lay.cards) {
    const p = c.person;
    const cls = ["selfp-fm-person", p.lit && "is-lit", p.died && "is-dead", p.again && "is-again", p.affected && "is-affected"].filter(Boolean).join(" ");
    const g = s(doc, "g", { class: cls, transform: `translate(${c.x} ${c.y})`, style: `--fm-c:${tone(c.depth)}`, role: "listitem", tabindex: "0", "aria-label": say(c, parents, f.pedigree) });
    const mid = c.w / 2;
    if (f.pedigree) {
      g.appendChild(s(doc, "rect", { class: "selfp-fm-hit", width: c.w, height: lay.cardH, rx: 8 }));
      const sym = { class: "selfp-fm-sym" };
      g.appendChild(
        p.sex === "m" ? s(doc, "rect", { ...sym, x: r1(mid - 13), y: 0, width: 26, height: 26, rx: 2 })
        : p.sex === "f" ? s(doc, "circle", { ...sym, cx: r1(mid), cy: 13, r: 13 })
        : s(doc, "path", { ...sym, d: `M${r1(mid)} -1L${r1(mid + 14)} 13L${r1(mid)} 27L${r1(mid - 14)} 13Z` }),
      );
      if (p.died) g.appendChild(s(doc, "path", { class: "selfp-fm-slash", d: `M${r1(mid - 18)} 31L${r1(mid + 18)} -5` }));
      g.appendChild(s(doc, "text", { class: "selfp-fm-name", x: r1(mid), y: 42, "text-anchor": "middle" }, shownName(p)));
      if (p.details) g.appendChild(s(doc, "text", { class: "selfp-fm-details", x: r1(mid), y: 56, "text-anchor": "middle" }, cut(p.details, 30)));
    } else {
      g.appendChild(s(doc, "rect", { class: "selfp-fm-card", width: c.w, height: lay.cardH, rx: 9 }));
      g.appendChild(s(doc, "text", { class: "selfp-fm-name", x: r1(mid), y: p.details ? 18 : 25.5, "text-anchor": "middle" }, shownName(p)));
      if (p.details) g.appendChild(s(doc, "text", { class: "selfp-fm-details", x: r1(mid), y: 33, "text-anchor": "middle" }, cut(p.details, 30)));
    }
    svg.appendChild(g);
  }
  element.appendChild(h(doc, "div", { class: "selfp-fm-wrap" }, svg));
  if (f.problems.length) {
    const first = f.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${f.problems.length > 1 ? ` (${f.problems.length - 1} more)` : ""}`));
  }
}

export function createFamilyClient(): ClientPlugin {
  return {
    name: "family",
    hydrate(element) {
      const f = parseFamily(sourceOf(element));
      const count = (u: FamilyUnit): number => u.people.length + u.kids.reduce((n, k) => n + count(k), 0);
      // Fewer than two people is not a family: the text stays as it was written.
      if (f.roots.reduce((n, r) => n + count(r), 0) < 2) return;
      const doc = prepare(element, "family");
      element.setAttribute("contenteditable", "false");
      drawFamily(doc, element, f);
    },
  };
}
