// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// The documents Settings › Data writes for a table file opened alone (D262): each "As a …"
// button's text, through the real engine and the view, draws the file's records.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { init, parse, render_html } from "selfscribe/node";

const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";

beforeAll(async () => {
  await init(readFileSync(WASM));
});

/** Draws the first view of `text`, with `files` beside it, and gives the view's element. */
async function draw(text: string, files: Record<string, string>): Promise<HTMLElement> {
  vi.resetModules();
  const { createViewClient } = await import("../src/client/view/view.js");
  const doc = parse(text, { path: "jobs.self", resolver: (k) => files[k] ?? null });
  const box = document.createElement("div");
  box.innerHTML = render_html(doc).html;
  const errors = doc.diagnostics.map((d) => d.message);
  doc.free();
  document.body.replaceChildren(box);
  const el = box.querySelector("[data-self-plugin=view]") as HTMLElement | null;
  expect(el, errors.join("; ")).not.toBeNull();
  await createViewClient().hydrate(el!, { name: "view", root: box, warnOnce: () => undefined });
  return el!;
}

/** As `documentFor` in apps/editor/src/features/data/opening.ts writes it (the same text). */
const docFor = (path: string, view: string): string => ["~~~ selfscribe", "use markdown", "use data", "~~~", "", "# Jobs", "", `view: ${path}${view === "table" ? "" : ` as ${view}`}`, ""].join("\n");

// No types in the header, as a file from elsewhere has: the button names the column it uses.
const JOBS = "job, status, due, lat, lng, after\nFix the winch, todo, 2026-10-03, 38.70, -9.15, \nOil the blocks, done, 2026-10-04, 38.69, -9.20, Fix the winch\n";
const PEOPLE = "name, manager\nAda, \nBo, Ada\nCy, Ada\n";

describe("a document made for an opened table file draws its records", () => {
  it("as a table", async () => {
    const el = await draw(docFor("jobs.csv", "table"), { "jobs.csv": JOBS });
    expect(el.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("as a board by status: a column per status, a card per record", async () => {
    const el = await draw(docFor("jobs.csv", "board by status"), { "jobs.csv": JOBS });
    expect(el.querySelectorAll(".v-card")).toHaveLength(2);
    expect(Array.from(el.querySelectorAll(".v-col[data-value]")).map((c) => c.getAttribute("data-value"))).toEqual(["todo", "done"]);
  });

  it("as a calendar by due: an event per record", async () => {
    const el = await draw(docFor("jobs.csv", "calendar by due"), { "jobs.csv": JOBS });
    expect(el.querySelectorAll(".v-event").length).toBeGreaterThanOrEqual(2);
  });

  it("as a timeline by due: a bar per record", async () => {
    const el = await draw(docFor("jobs.csv", "gantt by due"), { "jobs.csv": JOBS });
    expect(el.querySelectorAll(".v-g-row[data-row]")).toHaveLength(2);
  });

  it("on a column whose name has a space, quoted", async () => {
    const el = await draw(docFor("jobs.csv", 'calendar by "Due date"'), { "jobs.csv": "job, Due date\nFix the winch, 2026-10-03\nOil the blocks, 2026-10-04\n" });
    expect(el.querySelectorAll(".v-event").length).toBeGreaterThanOrEqual(2);
  });

  it("as a map: a pin per record", async () => {
    const el = await draw(docFor("jobs.csv", "map"), { "jobs.csv": JOBS });
    await vi.waitFor(() => expect(el.querySelectorAll(".selfp-map-pin")).toHaveLength(2));
  });

  it("as a diagram from after: a box per record", async () => {
    const el = await draw(docFor("jobs.csv", "flow"), { "jobs.csv": JOBS });
    await vi.waitFor(() => expect(el.querySelectorAll(".selfp-fl-node[data-row]")).toHaveLength(2));
  });

  it("as a diagram down from manager: an org chart", async () => {
    const el = await draw(docFor("people.csv", "flow down link manager"), { "people.csv": PEOPLE });
    await vi.waitFor(() => expect(el.querySelectorAll(".selfp-fl-node[data-row]")).toHaveLength(3));
  });
});
