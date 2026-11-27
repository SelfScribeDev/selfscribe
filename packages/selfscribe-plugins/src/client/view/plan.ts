/**
 * Planning with records (D220): what a timeline and a map read from the columns, by name, so a
 * plain table becomes a plan without settings. A record follows others (`after`), is partly
 * done (`progress`), belongs to someone (the view's group), and is somewhere (`lat`/`lng`).
 * Everything here is pure: the view draws it.
 */

import type { Column } from "./model.js";

/** The column naming what a record waits for: `after`, `depends on`, `follows`, `blocked by`. */
export function afterColumn(columns: readonly Column[]): number {
  return columns.findIndex((c) => /^(after|depends(\s*on)?|follows|blocked\s*by|predecessors?|needs)$/i.test(c.name.trim()));
}

/** The column saying where a record stands: `status`, `state`, `stage`, else the first choice column. */
export function statusColumn(columns: readonly Column[]): number {
  const named = columns.findIndex((c) => /^(status|state|stage|phase)$/i.test(c.name.trim()));
  return named >= 0 ? named : columns.findIndex((c) => c.type === "choice" && !c.link);
}

/** The column a record is known by: `title`, `name`, `task`, else the first text column. */
export function titleColumn(columns: readonly Column[]): number {
  const named = columns.findIndex((c) => /^(title|name|task|step|item|what)$/i.test(c.name.trim()));
  if (named >= 0) return named;
  const text = columns.findIndex((c) => c.type === "text");
  return text >= 0 ? text : 0;
}

/** The column saying how far along a record is: `progress`, `done %`, `percent`, `complete`. */
export function progressColumn(columns: readonly Column[]): number {
  return columns.findIndex((c) => /^(progress|done\s*%|%\s*done|percent(\s*done)?|complete|completion)$/i.test(c.name.trim()));
}

/** A progress cell as a share from 0 to 1: `40`, `40%`, `0.4`, or a yes/no. */
export function progressOf(v: string): number | null {
  const t = v.trim().toLowerCase();
  if (!t) return null;
  if (["yes", "done", "true", "x"].includes(t)) return 1;
  if (["no", "false"].includes(t)) return 0;
  const m = /^(\d+(?:\.\d+)?)\s*(%)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  const share = m[2] || n > 1 ? n / 100 : n;
  return Math.max(0, Math.min(1, share));
}

