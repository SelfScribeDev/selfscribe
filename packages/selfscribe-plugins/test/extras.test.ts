// @vitest-environment happy-dom
// Track C client halves (D92): callouts, tabs, spoilers, timelines, events, media, chess and
// the cross-reference previews.

import { afterEach, describe, expect, it } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { createCalloutClient, parseKind } from "../src/client/callout.js";
import { createTabsClient } from "../src/client/tabs.js";
import { createSpoilerClient } from "../src/client/spoiler.js";
import { createTimelineClient, parseTimeline, prettyDate } from "../src/client/timeline.js";
import { createEventsClient, parseEvents } from "../src/client/events.js";
import { createMediaClient, parseMedia } from "../src/client/media.js";
import { createChessClient } from "../src/client/chess.js";
import { applySan, legalMoves, parseFen, parseGame, START_FEN } from "../src/client/chess-rules.js";
import { createPeekClient, hidePeek } from "../src/client/peek.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };

function html(markup: string): HTMLElement {
  document.body.innerHTML = markup;
  return document.body;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("callout", () => {
  it("reads kinds, folds and titles", () => {
    expect(parseKind("warning Back up first")).toMatchObject({ key: "warning", fold: null, title: "Back up first" });
    expect(parseKind("tip-")).toMatchObject({ key: "tip", fold: "closed", title: "" });
    expect(parseKind("custom+ Hi").kind.label).toBe("Custom");
  });

  it("draws a block callout with an icon and a foldable head", async () => {
    const root = html('<div kind="question- Why?" data-self-plugin="callout"><p>Because.</p></div>');
    const el = root.firstElementChild!;
    await createCalloutClient().hydrate(el, ctx);
    expect(el.classList.contains("selfp-callout-question")).toBe(true);
    const head = el.querySelector("button.selfp-callout-head")!;
    expect(head.textContent).toBe("Why?");
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect((el.querySelector(".selfp-callout-body") as HTMLElement).hidden).toBe(true);
    (head as HTMLElement).click();
    expect(head.getAttribute("aria-expanded")).toBe("true");
  });

  it("turns a GitHub alert quote into a callout", async () => {
    const root = html('<blockquote><div data-self-plugin="callout">NOTE</div><p>Hello</p></blockquote>');
    const marker = root.querySelector("[data-self-plugin]")!;
    await createCalloutClient().hydrate(marker, ctx);
    const quote = root.querySelector("blockquote")!;
    expect(quote.classList.contains("selfp-callout-note")).toBe(true);
    expect(quote.querySelector(".selfp-callout-title")?.textContent).toBe("Note");
    expect(quote.querySelector(".selfp-callout-body p")?.textContent).toBe("Hello");
    expect(marker.isConnected).toBe(true);
  });
});

describe("tabs", () => {
  it("builds one tab set from grouped tabs, and keyboard moves between them", async () => {
    const root = html('<div><div label="JS" data-self-plugin="tab"><p>js</p></div><div label="Py" data-self-plugin="tab"><p>py</p></div></div>');
    const plugin = createTabsClient();
    for (const el of Array.from(root.querySelectorAll("[data-self-plugin]"))) await plugin.hydrate(el, ctx);
    const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>(".selfp-tab"));
    expect(tabs.map((t) => t.textContent)).toEqual(["JS", "Py"]);
    const panels = Array.from(root.querySelectorAll<HTMLElement>(".selfp-tabpanel"));
    expect(panels.map((p) => p.hidden)).toEqual([false, true]);
    tabs[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(panels.map((p) => p.hidden)).toEqual([true, false]);
    expect(root.querySelectorAll(".selfp-tablist")).toHaveLength(1);
  });

  it("a lone tab without a group gets its own set", async () => {
    const root = html('<div class="self-block"><div label="Only" data-self-plugin="tab">x</div></div>');
    await createTabsClient().hydrate(root.querySelector("[data-self-plugin]")!, ctx);
    expect(root.querySelector(".self-block")!.classList.contains("selfp-tabs")).toBe(false);
    expect(root.querySelector(".selfp-tabs .selfp-tab")?.textContent).toBe("Only");
  });
});

describe("spoiler", () => {
  it("reveals on click and on Enter", async () => {
    const root = html('<p>It was <span data-self-plugin="spoiler">the gardener</span>.</p>');
    const el = root.querySelector("span")!;
    await createSpoilerClient().hydrate(el, ctx);
    expect(el.getAttribute("aria-pressed")).toBe("false");
    el.click();
    expect(el.getAttribute("aria-pressed")).toBe("true");
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(el.getAttribute("aria-pressed")).toBe("false");
    expect(el.textContent).toBe("the gardener");
  });
});

describe("timeline", () => {
  it("parses states, separators and options", () => {
    const t = parseTimeline("title: Plan\nlayout: alternate\n[x] 2025-06 | v1.0 | first\n[>] 2026-09: v1.3 - search\n[ ] 2027 | v2.0\nloose line");
    expect(t.title).toBe("Plan");
    expect(t.layout).toBe("alternate");
    expect(t.items.map((i) => [i.state, i.date, i.title, i.details])).toEqual([
      ["done", "2025-06", "v1.0", "first"],
      ["current", "2026-09", "v1.3", "search"],
      ["planned", "2027", "v2.0", ""],
      ["none", "", "loose line", ""],
    ]);
    expect(prettyDate("2026-09-14")).toBe("14 September 2026");
    expect(prettyDate("Q3")).toBe("Q3");
  });

  it("draws milestones as text", async () => {
    const root = html('<div data-self-plugin="timeline">[>] 2026 | &lt;b&gt;Now&lt;/b&gt;</div>');
    const el = root.firstElementChild!;
    await createTimelineClient().hydrate(el, ctx);
    expect(el.querySelector(".selfp-tl-current .selfp-tl-head")?.textContent).toBe("<b>Now</b>");
    expect(el.querySelector("b")).toBeNull();
  });
});

describe("events", () => {
  it("parses dates, times, ranges and places, and reports undated lines", () => {
    const c = parseEvents("view: month\n2026-09-30 18:30 Launch @ Rooftop\n2026-09-14 10:00-11:30 Kick-off\n2026-10-02..2026-10-04 Retreat @ Lake\n2026-02-30 Bad date\nNo date here");
    expect(c.view).toBe("month");
    expect(c.events.map((e) => [e.start, e.end, e.time, e.title, e.place])).toEqual([
      ["2026-09-14", "2026-09-14", "10:00-11:30", "Kick-off", ""],
      ["2026-09-30", "2026-09-30", "18:30", "Launch", "Rooftop"],
      ["2026-10-02", "2026-10-04", "", "Retreat", "Lake"],
    ]);
    expect(c.bad.map((b) => b[0])).toEqual([5, 6]);
  });

  it("draws an agenda that marks the next event, and month grids", async () => {
    const root = html('<div data-self-plugin="events">2026-09-01 Past\n2026-09-20 Future\n2026-09-25 Later</div>');
    const el = root.firstElementChild!;
    await createEventsClient({}, () => "2026-09-12").hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-ev-past")).toHaveLength(1);
    expect(el.querySelector(".selfp-ev-next .selfp-ev-title")?.textContent).toBe("Future");
    expect(el.querySelector(".selfp-ev-month")?.textContent).toBe("September 2026");
    const grid = html('<div data-self-plugin="events">view: month\n2026-09-14 A</div>').firstElementChild!;
    await createEventsClient({}, () => "2026-09-14").hydrate(grid, ctx);
    expect(grid.querySelector("caption")?.textContent).toBe("September 2026");
    expect(grid.querySelector(".selfp-ev-is-today .selfp-ev-chip")?.textContent).toBe("A");
    // 1 September 2026 is a Tuesday: one empty cell before it on a Monday-first grid.
    expect(grid.querySelectorAll("tbody tr:first-child td.selfp-ev-out")).toHaveLength(1);
  });
});

describe("media", () => {
  it("reads paths, captions and kinds", () => {
    expect(parseMedia("clips/a.mp4 | Demo", null)).toEqual({ path: "clips/a.mp4", caption: "Demo", kind: "video" });
    expect(parseMedia('talk.mp3 "Talk"', null)).toEqual({ path: "talk.mp3", caption: "Talk", kind: "audio" });
    expect(parseMedia("x.bin", "audio").kind).toBe("audio");
  });

  it("plays project files through the host and https links on request only", async () => {
    const root = html('<div data-self-plugin="media">clips/a.mp4 | Demo</div><div data-self-plugin="media">https://example.com/b.mp3</div><div data-self-plugin="media">http://example.com/c.mp4</div>');
    const [a, b, c] = Array.from(root.querySelectorAll("[data-self-plugin]"));
    const asked: string[] = [];
    const plugin = createMediaClient({ resolveMedia: async (_el, path) => (asked.push(path), "blob:local") });
    for (const el of [a!, b!, c!]) await plugin.hydrate(el, ctx);
    expect(asked).toEqual(["clips/a.mp4"]);
    expect(a!.querySelector("video")?.getAttribute("src")).toBe("blob:local");
    expect(b!.querySelector("audio")?.getAttribute("preload")).toBe("none");
    expect(c!.querySelector("video, audio")).toBeNull();
  });
});

describe("chess", () => {
  it("knows the moves of the start position", () => {
    const p = parseFen(START_FEN)!;
    expect(legalMoves(p)).toHaveLength(20);
    expect(applySan(p, "e4")).not.toBeNull();
    expect(applySan(p, "e5")).toBeNull();
  });

  it("replays a game with castling, promotion and disambiguation", () => {
    const g = parseGame(
      '[White "A"]\n[Black "B"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O Be7 5. d4 exd4 6. Nxd4 O-O {both castled} 7. Nc3 d6 8. Nd5 Nxd5 1-0',
    )!;
    expect(g.moves).toHaveLength(16);
    expect(g.illegal).toBeNull();
    expect(g.result).toBe("1-0");
    expect(g.comments.get(11)).toBe("both castled");
    const promo = parseGame('[FEN "8/P7/8/8/8/8/8/k6K w - - 0 1"]\n1. a8=Q+')!;
    expect(promo.positions[1]!.board[56]).toBe("Q");
    const bad = parseGame("1. e4 e5 2. Ke3")!;
    expect(bad.illegal).toEqual({ san: "Ke3", ply: 2 });
  });

  it("draws the board and steps through moves", async () => {
    const root = html('<div data-self-plugin="chess">1. e4 e5 2. Nf3</div>');
    const el = root.firstElementChild!;
    await createChessClient().hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-chess-piece")).toHaveLength(32);
    expect(el.querySelector(".selfp-chess-status")?.textContent).toBe("2. Nf3");
    (el.querySelector('[aria-label="First position"]') as HTMLButtonElement).click();
    expect(el.querySelector(".selfp-chess-status")?.textContent).toBe("Start position");
    expect(el.querySelectorAll(".selfp-chess-last")).toHaveLength(0);
  });

  it("shows an error card for text that is no chess", async () => {
    const root = html('<div data-self-plugin="chess">hello</div>');
    await createChessClient().hydrate(root.firstElementChild!, ctx);
    expect(root.querySelector(".selfp-card-error")).not.toBeNull();
  });
});

describe("previews", () => {
  it("moves a reference's title into a popover shown on focus", async () => {
    const root = html('<p>x<sup class="self-fnref" data-self-plugin="footnote"><a href="#fn-1" title="The note.">1</a></sup></p>');
    const sup = root.querySelector("sup")!;
    await createPeekClient("footnote").hydrate(sup, ctx);
    const a = sup.querySelector("a")!;
    expect(a.hasAttribute("title")).toBe(false);
    a.dispatchEvent(new Event("focus"));
    const pop = document.getElementById("selfp-peek")!;
    expect(pop.hidden).toBe(false);
    expect(pop.textContent).toBe("The note.");
    hidePeek(document);
    expect(pop.hidden).toBe(true);
  });
});
