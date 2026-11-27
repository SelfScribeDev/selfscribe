/**
 * `cross`: a Punnett square. Two parents' genes crossed, every child they could have in a
 * grid, and what share of them shows each trait.
 *
 *   ```cross
 *   # Eye colour
 *   Mother: Bb
 *   Father: Bb
 *   B: brown eyes
 *   b: blue eyes
 *   ```
 *
 * Each parent is `Name: genes`, two letters a gene with the capital dominant: `Bb` for one
 * gene, `RrYy` for two (a 4 by 4 square). `Bb x Bb` on one line also gives both parents. A
 * line `B: brown eyes` names what a letter gives; `>` before it lights the children that show
 * it. A `# Title` line first is a caption.
 *
 * The first parent's gametes run across the top and the second's down the side. Each cell is
 * a child's genes, capital first, tinted by what shows. Under the square, each outcome with its
 * share (`3 in 4 brown eyes`) and the genotype ratio. Parents whose letters do not pair up are
 * named in plain words. Without the plugin the block is its own text: the parents and traits.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

export interface CrossParent { name: string; genes: string[]; line: number }
export interface CrossOutcome { key: string; label: string; count: number; genotypes: string[]; lit: boolean }
export interface Cross {
  title: string;
  parents: CrossParent[];
  /** What a letter gives: `B` → `brown eyes`. */
  traits: Record<string, string>;
  lit: string[];
  /** The first parent's gametes (across) and the second's (down). */
  across: string[];
  down: string[];
  /** The children, a row for each of the second parent's gametes. */
  cells: string[][];
  outcomes: CrossOutcome[];
  genotypes: { genotype: string; count: number }[];
  /** How many lines tried to give a parent, read or not. */
  written: number;
  problems: { line: number; message: string }[];
}

const upper = (c: string) => c !== c.toLowerCase();
/** Most capitals first, gene by gene. */
const rank = (g: string) => [...g].map((c) => (upper(c) ? "0" : "1")).join("");

/** `RrYy` as genes, `["Rr", "Yy"]`, or what is wrong with it. */
export function readGenes(raw: string): string[] | string {
  const t = raw.replace(/\s+/g, "");
  if (!/^[A-Za-z]+$/.test(t)) return `"${raw}" is not a set of genes: write two letters a gene, as Bb or RrYy`;
  if (t.length % 2) return `"${t}" has an odd number of letters: each gene is two letters, as Bb`;
  const genes = t.match(/../g) as string[];
  const odd = genes.find((g) => (g[0] as string).toLowerCase() !== (g[1] as string).toLowerCase());
  if (odd) return `"${odd}" in ${t} is not a pair: each gene is two of the same letter, as BB, Bb or bb`;
  if (new Set(genes.map((g) => g.toLowerCase())).size < genes.length) return `${t} names the same gene twice`;
  if (genes.length > 2) return `this square crosses one gene or two, and ${t} has ${genes.length}`;
  return genes;
}

/** Every gamete, one letter from each gene, in order. */
export const gametesOf = (genes: string[]): string[] => genes.reduce<string[]>((acc, g) => acc.flatMap((a) => [a + g[0], a + g[1]]), [""]);
/** A child's genes from two gametes, each gene capital first. */
export const childOf = (a: string, b: string): string => [...a].map((x, i) => [x, b[i] as string].sort((p, q) => Number(upper(q)) - Number(upper(p))).join("")).join("");
/** `3 in 4`, the fraction at its lowest terms. */
export function shareOf(count: number, total: number): string {
  let x = count, y = total;
  while (y) [x, y] = [y, x % y];
  return `${count / x} in ${total / x}`;
}

export function parseCross(source: string): Cross {
  const out: Cross = { title: "", parents: [], traits: {}, lit: [], across: [], down: [], cells: [], outcomes: [], genotypes: [], written: 0, problems: [] };
  let bad = false;
  const addParent = (name: string, raw: string, line: number) => {
    out.written++;
    if (out.parents.length === 2) return void out.problems.push({ line, message: `a cross has two parents, and "${name || raw}" would be a third` });
    const genes = readGenes(raw);
    if (typeof genes === "string") {
      bad = true;
      return void out.problems.push({ line, message: genes });
    }
    out.parents.push({ name, genes, line });
  };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && !out.parents.length) {
      out.title = title;
      continue;
    }
    const both = /^([A-Za-z\s]+?)\s+[x×]\s+([A-Za-z\s]+)$/.exec(t);
    if (both) {
      addParent("", both[1] as string, line);
      addParent("", both[2] as string, line);
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m) {
      out.problems.push({ line, message: `write a parent as  Mother: Bb  and a trait as  B: brown eyes  ("${t}" has no colon)` });
      continue;
    }
    const name = m[1] as string;
    if (/^[A-Za-z]$/.test(name)) {
      out.traits[name] = m[2] as string;
      if (lit) out.lit.push(name);
    } else addParent(name, m[2] as string, line);
  }
  const [p1, p2] = out.parents;
  if (bad) return out;
  if (!p1 || !p2) {
    if (p1) out.problems.push({ line: p1.line, message: `a cross needs two parents: add the other, as  Father: ${p1.genes.join("")}` });
    return out;
  }
  // The second parent's genes in the first's order.
  const second = p1.genes.map((g) => p2.genes.find((x) => x.toLowerCase() === g.toLowerCase()));
  if (p1.genes.length !== p2.genes.length || second.some((g) => !g)) {
    const say = (p: CrossParent) => `${p.name || p.genes.join("")} has ${p.genes.map((g) => (g[0] as string).toUpperCase()).join(" and ")}`;
    out.problems.push({ line: p2.line, message: `${say(p1)} but ${say(p2)}: give both parents the same genes, as ${p1.genes.join("")} and ${p1.genes.map((g) => g.toUpperCase().slice(0, 1) + g.toLowerCase().slice(1)).join("")}` });
    return out;
  }
  p2.genes = second as string[];
  out.across = gametesOf(p1.genes);
  out.down = gametesOf(p2.genes);
  out.cells = out.down.map((d) => out.across.map((a) => childOf(a, d)));
  const counts = new Map<string, number>();
  const kinds = new Map<string, CrossOutcome>();
  for (const child of out.cells.flat()) {
    counts.set(child, (counts.get(child) ?? 0) + 1);
    const key = phenotypeOf(child);
    const o = kinds.get(key) ?? { key, label: labelOf(key, out.traits), count: 0, genotypes: [], lit: [...key].some((c) => out.lit.includes(c)) };
    o.count++;
    if (!o.genotypes.includes(child)) o.genotypes.push(child);
    kinds.set(key, o);
  }
  out.genotypes = [...counts].map(([genotype, count]) => ({ genotype, count })).sort((a, b) => rank(a.genotype).localeCompare(rank(b.genotype)));
  out.outcomes = [...kinds.values()].sort((a, b) => b.count - a.count || rank(a.key).localeCompare(rank(b.key)));
  for (const o of out.outcomes) o.genotypes.sort((a, b) => rank(a).localeCompare(rank(b)));
  return out;
}

