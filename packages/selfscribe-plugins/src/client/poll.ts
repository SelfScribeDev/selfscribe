/**
 * `poll` (v1.7): a question and its options, drawn as bars with counts and shares. The first
 * line is the question; each option is `- Text`, with its votes written after it as tally
 * marks (`- Tea |||`) or a number (`- Tea (3)`):
 *
 *   Where shall we eat on Friday?
 *   - The harbour café |||
 *   - Noodle bar (2)
 *   - Bring our own
 *
 * Each reader has one vote. Clicking an option adds it by changing that line of the text (one
 * undo step), so the document stays the record and reads the same without the plugin; clicking
 * another option moves it there, and clicking it again takes it back. The page remembers whose
 * vote is whose only while it is open: a count of hands is typed into the text. Where the output
 * is read-only (a gallery, a static page), the bars show without buttons.
 */

import type { ClientPlugin, EditHost, HydrateContext, SourceChange } from "selfscribe/client";
import { editsFor, errorCard, h, prepare, sourceOf } from "./dom.js";

export interface PollOption {
  text: string;
  votes: number;
  /** How the votes are written: tally marks, a number, or not yet. */
  style: "tally" | "number" | "none";
  /** 0-based line in the block. */
  line: number;
}

export interface Poll {
  question: string;
  options: PollOption[];
}

const OPTION = /^\s*[-*+]\s+(.*?)\s*$/;

/** One option line: its text and votes. */
function readOption(rest: string): Omit<PollOption, "line"> {
  const num = /^(.*?)\s*\((\d+)\)$/.exec(rest);
  if (num) return { text: num[1] ?? "", votes: Number(num[2]), style: "number" };
  const tally = /^(.*?)\s+([|\s]*\|)$/.exec(rest);
  if (tally && tally[1]) return { text: tally[1], votes: (tally[2] ?? "").replace(/\s/g, "").length, style: "tally" };
  return { text: rest, votes: 0, style: "none" };
}

