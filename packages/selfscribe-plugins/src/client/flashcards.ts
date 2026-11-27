/**
 * `flashcards` (v1.5, spaced repetition v1.7): a deck to study. One card per line,
 * `question :: answer` (or `question | answer`); a line starting with `#` names the deck.
 *
 * Where the document can be changed, the deck opens in review: it shows the cards that are due
 * today and a few new ones (`new: 10` a day, or the plugin setting), the reader flips each one
 * and grades it Again, Hard, Good or Easy, and the next date is written at the end of that
 * card's line, as one undo step:
 *
 *   Portugal :: Lisbon  ~ 2026-10-04 6d
 *   Norway :: Oslo  ~ 2026-10-12 14d 230%
 *
 * `~`, the date the card is next due, the interval in days, and the ease when it is not the
 * usual 250%. The scheduling is SM-2 as Anki uses it (four grades, an ease that starts at 250%
 * and never falls below 130%); see `schedule`. A card without `~` is new. Editing or deleting
 * the suffix by hand is fine: it is only a note of when to see the card again.
 *
 * Where the output is read-only (a static page, an export), the deck is the practice deck it
 * always was: flip a card, say whether you knew it, and go through the missed ones again.
 */

import type { ClientPlugin, EditHost, HydrateContext, SourceChange } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { editsFor, errorCard, h, prepare, sourceOf } from "./dom.js";
import { dayOf, isoOf, localDay } from "./habit.js";
import { locate } from "./poll.js";

/** When a card is next due: day number, interval in days (0 while it is being learned), ease in percent. */
export interface Sched {
  due: number;
  ivl: number;
  ease: number;
}

export interface Card {
  q: string;
  a: string;
  /** 0-based line in the block. */
  line: number;
  /** Its schedule, or null for a card never reviewed. */
  sched: Sched | null;
}

export interface Deck {
  title: string;
  cards: Card[];
  /** New cards a day, from `new: N`; null for the setting. */
  newPerDay: number | null;
}

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type Grade = 1 | 2 | 3 | 4;

export const EASE = 250;
const MIN_EASE = 130;
const MAX_IVL = 36500;

/** The schedule suffix at the end of a card's line: `  ~ 2026-10-04 6d 230%`. */
const SUFFIX = /\s+~\s*(\d{4}-\d{1,2}-\d{1,2})(?:\s+(\d{1,5})d)?(?:\s+(\d{2,4})%)?\s*$/;

/** A card line's schedule, and the line without it; null schedule when there is none. */
export function readSuffix(line: string): { rest: string; sched: Sched | null } {
  const m = SUFFIX.exec(line);
  const due = m ? dayOf(m[1] ?? "") : null;
  if (!m || due === null) return { rest: line, sched: null };
  const ivl = m[2] === undefined ? 1 : Number(m[2]);
  const ease = m[3] === undefined ? EASE : Math.max(MIN_EASE, Number(m[3]));
  return { rest: line.slice(0, m.index), sched: { due, ivl, ease } };
}

/** The suffix for a schedule: `~ 2026-10-04 6d`, with the ease only when it is not 250%. */
export function suffixOf(s: Sched): string {
  return `~ ${isoOf(s.due)} ${s.ivl}d${s.ease === EASE ? "" : ` ${s.ease}%`}`;
}

/** The card line with its schedule written (or rewritten) at the end, two spaces before `~`. */
export function withSchedule(line: string, s: Sched): string {
  return `${readSuffix(line).rest.replace(/\s+$/, "")}  ${suffixOf(s)}`;
}

/** The cards, the deck's name and its `new:` setting of a block's text. */
export function parseDeck(text: string): Deck {
  const deck: Deck = { title: "", cards: [], newPerDay: null };
  text.split(/\r?\n/).forEach((raw, line) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("#")) {
      deck.title ||= trimmed.replace(/^#+\s*/, "");
      return;
    }
    const n = /^new\s*:\s*(\d{1,4})$/i.exec(trimmed);
    if (n) {
      deck.newPerDay = Number(n[1]);
      return;
    }
    const { rest, sched } = readSuffix(trimmed);
    const m = /^(.*?)\s*(?:::|\s\|\s)\s*(.+)$/.exec(rest.trim());
    if (m && m[1]) deck.cards.push({ q: m[1], a: m[2] ?? "", line, sched });
  });
  return deck;
}

