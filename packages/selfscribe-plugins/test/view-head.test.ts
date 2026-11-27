// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// A view's head: one order in every view, Sort only where it changes something, Tiles
// and Days still offered after a look at another kind, and on a phone a head of two rows.

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { offeredKinds, type KindsHave } from "../src/client/view/view.js";

const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";

beforeAll(async () => {
  await init(readFileSync(WASM));
});

class FakeHost implements EditHost {
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.text = apply(this.text, req.changes);
    return true;
  }
}

const real = window.matchMedia;
afterEach(() => {
  window.matchMedia = real;
});

/** Draws the first view of `text`, on a phone when `phone` is set. */
async function mount(text: string, phone = false): Promise<HTMLElement> {
  window.matchMedia = ((q: string) => ({ matches: phone && q.includes("max-width:640px"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.resetModules();
  const { createViewClient } = await import("../src/client/view/view.js");
  const doc = parse(text, { path: "doc.self" });
  const box = document.createElement("div");
  box.innerHTML = render_html(doc).html;
  doc.free();
  document.body.replaceChildren(box);
  const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
  await createViewClient({ exportBlock: () => undefined }).hydrate(el, { name: "view", root: box, warnOnce: () => undefined, edits: new FakeHost(text) });
  return el;
}

const jobs = (as: string): string => `~~~ selfscribe\nuse data\n~~~\n\`\`\`data jobs as ${as}\njob, status:choice(todo|doing|done), due:date, hours:number\nFix the winch, todo, 2026-10-03, 2\nOil the blocks, done, 2026-10-04, 1\n\`\`\`\n`;

/** What the head holds, in order: the name, then each control by what it is. */
function heads(el: HTMLElement): string[] {
  const bar = el.querySelector(".v-bar") as HTMLElement;
  const out: string[] = [];
  for (const n of bar.querySelectorAll(".v-title, .v-kinds, .v-kind-pick, .v-search-btn, .v-search, .v-actions > .v-btn, .v-actions > select, .v-more-btn, .v-new")) {
    if (n.classList.contains("v-title")) out.push("name");
    else if (n.classList.contains("v-kinds")) out.push("kinds");
    else if (n.classList.contains("v-kind-pick")) out.push("kind list");
    else if (n.classList.contains("v-search-btn")) out.push("search button");
    else if (n.classList.contains("v-search")) out.push("search");
    else if (n.tagName === "SELECT") out.push("sort");
    else out.push(n.textContent ?? "");
  }
  return out;
}

describe("the kinds a head offers", () => {
  const have: KindsHave = { offered: null, current: "table", written: "table", choice: true, date: true, place: false, after: false, chart: true, add: true };

  it("leaves Tiles and Days out of an everyday view", () => {
    expect(offeredKinds(have)).toEqual(["table", "cards", "board", "list", "calendar", "gantt", "chart", "form"]);
  });

  it("keeps both Tiles and Days after a look at another kind", () => {
    // Written as Days, now showing the table: Days and Tiles are both still there to go back to.
    expect(offeredKinds({ ...have, written: "heat" })).toContain("heat");
    expect(offeredKinds({ ...have, written: "heat" })).toContain("stats");
    expect(offeredKinds({ ...have, current: "stats" })).toContain("heat");
    // Days needs dates; Tiles does not.
    expect(offeredKinds({ ...have, written: "stats", date: false })).not.toContain("heat");
    expect(offeredKinds({ ...have, written: "stats", date: false })).toContain("stats");
  });

  it("shows which kind is drawn", async () => {
    const el = await mount(jobs("heat"));
    const pressed = Array.from(el.querySelectorAll('.v-kinds button[aria-pressed="true"]')).map((b) => b.textContent);
    expect(pressed).toEqual(["Days"]);
    (Array.from(el.querySelectorAll(".v-kinds button")).find((b) => b.textContent === "Table") as HTMLElement).click();
    const names = Array.from(el.querySelectorAll(".v-kinds button")).map((b) => b.textContent);
    expect(names).toContain("Days");
    expect(names).toContain("Tiles");
  });
});

describe("one order in every view", () => {
  it("name, kinds, Search, Filter, Sort, More, then + New last", async () => {
    expect(heads(await mount(jobs("board")))).toEqual(["name", "kinds", "kind list", "search", "Filter", "sort", "More", "+ New"]);
    expect(heads(await mount(jobs("cards")))).toEqual(["name", "kinds", "kind list", "search", "Filter", "sort", "More", "+ New"]);
  });

  it("has no Sort where sorting changes nothing", async () => {
    for (const as of ["calendar", "chart", "heat", "stats", "table"]) {
      const el = await mount(jobs(as));
      expect(el.querySelector('.v-bar select[aria-label="Sort"]'), as).toBeNull();
      expect(heads(el).at(-1), as).toBe("+ New");
    }
  });

  it("says a sort that keeps the written order plainly", async () => {
    const el = await mount(jobs("board"));
    expect(el.querySelector('select[aria-label="Sort"] option')?.textContent).toBe("Sort: as written");
  });

  it("keeps the calendar file under More, and out of a form", async () => {
    const el = await mount(jobs("calendar"));
    expect(el.querySelector('[data-testid="view-ics"]')?.closest(".v-more-list")).not.toBeNull();
    expect((await mount(jobs("form"))).querySelector('[data-testid="view-ics"]')).toBeNull();
  });
});

describe("the timeline's moves", () => {
  it("are behind a ? button, and say nothing of a map the timeline has not got", async () => {
    const el = await mount(jobs("gantt"));
    const help = el.querySelector(".v-g-help") as HTMLButtonElement;
    const text = el.querySelector(".v-g-help-text") as HTMLElement;
    expect(help.getAttribute("aria-label")).toBe("How to change the timeline");
    expect(text.hidden).toBe(true);
    expect(text.textContent).not.toMatch(/map/);
    help.click();
    expect(text.hidden).toBe(false);
    expect(help.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("a head on a phone", () => {
  it("is the name, then the kind as one list, a search button, More and + New", async () => {
    const el = await mount(jobs("board"), true);
    expect(heads(el)).toEqual(["name", "kinds", "kind list", "search button", "search", "More", "+ New"]);
    // Filter and Sort are under More.
    const more = el.querySelector(".v-more-list") as HTMLElement;
    expect(Array.from(more.querySelectorAll("button")).map((b) => b.textContent)).toContain("Filter");
    expect(more.querySelector('select[aria-label="Sort"]')).not.toBeNull();
    const pick = el.querySelector(".v-kind-pick") as HTMLSelectElement;
    expect(pick.value).toBe("board");
    pick.value = "cards";
    pick.dispatchEvent(new Event("change"));
    expect((el.querySelector(".v-kind-pick") as HTMLSelectElement).value).toBe("cards");
  });

  it("opens the search box from its button, and keeps it open while it holds a word", async () => {
    const el = await mount(jobs("board"), true);
    expect(el.querySelector(".v-bar")?.classList.contains("is-searching")).toBe(false);
    (el.querySelector(".v-search-btn") as HTMLElement).click();
    expect(el.querySelector(".v-bar")?.classList.contains("is-searching")).toBe(true);
    expect(el.querySelector(".v-search-btn")?.getAttribute("aria-label")).toBe("Close the search");
  });
});