/** The question and options of a poll block. */
export function parsePoll(text: string): Poll {
  const poll: Poll = { question: "", options: [] };
  text.split(/\r?\n/).forEach((raw, line) => {
    const m = OPTION.exec(raw);
    if (m) {
      const o = readOption(m[1] ?? "");
      if (o.text) poll.options.push({ ...o, line });
    } else if (!poll.question && raw.trim()) poll.question = raw.trim().replace(/^#+\s*/, "");
  });
  return poll;
}

/** Tally marks for `n`, in groups of five: `||||| ||`. */
export function tally(n: number): string {
  const groups: string[] = [];
  for (let left = n; left > 0; left -= 5) groups.push("|".repeat(Math.min(5, left)));
  return groups.join(" ");
}

/**
 * The option line with `delta` more votes (-1 takes one back), written in the style the poll
 * already uses. No tally marks left is the bare option; a number stays a number, `(0)`.
 */
export function withVotes(line: string, style: "tally" | "number", delta: number): string {
  const m = OPTION.exec(line);
  if (!m) return line;
  const lead = /^\s*/.exec(line)?.[0] ?? "";
  const bullet = /^\s*([-*+])/.exec(line)?.[1] ?? "-";
  const o = readOption(m[1] ?? "");
  const n = Math.max(0, o.votes + delta);
  const use = o.style === "none" ? style : o.style;
  if (use === "tally") return n ? `${lead}${bullet} ${o.text} ${tally(n)}` : `${lead}${bullet} ${o.text}`;
  return `${lead}${bullet} ${o.text} (${n})`;
}

/** The option line with one more vote. */
export const withVote = (line: string, style: "tally" | "number"): string => withVotes(line, style, 1);

/** A vote added (+1) to, or taken back (-1) from, the option on `line` (0-based, in the block). */
export interface VoteMove {
  line: number;
  delta: 1 | -1;
}

const utf8 = (t: string) => new TextEncoder().encode(t).length;

/**
 * Where the block whose body is `body` sits in the document `text` (the `nth` time that body
 * appears), as UTF-16 offsets. Line ends may differ (the page has `\n`, the file `\r\n`).
 */
export function locate(text: string, body: string, nth = 0): { from: number; to: number } | null {
  for (const b of [body, body.replace(/\r?\n/g, "\r\n")]) {
    let at = -1;
    for (let i = 0; i <= nth; i++) {
      at = text.indexOf(b, at + 1);
      if (at < 0) break;
    }
    if (at >= 0 && b) return { from: at, to: at + b.length };
  }
  return null;
}

/** Where line `lineNo` of the block at `[from, to)` of `text` starts and ends (its line end left out). */
function lineSpan(text: string, block: { from: number; to: number }, lineNo: number): { start: number; end: number } | null {
  let start = block.from;
  for (let i = 0; i < lineNo; i++) {
    const nl = text.indexOf("\n", start);
    if (nl < 0 || nl >= block.to) return null;
    start = nl + 1;
  }
  let end = text.indexOf("\n", start);
  if (end < 0 || end > block.to) end = block.to;
  if (text[end - 1] === "\r") end--;
  return { start, end };
}

/**
 * The change making `moves` in the block at `[from, to)` of `text`, in UTF-8 bytes: one change
 * from the first line it touches to the last, so a vote moved from one option to another is one
 * replacement the host checks as a whole.
 */
export function votesChange(text: string, block: { from: number; to: number }, moves: readonly VoteMove[], style: "tally" | "number"): SourceChange | null {
  const spans = moves.map((m) => ({ m, span: lineSpan(text, block, m.line) }));
  if (!spans.length || spans.some((s) => !s.span)) return null;
  const start = Math.min(...spans.map((s) => s.span!.start));
  const end = Math.max(...spans.map((s) => s.span!.end));
  let next = text.slice(start, end);
  // From the last line up, so the earlier offsets still hold.
  for (const { m, span } of [...spans].sort((a, b) => b.span!.start - a.span!.start)) {
    const a = span!.start - start;
    const b = span!.end - start;
    next = next.slice(0, a) + withVotes(next.slice(a, b), style, m.delta) + next.slice(b);
  }
  const old = text.slice(start, end);
  if (next === old) return null;
  return { from: utf8(text.slice(0, start)), to: utf8(text.slice(0, end)), insert: next, expect: old };
}

/** The change adding a vote to the option on `lineNo` of the block at `[from, to)` of `text`. */
export function voteChange(text: string, block: { from: number; to: number }, lineNo: number, style: "tally" | "number"): SourceChange | null {
  return votesChange(text, block, [{ line: lineNo, delta: 1 }], style);
}

/**
 * The option each poll's reader voted for, while the page is open: by the page, the question and
 * the options, so a poll drawn again (after the vote changed the text) still knows.
 */
const mine = new Map<string, string>();
const keyOf = (poll: Poll): string => [globalThis.location?.pathname ?? "", poll.question, ...poll.options.map((o) => o.text)].join("\n");

/** Every poll's own text, kept after drawing replaces it, to find which one in a document it is. */
const bodies = new WeakMap<Element, string>();

export function createPollClient(): ClientPlugin {
  return {
    name: "poll",
    hydrate(element, ctx: HydrateContext) {
      const doc = prepare(element, "poll");
      const src = bodies.get(element) ?? sourceOf(element);
      bodies.set(element, src);
      let body = src;
      const poll = parsePoll(src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (poll.options.length === 0) {
        element.replaceChildren(errorCard(doc, "Poll", "Write the question, then one option per line starting with - .", src));
        return;
      }
      const edits: EditHost | undefined = editsFor(element, ctx);
      const style: "tally" | "number" = poll.options.some((o) => o.style === "tally") ? "tally" : "number";
      const votes = poll.options.map((o) => o.votes);
      const root = h(doc, "figure", { class: "selfp-poll-root" });
      const list = h(doc, "ul", { class: "selfp-poll-list" });
      const foot = h(doc, "figcaption", { class: "selfp-poll-foot" });
      const live = h(doc, "div", { class: "selfp-sr-only", "aria-live": "polite" });
      const qid = `selfp-poll-${Math.random().toString(36).slice(2, 9)}`;
      if (poll.question) {
        root.appendChild(h(doc, "div", { class: "selfp-poll-q", id: qid }, poll.question));
        list.setAttribute("aria-labelledby", qid);
      }

      // This reader's vote, if the option still has one (an undo in the text may have taken it).
      const key = keyOf(poll);
      const had = mine.get(key);
      if (had !== undefined && !poll.options.some((o) => o.text === had && o.votes > 0)) mine.delete(key);
      const myIndex = (): number => poll.options.findIndex((o) => o.text === mine.get(key));
      let busy = false;

      const draw = (): void => {
        const total = votes.reduce((a, b) => a + b, 0);
        const top = Math.max(...votes);
        const my = edits ? myIndex() : -1;
        list.replaceChildren(
          ...poll.options.map((o, i) => {
            const n = votes[i] ?? 0;
            const pct = total ? Math.round((n / total) * 100) : 0;
            const inner = [
              h(doc, "span", { class: "selfp-poll-fill", style: `width:${total ? (n / total) * 100 : 0}%`, "aria-hidden": "true" }),
              h(doc, "span", { class: "selfp-poll-text" }, o.text),
              ...(i === my ? [h(doc, "span", { class: "selfp-poll-mine", "aria-hidden": "true" }, "Your vote")] : []),
              h(doc, "span", { class: "selfp-poll-n" }, `${n} · ${pct}%`),
            ];
            const label = `${o.text}: ${n} ${n === 1 ? "vote" : "votes"}, ${pct}%`;
            const cls = `selfp-poll-opt${n > 0 && n === top ? " is-top" : ""}${i === my ? " is-mine" : ""}`;
            const act = i === my ? "Your vote: take it back" : my >= 0 ? "Move your vote here" : "Vote for this";
            const item = edits
              ? h(doc, "button", { type: "button", class: cls, "data-i": i, "aria-pressed": String(i === my), "aria-label": `${label}. ${act}` }, ...inner)
              : h(doc, "div", { class: cls, role: "img", "aria-label": label }, ...inner);
            return h(doc, "li", {}, item);
          }),
        );
        const hint = !edits ? "" : my >= 0 ? " · click your vote again to take it back, or another option to move it" : " · click an option to vote";
        foot.textContent = `${total} ${total === 1 ? "vote" : "votes"}${hint}`;
      };

      const vote = async (i: number): Promise<void> => {
        if (!edits || busy) return;
        const o = poll.options[i];
        if (!o) return;
        const my = myIndex();
        const was = poll.options[my];
        // Again on your own vote takes it back; another option moves it; else it is added.
        const moves: VoteMove[] = my === i ? [{ line: o.line, delta: -1 }] : was ? [{ line: was.line, delta: -1 }, { line: o.line, delta: 1 }] : [{ line: o.line, delta: 1 }];
        const said = my === i ? `Vote taken back from ${o.text}.` : was ? `Vote moved from ${was.text} to ${o.text}.` : `Vote added to ${o.text}.`;
        const refocus = (): void => {
          if (list.contains(doc.activeElement)) (list.querySelector(`[data-i="${i}"]`) as HTMLElement | null)?.focus();
        };
        const apply = (sign: 1 | -1): void => {
          for (const m of moves) {
            const at = poll.options.findIndex((x) => x.line === m.line);
            votes[at] = Math.max(0, (votes[at] ?? 0) + sign * m.delta);
          }
        };
        const before = mine.get(key);
        busy = true;
        apply(1);
        if (my === i) mine.delete(key);
        else mine.set(key, o.text);
        draw();
        refocus();
        const ok = await propose(edits, element, body, moves, style, ctx?.root);
        busy = false;
        if (ok) {
          // The text now has the change: a click before the page is drawn again finds it.
          const lines = body.split("\n");
          for (const m of moves) lines[m.line] = withVotes(lines[m.line] ?? "", style, m.delta);
          body = lines.join("\n");
          bodies.set(element, body);
          live.textContent = said;
          return;
        }
        apply(-1);
        if (before === undefined) mine.delete(key);
        else mine.set(key, before);
        draw();
        refocus();
        live.textContent = "The text changed since this poll was drawn; try again.";
        foot.textContent = live.textContent;
      };
      list.addEventListener("click", (e) => {
        const b = (e.target as Element | null)?.closest?.("button.selfp-poll-opt");
        if (b) void vote(Number(b.getAttribute("data-i")));
      });
      draw();
      root.append(list, foot, live);
      element.replaceChildren(root);
    },
  };
}

/** Writes a vote (added, moved or taken back) into the document through the host (one undo step). */
async function propose(edits: EditHost, element: Element, src: string, moves: readonly VoteMove[], style: "tally" | "number", root?: ParentNode): Promise<boolean> {
  const text = await edits.read(element, null);
  if (text === null) return false;
  // Which of the polls with this very text it is, counting from the top of the page.
  const scope = root ?? element.ownerDocument;
  const twins = Array.from(scope.querySelectorAll('[data-self-plugin="poll"]')).filter((e) => (bodies.get(e) ?? e.textContent) === src);
  const block = locate(text, src, Math.max(0, twins.indexOf(element)));
  if (!block) return false;
  const change = votesChange(text, block, moves, style);
  if (!change) return false;
  return edits.propose(element, { file: null, within: [utf8(text.slice(0, block.from)), utf8(text.slice(0, block.to))], changes: [change], label: "Vote" });
}