/**
 * The next schedule of a card graded `grade` on `today` (SM-2 as Anki uses it, without the
 * random fuzz, so the same review always gives the same date):
 * - a new card, or one being learned (interval 0): Again keeps it for today, Hard and Good
 *   bring it back tomorrow, Easy in four days;
 * - a card already learned, with interval I and ease E: Again sends it back to learning and
 *   lowers E by 20 points; Hard gives I × 1.2 and lowers E by 15; Good gives I × E; Easy gives
 *   I × E × 1.3 and raises E by 15. Each step is at least a day longer than the last.
 */
export function schedule(s: Sched | null, grade: Grade, today: number): Sched {
  const ease = s?.ease ?? EASE;
  let ivl: number;
  let next = ease;
  if (!s || s.ivl <= 0) {
    ivl = grade === 1 ? 0 : grade === 4 ? 4 : 1;
  } else {
    const i = s.ivl;
    if (grade === 1) {
      ivl = 0;
      next = ease - 20;
    } else if (grade === 2) {
      ivl = Math.max(i + 1, Math.round(i * 1.2));
      next = ease - 15;
    } else if (grade === 3) {
      ivl = Math.max(i + 1, Math.round((i * ease) / 100));
    } else {
      ivl = Math.max(i + 2, Math.round((i * ease * 1.3) / 100));
      next = ease + 15;
    }
  }
  ivl = Math.min(MAX_IVL, ivl);
  return { due: today + ivl, ivl, ease: Math.max(MIN_EASE, next) };
}

/** Whether a card is due on `today` (a new card is not "due", it is new). */
export const isDue = (c: Card, today: number): boolean => c.sched !== null && c.sched.due <= today;
/** Learned: reviewed at least once and out of the learning steps. */
export const isLearned = (c: Card): boolean => c.sched !== null && c.sched.ivl >= 1;

/**
 * The cards to review on `today`, in order: the due ones (oldest first, then as written),
 * then up to `fresh` new ones in the order they are written.
 */
export function reviewQueue(cards: readonly Card[], today: number, fresh: number): number[] {
  const due = cards
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => isDue(c, today))
    .sort((x, y) => (x.c.sched?.due ?? 0) - (y.c.sched?.due ?? 0) || x.i - y.i)
    .map(({ i }) => i);
  const news = cards
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.sched === null)
    .slice(0, Math.max(0, fresh))
    .map(({ i }) => i);
  return [...due, ...news];
}