/** What shows: the capital of a gene when it has one, the small letter when it has none. */
export const phenotypeOf = (child: string): string => (child.match(/../g) ?? []).map((g) => (upper(g[0] as string) ? (g[0] as string) : (g[1] as string))).join("");
const labelOf = (key: string, traits: Record<string, string>): string => [...key].map((c) => traits[c] ?? c).join(", ");

export function drawCross(doc: Document, element: Element, c: Cross): void {
  element.textContent = "";
  if (c.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, c.title));
  const [p1, p2] = c.parents;
  if (p1 && p2 && c.cells.length) {
    // Each outcome keeps one colour, in the order of what shows (dominant first).
    const order = [...c.outcomes].sort((a, b) => rank(a.key).localeCompare(rank(b.key)));
    const colour = (key: string) => tone(order.findIndex((o) => o.key === key));
    const outcomeOf = (child: string) => c.outcomes.find((o) => o.key === phenotypeOf(child)) as CrossOutcome;
    const wrap = h(doc, "div", { class: "selfp-cx-wrap" });
    const table = h(doc, "table", { class: `selfp-cx-grid${c.across.length > 2 ? " is-two" : ""}`, "aria-label": `${p1.name || "First parent"} ${p1.genes.join("")} crossed with ${p2.name || "second parent"} ${p2.genes.join("")}` });
    const corner = h(doc, "td", { class: "selfp-cx-corner" });
    corner.append(h(doc, "span", { class: "selfp-cx-top" }, `${p1.name ? `${p1.name} ` : ""}${p1.genes.join("")} →`), h(doc, "span", { class: "selfp-cx-side" }, `${p2.name ? `${p2.name} ` : ""}${p2.genes.join("")} ↓`));
    const head = h(doc, "tr", undefined, corner);
    for (const g of c.across) head.appendChild(h(doc, "th", { scope: "col", class: "selfp-cx-gamete" }, g));
    table.appendChild(h(doc, "thead", undefined, head));
    const body = h(doc, "tbody");
    c.cells.forEach((row, i) => {
      const tr = h(doc, "tr", undefined, h(doc, "th", { scope: "row", class: "selfp-cx-gamete" }, c.down[i] as string));
      for (const child of row) {
        const o = outcomeOf(child);
        const td = h(doc, "td", { class: `selfp-cx-child${o.lit ? " is-lit" : ""}`, style: `--cx-c:${colour(o.key)}` });
        td.append(h(doc, "span", { class: "selfp-cx-genes" }, child), h(doc, "span", { class: "selfp-cx-hide" }, `, ${o.label}`));
        tr.appendChild(td);
      }
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    element.appendChild(wrap);
    const total = c.across.length * c.down.length;
    const list = h(doc, "ul", { class: `selfp-cx-out${c.outcomes.some((o) => o.lit) ? " has-lit" : ""}`, "aria-label": "What the children show" });
    for (const o of c.outcomes) {
      const li = h(doc, "li", { class: o.lit ? "is-lit" : undefined, style: `--cx-c:${colour(o.key)}` });
      li.append(h(doc, "span", { class: "selfp-cx-swatch", "aria-hidden": "true" }), h(doc, "b", undefined, shareOf(o.count, total)), ` ${o.label} `, h(doc, "span", { class: "selfp-cx-which" }, o.genotypes.join(", ")));
      list.appendChild(li);
    }
    element.appendChild(list);
    element.appendChild(h(doc, "p", { class: "selfp-cx-ratio" }, h(doc, "span", undefined, "Genotypes "), c.genotypes.map((g) => `${g.count} ${g.genotype}`).join(" : ")));
  }
  if (c.problems.length) {
    const first = c.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${c.problems.length > 1 ? ` (${c.problems.length - 1} more)` : ""}`));
  }
}

export function createCrossClient(): ClientPlugin {
  return {
    name: "cross",
    hydrate(element) {
      const c = parseCross(sourceOf(element));
      // No parent written: this is not a cross, and the text stays as it was written.
      if (c.written === 0) return;
      const doc = prepare(element, "cross");
      element.setAttribute("contenteditable", "false");
      drawCross(doc, element, c);
    },
  };
}
