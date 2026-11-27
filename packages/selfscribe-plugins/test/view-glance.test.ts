// @vitest-environment happy-dom
// Records at a glance (D186): a list with a yes/no column ticks it, `as stats` draws tiles
// (totals, a share, the days in a row), `as heat` a square per day, and a plain view shows
// no filter chips. A static page prints tiles and squares as their table.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { civilFromDays, isoDate, localToday, type Payload } from "../src/client/view/model.js";
import { sayDate } from "../src/client/view/dateshow.js";

beforeAll(async () => {
  await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
});

function render(text: string): { html: string; errors: string[] } {
  const doc = parse(text, { path: "doc.self" });
  try {
    return { html: render_html(doc).html, errors: doc.diagnostics.map((d) => `${d.line}:${d.col} ${d.message}`) };
  } finally {
    doc.free();
  }
}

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

async function mount(text: string, n = 0, editable = true): Promise<{ el: HTMLElement; host: FakeHost; p: Payload }> {
  vi.resetModules();
  const { createViewClient, payloadOf } = await import("../src/client/view/view.js");
  const box = document.createElement("div");
  box.innerHTML = render(text).html;
  document.body.replaceChildren(box);
  const el = box.querySelectorAll("[data-self-plugin=view]")[n] as HTMLElement;
  const p = payloadOf(el) as Payload;
  const host = new FakeHost(text);
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(editable ? { edits: host } : {}) });
  return { el, host, p };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const day = (back: number): string => isoDate(civilFromDays(Math.floor(localToday().key / 86400000) - back));
/** A day as a view writes it, in the reader's short form. */
const said = (back: number): string => sayDate(day(back));
const head = "~~~ selfscribe\nuse data\n~~~\n";

/** Doses for the last `days` days, two a day; `missed` names "back:item" pairs not taken. */
function doses(days: number, missed: string[], view: string): string {
  const rows: string[] = [];
  for (let back = days - 1; back >= 0; back--) for (const item of ["Collagen", "Fish oil"]) rows.push(`${day(back)}, ${back % 2 ? "night" : "morning"}, ${item}, ${missed.includes(`${back}:${item}`) ? "no" : "yes"}`);
  return `${head}\`\`\`data doses ${view}\nday:date, slot, item, taken:toggle\n${rows.join("\n")}\n\`\`\`\n`;
}

