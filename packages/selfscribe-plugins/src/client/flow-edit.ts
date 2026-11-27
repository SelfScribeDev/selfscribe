/**
 * `flow`: changes to a flow block's text, for the visual editor. Each operation takes the
 * block's text and gives back the new text, touching only the lines it must: every other line,
 * comment and blank line stays byte for byte, and so do the line ends (`\n` or `\r\n`) and
 * whether the block ends with one. Lines are found through `parseFlow`, so an operation works
 * whatever order or style (`link a -> b`, `a -> b -> c`) the text was written in.
 *
 * No DOM here, so it runs in Node.
 */

import { ARROWS, KEEP_WORDS, PARTS, parseFlow, type ArrowKind, type FlowDiagram, type FlowKeep, type FlowLink, type FlowRepeat, type FlowUse, type KeepRule } from "./flow-parse.js";
import { REPEAT_MAX, copiesOf, numberText } from "./flow-repeat.js";
import { applyState } from "./flow-state.js";
import { escapeRegExp } from "./text.js";

// ------------------------------------------------------------------ lines

interface Line {
  text: string;
  eol: string;
}

/** The text as lines, each with its own line end ("" for a last line without one). */
function split(text: string): Line[] {
  const out: Line[] = [];
  let i = 0;
  while (i < text.length) {
    const nl = text.indexOf("\n", i);
    if (nl < 0) {
      out.push({ text: text.slice(i), eol: "" });
      break;
    }
    const cr = nl > i && text[nl - 1] === "\r";
    out.push({ text: text.slice(i, cr ? nl - 1 : nl), eol: cr ? "\r\n" : "\n" });
    i = nl + 1;
  }
  return out;
}
const join = (lines: Line[]) => lines.map((l) => l.text + l.eol).join("");
/** The line end the text uses, for lines it gains. */
const eolOf = (lines: Line[]) => lines.find((l) => l.eol)?.eol ?? "\n";

/** Puts a new line at `at` (an index into `lines`; `lines.length` adds it at the end). */
function insertLine(lines: Line[], at: number, text: string): void {
  const eol = eolOf(lines);
  const last = lines[lines.length - 1];
  if (!last) {
    lines.push({ text, eol: "" });
    return;
  }
  if (at >= lines.length) {
    // A block that ends without a line end keeps doing so.
    if (last && last.eol === "") {
      last.eol = eol;
      lines.push({ text, eol: "" });
    } else lines.push({ text, eol });
  } else lines.splice(at, 0, { text, eol });
}

function removeLine(lines: Line[], at: number): void {
  const gone = lines[at];
  lines.splice(at, 1);
  // Taking the last line away leaves the one before it as the last, ending the same way.
  if (gone && gone.eol === "" && at === lines.length && at > 0) (lines[at - 1] as Line).eol = "";
}

/** The code of a line and what follows it (spaces and a `//` comment), kept apart. */
function codeOf(text: string): { code: string; tail: string } {
  let q = false;
  let end = text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && q) i++;
    else if (c === '"') q = !q;
    else if (!q && c === "/" && text[i + 1] === "/" && (i === 0 || /\s/.test(text[i - 1] ?? ""))) {
      end = i;
      break;
    }
  }
  const code = text.slice(0, end).replace(/\s+$/, "");
  return { code, tail: text.slice(code.length) };
}

