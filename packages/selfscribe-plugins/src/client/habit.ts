/**
 * `habit` (v1.7): a streak tracker from plain lines. The easiest way to keep it is a log, one
 * line a day with the date and what you did:
 *
 *   # Autumn habits
 *   habits: run, read, stretch
 *   2026-09-21 run read
 *   2026-09-22 read
 *
 * `habits:` fixes the rows and their order (else they come in the order they first appear), and
 * a habit can also keep its own line of dates (`run: 2026-09-01 2026-09-02`). Each habit shows
 * as a row of the last days (28, or `days: 14`), with its current and best streak; when none of
 * those days was done, the row ends on the last day written instead, and says so. The button
 * in front of a row marks today done or not done by changing the text (one undo step), so the
 * document stays the record: it adds the name to today's line, or writes that line. Where the
 * output is read-only the rows show without buttons.
 */

import type { ClientPlugin, EditHost, HydrateContext } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { editsFor, errorCard, h, prepare, s, sourceOf } from "./dom.js";
import { locate } from "./poll.js";
import { rangeEnd, sayDay } from "./view/glance.js";

export interface Habit {
  name: string;
  /** Days done (days since 1970-01-01). */
  days: Set<number>;
  /** 0-based line of the habit's own `name: dates` line, or null when it lives in the log. */
  line: number | null;
}

export interface HabitLog {
  title: string;
  habits: Habit[];
  /** Days shown, from `days: N`; null for the setting. */
  span: number | null;
}

const DAY = 86400000;
const DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N}_'-]*$/u;
const KEYWORDS = new Set(["habits", "title", "days"]);

/** The day number of `2026-09-21`, or null for a date that does not exist. */
export function dayOf(text: string): number | null {
  const m = DATE.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(t / DAY);
}

/** `2026-09-21` for a day number. */
export function isoOf(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

/** The reader's date as a day number. */
export function localDay(now = new Date()): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY);
}

/** A line without its bullet and trailing comment. */
function clean(raw: string): string {
  return raw.replace(/\s+\/\/.*$/, "").trim().replace(/^[-*+]\s+/, "");
}

const NL = "\n";
const words = (t: string) => t.split(/[\s,;]+/).filter(Boolean);