/** The names an `after` cell lists: `Design, Build` or `Design; Build`. */
export function namesIn(v: string): string[] {
  return v
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface Span {
  /** The record's place among the records. */
  index: number;
  /** First and last day (days since 1970-01-01), inclusive. */
  a: number;
  b: number;
  title: string;
  group: string;
  after: string[];
}

export interface Link {
  from: number;
  to: number;
  /** The record starts on or before the day the one it follows ends. */
  late: boolean;
  /** Days the record would move to start the day after the other ends (0 when not late). */
  by: number;
}

/**
 * The arrows of a plan: from each record a record names in `after` (by its title, any case)
 * to the record. Names that match nothing are listed, so the view can say so.
 */
export function linksOf(spans: readonly Span[]): { links: Link[]; unknown: string[] } {
  const byTitle = new Map<string, Span>();
  for (const s of spans) if (s.title && !byTitle.has(s.title.toLowerCase())) byTitle.set(s.title.toLowerCase(), s);
  const links: Link[] = [];
  const unknown: string[] = [];
  for (const s of spans) {
    for (const name of s.after) {
      const p = byTitle.get(name.toLowerCase());
      if (!p) {
        unknown.push(name);
        continue;
      }
      if (p === s) continue;
      const late = s.a <= p.b;
      links.push({ from: p.index, to: s.index, late, by: late ? p.b + 1 - s.a : 0 });
    }
  }
  return { links, unknown };
}

/**
 * The slack of each record (D226): how many working days it could slip before it delays what
 * follows it, or the end of the whole plan. Records with none are the critical path. Counted
 * in working days (`isOff`), so a chain that skips a weekend is still tight; a link marked `tied`\n * (a start written `&…`, which moves with what it waits for) has no slack in its gap. Records in a loop
 * get none. Index → working days of slack.
 */
export function slackOf(spans: readonly { index: number; a: number; b: number }[], links: readonly { from: number; to: number; tied?: boolean }[], isOff: (day: number) => boolean): Map<number, number> {
  const byIndex = new Map(spans.map((s) => [s.index, s]));
  const end = spans.reduce((m, s) => Math.max(m, s.b), -Infinity);
  const next = new Map<number, { to: number; tied: boolean }[]>();
  for (const l of links) if (byIndex.has(l.from) && byIndex.has(l.to)) next.set(l.from, [...(next.get(l.from) ?? []), { to: l.to, tied: !!l.tied }]);
  // Working days strictly between `b` and `a` (none when `a` is not later).
  const between = (b: number, a: number): number => {
    let n = 0;
    for (let d = b + 1; d < a && n < 4000; d++) if (!isOff(d)) n++;
    return n;
  };
  // For each record whose start is tied: when the last of what it waits for ends.
  const driving = new Map<number, number>();
  for (const l of links) {
    const from = byIndex.get(l.from);
    if (l.tied && from && byIndex.has(l.to)) driving.set(l.to, Math.max(driving.get(l.to) ?? -Infinity, from.b));
  }
  const out = new Map<number, number>();
  const busy = new Set<number>();
  const slack = (i: number): number => {
    const done = out.get(i);
    if (done !== undefined) return done;
    if (busy.has(i)) return 0;
    busy.add(i);
    const s = byIndex.get(i)!;
    const after = next.get(i) ?? [];
    let v = after.length ? Infinity : between(s.b, end + 1);
    // A start written as a link (`&+2wd`) moves with the last of what it waits for to end:
    // its gap is not slack; the others have until that one ends.
    for (const { to, tied } of after) {
      const o = byIndex.get(to)!;
      v = Math.min(v, (tied ? between(s.b, (driving.get(to) ?? s.b) + 1) : between(s.b, o.a)) + slack(to));
    }
    busy.delete(i);
    out.set(i, v === Infinity ? 0 : v);
    return out.get(i)!;
  };
  for (const s of spans) slack(s.index);
  return out;
}

/**
 * How far each late record moves so that everything starts after what it follows, the moves
 * carried on down the chain (a record moved pushes those after it). Records in a loop are
 * left where they are. Index → days to move (only the ones that move).
 */
export function settle(spans: readonly Span[]): Map<number, number> {
  const byIndex = new Map(spans.map((s) => [s.index, { ...s }]));
  const { links } = linksOf(spans);
  const into = new Map<number, Link[]>();
  for (const l of links) into.set(l.to, [...(into.get(l.to) ?? []), l]);
  const moved = new Map<number, number>();
  // Repeat until nothing moves; a chain of n settles in n rounds, a loop is cut off.
  for (let round = 0; round < spans.length + 1; round++) {
    let changed = false;
    for (const [to, ls] of into) {
      const s = byIndex.get(to)!;
      let need = 0;
      for (const l of ls) {
        const p = byIndex.get(l.from)!;
        need = Math.max(need, p.b + 1 - s.a);
      }
      if (need > 0) {
        s.a += need;
        s.b += need;
        moved.set(to, (moved.get(to) ?? 0) + need);
        changed = true;
      }
    }
    if (!changed) return moved;
  }
  return moved;
}

/** Records of one group whose days overlap (someone in two places at once). */
export function clashesOf(spans: readonly Span[]): { a: number; b: number; group: string; days: number }[] {
  const out: { a: number; b: number; group: string; days: number }[] = [];
  const groups = new Map<string, Span[]>();
  for (const s of spans) if (s.group) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
  for (const [group, list] of groups) {
    const sorted = [...list].sort((x, y) => x.a - y.a);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length && sorted[j]!.a <= sorted[i]!.b; j++) {
        const days = Math.min(sorted[i]!.b, sorted[j]!.b) - sorted[j]!.a + 1;
        out.push({ a: sorted[i]!.index, b: sorted[j]!.index, group, days });
      }
    }
  }
  return out;
}

/**
 * A workload: how many spans each day holds, as runs of days with the same count (days with
 * none are left out). `[[0, 3], [2, 5]]` → 0–1: 1, 2–3: 2, 4–5: 1.
 */
export function workload(spans: readonly (readonly [number, number])[]): { a: number; b: number; n: number }[] {
  if (!spans.length) return [];
  const delta = new Map<number, number>();
  for (const [a, b] of spans) {
    delta.set(a, (delta.get(a) ?? 0) + 1);
    delta.set(b + 1, (delta.get(b + 1) ?? 0) - 1);
  }
  const days = [...delta.keys()].sort((x, y) => x - y);
  const out: { a: number; b: number; n: number }[] = [];
  let n = 0;
  for (let i = 0; i < days.length - 1; i++) {
    n += delta.get(days[i]!)!;
    if (n > 0) out.push({ a: days[i]!, b: days[i + 1]! - 1, n });
  }
  return out;
}

/** Whether a span meets the window `[lo, hi]` (days, inclusive). */
export function meets(a: number, b: number, lo: number, hi: number): boolean {
  return a <= hi && b >= lo;
}

/**
 * Each group's way through its places in time (a person's week on the map): the places of the
 * group's dated records in date order. Groups with one place make no path.
 */