interface Tok {
  s: number;
  e: number;
  v: string;
}
/** The words of a line's code with where they are: quoted text is one word. */
function toks(code: string): Tok[] {
  const out: Tok[] = [];
  const re = /[^\s"]*"(?:[^"\\]|\\.)*"?|[^\s"]+/g;
  for (let m = re.exec(code); m; m = re.exec(code)) out.push({ s: m.index, e: m.index + m[0].length, v: m[0] });
  return out;
}

/** `code` with the word `t` taken out, with the space before it. */
const cut = (code: string, t: Tok) => code.slice(0, t.s).replace(/\s+$/, "") + code.slice(t.e);
/** Writes `s` as quoted text. */
export const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;

/** Applies `fn` to the code of line `n` (1-based), keeping its comment. */
function editLine(lines: Line[], n: number, fn: (code: string) => string): void {
  const l = lines[n - 1];
  if (!l) return;
  const { code, tail } = codeOf(l.text);
  l.text = fn(code) + tail;
}

const ARROW_WORDS: Record<string, [ArrowKind, ArrowKind]> = { "->": ["none", "arrow"], "<-": ["arrow", "none"], "<->": ["arrow", "arrow"], "--": ["none", "none"], "=>": ["none", "triangle"] };
const isArrow = (v: string) => Object.hasOwn(ARROW_WORDS, v);

// ------------------------------------------------------------------ links and chains

interface Chain {
  /** The words up to the first name (`link`, `x1:`), as written. */
  head: string;
  names: Tok[];
  /** Everything after the last name: the options, as written. */
  opts: string;
  code: string;
}

/** A link line's chain: `link x: a -> b -> c "text" moving`. */
function chainOf(code: string): Chain | null {
  const ws = toks(code);
  let i = 0;
  if (ws[0]?.v === "link") i = 1;
  if (i === 1 && ws[1] && ws[1].v.endsWith(":") && ws[1].v.length > 1 && !isArrow(ws[1].v)) i = 2;
  const names: Tok[] = [];
  const first = ws[i];
  if (!first || !isArrow(ws[i + 1]?.v ?? "")) return null;
  names.push(first);
  let j = i;
  while (isArrow(ws[j + 1]?.v ?? "") && ws[j + 2]) {
    names.push(ws[j + 2] as Tok);
    j += 2;
  }
  return { head: code.slice(0, first.s), names, opts: code.slice((names[names.length - 1] as Tok).e), code };
}
const bare = (name: string) => name.split(".")[0] ?? name;

/**
 * Rewrites chain line `n` as the parts given (each a run of name indexes, `[from, to]`), each
 * with the options; runs of fewer than two names are dropped, and with them the line when none
 * is left. The first part keeps the head (with any link name) and the comment.
 */
function rebuildChain(lines: Line[], n: number, runs: [number, number][]): number[] {
  const l = lines[n - 1];
  if (!l) return [];
  const { code, tail } = codeOf(l.text);
  const c = chainOf(code);
  if (!c) return [];
  const indent = /^\s*/.exec(code)?.[0] ?? "";
  const keyword = /^\s*link\s/.test(code) ? "link " : "";
  const parts = runs
    .filter(([a, b]) => b > a)
    .map(([a, b], k) => (k === 0 ? c.head : indent + keyword) + code.slice((c.names[a] as Tok).s, (c.names[b] as Tok).e) + c.opts);
  if (!parts.length) {
    removeLine(lines, n - 1);
    return [];
  }
  l.text = (parts[0] as string) + tail;
  parts.slice(1).forEach((p, k) => insertLine(lines, n + k, p));
  return parts.map((_, k) => n + k);
}

/** Where a link is written: its line, and its place in that line's chain. */
export interface LinkRef {
  line: number;
  k: number;
}
export function linkRef(d: FlowDiagram, id: string): LinkRef | null {
  const L = d.links.find((x) => x.id === id);
  if (!L) return null;
  return { line: L.line, k: d.links.filter((x) => x.line === L.line).indexOf(L) };
}

/** Splits a chain so link `ref` has a line of its own, and gives that line's number. */
function isolate(lines: Line[], ref: LinkRef): number | null {
  const l = lines[ref.line - 1];
  const c = l ? chainOf(codeOf(l.text).code) : null;
  if (!c || ref.k < 0 || ref.k >= c.names.length - 1) return null;
  const m = c.names.length - 1;
  if (m === 1) return ref.line;
  const runs: [number, number][] = [];
  if (ref.k > 0) runs.push([0, ref.k]);
  runs.push([ref.k, ref.k + 1]);
  if (ref.k + 1 < m) runs.push([ref.k + 1, m]);
  const at = rebuildChain(lines, ref.line, runs);
  return at[ref.k > 0 ? 1 : 0] ?? null;
}

// ------------------------------------------------------------------ names

/** Every name in use: nodes, groups and links. */
const taken = (d: FlowDiagram) => new Set([...d.nodes.map((n) => n.id), ...d.groups.map((g) => g.id), ...d.links.map((l) => l.id)]);

/** A short readable name for a new node: from its label ("Boils over" → `boils-over`), else n1, n2… */
export function newId(d: FlowDiagram, label: string): string {
  const used = taken(d);
  const base = label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 14)
    .replace(/-+$/, "");
  if (base && !used.has(base)) return base;
  if (base) for (let i = 2; ; i++) if (!used.has(`${base}${i}`)) return `${base}${i}`;
  for (let i = 1; ; i++) if (!used.has(`n${i}`)) return `n${i}`;
}

// ------------------------------------------------------------------ nodes

const nodeOf = (d: FlowDiagram, id: string) => d.nodes.find((n) => n.id === id);

/** Sets `at X,Y` on the node lines of `pos` (others unchanged). */
export function moveNodes(text: string, given: ReadonlyMap<string, { x: number; y: number }>): string {
  const { diagram: d } = parseFlow(text);
  const lines = split(text);
  // The parts of a placement have no lines: the placement goes where its top-left part goes.
  const pos = new Map(given);
  for (const u of d.uses) {
    if (pos.has(u.id)) continue;
    const parts = [...given].filter(([id]) => d.nodes.find((n) => n.id === id)?.inside === u.id).map(([, p]) => p);
    if (parts.length) pos.set(u.id, { x: Math.min(...parts.map((p) => p.x)), y: Math.min(...parts.map((p) => p.y)) });
  }
  for (const [id, p] of pos) {
    const n = nodeOf(d, id);
    // A placement of a block moves by its `use` line; what is inside it has no line of its own.
    const u = n ? undefined : d.uses.find((x) => x.id === id);
    if ((!n && !u) || n?.inside) continue;
    // A repeat's copies share its line: the first one's place is the line's `at` (D256).
    if (u?.rep && u.rep.i !== 1) continue;
    const line = n ? n.line : (u as FlowUse).line;
    const xy = `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`;
    editLine(lines, line, (code) => {
      const ws = toks(code);
      const i = ws.findIndex((t, k) => k > 1 && t.v === "at");
      const v = ws[i + 1];
      if (i > 0 && v) return code.slice(0, v.s) + xy + code.slice(v.e);
      return `${code} at ${xy}`;
    });
  }
  return join(lines);
}
export const moveNode = (text: string, id: string, x: number, y: number) => moveNodes(text, new Map([[id, { x, y }]]));

/** Takes every `at X,Y` away, so the layout places everything again. */
export function tidy(text: string): string {
  const { diagram: d } = parseFlow(text);
  const lines = split(text);
  for (const n of d.nodes) {
    editLine(lines, n.line, (code) => {
      const ws = toks(code);
      const i = ws.findIndex((t, k) => k > 1 && t.v === "at");
      const v = ws[i + 1];
      if (i <= 0 || !v) return code;
      return code.slice(0, (ws[i] as Tok).s).replace(/\s+$/, "") + code.slice(v.e);
    });
  }
  return join(lines);
}

export interface NewNode {
  label?: string;
  /** A shape or a part, without the colon: `decision`, `battery`. */
  shape?: string;
  at?: { x: number; y: number };
  id?: string;
}

/**
 * Adds a node line after the last node written outside a group (or before the first link, or
 * at the end), and gives its name.
 */
export function addNode(text: string, o: NewNode = {}): { text: string; id: string } {
  const { diagram: d } = parseFlow(text);
  const id = o.id ?? newId(d, o.label ?? "");
  const lines = split(text);
  const words = ["node", id];
  if (o.label) words.push(quote(o.label));
  if (o.shape && o.shape !== "rect" && o.shape !== "box") words.push(`:${o.shape}`);
  if (o.at) words.push(`at ${Math.round(o.at.x)},${Math.round(o.at.y)}`);
  insertLine(lines, nodeSlot(lines, d), words.join(" "));
  return { text: join(lines), id };
}

/**
 * Where a new node line goes: after the last node written outside a group block (past a
 * table's rows), else before the first link or step, else at the end.
 */
function nodeSlot(lines: Line[], d: FlowDiagram): number {
  const depth = depths(lines);
  let after = -1;
  for (const n of d.nodes) if ((depth[n.line - 1] ?? 0) === 0) after = Math.max(after, lastLineOf(lines, n.line - 1, n.shape === "table"));
  if (after >= 0) return after + 1;
  const first = Math.min(...d.links.map((l) => l.line), ...d.steps.map((s) => s.line), ...d.views.map((v) => v.line), Infinity);
  return first === Infinity ? lines.length : first - 1;
}

/** How deep in `group … {` blocks each line is. */
function depths(lines: Line[]): number[] {
  let depth = 0;
  return lines.map((l) => {
    const t = codeOf(l.text).code.trim();
    const here = depth;
    if (/^(group|lane)\b/.test(t) && t.includes("{") && !t.includes("}")) depth++;
    else if (t === "}" || t.startsWith("} ")) depth = Math.max(0, depth - 1);
    return t === "}" ? depth : here;
  });
}

/** The last line of the node at line index `i`: a table runs on through its indented rows. */
function lastLineOf(lines: Line[], i: number, table: boolean): number {
  if (!table) return i;
  const indent = (s: string) => (/^[ \t]*/.exec(s)?.[0].replace(/\t/g, "    ").length ?? 0);
  const own = indent(lines[i]?.text ?? "");
  let j = i;
  while (j + 1 < lines.length && (lines[j + 1]?.text.trim() ?? "") !== "" && indent(lines[j + 1]?.text ?? "") > own) j++;
  return j;
}

/**
 * Takes a node out with everything that names it: its links (a chain `a -> b -> c` loses `b`
 * and keeps what still joins two names, so `a -> b` and `c -> d` either side of it), its place
 * in a `group { … }` list, in steps, and `set start=`.
 */
export function removeNode(text: string, id: string): string {
  const { diagram: d } = parseFlow(text);
  const n = nodeOf(d, id);
  if (!n) return text;
  const lines = split(text);
  // Work from the bottom up, so line numbers above stay right.
  const linkLines = [...new Set(d.links.filter((L) => L.from === id || L.to === id).map((L) => L.line))].sort((a, b) => b - a);
  const stepLines = d.steps.filter((s) => s.names.includes(id)).map((s) => s.line);
  const jobs: { line: number; run: () => void }[] = [];
  for (const ln of linkLines) {
    jobs.push({
      line: ln,
      run: () => {
        const c = chainOf(codeOf(lines[ln - 1]?.text ?? "").code);
        if (!c) return;
        const runs: [number, number][] = [];
        let from = 0;
        c.names.forEach((t, i) => {
          if (bare(t.v) === id) {
            runs.push([from, i - 1]);
            from = i + 1;
          }
        });
        runs.push([from, c.names.length - 1]);
        rebuildChain(lines, ln, runs);
      },
    });
  }
  for (const ln of stepLines) jobs.push({ line: ln, run: () => stepWithout(lines, ln, id) });
  for (const g of d.groups) {
    const ln = g.line;
    jobs.push({
      line: ln,
      run: () =>
        editLine(lines, ln, (code) => {
          const open = code.indexOf("{");
          if (open < 0) return code;
          // `{ a b }` and `{a b}` alike: the name and the space before it go.
          const name = new RegExp(`[ \\t]*(?<=^|[\\s{])${id.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&")}(?=[\\s}]|$)`, "gu");
          return code.slice(0, open + 1) + code.slice(open + 1).replace(name, "");
        }),
    });
  }
  if (d.start === id) jobs.push({ line: settingLine(lines, "start") ?? 0, run: () => setSetting(lines, "start", null) });
  // A keep line loses the name, or goes when fewer than two things are left in it. Read from
  // the lines themselves, so a rule turned away (one that clashes) is tidied too; a block's
  // own lines name its own parts, and are left alone.
  const inBlock = (ln: number) => d.blocks.some((b) => ln > b.line && ln < b.end);
  lines.forEach((l, i) => {
    const words = codeOf(l.text).code.trim().split(/\s+/);
    if (words[0] !== "keep" || !words.includes(id) || inBlock(i + 1)) return;
    const rest = words.slice(1).filter((w) => w !== id);
    const names = rest.filter((w) => !w.includes("=") && !KEEP_WORDS.includes(w.toLowerCase()));
    const pair = rest.some((w) => /^(left-of|right-of|beside|above|below|inside|centred-on|centered-on)$/i.test(w));
    jobs.push({
      line: i + 1,
      run: () => (pair || names.length < 2 ? removeLine(lines, i) : editLine(lines, i + 1, (code) => `${/^\s*/.exec(code)?.[0] ?? ""}keep ${rest.join(" ")}`)),
    });
  });
  // A path loses the box, and goes when it has fewer than two left to pass.
  for (const p of d.paths) {
    if (!p.stops.includes(id)) continue;
    const left = p.stops.filter((x) => x !== id);
    jobs.push({
      line: p.line,
      run: () =>
        left.length < 2
          ? removeLine(lines, p.line - 1)
          : editLine(lines, p.line, (code) => {
              const opts = [p.color ? `color=${p.color}` : "", p.speed ? `speed=${p.speed}` : ""].filter(Boolean);
              return [`${/^\s*/.exec(code)?.[0] ?? ""}path ${p.name}${p.title ? ` ${quote(p.title)}` : ""}: ${left.join(" ")}`, ...opts].join(" ");
            }),
    });
  }
  // So does a machine's move (`move "accepted": filter app`).
  for (const m of d.moves ?? []) {
    if (!m.stops.includes(id)) continue;
    const left = m.stops.filter((x) => x !== id);
    jobs.push({
      line: m.line,
      run: () =>
        left.length < 2
          ? removeLine(lines, m.line - 1)
          : editLine(lines, m.line, (code) => [`${/^\s*/.exec(code)?.[0] ?? ""}move${m.text ? ` ${quote(m.text)}` : ""}: ${left.join(" ")}`, ...(m.speed ? [`speed=${m.speed}`] : [])].join(" ")),
    });
  }
  jobs.push({ line: n.line, run: () => removeLines(lines, n.line - 1, lastLineOf(lines, n.line - 1, n.shape === "table")) });
  // Same-line jobs: the node line goes last, as it may share a line with nothing else.
  jobs.sort((a, b) => b.line - a.line);
  for (const j of jobs) j.run();
  return withoutDeadStateLines(join(lines), id);
}

function removeLines(lines: Line[], from: number, to: number): void {
  for (let i = to; i >= from; i--) removeLine(lines, i);
}

/** Sets a node's (or a group's) label; empty takes it away, so the name shows. */
export function setText(text: string, id: string, value: string): string {
  const { diagram: d } = parseFlow(text);
  const target = nodeOf(d, id) ?? d.groups.find((g) => g.id === id);
  if (!target) return text;
  const lines = split(text);
  editLine(lines, target.line, (code) => {
    const ws = toks(code);
    const idAt = ws.findIndex((t) => t.v === id);
    // A node or a group line has one quoted text, wherever it is written.
    const old = ws.find((t, k) => k > idAt && t.v.startsWith('"'));
    if (old) return value ? code.slice(0, old.s) + quote(value) + code.slice(old.e) : cut(code, old);
    if (!value) return code;
    const after = ws[idAt] as Tok;
    return `${code.slice(0, after.e)} ${quote(value)}${code.slice(after.e)}`;
  });
  return join(lines);
}

/** Sets a node's shape (`decision`, `battery`…); `rect` takes the shape word away. */
export function setShape(text: string, id: string, shape: string): string {
  const { diagram: d } = parseFlow(text);
  const n = nodeOf(d, id);
  if (!n) return text;
  const lines = split(text);
  editLine(lines, n.line, (code) => {
    const ws = toks(code);
    const old = ws.find((t, k) => k > 1 && ((t.v.startsWith(":") && t.v.length > 1) || t.v.startsWith("shape=")));
    const word = shape === "rect" || shape === "box" ? "" : `:${shape}`;
    if (old) return word ? code.slice(0, old.s) + word + code.slice(old.e) : cut(code, old);
    if (!word) return code;
    // After the label, or the name.
    const idAt = ws.findIndex((t) => t.v === id);
    const after = ws[idAt + 1]?.v.startsWith('"') ? (ws[idAt + 1] as Tok) : (ws[idAt] as Tok);
    return `${code.slice(0, after.e)} ${word}${code.slice(after.e)}`;
  });
  return join(lines);
}

/** Sets (or, with null, takes away) `key=value` on a line, after the words it keeps. */
function setWord(code: string, key: string, value: string | null, also: (t: Tok) => boolean = () => false): string {
  let out = code;
  for (const t of toks(code).reverse()) if (t.v.toLowerCase().startsWith(`${key}=`) || also(t)) out = cut(out, t);
  return value === null ? out : `${out} ${value}`;
}

/** A node's colour: a theme tone or #hex; null for none. */
export function setNodeColor(text: string, id: string, color: string | null): string {
  const { diagram: d } = parseFlow(text);
  const n = nodeOf(d, id);
  if (!n) return text;
  const lines = split(text);
  editLine(lines, n.line, (code) => setWord(code, "color", color === null ? null : `color=${color}`, (t) => t.v.toLowerCase().startsWith("colour=")));
  return join(lines);
}

// ------------------------------------------------------------------ links

/** Adds a link line `from -> to` after the last link (or at the end). */
export function addLink(text: string, from: string, to: string, label = ""): string {
  const { diagram: d } = parseFlow(text);
  const lines = split(text);
  const last = Math.max(0, ...d.links.map((l) => l.line));
  insertLine(lines, last ? last : lines.length, `${from} -> ${to}${label ? ` ${quote(label)}` : ""}`);
  return join(lines);
}

/** Takes link `id` away; a chain keeps what is either side of it. */
export function removeLink(text: string, id: string): string {
  const { diagram: d } = parseFlow(text);
  const ref = linkRef(d, id);
  if (!ref) return text;
  const lines = split(text);
  const c = chainOf(codeOf(lines[ref.line - 1]?.text ?? "").code);
  if (!c) return text;
  rebuildChain(lines, ref.line, [
    [0, ref.k],
    [ref.k + 1, c.names.length - 1],
  ]);
  return withoutDeadStateLines(join(lines), null);
}

/**
 * The lines of states that speak of what is no longer there (`id`, a box taken away; or a link
 * taken away, when `id` is null), taken out: a state line about a missing box, or a state's
 * link line between two boxes no link joins any more.
 */
function withoutDeadStateLines(text: string, id: string | null): string {
  const { diagram: d, errors } = parseFlow(text);
  const inState = (ln: number) => d.states.some((s) => ln > s.line && ln < s.end);
  const dead = new Set(
    errors
      .filter((e) => inState(e.line) && (id === null ? /^state ".*" changes the link between/.test(e.message) : e.message.startsWith(`no node called "${id}" for state `)))
      .map((e) => e.line),
  );
  if (!dead.size) return text;
  const lines = split(text);
  for (const ln of [...dead].sort((a, b) => b - a)) removeLine(lines, ln - 1);
  return join(lines);
}

/** Runs `fn` on the code of link `id`, alone on its own line (split out of a chain if need be). */
function onLink(text: string, id: string, fn: (code: string, c: Chain, L: FlowLink) => string): string {
  const { diagram: d } = parseFlow(text);
  const ref = linkRef(d, id);
  const L = d.links.find((x) => x.id === id);
  if (!ref || !L) return text;
  const lines = split(text);
  const at = isolate(lines, ref);
  if (at === null) return text;
  editLine(lines, at, (code) => {
    const c = chainOf(code);
    return c ? fn(code, c, L) : code;
  });
  return join(lines);
}

/** A link's text; empty takes it away. A link in a chain gets a line of its own first. */
export function setLinkText(text: string, id: string, value: string): string {
  return onLink(text, id, (code, c) => {
    const base = (c.names[c.names.length - 1] as Tok).e;
    const q = toks(code).find((t) => t.s >= base && t.v.startsWith('"'));
    if (q) return value ? code.slice(0, q.s) + quote(value) + code.slice(q.e) : cut(code, q);
    return value ? `${code.slice(0, base)} ${quote(value)}${code.slice(base)}` : code;
  });
}

export type LinkOption = "color" | "moving" | "dash" | "start" | "end";

/**
 * Sets one option of link `id`: `color` (a tone, null for none), `moving` (`on`, `slow`,
 * `fast`, `off`; null for none), `dash` (`dashed`, `dotted`, null for solid), `start` and
 * `end` (an arrow kind; the link's own arrow word's kind takes the word away).
 */
export function setLinkOption(text: string, id: string, key: LinkOption, value: string | null): string {
  return onLink(text, id, (code, c, L) => {
    const tail = (c.names[c.names.length - 1] as Tok).e;
    const head = code.slice(0, tail);
    let opts = code.slice(tail);
    if (key === "moving") {
      opts = setWord(opts, "moving", null, (t) => /^(moving|animated|animate)$/i.test(t.v) || /^animated=/i.test(t.v));
      if (value === "on") opts += " moving";
      else if (value) opts += ` moving=${value}`;
    } else if (key === "start" || key === "end") {
      const arrow = toks(code).find((t) => isArrow(t.v))?.v ?? "->";
      // A wire has no heads unless asked for; other links have their arrow word's.
      const given = L.wire ? "none" : (ARROW_WORDS[arrow] ?? ["none", "arrow"])[key === "start" ? 0 : 1];
      opts = setWord(opts, key, value === null || value === given || !(ARROWS as readonly string[]).includes(value) ? null : `${key}=${value}`);
    } else if (key === "dash") opts = setWord(opts, "dash", value && value !== "solid" ? `dash=${value}` : null);
    else opts = setWord(opts, "color", value ? `color=${value}` : null, (t) => t.v.toLowerCase().startsWith("colour="));
    return head + opts;
  });
}

/** Turns link `id` round: `a -> b` becomes `b -> a`, sides and all. */
export function reverseLink(text: string, id: string): string {
  return onLink(text, id, (code, c) => {
    const [a, b] = c.names as [Tok, Tok];
    return code.slice(0, a.s) + b.v + code.slice(a.e, b.s) + a.v + code.slice(b.e);
  });
}

// ------------------------------------------------------------------ settings

function settingLine(lines: Line[], key: string): number | null {
  for (let i = 0; i < lines.length; i++) {
    const ws = toks(codeOf(lines[i]?.text ?? "").code);
    if (ws[0]?.v === "set" && ws.some((t) => t.v.toLowerCase().startsWith(`${key}=`))) return i + 1;
    if (key === "direction" && ws[0]?.v === "direction") return i + 1;
  }
  return null;
}

/** Sets `set key=value` where it is written, or on a new `set` line above everything else. */
function setSetting(lines: Line[], key: string, value: string | null): void {
  const at = settingLine(lines, key);
  if (at !== null) {
    const ws = toks(codeOf(lines[at - 1]?.text ?? "").code);
    if (key === "direction" && ws[0]?.v === "direction") {
      if (value === null) removeLine(lines, at - 1);
      else editLine(lines, at, (code) => `${code.slice(0, (ws[0] as Tok).e)} ${value}`);
      return;
    }
    editLine(lines, at, (code) => setWord(code, key, value === null ? null : `${key}=${value}`));
    if (toks(codeOf(lines[at - 1]?.text ?? "").code).length === 1 && !codeOf(lines[at - 1]?.text ?? "").tail.trim()) removeLine(lines, at - 1);
    return;
  }
  if (value === null) return;
  // Below the settings already at the top, or first.
  let top = -1;
  let first = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const t = codeOf(lines[i]?.text ?? "").code.trim();
    if (/^(set|direction|title|diagram|type)\b/.test(t)) top = i + 1;
    else if (t && !t.startsWith("#")) {
      first = i;
      break;
    }
  }
  // After the comments that open the block, before what it draws.
  insertLine(lines, top >= 0 ? top : first, `set ${key}=${value}`);
}

/** Where a state machine starts (`set start=`); null takes it away. */
export function setStart(text: string, id: string | null): string {
  const lines = split(text);
  setSetting(lines, "start", id);
  return join(lines);
}

/** `set open=NAME`: the view the diagram opens on (null: all of it). */
export function setOpen(text: string, name: string | null): string {
  const lines = split(text);
  setSetting(lines, "open", name);
  return join(lines);
}

/** Which way the diagram runs. */
export function setDirection(text: string, dir: "TB" | "LR" | "BT" | "RL"): string {
  const lines = split(text);
  setSetting(lines, "direction", dir);
  return join(lines);
}

// ------------------------------------------------------------------ steps

const stepLine = (caption: string, names: string[]) => `step ${caption ? `${quote(caption)}:` : ""}${names.length ? `${caption ? " " : ""}${names.join(" ")}` : ""}`.trimEnd();

function rewriteStep(lines: Line[], ln: number, caption: string, names: string[]): void {
  // What the step says besides its caption and names (`state=night`, `path=incoming`) stays on it.
  const kept = (code: string): string[] => code.replace(/"(?:[^"\\]|\\.)*"/g, " ").match(/\b(?:state|path)=[\w-]+/g) ?? [];
  const old = kept(codeOf(lines[ln - 1]?.text ?? "").code);
  if (!caption && !names.length && !old.length) return removeLine(lines, ln - 1);
  editLine(lines, ln, (code) => [(/^\s*/.exec(code)?.[0] ?? "") + stepLine(caption, names), ...old].join(" ").trimEnd());
}
function stepWithout(lines: Line[], ln: number, id: string): void {
  const st = parseFlow(join(lines)).diagram.steps.find((s) => s.line === ln);
  if (st) rewriteStep(lines, ln, st.text, st.names.filter((n) => n !== id));
}

/** Adds `step "caption": ids` after the last step (or at the end). */
export function addStep(text: string, caption: string, ids: string[]): string {
  const { diagram: d } = parseFlow(text);
  const lines = split(text);
  const last = Math.max(0, ...d.steps.map((s) => s.line));
  insertLine(lines, last ? last : lines.length, stepLine(caption, ids));
  return join(lines);
}
/** The `keep` rules written in the diagram itself (not those a placement brings from its block). */
export function writtenKeeps(d: FlowDiagram, text: string): FlowKeep[] {
  const lines = text.split(/\r?\n/);
  return d.keeps.filter((k) => /^\s*keep\b/.test(lines[k.line - 1] ?? ""));
}

/**
 * Adds the rule `keep IDS RULE` (`keep A RULE B` for left-of, above and centred-on), with
 * `gap=` when given, after the last keep line or at the end. The same rule twice is not added.
 */
export function addKeep(text: string, ids: readonly string[], rule: KeepRule, gap?: number, as?: "right-of" | "below" | "beside"): string {
  const { diagram: d } = parseFlow(text);
  if (ids.length < 2) return text;
  if (d.keeps.some((k) => k.rule === rule && k.ids.join(" ") === ids.join(" ") && k.gap === gap)) return text;
  const pair = rule === "left-of" || rule === "above" || rule === "centred-on";
  // `inside` is written thing first: `keep a inside g` (the group, which stays, is ids[0]);
  // so are `b right-of a` and `b below a`, when asked for in those words (D256).
  const words = rule === "inside" ? [ids[1], rule, ids[0]] : as === "right-of" || as === "below" ? [ids[1], as, ids[0]] : as === "beside" ? [ids[0], as, ids[1]] : pair ? [ids[0], rule, ids[1]] : [...ids, rule];
  const line = `keep ${words.join(" ")}${gap !== undefined ? ` gap=${Math.round(gap)}` : ""}`;
  const lines = split(text);
  const last = Math.max(0, ...writtenKeeps(d, text).map((k) => k.line));
  insertLine(lines, last ? last : lines.length, line);
  return join(lines);
}

/** Takes away the keep rule written on line `line` (1-based); anything else there is left alone. */
export function removeKeep(text: string, line: number): string {
  const lines = split(text);
  if (!/^\s*keep\b/.test(lines[line - 1]?.text ?? "")) return text;
  removeLine(lines, line - 1);
  return join(lines);
}

export function renameStep(text: string, i: number, caption: string): string {
  const { diagram: d } = parseFlow(text);
  const st = d.steps[i];
  if (!st) return text;
  const lines = split(text);
  rewriteStep(lines, st.line, caption, st.names);
  return join(lines);
}
export function removeStep(text: string, i: number): string {
  const { diagram: d } = parseFlow(text);
  const st = d.steps[i];
  if (!st) return text;
  const lines = split(text);
  removeLine(lines, st.line - 1);
  return join(lines);
}
/** Moves step `i` to be step `j` (both 0-based); the other lines stay where they are. */
export function moveStep(text: string, i: number, j: number): string {
  const { diagram: d } = parseFlow(text);
  const a = d.steps[i];
  const b = d.steps[j];
  if (!a || !b || i === j) return text;
  const lines = split(text);
  // Step lines keep their places: the step texts move between them.
  const slots = d.steps.map((s) => s.line);
  const texts = slots.map((ln) => lines[ln - 1]?.text ?? "");
  const [moved] = texts.splice(i, 1);
  texts.splice(j, 0, moved ?? "");
  slots.forEach((ln, k) => ((lines[ln - 1] as Line).text = texts[k] ?? ""));
  return join(lines);
}

// ------------------------------------------------------------------ sizes, copies, groups

/** Sets `size WxH` on a node's line (a resized box). */
export function setSize(text: string, id: string, w: number, h: number): string {
  const { diagram: d } = parseFlow(text);
  const n = nodeOf(d, id);
  if (!n) return text;
  const lines = split(text);
  const wh = `${Math.max(8, Math.round(w))}x${Math.max(8, Math.round(h))}`;
  editLine(lines, n.line, (code) => {
    const ws = toks(code);
    const i = ws.findIndex((t, k) => k > 1 && t.v === "size");
    const v = ws[i + 1];
    if (i > 0 && v) return code.slice(0, v.s) + wh + code.slice(v.e);
    return `${code} size ${wh}`;
  });
  return join(lines);
}

/** A link written back from what was read: `a -> b "text" moving dash=dashed color=red`. */
function linkLine(L: FlowLink, from: string, to: string): string {
  const arrow = L.heavy ? "=>" : L.back ? "<-" : L.start !== "none" && L.end !== "none" ? "<->" : L.start === "none" && L.end === "none" && !L.wire ? "--" : "->";
  const words = [from, arrow, to];
  if (L.text) words.push(quote(L.text));
  if (L.moving === "on") words.push("moving");
  else if (L.moving) words.push(`moving=${L.moving}`);
  if (L.dash !== "solid") words.push(`dash=${L.dash}`);
  if (L.color) words.push(`color=${L.color}`);
  if (L.route) words.push(`route=${L.route}`);
  return words.join(" ");
}

/**
 * The nodes `ids` as text of their own, with the links between them: what Copy keeps. The node
 * lines are as written (a table with its rows); the links are written afresh, one a line.
 */
export function snippet(text: string, ids: readonly string[]): string {
  const { diagram: d } = parseFlow(text);
  const lines = split(text);
  const keep = new Set(ids);
  const out: string[] = [];
  for (const n of d.nodes) {
    if (!keep.has(n.id)) continue;
    const last = lastLineOf(lines, n.line - 1, n.shape === "table");
    for (let i = n.line - 1; i <= last; i++) out.push(i === n.line - 1 ? (lines[i]?.text ?? "").trim() : (lines[i]?.text ?? ""));
  }
  for (const L of d.links) if (keep.has(L.from) && keep.has(L.to) && L.from !== L.to) out.push(linkLine(L, L.from, L.to));
  return out.join("\n");
}

/**
 * Adds the nodes and links of `snip` (from `snippet`) to `text` under new names, each pinned
 * `dx`, `dy` from where it was (a node without `at` is left to the layout). Gives the new names.
 */
export function paste(text: string, snip: string, dx = 30, dy = 30): { text: string; ids: string[] } {
  const src = parseFlow(snip).diagram;
  let d = parseFlow(text).diagram;
  const rename = new Map<string, string>();
  for (const n of src.nodes) {
    const id = newId({ ...d, nodes: [...d.nodes, ...[...rename.values()].map((v) => ({ id: v, text: "", shape: "rect" as const, rows: [], line: 0 }))] }, n.id.replace(/\d+$/, ""));
    rename.set(n.id, id);
  }
  const lines = split(text);
  const sl = split(snip);
  const nodeLines: string[] = [];
  for (const n of src.nodes) {
    const last = lastLineOf(sl, n.line - 1, n.shape === "table");
    for (let i = n.line - 1; i <= last; i++) {
      const t = sl[i]?.text ?? "";
      if (i > n.line - 1) {
        nodeLines.push(t);
        continue;
      }
      const { code, tail } = codeOf(t);
      const ws = toks(code);
      const idTok = ws[1];
      let out = idTok ? code.slice(0, idTok.s) + (rename.get(n.id) ?? n.id) + code.slice(idTok.e) : code;
      if (n.x !== undefined && n.y !== undefined) {
        const w2 = toks(out);
        const a = w2.findIndex((x, k) => k > 1 && x.v === "at");
        const v = w2[a + 1];
        if (a > 0 && v) out = out.slice(0, v.s) + `${Math.round(n.x + dx)},${Math.round(n.y + dy)}` + out.slice(v.e);
      }
      nodeLines.push(out + tail);
    }
  }
  const at = nodeSlot(lines, d);
  nodeLines.forEach((t, k) => insertLine(lines, at + k, t));
  d = parseFlow(join(lines)).diagram;
  const last = Math.max(0, ...d.links.map((l) => l.line));
  const linkLines = src.links.map((L) => linkLine(L, rename.get(L.from) ?? L.from, rename.get(L.to) ?? L.to));
  linkLines.forEach((t, k) => insertLine(lines, last ? last + k : lines.length, t));
  return { text: join(lines), ids: src.nodes.map((n) => rename.get(n.id) ?? n.id) };
}

/** Puts `ids` in a new group, `group g "Title" { a b }`, and gives its name. */
export function groupNodes(text: string, ids: readonly string[], title = "Group"): { text: string; id: string } {
  const { diagram: d } = parseFlow(text);
  const id = newId(d, title);
  const lines = split(text);
  insertLine(lines, nodeSlot(lines, d), `group ${id} ${quote(title)} { ${ids.join(" ")} }`);
  return { text: join(lines), id };
}

/**
 * Takes group `id` away and keeps what was in it: an inline `{ a b }` line goes; a block's
 * opening and closing lines go (what was inside stays, as it was); `in id` is dropped.
 */
export function ungroup(text: string, id: string): string {
  const { diagram: d } = parseFlow(text);
  const g = d.groups.find((x) => x.id === id);
  if (!g) return text;
  const lines = split(text);
  const code = codeOf(lines[g.line - 1]?.text ?? "").code;
  const drop: number[] = [g.line - 1];
  if (code.includes("{") && !code.includes("}")) {
    // The matching `}` of a block.
    let depth = 0;
    for (let i = g.line - 1; i < lines.length; i++) {
      const t = codeOf(lines[i]?.text ?? "").code.trim();
      if (/^(group|lane)\b/.test(t) && t.includes("{") && !t.includes("}")) depth++;
      else if (t === "}" || t.startsWith("} ")) depth--;
      if (depth === 0) {
        if (i !== g.line - 1) drop.push(i);
        break;
      }
    }
  }
  for (const x of [...d.nodes, ...d.groups]) {
    if (x.parent !== id || x.line === g.line) continue;
    editLine(lines, x.line, (c) => c.replace(new RegExp(`\\s+in\\s+${id.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "u"), ""));
  }
  for (const i of drop.sort((a, b) => b - a)) removeLine(lines, i);
  return join(lines);
}

/**
 * The keep rule that holds what `arrange(boxes, how)` does: the middles down (`center`) as a
 * column, the middles across (`middle`) as a row, a spread as a row or a column with the gap it
 * made. Ordered from the top or the left, so the first stays put. Null for the edges, which no
 * rule keeps.
 */
export function keepOfArrange(boxes: ReadonlyMap<string, { x: number; y: number; w: number; h: number }>, how: Arrange): { ids: string[]; rule: KeepRule; gap?: number } | null {
  const all = [...boxes.entries()];
  if (all.length < 2) return null;
  const row = how === "middle" || how === "across";
  if (!row && how !== "center" && how !== "down") return null;
  const sorted = all.sort(([, a], [, b]) => (row ? a.x - b.x : a.y - b.y));
  const ids = sorted.map(([id]) => id);
  if (how === "middle" || how === "center") return { ids, rule: row ? "in-a-row" : "in-a-column" };
  const span = row ? Math.max(...all.map(([, b]) => b.x + b.w)) - Math.min(...all.map(([, b]) => b.x)) : Math.max(...all.map(([, b]) => b.y + b.h)) - Math.min(...all.map(([, b]) => b.y));
  const total = all.reduce((s, [, b]) => s + (row ? b.w : b.h), 0);
  return { ids, rule: row ? "in-a-row" : "in-a-column", gap: Math.max(0, Math.round((span - total) / (all.length - 1))) };
}

/** How a selection lines up: the edges, the middles, or spread evenly. */
export type Arrange ="left" | "center" | "right" | "top" | "middle" | "bottom" | "across" | "down";

/**
 * Where each box goes to line the selection up (`left`… `bottom`) or to spread it with equal
 * gaps (`across`, `down`; the two outermost stay). Top-left corners, rounded.
 */
export function arrange(boxes: ReadonlyMap<string, { x: number; y: number; w: number; h: number }>, how: Arrange): Map<string, { x: number; y: number }> {
  const all = [...boxes.entries()];
  const out = new Map<string, { x: number; y: number }>();
  if (all.length < 2) return out;
  const minX = Math.min(...all.map(([, b]) => b.x));
  const maxX = Math.max(...all.map(([, b]) => b.x + b.w));
  const minY = Math.min(...all.map(([, b]) => b.y));
  const maxY = Math.max(...all.map(([, b]) => b.y + b.h));
  const mx = (minX + maxX) / 2;
  const my = (minY + maxY) / 2;
  if (how === "across" || how === "down") {
    const x = how === "across";
    const sorted = [...all].sort(([, a], [, b]) => (x ? a.x - b.x : a.y - b.y));
    const total = sorted.reduce((s, [, b]) => s + (x ? b.w : b.h), 0);
    const gap = ((x ? maxX - minX : maxY - minY) - total) / Math.max(1, sorted.length - 1);
    let at = x ? minX : minY;
    for (const [id, b] of sorted) {
      out.set(id, x ? { x: Math.round(at), y: Math.round(b.y) } : { x: Math.round(b.x), y: Math.round(at) });
      at += (x ? b.w : b.h) + gap;
    }
    return out;
  }
  for (const [id, b] of all) {
    const p = { x: b.x, y: b.y };
    if (how === "left") p.x = minX;
    if (how === "right") p.x = maxX - b.w;
    if (how === "center") p.x = mx - b.w / 2;
    if (how === "top") p.y = minY;
    if (how === "bottom") p.y = maxY - b.h;
    if (how === "middle") p.y = my - b.h / 2;
    out.set(id, { x: Math.round(p.x), y: Math.round(p.y) });
  }
  return out;
}

// ------------------------------------------------------------------ views

const viewLine = (name: string, title: string, b: { x: number; y: number; w: number; h: number }, extra = "") =>
  `view ${name}${title ? ` ${quote(title)}` : ""} at ${Math.round(b.x)},${Math.round(b.y)} size ${Math.max(20, Math.round(b.w))}x${Math.max(20, Math.round(b.h))}${extra}`;

/** Adds `view NAME "Title" at X,Y size WxH` after the last view (or step, or at the end); gives its name. */
export function addView(text: string, title: string, b: { x: number; y: number; w: number; h: number }): { text: string; name: string } {
  const { diagram: d } = parseFlow(text);
  const used = new Set(d.views.map((v) => v.name));
  let name = newId({ ...d, nodes: [], groups: [], links: [] }, title || "view");
  for (let i = 2; used.has(name); i++) name = `${name.replace(/\d+$/, "")}${i}`;
  const lines = split(text);
  const last = Math.max(0, ...d.views.map((v) => v.line), ...d.steps.map((s) => s.line));
  insertLine(lines, last ? last : lines.length, viewLine(name, title, b));
  return { text: join(lines), name };
}

/** Moves or resizes view `name`, keeping its title, step and start. */
export function setView(text: string, name: string, b: { x: number; y: number; w: number; h: number }): string {
  const { diagram: d } = parseFlow(text);
  const v = d.views.find((x) => x.name === name);
  if (!v) return text;
  const lines = split(text);
  editLine(lines, v.line, (code) => {
    let out = code;
    const at = toks(out);
    const i = at.findIndex((t) => t.v === "at");
    const p = at[i + 1];
    if (i > 0 && p) out = out.slice(0, p.s) + `${Math.round(b.x)},${Math.round(b.y)}` + out.slice(p.e);
    const sz = toks(out);
    const j = sz.findIndex((t) => t.v === "size");
    const q = sz[j + 1];
    if (j > 0 && q) out = out.slice(0, q.s) + `${Math.max(20, Math.round(b.w))}x${Math.max(20, Math.round(b.h))}` + out.slice(q.e);
    return out;
  });
  return join(lines);
}

/** Gives view `name` a new title (and, when `rename` is given, a new name). */
export function renameView(text: string, name: string, title: string, rename?: string): string {
  const { diagram: d } = parseFlow(text);
  const v = d.views.find((x) => x.name === name);
  if (!v) return text;
  const lines = split(text);
  editLine(lines, v.line, (code) => {
    const ws = toks(code);
    const nameTok = ws[1] as Tok;
    const q = ws.find((t, k) => k > 1 && t.v.startsWith('"'));
    let out = code;
    if (q) out = title ? out.slice(0, q.s) + quote(title) + out.slice(q.e) : cut(out, q);
    else if (title) out = `${out.slice(0, nameTok.e)} ${quote(title)}${out.slice(nameTok.e)}`;
    if (rename) out = out.slice(0, nameTok.s) + rename + out.slice(nameTok.e);
    return out;
  });
  return join(lines);
}

export function removeView(text: string, name: string): string {
  const { diagram: d } = parseFlow(text);
  const v = d.views.find((x) => x.name === name);
  if (!v) return text;
  const lines = split(text);
  removeLine(lines, v.line - 1);
  // A diagram that opened on this view opens on all of it again.
  if (d.open === name) setSetting(lines, "open", null);
  return join(lines);
}

// ------------------------------------------------------------------ blocks

/** The lines between block `name`'s braces, as written (null when there is no such block). */
export function blockBody(text: string, name: string): string | null {
  const b = parseFlow(text).diagram.blocks.find((x) => x.name === name);
  if (!b) return null;
  const lines = split(text);
  return lines
    .slice(b.line, b.end - 1)
    .map((l, i, all) => l.text + (i < all.length - 1 ? l.eol : ""))
    .join("");
}

/** Block `name` with `body` between its braces; the rest of the text as it was. */
export function setBlockBody(text: string, name: string, body: string): string {
  const b = parseFlow(text).diagram.blocks.find((x) => x.name === name);
  if (!b) return text;
  const lines = split(text);
  const eol = eolOf(lines);
  const fresh = body === "" ? [] : body.split(/\r?\n/).map((t) => ({ text: t, eol }));
  lines.splice(b.line, b.end - 1 - b.line, ...fresh);
  return join(lines);
}

/** Gives block `from` the name `to`, on its own line and on every `use` line, inside blocks too. */
export function renameBlock(text: string, from: string, to: string): string {
  const { diagram: d } = parseFlow(text);
  const b = d.blocks.find((x) => x.name === from);
  if (!b || d.blocks.some((x) => x.name === to) || !/^[\p{L}\p{N}_-]+$/u.test(to)) return text;
  const lines = split(text);
  editLine(lines, b.line, (code) => {
    const t = toks(code)[1] as Tok;
    return code.slice(0, t.s) + to + code.slice(t.e);
  });
  const esc = escapeRegExp(from);
  // `use pump as p1` and `repeat pump as p 4` alike (D256).
  const re = new RegExp(`^(\\s*(?:use|repeat)\\s+)${esc}(?=\\s+as\\s)`, "u");
  for (let i = 0; i < lines.length; i++) editLine(lines, i + 1, (code) => code.replace(re, `$1${to}`));
  return join(lines);
}

/** Takes placement `id` away: its `use` line, and the links to it or into it. */
export function removeUse(text: string, id: string): string {
  const { diagram: d } = parseFlow(text);
  const u = d.uses.find((x) => x.id === id);
  // A copy made by a repeat line has no line to take away: its count says how many (D256).
  if (!u || u.rep) return text;
  const hits = (end: string) => end === id || end.startsWith(`${id}.`);
  let out = text;
  const refs = d.links
    .filter((L) => !L.inside && (hits(L.from) || hits(L.to)))
    .map((L) => ({ id: L.id, ref: linkRef(d, L.id) as LinkRef }))
    .sort((a, b) => b.ref.line - a.ref.line || b.ref.k - a.ref.k);
  for (const r of refs) out = removeLink(out, r.id);
  const lines = split(out);
  const line = parseFlow(out).diagram.uses.find((x) => x.id === id)?.line;
  if (line) removeLine(lines, line - 1);
  return join(lines);
}

/** Places block `block` once more, `use block as id [at X,Y]`, and gives the placement's name. */
export function addUse(text: string, block: string, at?: { x: number; y: number }): { text: string; id: string } {
  const { diagram: d } = parseFlow(text);
  const id = newId(d, block);
  const lines = split(text);
  insertLine(lines, nodeSlot(lines, d), `use ${block} as ${id}${at ? ` at ${Math.round(at.x)},${Math.round(at.y)}` : ""}`);
  return { text: join(lines), id };
}

/** Sets (null: takes away) a value `key=value` on placement `id`'s `use` line. */
export function setUseValue(text: string, id: string, key: string, value: string | null): string {
  const u = parseFlow(text).diagram.uses.find((x) => x.id === id);
  if (!u) return text;
  const lines = split(text);
  const v = value === null ? null : /^[^\s"]+$/.test(value) && value !== "" ? `${key}=${value}` : `${key}=${quote(value)}`;
  editLine(lines, u.line, (code) => setWord(code, key, v));
  return join(lines);
}

/**
 * Turns nodes `ids` (and the links between them) into a new block, placed once where they
 * were: their lines move into `block NAME { … }` at the end, a `use NAME as ID` line takes
 * their place, and links from outside now go to `ID.inner`. Positions inside the block count
 * from its top-left corner, which is where the placement goes. Gives the names.
 */
export function makeBlock(text: string, ids: readonly string[], name = "part"): { text: string; block: string; id: string } {
  const { diagram: d } = parseFlow(text);
  const keep = new Set(ids.filter((id) => d.nodes.some((n) => n.id === id && !n.inside)));
  let block = newId({ ...d, nodes: [], groups: [], links: [] }, name);
  for (let i = 2; d.blocks.some((b) => b.name === block); i++) block = `${name}${i}`;
  const id = newId(d, `${block}1`);
  if (!keep.size) return { text, block, id };
  const nodes = d.nodes.filter((n) => keep.has(n.id));
  const pinned = nodes.filter((n) => n.x !== undefined && n.y !== undefined);
  const mx = pinned.length ? Math.min(...pinned.map((n) => n.x ?? 0)) : 0;
  const my = pinned.length ? Math.min(...pinned.map((n) => n.y ?? 0)) : 0;
  const lines = split(text);
  // The block's lines: the nodes, their places counted from the corner, then the links inside.
  const body: string[] = [];
  for (const n of nodes) {
    const last = lastLineOf(lines, n.line - 1, n.shape === "table");
    for (let i = n.line - 1; i <= last; i++) {
      let t = (lines[i]?.text ?? "").trim();
      if (i === n.line - 1 && n.x !== undefined && n.y !== undefined) {
        const { code, tail } = codeOf(t);
        const ws = toks(code);
        const a = ws.findIndex((w, k) => k > 1 && w.v === "at");
        const v = ws[a + 1];
        t = (a > 0 && v ? code.slice(0, v.s) + `${Math.round(n.x - mx)},${Math.round(n.y - my)}` + code.slice(v.e) : code) + tail.trimEnd();
      }
      body.push(i === n.line - 1 ? `  ${t}` : `  ${lines[i]?.text ?? ""}`);
    }
  }
  const inside = d.links.filter((L) => keep.has(L.from) && keep.has(L.to));
  for (const L of inside) body.push(`  ${linkLine(L, L.from, L.to)}`);
  // Out of the text: the links inside (bottom up), then the node lines.
  let out = text;
  const refs = inside.map((L) => ({ id: L.id, ref: linkRef(d, L.id) as LinkRef })).sort((a, b) => b.ref.line - a.ref.line || b.ref.k - a.ref.k);
  for (const r of refs) out = removeLink(out, r.id);
  const d2 = parseFlow(out).diagram;
  const ls = split(out);
  // Links from outside now name the part inside the placement.
  for (const ln of [...new Set(d2.links.filter((L) => keep.has(L.from) || keep.has(L.to)).map((L) => L.line))]) {
    editLine(ls, ln, (code) => {
      const c = chainOf(code);
      if (!c) return code;
      let res = code;
      for (const t of [...c.names].reverse()) if (keep.has(bare(t.v))) res = res.slice(0, t.s) + `${id}.${t.v}` + res.slice(t.e);
      return res;
    });
  }
  // Steps that named a part now name the placement; group lists lose the parts.
  for (const st of d2.steps) {
    if (!st.names.some((n) => keep.has(n))) continue;
    const names = [...new Set(st.names.map((n) => (keep.has(n) ? id : n)))];
    rewriteStep(ls, st.line, st.text, names);
  }
  for (const g of d2.groups) {
    editLine(ls, g.line, (code) => {
      const open = code.indexOf("{");
      if (open < 0) return code;
      let inner = code.slice(open + 1);
      for (const k of keep) inner = inner.replace(new RegExp(`[ \\t]*(?<=^|[\\s{])${k.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&")}(?=[\\s}]|$)`, "gu"), "");
      return code.slice(0, open + 1) + inner;
    });
  }
  const gone = d2.nodes
    .filter((n) => keep.has(n.id))
    .flatMap((n) => {
      const last = lastLineOf(ls, n.line - 1, n.shape === "table");
      return Array.from({ length: last - n.line + 2 }, (_, k) => n.line - 1 + k);
    })
    .sort((a, b) => b - a);
  const slot = Math.min(...gone);
  for (const i of gone) removeLine(ls, i);
  insertLine(ls, Math.min(slot, ls.length), `use ${block} as ${id}${pinned.length ? ` at ${Math.round(mx)},${Math.round(my)}` : ""}`);
  insertLine(ls, ls.length, `block ${block} {`);
  for (const b of body) insertLine(ls, ls.length, b);
  insertLine(ls, ls.length, "}");
  return { text: join(ls), block, id };
}

// ------------------------------------------------------------------ states

/** Adds an empty `state NAME "Title" { }` at the end, and gives its name. */
export function addState(text: string, title: string): { text: string; name: string } {
  const { diagram: d } = parseFlow(text);
  let name = newId({ ...d, nodes: [], groups: [], links: [] }, title || "state");
  for (let i = 2; d.states.some((s) => s.name === name); i++) name = `${name.replace(/\d+$/, "")}${i}`;
  const lines = split(text);
  insertLine(lines, lines.length, `state ${name}${title ? ` ${quote(title)}` : ""} {`);
  insertLine(lines, lines.length, "}");
  return { text: join(lines), name };
}

/** What a state can say about one thing. */
export type StateValue =
  | { at: { x: number; y: number } }
  | { size: { w: number; h: number } }
  | { color: string }
  | { hidden: boolean }
  | { closed: boolean }
  | { text: string };
type StateField = "at" | "size" | "color" | "hidden" | "closed" | "text";

/** `code` (a state line) without what it says about `field`. */
function withoutField(code: string, field: StateField): string {
  let out = code;
  const ws = toks(out);
  for (let i = ws.length - 1; i >= 1; i--) {
    const t = ws[i] as Tok;
    const drop =
      (field === "at" && t.v === "at") || (field === "size" && t.v === "size")
        ? [t, ws[i + 1]]
        : (field === "color" && /^colou?r=/i.test(t.v)) || (field === "hidden" && (t.v === "hidden" || t.v === "shown")) || (field === "closed" && (t.v === "open" || t.v === "closed")) || (field === "text" && t.v.startsWith('"'))
          ? [t]
          : [];
    for (const x of drop.reverse()) if (x) out = cut(out, x);
  }
  return out;
}
const fieldOf = (v: StateValue): StateField => Object.keys(v)[0] as StateField;
function fieldWords(v: StateValue): string {
  if ("at" in v) return `at ${Math.round(v.at.x)},${Math.round(v.at.y)}`;
  if ("size" in v) return `size ${Math.round(v.size.w)}x${Math.round(v.size.h)}`;
  if ("color" in v) return `color=${v.color}`;
  if ("hidden" in v) return v.hidden ? "hidden" : "shown";
  if ("closed" in v) return v.closed ? "closed" : "open";
  return quote(v.text);
}

/** Writes what state `state` says about `id` (a new line in the state when it says nothing yet). */
export function setStateValue(text: string, state: string, id: string, value: StateValue): string {
  const st = parseFlow(text).diagram.states.find((s) => s.name === state);
  if (!st) return text;
  const lines = split(text);
  const it = st.items.find((x) => x.id === id);
  const words = fieldWords(value);
  if (it) editLine(lines, it.line, (code) => `${withoutField(code, fieldOf(value))} ${words}`);
  else insertLine(lines, st.end - 1, `  ${id} ${words}`);
  return join(lines);
}

/** Takes away what state `state` says about `id`'s `field`; a line left saying nothing goes. */
export function clearStateValue(text: string, state: string, id: string, field: StateField): string {
  const st = parseFlow(text).diagram.states.find((s) => s.name === state);
  const it = st?.items.find((x) => x.id === id);
  if (!st || !it) return text;
  const lines = split(text);
  editLine(lines, it.line, (code) => withoutField(code, field));
  if (toks(codeOf(lines[it.line - 1]?.text ?? "").code).length <= 1) removeLine(lines, it.line - 1);
  return join(lines);
}

/** Gives state `from` the name `to`, where it is written and wherever `state=from` names it. */
export function renameState(text: string, from: string, to: string): string {
  const { diagram: d } = parseFlow(text);
  const st = d.states.find((s) => s.name === from);
  if (!st || d.states.some((s) => s.name === to) || !/^[\p{L}\p{N}_-]+$/u.test(to)) return text;
  const lines = split(text);
  editLine(lines, st.line, (code) => {
    const t = toks(code)[1] as Tok;
    return code.slice(0, t.s) + to + code.slice(t.e);
  });
  const re = new RegExp(`(^|\\s)state=${from.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "gu");
  for (const ln of [...d.views.map((v) => v.line), ...d.steps.map((s) => s.line), ...lines.map((l, i) => (/^\s*set\b/.test(l.text) ? i + 1 : 0)).filter(Boolean)]) editLine(lines, ln, (code) => code.replace(re, `$1state=${to}`));
  return join(lines);
}

/** Takes state `name` away, with every `state=name` that names it. */
export function removeState(text: string, name: string): string {
  const { diagram: d } = parseFlow(text);
  const st = d.states.find((s) => s.name === name);
  if (!st) return text;
  const lines = split(text);
  const re = new RegExp(`\\s*\\bstate=${name.replace(/[\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "gu");
  const refs = [...d.views.map((v) => v.line), ...d.steps.map((s) => s.line), ...lines.map((l, i) => (/^\s*set\b/.test(l.text) ? i + 1 : 0)).filter(Boolean)];
  for (const ln of refs) editLine(lines, ln, (code) => code.replace(re, ""));
  for (let i = lines.length - 1; i >= 0; i--) if (/^\s*set\s*$/.test(codeOf(lines[i]?.text ?? "").code) && i + 1 !== st.line) removeLine(lines, i);
  for (let i = st.end - 1; i >= st.line - 1; i--) removeLine(lines, i);
  return join(lines);
}

/**
 * What changed between two versions of a diagram's text (`before`, `after`), written into
 * state `state` instead: places, sizes, colours, words and switches of `only` (or of every
 * node), each as a difference from the diagram as written; a difference that is no longer one
 * is taken out. The diagram's own lines stay as in `before`.
 */
export function intoState(before: string, after: string, state: string, only?: ReadonlySet<string>): string {
  const a = parseFlow(before).diagram;
  const b = parseFlow(after).diagram;
  // What the state shows now: a change is a difference from that.
  const shown = applyState(a, state);
  let out = before;
  for (const n of b.nodes) {
    if (n.inside || (only && !only.has(n.id))) continue;
    const was = a.nodes.find((x) => x.id === n.id);
    const cur = shown.nodes.find((x) => x.id === n.id) ?? was;
    if (!was || !cur) continue;
    const pairs: [StateField, StateValue | null, boolean][] = [
      ["at", n.x !== undefined && n.y !== undefined ? { at: { x: n.x, y: n.y } } : null, n.x !== cur.x || n.y !== cur.y],
      ["size", n.w !== undefined && n.h !== undefined ? { size: { w: n.w, h: n.h } } : null, n.w !== cur.w || n.h !== cur.h],
      ["color", n.color ? { color: n.color } : null, n.color !== was.color],
      ["text", { text: n.text }, n.text !== was.text],
      ["closed", n.shape === "switch" || n.shape === "switch-closed" ? { closed: n.shape === "switch-closed" } : null, n.shape !== was.shape],
    ];
    for (const [field, value, changed] of pairs) {
      if (!changed) continue;
      // The same as the diagram as written: the state need not say it.
      const same = (field === "at" && n.x === was.x && n.y === was.y) || (field === "color" && n.color === was.color) || (field === "text" && n.text === was.text);
      out = value && !same ? setStateValue(out, state, n.id, value) : clearStateValue(out, state, n.id, field);
    }
  }
  return out;
}

/** Ready-made diagrams for an empty block or file: real text, ready to change. */
export const DIAGRAM_STARTERS: Record<"flowchart" | "machine" | "circuit" | "blank", { title: string; text: string }> = {
  flowchart: {
    title: "A flowchart",
    text: ['node start "Order comes in" :start', 'node check "In stock?" :decision', 'node send "Send it"', 'node wait "Order more"', 'node done "Done" :end', "start -> check", 'check -> send "yes"', 'check -> wait "no"', "wait -> send", "send -> done"].join("\n"),
  },
  machine: {
    title: "A state machine",
    text: ["set start=idle", 'node idle "Idle" :start', 'node busy "Working"', 'node done "Finished" :end', 'idle -> busy "start"', 'busy -> done "finish"', 'busy -> idle "cancel"', 'done -> idle "reset"'].join("\n"),
  },
  circuit: {
    title: "A circuit",
    text: ['node cell "9 V" :battery', 'node sw "Switch" :switch', 'node bulb "Lamp" :lamp', "cell -> sw -> bulb -> cell moving"].join("\n"),
  },
  blank: { title: "Blank", text: 'node start "Start here"' },
};

// ------------------------------------------------------------------ one part placed many times (D256)

/** The repeat line that made placement `id`, or null for any other. */
export function repeatOf(d: FlowDiagram, id: string): FlowRepeat | null {
  const u = d.uses.find((x) => x.id === id);
  return u?.rep ? ((d.repeats ?? []).find((r) => r.line === u.line) ?? null) : null;
}

/** A repeat line written from what it says: how many, where, the gap, the values and the links. */
export function repeatText(r: Pick<FlowRepeat, "block" | "prefix" | "cols" | "rows" | "x" | "y" | "gapX" | "gapY" | "values" | "joined" | "joins">): string {
  const count = r.cols > 1 && r.rows > 1 ? `${r.cols}x${r.rows}` : r.rows > 1 ? `${r.rows} down` : `${r.cols} across`;
  const gap = r.gapX === r.gapY ? numberText(r.gapX) : `${numberText(r.gapX)},${numberText(r.gapY)}`;
  const values = Object.entries(r.values).map(([k, v]) => (/^[^\s"]+$/.test(v) ? `${k}=${v}` : `${k}=${quote(v)}`));
  const links = [...(r.joined === "all" ? ["joined all"] : r.joined ? ["joined"] : []), ...r.joins.map((j) => `join=${quote(j)}`)];
  return ["repeat", r.block, "as", r.prefix, count, "at", `${numberText(Math.round(r.x))},${numberText(Math.round(r.y))}`, "gap", gap, ...values, ...links].join(" ");
}

/**
 * Changes the repeat line `line` (1-based): how many across and down, the gaps, where the first
 * goes. Counts are at least 1 and make at most REPEAT_MAX; gaps are at least 0. Its values,
 * links and comment stay.
 */
export function setRepeat(text: string, line: number, change: Partial<Pick<FlowRepeat, "cols" | "rows" | "gapX" | "gapY" | "x" | "y">>): string {
  const r = (parseFlow(text).diagram.repeats ?? []).find((x) => x.line === line);
  if (!r) return text;
  const next = { ...r, ...change };
  next.cols = Math.max(1, Math.round(next.cols));
  next.rows = Math.max(1, Math.round(next.rows));
  if (next.cols * next.rows > REPEAT_MAX) return text;
  next.gapX = Math.max(0, Math.round(next.gapX));
  next.gapY = Math.max(0, Math.round(next.gapY));
  const lines = split(text);
  editLine(lines, line, (code) => `${/^\s*/.exec(code)?.[0] ?? ""}${repeatText(next)}`);
  return join(lines);
}

/**
 * Places placement `id` (a `use` line) `cols` across and `rows` down instead: its line becomes a
 * repeat line with the same block, values and place. The copies are named for it, `p1` … for
 * `p1` (or `pump1` … for `pump`); the first is the one it was, and the links, rules and steps
 * that named it name the first. Gives the text and the first copy's name.
 */
export function repeatUse(text: string, id: string, cols: number, rows: number, gapX = 20, gapY = gapX): { text: string; first: string } {
  const { diagram: d } = parseFlow(text);
  const u = d.uses.find((x) => x.id === id && !x.rep);
  if (!u || cols * rows > REPEAT_MAX || cols < 1 || rows < 1) return { text, first: id };
  const used = taken(d);
  used.delete(id);
  const base = id.replace(/\d+$/, "") || id;
  let prefix = base;
  for (let k = 2; copiesOf({ prefix, cols, rows }).some((c) => used.has(c.id)) && k < 100; k++) prefix = `${base}${k}-`;
  const first = `${prefix}1`;
  const lines = split(text);
  editLine(lines, u.line, (code) => `${/^\s*/.exec(code)?.[0] ?? ""}${repeatText({ block: u.block, prefix, cols, rows, x: u.x ?? 0, y: u.y ?? 0, gapX, gapY, values: u.values, joined: false, joins: [] })}`);
  if (first !== id) {
    // What named the placement names its first copy: links (and their ends inside it), rules, steps.
    const name = new RegExp(`(?<![\\p{L}\\p{N}_.-])${escapeRegExp(id)}(?=[.\\s,:]|$)`, "gu");
    const at = new Set([...d.links.filter((L) => !L.inside && [L.from, L.to].some((e) => e === id || e.startsWith(`${id}.`))).map((L) => L.line), ...d.keeps.filter((k) => !k.made && k.ids.includes(id)).map((k) => k.line), ...d.steps.filter((s) => s.names.includes(id)).map((s) => s.line)]);
    for (const ln of at) if (ln !== u.line) editLine(lines, ln, (code) => code.replace(name, first));
  }
  return { text: join(lines), first };
}

// ------------------------------------------------------------------ steps that stand for records (D224, D251)

/** The title a step stands for: its `record=`, else the first line of its text (as flow-records.ts reads it). */
const recordTitle = (n: { text: string; record?: string }) => (n.record ?? n.text.split("\n")[0] ?? "").trim();
const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Sets a node's `record="…"` (an empty title takes it away). */
export function setRecord(text: string, id: string, title: string): string {
  const { diagram: d } = parseFlow(text);
  const n = nodeOf(d, id);
  if (!n || n.inside) return text;
  const lines = split(text);
  editLine(lines, n.line, (code) => setWord(code, "record", title.trim() ? `record=${quote(title.trim())}` : null));
  return join(lines);
}

/**
 * Step `id` follows its record's new title `to` (it was `from`), so the tie is not lost (D251):
 * its `record=` says the new title, and so does its text when that was the old title (as a step
 * made from the record is written); a step tied by its text alone gets the new first line. A
 * step that does not stand for `from` is left as it is.
 */
export function followRecord(text: string, id: string, from: string, to: string): string {
  const { diagram: d } = parseFlow(text);
  const n = nodeOf(d, id);
  if (!n || n.inside || !to.trim() || !sameTitle(recordTitle(n), from)) return text;
  const [first = "", ...rest] = n.text.split("\n");
  const retitled = (t: string) => setText(t, id, [to.trim(), ...rest].join("\n"));
  if (n.record === undefined) return retitled(text);
  const out = setRecord(text, id, to);
  return sameTitle(first, from) ? retitled(out) : out;
}

/** A record a step can be made from: its title, and the titles of the records it comes after. */
export interface RecordStep {
  title: string;
  after?: readonly string[];
}

/**
 * A step for every record that no step stands for (D251): `node ID "Title" record="Title"`, in
 * the records' order. They are given no place, so the layout puts them: with the rest, or after
 * whatever was placed by hand, never over it. Links follow the records' `after` column, from
 * each record a record comes after to it, where one of the two is a new step and the link is not
 * there yet. Gives the text, the new steps' names and how many links were added; with every
 * record drawn already, the text is as it was.
 */
export function addRecordSteps(text: string, records: readonly RecordStep[]): { text: string; added: string[]; links: number } {
  const { diagram: d } = parseFlow(text);
  const key = (s: string) => s.trim().toLowerCase();
  const stepOf = new Map<string, string>();
  for (const n of d.nodes) {
    const k = key(recordTitle(n));
    if (!n.inside && k && !stepOf.has(k)) stepOf.set(k, n.id);
  }
  // Names are taken one by one, so two new steps never get the same one.
  const work: FlowDiagram = { ...d, nodes: [...d.nodes] };
  const fresh = new Set<string>();
  const nodeLines: string[] = [];
  const seen = new Set<string>();
  for (const r of records) {
    const k = key(r.title);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    if (stepOf.has(k)) continue;
    const id = newId(work, r.title.trim());
    work.nodes.push({ id } as FlowDiagram["nodes"][number]);
    fresh.add(id);
    stepOf.set(k, id);
    nodeLines.push(`node ${id} ${quote(r.title.trim())} record=${quote(r.title.trim())}`);
  }
  if (!nodeLines.length) return { text, added: [], links: 0 };
  const there = new Set(d.links.map((L) => `${L.from}>${L.to}`));
  const linkLines: string[] = [];
  for (const r of records) {
    const to = stepOf.get(key(r.title));
    if (!to) continue;
    for (const a of r.after ?? []) {
      const from = stepOf.get(key(a));
      if (!from || from === to || (!fresh.has(from) && !fresh.has(to)) || there.has(`${from}>${to}`)) continue;
      there.add(`${from}>${to}`);
      linkLines.push(`${from} -> ${to}`);
    }
  }
  const lines = split(text);
  const nodesAt = nodeSlot(lines, d);
  const lastLink = Math.max(0, ...d.links.map((L) => L.line));
  const linksAt = lastLink ? lastLink : lines.length;
  // The later place first, so the earlier one is still where it was.
  const put = (at: number, list: string[]) => list.forEach((t, k) => insertLine(lines, at + k, t));
  if (linksAt >= nodesAt) {
    put(linksAt, linkLines);
    put(nodesAt, nodeLines);
  } else {
    put(nodesAt, nodeLines);
    put(linksAt, linkLines);
  }
  return { text: join(lines), added: [...fresh], links: linkLines.length };
}

// ------------------------------------------------------------------ the change

/** The smallest change from `a` to `b`: the span of `a` that differs and what replaces it. */
export function diff(a: string, b: string): { from: number; to: number; insert: string } {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return { from: p, to: a.length - s, insert: b.slice(p, b.length - s) };
}

export { PARTS };