/** The habits of a habit block, in order. */
export function parseHabits(text: string): HabitLog {
  const out: HabitLog = { title: "", habits: [], span: null };
  const byName = new Map<string, Habit>();
  const habit = (name: string): Habit => {
    const key = name.toLowerCase();
    let h = byName.get(key);
    if (!h) {
      h = { name, days: new Set(), line: null };
      byName.set(key, h);
      out.habits.push(h);
    }
    return h;
  };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = clean(raw);
    if (!line || line.startsWith("//")) return;
    const t = /^(?:#+\s*|title:\s*)(.*)$/i.exec(line);
    if (t) {
      out.title ||= (t[1] ?? "").trim();
      return;
    }
    const kw = /^([\p{L}\p{N}][\p{L}\p{N}_'-]*)\s*:\s*(.*)$/u.exec(line);
    if (kw && !DATE.test(line.split(/[\s:,]/)[0] ?? "")) {
      const key = (kw[1] ?? "").toLowerCase();
      const rest = kw[2] ?? "";
      if (key === "habits") {
        for (const w of words(rest)) if (NAME.test(w)) habit(w);
      } else if (key === "days") {
        const n = Number(rest.trim());
        if (Number.isInteger(n) && n >= 7 && n <= 366) out.span = n;
      } else if (!KEYWORDS.has(key)) {
        const hb = habit(kw[1] ?? "");
        hb.line ??= i;
        for (const w of words(rest)) {
          const d = dayOf(w);
          if (d !== null) hb.days.add(d);
        }
      }
      return;
    }
    const first = /^(\S+?)[:,|]?(?:\s+|$)(.*)$/.exec(line);
    const d = first ? dayOf(first[1] ?? "") : null;
    if (d === null) return;
    for (const w of words(first?.[2] ?? "")) if (NAME.test(w)) habit(w).days.add(d);
  });
  return out;
}

/** The longest run of days in a row, and the run that is still going on `today` (a run that
 *  ended yesterday still counts until today is over). */
export function streaks(days: ReadonlySet<number>, today: number): { current: number; best: number } {
  let best = 0;
  let run = 0;
  let prev = Number.NaN;
  for (const d of [...days].filter((x) => x <= today).sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1;
    prev = d;
    best = Math.max(best, run);
  }
  let current = 0;
  for (let d = days.has(today) ? today : today - 1; days.has(d); d--) current++;
  return { current, best };
}

/**
 * The block's text with `name` marked done on `today` (`done`) or not. Writes where the habit
 * already lives: its own `name:` line, else today's line of the log, else a new line for today
 * after the last one of the log (before the first when the log runs newest first).
 */
export function toggled(body: string, name: string, today: number, done: boolean): string {
  const lines = body.split(NL);
  const iso = isoOf(today);
  const key = name.toLowerCase();
  const log: { i: number; day: number }[] = [];
  let own = -1;
  lines.forEach((raw, i) => {
    const line = clean(raw);
    const kw = /^([\p{L}\p{N}][\p{L}\p{N}_'-]*)\s*:/u.exec(line);
    if (kw && !DATE.test(line.split(/[\s:,]/)[0] ?? "")) {
      if ((kw[1] ?? "").toLowerCase() === key && own < 0) own = i;
      return;
    }
    const first = /^(\S+?)[:,|]?(?:\s+|$)/.exec(line);
    const d = first ? dayOf(first[1] ?? "") : null;
    if (d !== null) log.push({ i, day: d });
  });
  /** A line as its lead (bullet, date or name, separator) and its words, and back. */
  const split = (l: string, re: RegExp): { lead: string; items: string[]; join: string } | null => {
    const m = re.exec(l.replace(/\s+$/, ""));
    if (!m) return null;
    const rest = m[2] ?? "";
    return { lead: m[1] ?? "", items: words(rest), join: rest.includes(",") ? ", " : " " };
  };
  const OWN = /^(\s*(?:[-*+]\s+)?[^:]+:)\s*(.*)$/;
  const LOG = /^(\s*(?:[-*+]\s+)?\S+?[:,|]?)(?:\s+(.*))?$/;
  const put = (i: number, p: { lead: string; items: string[]; join: string }): void => {
    lines[i] = p.items.length ? `${p.lead} ${p.items.join(p.join)}` : p.lead;
  };
  if (done) {
    const ownLine = own >= 0 ? split(lines[own] ?? "", OWN) : null;
    if (ownLine) {
      ownLine.items.push(iso);
      put(own, ownLine);
      return lines.join(NL);
    }
    const at = log.find((x) => x.day === today);
    const line = at ? split(lines[at.i] ?? "", LOG) : null;
    if (at && line) {
      line.items.push(name);
      put(at.i, line);
      return lines.join(NL);
    }
    const fresh = `${iso} ${name}`;
    const last = log[log.length - 1];
    const firstLog = log[0];
    if (last && firstLog) {
      // Where the log grows: at the end, or at the top when it runs newest first.
      lines.splice(firstLog.day > last.day ? firstLog.i : last.i + 1, 0, fresh);
    } else {
      let end = lines.length;
      while (end > 0 && (lines[end - 1] ?? "").trim() === "") end--;
      lines.splice(end, 0, fresh);
    }
    return lines.join(NL);
  }
  // Not done: take today out wherever it is written.
  const ownLine = own >= 0 ? split(lines[own] ?? "", OWN) : null;
  if (ownLine) {
    ownLine.items = ownLine.items.filter((w) => dayOf(w) !== today);
    put(own, ownLine);
  }
  const drop: number[] = [];
  for (const x of log) {
    if (x.day !== today) continue;
    const line = split(lines[x.i] ?? "", LOG);
    if (!line) continue;
    line.items = line.items.filter((w) => w.toLowerCase() !== key);
    // A line left with only its date goes.
    if (line.items.length === 0) drop.push(x.i);
    else put(x.i, line);
  }
  for (const i of drop.reverse()) lines.splice(i, 1);
  return lines.join(NL);
}

const utf8 = (t: string) => new TextEncoder().encode(t).length;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const said = (day: number) => {
  const d = new Date(day * DAY);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

const CELL = 12;
const GAP = 3;

/** Every habit block's own text, kept after drawing replaces it. */
const bodies = new WeakMap<Element, string>();

export interface HabitOptions {
  /** The reader's date; the clock by default (tests pass a fixed one). */
  now?: () => Date;
}

export function createHabitClient(settings: PluginSettings = {}, options: HabitOptions = {}): ClientPlugin {
  return {
    name: "habit",
    hydrate(element, ctx: HydrateContext) {
      const doc = prepare(element, "habit");
      const src = bodies.get(element) ?? sourceOf(element);
      bodies.set(element, src);
      let body = src;
      const log = parseHabits(src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (log.habits.length === 0) {
        element.replaceChildren(errorCard(doc, "Habits", "Write one line a day: the date, then what you did (2026-09-21 run read).", src));
        return;
      }
      const edits: EditHost | undefined = editsFor(element, ctx);
      const today = localDay(options.now?.() ?? new Date());
      const setting = Number(settings["days"] ?? 28);
      const span = log.span ?? (Number.isInteger(setting) && setting >= 7 ? Math.min(366, setting) : 28);
      // The days end today. When no habit was done in them, they end on the last day written,
      // so an old log still shows (view/glance.ts); a tick for today brings them back to today.
      let end = today;
      let first = today - span + 1;
      const place = (): void => {
        end = rangeEnd(log.habits.flatMap((hb) => [...hb.days]), today, span);
        first = end - span + 1;
      };
      place();
      const until = (): string => (end === today ? `the last ${span} days` : `the ${span} days to ${sayDay(end)}`);

      const fig = h(doc, "figure", { class: "selfp-habit-root" });
      if (log.title) fig.appendChild(h(doc, "figcaption", { class: "selfp-habit-title" }, log.title));
      const list = h(doc, "ul", { class: "selfp-habit-list" });
      const read = h(doc, "div", { class: "selfp-habit-read", "aria-live": "polite" });
      const w = span * (CELL + GAP) - GAP;

      const row = (hb: Habit, i: number): HTMLElement => {
        const done = hb.days.has(today);
        const { current, best } = streaks(hb.days, today);
        const count = [...hb.days].filter((d) => d >= first && d <= end).length;
        const svg = s(doc, "svg", { class: "selfp-habit-days", viewBox: `0 0 ${w} ${CELL}`, width: w, height: CELL, role: "group", tabindex: 0, "data-i": i, "aria-label": `${hb.name}: done ${count} of ${until()}. Use the arrow keys to read the days.` });
        for (let d = first; d <= end; d++) {
          const on = hb.days.has(d);
          const rect = s(doc, "rect", { class: `selfp-habit-day${on ? " is-done" : ""}${d === today ? " is-today" : ""}`, x: (d - first) * (CELL + GAP), y: 0, width: CELL, height: CELL, rx: 2.5, "data-day": d });
          rect.appendChild(s(doc, "title", {}, `${isoOf(d)}: ${on ? "done" : "not done"}`));
          svg.appendChild(rect);
        }
        const label = `${hb.name}: ${done ? "done today" : "not done today"}`;
        const tick = edits
          ? h(doc, "button", { type: "button", class: "selfp-habit-tick", "aria-pressed": String(done), "data-i": i, "aria-label": `${hb.name}: done today`, title: done ? "Mark today not done" : "Mark today done" }, done ? "✓" : "")
          : h(doc, "span", { class: "selfp-habit-tick", "data-done": done ? "" : undefined, role: "img", "aria-label": label }, done ? "✓" : "");
        const streak = h(
          doc,
          "span",
          { class: "selfp-habit-streak", title: `Current streak ${plural(current, "day")}, best ${plural(best, "day")}` },
          h(doc, "span", { class: `selfp-habit-now${current > 0 ? " is-on" : ""}` }, plural(current, "day")),
          h(doc, "span", { class: "selfp-habit-best" }, `best ${best}`),
        );
        return h(doc, "li", { class: "selfp-habit-row" }, tick, h(doc, "span", { class: "selfp-habit-name" }, hb.name), h(doc, "div", { class: "selfp-habit-scroll" }, svg), streak);
      };
      const draw = (): void => {
        place();
        list.replaceChildren(...log.habits.map(row));
      };

      const readDay = (i: number, day: number, focus: boolean): void => {
        const hb = log.habits[i];
        if (!hb) return;
        read.textContent = `${hb.name}, ${said(day)}${day === today ? " (today)" : ""}: ${hb.days.has(day) ? "done" : "not done"}`;
        for (const r of Array.from(list.querySelectorAll(".is-at"))) r.classList.remove("is-at");
        if (focus) list.querySelector(`svg[data-i="${i}"] [data-day="${day}"]`)?.classList.add("is-at");
      };
      const at = new Map<number, number>();
      list.addEventListener("pointerover", (e) => {
        const t = e.target as Element | null;
        const day = t?.getAttribute?.("data-day");
        const svg = t?.closest?.("svg[data-i]");
        if (day && svg) readDay(Number(svg.getAttribute("data-i")), Number(day), false);
      });
      list.addEventListener("focusin", (e) => {
        const svg = (e.target as Element | null)?.closest?.("svg[data-i]");
        if (svg) {
          const i = Number(svg.getAttribute("data-i"));
          readDay(i, at.get(i) ?? end, true);
        }
      });
      list.addEventListener("focusout", () => {
        for (const r of Array.from(list.querySelectorAll(".is-at"))) r.classList.remove("is-at");
      });
      list.addEventListener("keydown", (e) => {
        const svg = (e.target as Element | null)?.closest?.("svg[data-i]");
        if (!svg) return;
        const i = Number(svg.getAttribute("data-i"));
        const k = (e as KeyboardEvent).key;
        const cur = at.get(i) ?? end;
        const next = k === "ArrowLeft" ? cur - 1 : k === "ArrowRight" ? cur + 1 : k === "Home" ? first : k === "End" ? end : null;
        if (next === null) return;
        e.preventDefault();
        const day = Math.max(first, Math.min(end, next));
        at.set(i, day);
        readDay(i, day, true);
      });

      const toggle = async (i: number): Promise<void> => {
        const hb = log.habits[i];
        if (!edits || !hb) return;
        const done = !hb.days.has(today);
        const refocus = (): void => (list.querySelector(`button[data-i="${i}"]`) as HTMLElement | null)?.focus();
        const inList = list.contains(doc.activeElement);
        const flip = (on: boolean): void => {
          if (on) hb.days.add(today);
          else hb.days.delete(today);
          draw();
          if (inList) refocus();
        };
        flip(done);
        // Said now, not when the edit lands: by then the reader may be on a day's read-out.
        read.textContent = `${hb.name}: ${done ? "done today" : "not done today"}.`;
        const next = toggled(body, hb.name, today, done);
        const ok = next !== body && (await propose(edits, element, body, next, ctx?.root));
        if (ok) {
          body = next;
          bodies.set(element, body);
          return;
        }
        flip(!done);
        read.textContent = "The text changed since these habits were drawn; try again.";
      };
      // One tick at a time: a second click waits for the first edit, so it works on the text
      // that edit left and the two cannot finish out of order.
      let queue: Promise<void> = Promise.resolve();
      list.addEventListener("click", (e) => {
        const b = (e.target as Element | null)?.closest?.("button.selfp-habit-tick");
        if (!b) return;
        const i = Number(b.getAttribute("data-i"));
        queue = queue.then(() => toggle(i)).catch(() => undefined);
      });
      draw();
      // Days that do not end today say which they are.
      const shown = end === today ? `The last ${span} days.` : `These are ${until()}, the last day written.`;
      read.textContent = !edits ? shown : end === today ? "Tick a habit to mark today done." : `${shown} Tick a habit to mark today done.`;
      fig.append(list, read);
      element.replaceChildren(fig);
    },
  };
}

/** Writes the block's new text through the host (one undo step). */
async function propose(edits: EditHost, element: Element, src: string, next: string, root?: ParentNode): Promise<boolean> {
  const text = await edits.read(element, null);
  if (text === null) return false;
  const scope = root ?? element.ownerDocument;
  const twins = Array.from(scope.querySelectorAll('[data-self-plugin="habit"]')).filter((e) => (bodies.get(e) ?? e.textContent) === src);
  const block = locate(text, src, Math.max(0, twins.indexOf(element)));
  if (!block) return false;
  const old = text.slice(block.from, block.to);
  // The file's own line ends.
  const insert = old.includes("\r\n") ? next.replace(/\r?\n/g, "\r\n") : next;
  const from = utf8(text.slice(0, block.from));
  const to = utf8(text.slice(0, block.to));
  return edits.propose(element, { file: null, within: [from, to], changes: [{ from, to, insert, expect: old }], label: "Habit" });
}