export function pathsOf(items: readonly { group: string; day: number; at: readonly [number, number] }[]): Map<string, [number, number][]> {
  const by = new Map<string, { day: number; at: readonly [number, number] }[]>();
  for (const it of items) if (it.group) by.set(it.group, [...(by.get(it.group) ?? []), it]);
  const out = new Map<string, [number, number][]>();
  for (const [g, list] of by) {
    const pts = [...list].sort((x, y) => x.day - y.day).map((x) => [x.at[0], x.at[1]] as [number, number]);
    // The same place twice in a row is one stop.
    const stops = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1]![0] || p[1] !== pts[i - 1]![1]);
    if (stops.length > 1) out.set(g, stops);
  }
  return out;
}

/** A record as a step of a flow (D222). */
export interface FlowStep {
  index: number;
  title: string;
  after: string[];
  /** The value that colours it (a status), or "". */
  status: string;
  /** The lane it is in (a person), or "". */
  lane: string;
  /** A second line: its dates, how far along. */
  note: string;
  /** A rule's colour (D259), `#hex`, in place of its status's. */
  color?: string;
  /** A rule's mark (D259): a ! before its title. */
  mark?: boolean;
}

const ORDER = ["teal", "purple", "orange", "accent", "yellow", "green", "red", "grey"];

/** The flow tone for a status: by what it says (done is green, blocked red), else in turn. */
export function toneOf(status: string, order: readonly string[]): string | null {
  const s = status.trim().toLowerCase();
  if (!s) return null;
  if (/^(done|complete(d)?|finished|shipped|closed|yes|ok|approved|paid)$/.test(s)) return "green";
  if (/^(doing|in progress|active|started|wip|working|ongoing|now)$/.test(s)) return "accent";
  if (/^(blocked|stuck|late|at risk|risk|failed|overdue|no|rejected)$/.test(s)) return "red";
  if (/^(review|in review|waiting|on hold|hold|paused|pending)$/.test(s)) return "yellow";
  if (/^(todo|to do|planned|new|open|backlog|later|next|idea)$/.test(s)) return "grey";
  const i = order.findIndex((o) => o.trim().toLowerCase() === s);
  return ORDER[(i < 0 ? order.length : i) % ORDER.length]!;
}

/** The colour of a flow tone, for the views that draw it themselves (timelines, keys). */
export function toneColor(tone: string): string {
  return (
    {
      accent: "var(--ui-accent, var(--v-accent, #3b6fd8))",
      green: "var(--ui-success, #2e9d5b)",
      orange: "var(--ui-warning, #d9901a)",
      yellow: "#d4a72c",
      purple: "var(--syn-directive, #8e5cc2)",
      teal: "var(--syn-style, #1f8a9e)",
      red: "var(--ui-danger, #d64545)",
      grey: "var(--v-muted, #8b8d98)",
    } as Record<string, string>
  )[tone] ?? "var(--v-accent)";
}

const q = (t: string) => `"${t.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ")}"`;

/**
 * The text of a `flow` diagram for records: a step each (`r<index>`), an arrow from each step
 * a record names in `after` (by title, any case), lanes for `lane`. Names that match nothing
 * are left out.
 */
export function flowTextOf(steps: readonly FlowStep[], order: readonly string[], direction: "LR" | "TB" = "LR", graph?: FlowGraph): string {
  const lines = [`set direction=${direction}`];
  const node = (s: FlowStep) => {
    const tone = s.color ?? toneOf(s.status, order);
    const shown = `${s.mark ? "! " : ""}${s.title || "(untitled)"}`;
    const label = s.note ? `${q(shown).slice(0, -1)}\\n${q(s.note).slice(1)}` : q(shown);
    return `node r${s.index} ${label}${tone ? ` color=${tone}` : ""}`;
  };
  const lanes = [...new Set(steps.map((s) => s.lane).filter(Boolean))];
  if (lanes.length) {
    lanes.forEach((lane, i) => {
      lines.push(`lane lane${i} ${q(lane)} {`);
      for (const s of steps) if (s.lane === lane) lines.push(`  ${node(s)}`);
      lines.push("}");
    });
    for (const s of steps) if (!s.lane) lines.push(node(s));
  } else for (const s of steps) lines.push(node(s));
  if (graph) {
    // Names another table holds (D250): a plain step each, and the arrows as resolved.
    for (const o of graph.extra) lines.push(`node ${o.id} ${q(o.title || "(untitled)")} color=grey`);
    for (const l of graph.links) lines.push(`link ${l.from} -> ${l.to}${l.label ? ` ${q(l.label)}` : ""}`);
    return lines.join("\n");
  }
  const byTitle = new Map<string, number>();
  for (const s of steps) if (s.title && !byTitle.has(s.title.toLowerCase())) byTitle.set(s.title.toLowerCase(), s.index);
  for (const s of steps) {
    for (const name of s.after) {
      const from = byTitle.get(name.toLowerCase());
      if (from !== undefined && from !== s.index) lines.push(`link r${from} -> r${s.index}`);
    }
  }
  return lines.join("\n");
}