describe("a list to tick", () => {
  it("ticks on a press, writes the file, and counts what is done in each group", async () => {
    const text = doses(1, ["0:Collagen", "0:Fish oil"], "as list group slot columns item, taken");
    const { el, host } = await mount(text);
    expect(render(text).errors).toEqual([]);
    const boxes = Array.from(el.querySelectorAll('[role="checkbox"]')) as HTMLElement[];
    expect(boxes.map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-checked")])).toEqual([["Collagen: taken", "false"], ["Fish oil: taken", "false"]]);
    expect(el.querySelector(".v-col-head span")?.textContent).toBe("0/2");
    // The yes/no column is the box, not words on the line.
    expect(el.querySelector(".v-list")?.textContent).not.toMatch(/\bno\b/);
    boxes[0]?.click();
    await flush();
    expect(host.text).toContain(`${day(0)}, morning, Collagen, yes\n${day(0)}, morning, Fish oil, no`);
    const again = await mount(host.text);
    expect(again.el.querySelector(".v-col-head span")?.textContent).toBe("1/2");
    expect(again.el.querySelector('li.is-on [role="checkbox"]')?.getAttribute("aria-label")).toBe("Collagen: taken");
    // The arrow opens the record instead.
    (again.el.querySelector(".v-tick-more") as HTMLElement).click();
    expect(again.el.querySelector("form.v-sheet")).not.toBeNull();
  });

  it("cannot be ticked where the view cannot be changed, and a list without yes/no is as before", async () => {
    const locked = await mount(doses(1, [], "as list columns item, taken readonly"));
    expect((locked.el.querySelector('[role="checkbox"]') as HTMLButtonElement).disabled).toBe(true);
    const plain = await mount(doses(1, [], "as list columns item, slot"));
    expect([plain.el.querySelectorAll('[role="checkbox"]').length, plain.el.querySelectorAll(".v-list li button").length]).toEqual([0, 2]);
  });

  it("a plain view shows its records and no filter chip", async () => {
    const { el } = await mount(doses(2, [], "as list filter day = today columns item, taken plain"));
    expect([el.querySelectorAll(".v-chips").length, el.querySelectorAll(".v-bar").length, el.querySelectorAll('[role="checkbox"]').length]).toEqual([0, 0, 2]);
  });
});

describe("a plain view that can be searched (`find`, D198)", () => {
  const journal = `${head}\`\`\`data notes as cards plain find\nday:date, note, tags:list\n${day(2)}, Long walk, "stiffness, flare"\n${day(1)}, Rest day, stiffness\n${day(0)}, Swim,\n\`\`\`\n`;

  it("has a box to search and its tags with how many records hold each, and nothing else of the bar", async () => {
    expect(render(journal).errors).toEqual([]);
    const { el } = await mount(journal);
    expect([el.querySelectorAll(".v-bar").length, el.querySelectorAll(".v-find .v-search").length]).toEqual([0, 1]);
    expect(Array.from(el.querySelectorAll(".v-tag")).map((b) => b.textContent)).toEqual(["All", "stiffness2", "flare1"]);
    expect(el.querySelectorAll(".v-card").length).toBe(3);
  });

  it("a tag picked shows the records that hold it; picked again, all of them", async () => {
    const { el } = await mount(journal);
    const tag = (name: string): HTMLElement => Array.from(el.querySelectorAll(".v-tag")).find((b) => b.textContent?.startsWith(name)) as HTMLElement;
    tag("flare").click();
    expect(Array.from(el.querySelectorAll(".v-card-title time")).map((t) => t.getAttribute("datetime"))).toEqual([day(2)]);
    expect(tag("flare").getAttribute("aria-pressed")).toBe("true");
    tag("flare").click();
    expect(el.querySelectorAll(".v-card").length).toBe(3);
    tag("stiffness").click();
    expect(el.querySelectorAll(".v-card").length).toBe(2);
    tag("All").click();
    expect(el.querySelectorAll(".v-card").length).toBe(3);
  });

  it("without the word a plain view has no box; without tags the box stands alone", async () => {
    const none = await mount(journal.replace(" plain find", " plain"));
    expect(none.el.querySelectorAll(".v-find").length).toBe(0);
    const untagged = await mount(`${head}\`\`\`data notes as list plain find\nday:date, note\n${day(0)}, Swim\n\`\`\`\n`);
    expect([untagged.el.querySelectorAll(".v-find .v-search").length, untagged.el.querySelectorAll(".v-tags").length]).toEqual([1, 0]);
  });
});

describe("tiles", () => {
  const figures = (el: HTMLElement): string[] => Array.from(el.querySelectorAll(".v-stat")).map((t) => `${t.querySelector(".v-stat-figure")?.textContent} ${t.querySelector(".v-stat-caption")?.textContent}`);

  it("a yes/no column is a share with a bar, and the days in a row count whole days", async () => {
    // Six days; one missed three days ago; today not finished yet.
    const { el } = await mount(doses(6, ["3:Fish oil", "0:Collagen"], "as stats columns taken"));
    expect(figures(el)).toEqual(["2 days in a row", "83% taken: 10 of 12"]);
    // The share is a ring as well: five sixths of the way round.
    const ring = el.querySelector(".v-stat-ring-fill") as SVGElement;
    expect([ring.getAttribute("data-share"), ring.getAttribute("stroke-dasharray")]).toEqual(["83", "94.25 113.10"]);
    expect(el.querySelectorAll(".v-stat.has-ring").length).toBe(1);
    // The last two weeks as bars, today last: eight days with nothing, four complete, two half.
    const bars = Array.from(el.querySelectorAll(".v-stat-bars .v-stat-bar"));
    expect(bars.map((b) => (b.classList.contains("is-none") ? "-" : b.getAttribute("data-share"))).join(" ")).toBe("- - - - - - - - 100 100 50 100 100 50");
    expect(el.querySelector(".v-stat-bars")?.getAttribute("aria-label")).toBe("The last 14 days: 4 complete");
    // Today finished: it counts.
    const done = await mount(doses(6, ["3:Fish oil"], "as stats columns taken"));
    expect(figures(done.el)[0]).toBe("3 days in a row");
    const one = await mount(doses(1, [], "as stats columns taken"));
    expect(figures(one.el)[0]).toBe("1 day in a row");
  });

  it("each total is a tile", async () => {
    const text = `${head}\`\`\`data checks as stats avg joints, sleep count sum minutes\nday:date, joints:rating, sleep:rating, minutes:number\n${day(1)}, 4, 2, 30\n${day(0)}, 5, 3, 45\n\`\`\`\n`;
    expect(render(text).errors).toEqual([]);
    const { el } = await mount(text);
    expect(figures(el)).toEqual(["4.5 avg joints", "2.5 avg sleep", "2 records", "75 minutes"]);
  });

  it("a static page draws the same tiles, the records in the payload", () => {
    const { html } = render(doses(2, [], "as stats columns taken"));
    expect(html).toContain('<div class="self-stats">');
    expect(html).toContain('<strong class="self-stat-figure">100%</strong><span class="self-stat-caption">taken: 4 of 4</span>');
    expect(html).toContain('"Fish oil"');
  });
});

describe("a square per day", () => {
  it("is darker the more of the day is yes, marks today, and names each day's figure", async () => {
    const { el } = await mount(doses(3, ["1:Fish oil", "2:Collagen", "2:Fish oil"], "as heat by day columns taken"));
    const cells = Array.from(el.querySelectorAll(".v-heat-day.has")) as HTMLElement[];
    expect(cells.map((c) => [c.getAttribute("title"), c.style.getPropertyValue("--v-heat"), c.classList.contains("is-strong")])).toEqual([
      [`${said(2)}: 0 of 2`, "12", false],
      [`${said(1)}: 1 of 2`, "50", false],
      [`${said(0)}: 2 of 2`, "100", true],
    ]);
    expect(el.querySelector(".v-heat-day.is-today")?.getAttribute("data-day")).toBe(day(0));
    // Five weeks at least, Monday first, whole weeks.
    expect(el.querySelectorAll(".v-heat-day").length).toBe(35);
    expect(el.querySelectorAll(".v-heat-dow").length).toBe(7);
  });

  it("without a yes/no column it goes by the view's total, else by how many records", async () => {
    const rows = `${day(1)}, 2\n${day(0)}, 4\n${day(0)}, 4`;
    const sum = await mount(`${head}\`\`\`data walks as heat by day sum km\nday:date, km:number\n${rows}\n\`\`\`\n`);
    expect(Array.from(sum.el.querySelectorAll(".v-heat-day.has")).map((c) => c.getAttribute("title"))).toEqual([`${said(1)}: sum km 2`, `${said(0)}: sum km 8`]);
    const count = await mount(`${head}\`\`\`data walks as heat by day\nday:date, km:number\n${rows}\n\`\`\`\n`);
    expect(Array.from(count.el.querySelectorAll(".v-heat-day.has")).map((c) => [c.getAttribute("title"), (c as HTMLElement).style.getPropertyValue("--v-heat")])).toEqual([[`${said(1)}: 1 record`, "50"], [`${said(0)}: 2 records`, "100"]]);
  });

  it("needs a date column, and says so", () => {
    const { errors } = render(`${head}\`\`\`data x as heat\nname, n:number\nA, 1\n\`\`\`\n`);
    expect(errors.join(" ")).toContain("'heat' needs 'by COLUMN'");
  });
});