/** "now", "1d", "6d", "3mo", "1.2y": how long until a card comes back. */
export function spanText(days: number): string {
  if (days <= 0) return "now";
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${Math.round((days / 365) * 10) / 10}y`;
}

const utf8 = (t: string) => new TextEncoder().encode(t).length;

/** The change writing `s` into line `lineNo` of the block at `[from, to)` of `text`, in UTF-8 bytes. */
export function scheduleChange(text: string, block: { from: number; to: number }, lineNo: number, s: Sched): SourceChange | null {
  let start = block.from;
  for (let i = 0; i < lineNo; i++) {
    const nl = text.indexOf("\n", start);
    if (nl < 0 || nl >= block.to) return null;
    start = nl + 1;
  }
  let end = text.indexOf("\n", start);
  if (end < 0 || end > block.to) end = block.to;
  if (text[end - 1] === "\r") end--;
  const old = text.slice(start, end);
  const next = withSchedule(old, s);
  if (next === old) return null;
  return { from: utf8(text.slice(0, start)), to: utf8(text.slice(0, end)), insert: next, expect: old };
}

/** Every deck's own text, kept after drawing replaces it, to find which one in a document it is. */
const bodies = new WeakMap<Element, string>();
/** New cards brought in today, per deck, while the page is open (so a redraw does not bring in more). */
const introduced = new Map<string, { day: number; n: number }>();

export interface FlashcardsOptions {
  /** The reader's date; the clock by default (tests pass a fixed one). */
  now?: () => Date;
}

const GRADES: { g: Grade; label: string; cls: string }[] = [
  { g: 1, label: "Again", cls: "is-again" },
  { g: 2, label: "Hard", cls: "is-hard" },
  { g: 3, label: "Good", cls: "is-good" },
  { g: 4, label: "Easy", cls: "is-easy" },
];

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The deck whose card had the focus when a grade was written, for the drawing that follows. */
let focusKept: { key: string; until: number } | null = null;
/** Per deck: the card it shows in a review, and whether that card is turned over. */
const shown = new Map<string, { q: string | null; flipped: boolean }>();

export function createFlashcardsClient(settings: PluginSettings = {}, options: FlashcardsOptions = {}): ClientPlugin {
  return {
    name: "flashcards",
    hydrate(element, ctx: HydrateContext) {
      const doc = prepare(element, "flashcards");
      const src = bodies.get(element) ?? sourceOf(element);
      bodies.set(element, src);
      let body = src;
      const deck = parseDeck(src);
      const { title, cards } = deck;
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (cards.length === 0) {
        element.replaceChildren(errorCard(doc, "Flashcards", "Write one card per line: a question, then :: and the answer.", src));
        return;
      }
      const edits: EditHost | undefined = editsFor(element, ctx);
      const today = localDay(options.now?.() ?? new Date());
      const setting = Number(settings["new"] ?? 10);
      const perDay = deck.newPerDay ?? (Number.isInteger(setting) && setting >= 0 ? setting : 10);
      const key = `${title}\u0000${cards.map((c) => c.q).join("\u0000")}`;
      const seen = introduced.get(key);
      const already = seen && seen.day === today ? seen.n : 0;

      const root = h(doc, "div", { class: "selfp-fc-root" });
      const head = h(doc, "div", { class: "selfp-fc-head" });
      const card = h(doc, "button", { type: "button", class: "selfp-fc-card", "aria-live": "polite" });
      const face = h(doc, "span", { class: "selfp-fc-face" });
      const hint = h(doc, "span", { class: "selfp-fc-hint" });
      card.append(face, hint);
      const bar = h(doc, "div", { class: "selfp-fc-bar" });
      const live = h(doc, "div", { class: "selfp-sr-only", role: "status", "aria-live": "polite" });

      // ---------------------------------------------------------------- practice (every card, nothing written)
      let mode: "review" | "practice" = edits ? "review" : "practice";
      let queue = cards.map((_, i) => i);
      let at = 0;
      let flipped = false;
      let known = 0;
      let missed: number[] = [];
      let busy = false;
      const again = h(doc, "button", { type: "button", class: "selfp-btn selfp-button selfp-fc-again" }, "Missed it");
      const got = h(doc, "button", { type: "button", class: "selfp-btn selfp-button selfp-fc-got" }, "Knew it");
      const shuffle = h(doc, "button", { type: "button", class: "selfp-btn selfp-button selfp-fc-shuffle" }, "Shuffle");
      const toReview = h(doc, "button", { type: "button", class: "selfp-btn selfp-button selfp-fc-mode" }, "Review due cards");
      const toPractice = h(doc, "button", { type: "button", class: "selfp-btn selfp-button selfp-fc-mode" }, "Practise all");
      const grades = GRADES.map(({ g, label, cls }) => h(doc, "button", { type: "button", class: `selfp-btn selfp-button selfp-fc-grade ${cls}`, "data-grade": g, "aria-keyshortcuts": String(g) }, h(doc, "span", { class: "selfp-fc-grade-label" }, label), h(doc, "span", { class: "selfp-fc-grade-next" })));

      // ---------------------------------------------------------------- review (due cards, dates written back)
      let fresh = Math.max(0, perDay - already);
      let rq: number[] = [];
      let rAt = 0;
      const startReview = (): void => {
        rq = reviewQueue(cards, today, fresh);
        rAt = 0;
        flipped = false;
      };
      startReview();

      const counts = (): string => {
        const due = cards.filter((c) => isDue(c, today)).length;
        const news = Math.min(fresh, cards.filter((c) => c.sched === null).length);
        const learned = cards.filter(isLearned).length;
        return `${due + news} due today, ${learned} learned`;
      };

      // The page draws a deck anew whenever its text changes (a grade writes a date) and when it
      // scrolls back into view. A card turned over just before that stays turned over: without
      // this, Space pressed right after a grade showed the answer and then hid it again.
      const turned = shown.get(key);
      if (mode === "review" && turned?.flipped && turned.q === cards[rq[rAt] ?? -1]?.q) flipped = true;

      const draw = (): void => {
        shown.set(key, { q: mode === "review" ? (cards[rq[rAt] ?? -1]?.q ?? null) : null, flipped });
        const name = h(doc, "span", { class: "selfp-fc-title" }, title || "Flashcards");
        root.classList.toggle("is-review", mode === "review");
        if (mode === "review") {
          const n = rq[rAt];
          head.replaceChildren(name, h(doc, "span", { class: "selfp-fc-count" }, counts()));
          bar.replaceChildren(toPractice, ...grades);
          if (n === undefined) {
            const next = cards.map((c) => c.sched?.due).filter((d): d is number => d !== undefined && d > today);
            const soonest = next.length ? Math.min(...next) : null;
            face.textContent = "Nothing more to review today.";
            hint.textContent = soonest !== null ? `The next card is due ${isoOf(soonest)}.` : "Every card has been seen; new ones come tomorrow.";
            card.classList.remove("is-flipped");
            card.setAttribute("aria-disabled", "true");
            for (const b of grades) b.hidden = true;
            return;
          }
          card.removeAttribute("aria-disabled");
          const c = cards[n] as Card;
          face.textContent = flipped ? c.a : c.q;
          hint.textContent = flipped ? "How well did you know it? Press 1 to 4." : `${c.sched === null ? "New card. " : ""}Click or press Space to see the answer`;
          card.classList.toggle("is-flipped", flipped);
          grades.forEach((b, i) => {
            const g = (i + 1) as Grade;
            const s = schedule(c.sched, g, today);
            b.hidden = !flipped;
            (b.querySelector(".selfp-fc-grade-next") as HTMLElement).textContent = spanText(s.ivl);
            b.setAttribute("aria-label", `${GRADES[i]?.label}: ${s.ivl === 0 ? "again today" : `next in ${plural(s.ivl, "day")}`}`);
            (b as HTMLButtonElement).disabled = busy;
          });
          return;
        }
        const n = queue[at];
        head.replaceChildren(name, h(doc, "span", { class: "selfp-fc-count" }, n === undefined ? `${known} of ${cards.length} known` : `${at + 1} / ${queue.length} · ${known} known`));
        bar.replaceChildren(...(edits ? [toReview] : []), shuffle, again, got);
        card.removeAttribute("aria-disabled");
        if (n === undefined) {
          face.textContent = missed.length ? `Round done: ${missed.length} to go again.` : `All ${cards.length} known. Well done!`;
          hint.textContent = missed.length ? "Click to go through them again" : "Click to start over";
          card.classList.remove("is-flipped");
          again.hidden = true;
          got.hidden = true;
          return;
        }
        const c = cards[n] as Card;
        face.textContent = flipped ? c.a : c.q;
        hint.textContent = flipped ? "Did you know it?" : "Click or press Space to see the answer";
        card.classList.toggle("is-flipped", flipped);
        again.hidden = !flipped;
        got.hidden = !flipped;
      };

      const next = (knew: boolean): void => {
        const n = queue[at];
        if (n === undefined) return;
        if (knew) known++;
        else missed.push(n);
        at++;
        flipped = false;
        draw();
      };

      // The focus stays on the card after a grade. The grade is written into the document, the
      // page then draws this deck anew, and the new card takes the focus the old one had (it was
      // lost before, so Space and 1 to 4 did nothing until the card was clicked again).
      const refocus = (inside: boolean): void => {
        if (!inside) return;
        card.focus();
        focusKept = { key, until: Date.now() + 2000 };
      };

      const grade = async (g: Grade): Promise<void> => {
        const n = rq[rAt];
        const c = n === undefined ? undefined : cards[n];
        if (!edits || !c || !flipped || busy) return;
        const inside = root.contains(doc.activeElement);
        const s = schedule(c.sched, g, today);
        busy = true;
        draw();
        const ok = await propose(edits, element, body, c.line, s, ctx?.root);
        busy = false;
        if (!ok) {
          live.textContent = "The text changed since this deck was drawn; try again.";
          draw();
          hint.textContent = live.textContent;
          refocus(inside);
          return;
        }
        const lines = body.split("\n");
        lines[c.line] = withSchedule(lines[c.line] ?? "", s);
        body = lines.join("\n");
        bodies.set(element, body);
        if (c.sched === null) {
          fresh = Math.max(0, fresh - 1);
          const was = introduced.get(key);
          introduced.set(key, { day: today, n: (was && was.day === today ? was.n : 0) + 1 });
        }
        c.sched = s;
        // Again: the card comes round once more before the review ends.
        if (s.ivl === 0) rq.push(n as number);
        rAt++;
        flipped = false;
        live.textContent = `${GRADES[g - 1]?.label}. ${s.ivl === 0 ? "You will see it again today." : `Next on ${isoOf(s.due)}.`}`;
        draw();
        refocus(inside);
      };

      card.addEventListener("click", () => {
        if (mode === "review") {
          if (rq[rAt] === undefined || busy) return;
          flipped = !flipped;
        } else if (queue[at] === undefined) {
          queue = missed.length ? missed : cards.map((_, i) => i);
          if (!missed.length) known = 0;
          missed = [];
          at = 0;
        } else flipped = !flipped;
        draw();
      });
      for (const b of grades) b.addEventListener("click", () => void grade(Number(b.getAttribute("data-grade")) as Grade));
      again.addEventListener("click", () => next(false));
      got.addEventListener("click", () => next(true));
      toPractice.addEventListener("click", () => {
        mode = "practice";
        queue = cards.map((_, i) => i);
        at = 0;
        known = 0;
        missed = [];
        flipped = false;
        draw();
      });
      toReview.addEventListener("click", () => {
        mode = "review";
        startReview();
        draw();
      });
      shuffle.addEventListener("click", () => {
        queue = queue.slice(at).concat(queue.slice(0, at));
        for (let i = queue.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [queue[i], queue[j]] = [queue[j] as number, queue[i] as number];
        }
        at = 0;
        flipped = false;
        draw();
      });
      root.addEventListener("keydown", (e) => {
        const k = (e as KeyboardEvent).key;
        const ev = e as KeyboardEvent;
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (mode === "review") {
          if (flipped && /^[1-4]$/.test(k)) void grade(Number(k) as Grade);
          // Space on the card (a button) flips it already; elsewhere in the deck it does too.
          else if (k === " " && (e.target as Element | null)?.tagName !== "BUTTON" && rq[rAt] !== undefined && !busy) {
            flipped = !flipped;
            draw();
          } else return;
        } else if (k === "ArrowRight" && flipped) next(true);
        else if (k === "ArrowLeft" && flipped) next(false);
        else return;
        e.preventDefault();
      });
      root.append(head, card, bar, live);
      draw();
      element.replaceChildren(root);
      if (focusKept && focusKept.key === key && focusKept.until > Date.now()) {
        const take = (): boolean => {
          const active = doc.activeElement;
          if (!card.isConnected || (active && active !== doc.body && active.isConnected)) return false;
          card.focus({ preventScroll: true });
          focusKept = null;
          return true;
        };
        // Drawn off the page first, some hosts put the deck in a moment later.
        if (!take()) doc.defaultView?.requestAnimationFrame(() => void take());
      }
    },
  };
}

/** Writes a card's next date into the document through the host (one undo step). */
async function propose(edits: EditHost, element: Element, src: string, line: number, s: Sched, root?: ParentNode): Promise<boolean> {
  const text = await edits.read(element, null);
  if (text === null) return false;
  // Which of the decks with this very text it is, counting from the top of the page.
  const scope = root ?? element.ownerDocument;
  const twins = Array.from(scope.querySelectorAll('[data-self-plugin="flashcards"]')).filter((e) => (bodies.get(e) ?? e.textContent) === src);
  const block = locate(text, src, Math.max(0, twins.indexOf(element)));
  if (!block) return false;
  const change = scheduleChange(text, block, line, s);
  if (!change) return false;
  return edits.propose(element, { file: null, within: [utf8(text.slice(0, block.from)), utf8(text.slice(0, block.to))], changes: [change], label: "Review card" });
}