/** A flow's nodes that are no record of the view's table, and its arrows, by node id (D250). */
export interface FlowGraph {
  extra: { id: string; title: string }[];
  links: { from: string; to: string; label?: string }[];
}

/** One arrow as the records say it: each end a record's place, or a name to find. */
export interface FlowPair {
  from: number | string;
  to: number | string;
  label?: string;
}

/**
 * The arrows of a flow from records (D250). A name is a step's title (any case) first, else a
 * name of `others` (the values of the table a `choice(from …)` column picks from), which becomes
 * a node of its own (`x0`, `x1`…). A pair with a name found nowhere is left out, and the name is
 * returned in `missing`, so the view can say so. Arrows from a step to itself are left out, and
 * so are those to a name in `quiet` (a record the view's filter or search hides).
 */
export function resolveFlow(steps: readonly FlowStep[], pairs: readonly FlowPair[], others: readonly string[] = [], quiet: ReadonlySet<string> = new Set()): FlowGraph & { missing: string[] } {
  const byTitle = new Map<string, number>();
  for (const s of steps) if (s.title && !byTitle.has(s.title.toLowerCase())) byTitle.set(s.title.toLowerCase(), s.index);
  const known = new Map<string, string>();
  for (const o of others) if (o.trim() && !known.has(o.trim().toLowerCase())) known.set(o.trim().toLowerCase(), o.trim());
  const extra: FlowGraph["extra"] = [];
  const extraId = new Map<string, string>();
  const missing: string[] = [];
  const idOf = (end: number | string): string | null => {
    if (typeof end === "number") return `r${end}`;
    const k = end.trim().toLowerCase();
    if (!k) return null;
    const step = byTitle.get(k);
    if (step !== undefined) return `r${step}`;
    if (quiet.has(k)) return null;
    const name = known.get(k);
    if (name === undefined) {
      if (!missing.some((m) => m.toLowerCase() === k)) missing.push(end.trim());
      return null;
    }
    let id = extraId.get(k);
    if (!id) {
      id = `x${extra.length}`;
      extraId.set(k, id);
      extra.push({ id, title: name });
    }
    return id;
  };
  const links: FlowGraph["links"] = [];
  const seen = new Set<string>();
  for (const p of pairs) {
    const from = idOf(p.from);
    const to = idOf(p.to);
    if (!from || !to || from === to || seen.has(`${from}>${to}`)) continue;
    seen.add(`${from}>${to}`);
    links.push(p.label ? { from, to, label: p.label } : { from, to });
  }
  return { extra, links, missing };
}

/** The columns of a table of links (D250): where each starts (`from`), ends (`to`) and what it says (`label`). */
export function edgeColumns(names: readonly string[]): { from: number; to: number; label: number } {
  const find = (re: RegExp) => names.findIndex((n) => re.test(n.trim()));
  const named = find(/^(from|source|parent|start)$/i);
  const from = named >= 0 ? named : 0;
  const toNamed = find(/^(to|target|child|end)$/i);
  const to = toNamed >= 0 && toNamed !== from ? toNamed : names.findIndex((_, i) => i !== from);
  const label = find(/^(label|text|kind|type|relation|role|says|how)$/i);
  return { from, to, label: label === from || label === to ? -1 : label };
}

/** An `after` cell with `name` added, or taken out when it is there (any case). */
export function toggledAfter(cell: string, name: string): string {
  const names = namesIn(cell);
  const has = names.findIndex((n) => n.toLowerCase() === name.toLowerCase());
  if (has >= 0) names.splice(has, 1);
  else names.push(name);
  // The separator the cell already uses (`Kiosks|Signs`), else a comma.
  const sep = /\|/.test(cell) ? "|" : /;/.test(cell) ? "; " : ", ";
  return names.join(sep);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 – 9 Mar 2026", "28 Feb – 2 Mar 2026", "5 Mar 2026". */
export function rangeText(a: readonly [number, number, number], b: readonly [number, number, number]): string {
  const [y1, m1, d1] = a;
  const [y2, m2, d2] = b;
  if (y1 === y2 && m1 === m2 && d1 === d2) return `${d1} ${MONTHS[m1 - 1]} ${y1}`;
  if (y1 === y2 && m1 === m2) return `${d1} – ${d2} ${MONTHS[m1 - 1]} ${y1}`;
  if (y1 === y2) return `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]} ${y1}`;
  return `${d1} ${MONTHS[m1 - 1]} ${y1} – ${d2} ${MONTHS[m2 - 1]} ${y2}`;
}
