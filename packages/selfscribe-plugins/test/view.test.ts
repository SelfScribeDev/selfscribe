// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// Data views (D80-D83): write-back through the real engine (each edit, applied to the text and
// parsed again, gives the record it meant), and the client half over engine output.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { fieldSpans } from "../src/client/csv.js";
import { addRecord, apply, deleteRecord, encodeField, setCell, Source } from "../src/client/view/edits.js";
import { rowsOf, type Payload } from "../src/client/view/model.js";
import { createViewClient, payloadOf } from "../src/client/view/view.js";

// The engine from its file, relative to the package (under happy-dom `import.meta.url` is not a
// file URL). Vitest runs in the package folder.
const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";

beforeAll(async () => {
  await init(readFileSync(WASM));
});

function render(text: string, files: Record<string, string> = {}): { html: string; errors: string[] } {
  const doc = parse(text, { path: "doc.self", resolver: (k) => files[k] ?? null });
  try {
    return { html: render_html(doc).html, errors: doc.diagnostics.map((d) => `${d.line}:${d.col} ${d.message}`) };
  } finally {
    doc.free();
  }
}

function payloads(html: string): Payload[] {
  const box = document.createElement("div");
  box.innerHTML = html;
  return Array.from(box.querySelectorAll("[data-self-plugin=view]")).map((el) => payloadOf(el) as Payload);
}

const DOCS: Record<string, string> = {
  csv: "~~~ selfscribe\nuse data\n~~~\n```data t\nname, n:number, tags:list, ok:bool\nAda, 1, \"a, b\", yes\nBo, 2\n```\n",
  tsv: "~~~ selfscribe\nuse data\n~~~\n```data t tsv\nname\tn:number\tok:bool\nAda\t1\tyes\nBo\t2\tno\n```\n",
  json: '~~~ selfscribe\nuse data\n~~~\n```data t json\n[\n  {"name": "Ada", "n": 1, "tags": ["a", "b"]},\n  {"name": "Bo", "n": 2}\n]\n```\n',
  jsonl: '~~~ selfscribe\nuse data\n~~~\n```data t jsonl\n% name, n:number, ok:bool\n{"name": "Ada", "n": 1, "ok": true}\n{"name": "Bo"}\n```\n',
  records: "~~~ selfscribe\nuse data\n~~~\n```data t records\n% name, n:number, ok:bool\nname: Ada\nn: 1\n\nname: Bo\n```\n",
};

/** Applies an edit and parses again: the records the engine now reads, and its diagnostics. */
function roundTrip(text: string, edit: (src: Source, p: Payload) => ReturnType<typeof setCell>): { rows: string[][]; errors: string[]; text: string } {
  const [p] = payloads(render(text).html) as [Payload];
  const src = new Source(text);
  const changes = edit(src, p);
  expect(changes.length).toBeGreaterThan(0);
  for (const c of changes) {
    expect(c.from).toBeGreaterThanOrEqual(p.source.body[0]);
    expect(c.to).toBeLessThanOrEqual(p.source.body[1]);
  }
  const next = apply(text, changes);
  const out = render(next);
  const [q] = payloads(out.html) as [Payload];
  return { rows: rowsOf(q).map((r) => r.cells), errors: out.errors, text: next };
}

describe("write-back edits", () => {
  it("quotes CSV fields only when needed and finds fields like the engine", () => {
    expect(encodeField("plain", ",")).toBe("plain");
    expect(encodeField("a, b", ",")).toBe('"a, b"');
    expect(encodeField('say "hi"', ",")).toBe('"say ""hi"""');
    expect(encodeField(" pad", ",")).toBe('" pad"');
    expect(encodeField("a\tb", "\t")).toBe("a b");
    // A line break takes the spaces around it into its one space (client/csv.ts); it was `a   b`.
    expect(encodeField("a \n b", ",")).toBe("a b");
    const line = 'x , "y, z" ,w';
    expect(fieldSpans(line, ",").map((f) => line.slice(f.start, f.end))).toEqual(["x", '"y, z"', "w"]);
  });

  for (const [format, text] of Object.entries(DOCS)) {
    it(`edits, adds and removes ${format} records`, () => {
      const cols = payloads(render(text).html)[0]!.columns.map((c) => c.name);
      const nameCol = cols.indexOf("name");
      const nCol = cols.indexOf("n");
      // A cell, with characters that need quoting or escaping.
      const edited = roundTrip(text, (src, p) => setCell(src, p, rowsOf(p)[0]!, nameCol, 'Ada "the first", Countess'));
      expect(edited.errors).toEqual([]);
      expect(edited.rows[0]![nameCol]).toBe(format === "tsv" || format === "records" ? 'Ada "the first", Countess' : 'Ada "the first", Countess');
      expect(edited.rows[1]).toEqual(rowsOf(payloads(render(text).html)[0]!).map((r) => r.cells)[1]);
      // A missing cell is added.
      const filled = roundTrip(text, (src, p) => setCell(src, p, rowsOf(p)[1]!, nCol, "3.5"));
      expect(filled.rows[1]![nCol]).toBe("3.5");
      expect(filled.errors).toEqual([]);
      // A new record at the end.
      const added = roundTrip(text, (src, p) => addRecord(src, p, rowsOf(p), { name: "Cy", n: "7" }));
      expect(added.errors).toEqual([]);
      expect(added.rows.length).toBe(3);
      expect(added.rows[2]![nameCol]).toBe("Cy");
      expect(added.rows[2]![nCol]).toBe("7");
      // Removing the first and the last.
      for (const which of [0, 1]) {
        const removed = roundTrip(text, (src, p) => deleteRecord(src, p, rowsOf(p), rowsOf(p)[which]!));
        expect(removed.errors).toEqual([]);
        expect(removed.rows.map((r) => r[nameCol])).toEqual([which === 0 ? "Bo" : "Ada"]);
      }
    });
  }

  it("keeps the rest of the line as written", () => {
    const text = DOCS.csv as string;
    const { text: next } = roundTrip(text, (src, p) => setCell(src, p, rowsOf(p)[0]!, 1, "10"));
    expect(next).toContain("Ada, 10, \"a, b\", yes\n");
  });

  it("writes into data files through their own offsets", () => {
    const files = { "people.csv": "name, since:date\nAda, 2020-01-02\n" };
    const doc = "~~~ selfscribe\nuse data\n~~~\nview: ./people.csv as list\n";
    const [p] = payloads(render(doc, files).html) as [Payload];
    expect(p.source.file).toBe("people.csv");
    const src = new Source(files["people.csv"]);
    const next = apply(files["people.csv"], addRecord(src, p, rowsOf(p), { name: "Bo", since: "2021-05-06" }));
    expect(next).toBe("name, since:date\nAda, 2020-01-02\nBo, 2021-05-06\n");
  });
});

// ------------------------------------------------------------------ the client half

class FakeHost implements EditHost {
  requests: EditRequest[] = [];
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.requests.push(req);
    for (const c of req.changes) if (c.from < req.within[0] || c.to > req.within[1]) return false;
    this.text = apply(this.text, req.changes);
    return true;
  }
}

async function mount(text: string, host?: EditHost): Promise<HTMLElement> {
  const box = document.createElement("div");
  box.innerHTML = render(text).html;
  document.body.replaceChildren(box);
  const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(host ? { edits: host } : {}) });
  return el;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("the client half", () => {
  const board = "~~~ selfscribe\nuse data\n~~~\n```data tasks as board\ntitle, status:choice(todo|doing|done), due:date\nSpec, doing, 2026-09-20\nTests, todo, 2026-09-24\n```\n";

  it("draws a read-only view without a host", async () => {
    const el = await mount(board);
    expect(el.classList.contains("v-readonly")).toBe(true);
    expect(el.hasAttribute("data-self-interactive")).toBe(true);
    expect(el.querySelectorAll(".v-col").length).toBe(3);
    expect(el.querySelector(".v-primary")).toBeNull();
  });

  it("draws a static copy (an export) with a title and a count but no controls", async () => {
    document.body.setAttribute("data-self-static", "");
    try {
      const el = await mount(board);
      expect(el.querySelector(".v-title")).not.toBeNull();
      expect(el.querySelector(".v-count")).not.toBeNull();
      expect(el.querySelector(".v-kinds, .v-search, .v-btn, select")).toBeNull();
    } finally {
      document.body.removeAttribute("data-self-static");
    }
  });

  it("draws a plain view as part of the page: no bar, and sums as bare figures", async () => {
    const lines = "~~~ selfscribe\nuse data\n~~~\n```data lines as table plain sum total\nitem, hours:number, rate:number, total = hours * rate\nMenu design, 12, 60\nWebsite, 20, 65\n```\n";
    const el = await mount(lines);
    expect(el.querySelector(".v-bar")).toBeNull();
    const foot = [...el.querySelectorAll("tfoot td")].map((td) => td.textContent);
    expect(foot[0]).toBe("Total");
    // Grouped in thousands, as every view writes a figure.
    expect(foot).toContain("2,020");
  });

  it("moves a card with the keyboard as one text change", async () => {
    const host = new FakeHost(board);
    const el = await mount(board, host);
    const card = el.querySelector('.v-col[data-value="todo"] .v-card') as HTMLElement;
    card.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
    await flush();
    await flush();
    expect(host.requests).toHaveLength(1);
    expect(host.requests[0]!.label).toBe("Move card");
    expect(host.text).toContain("Tests, doing, 2026-09-24");
  });

  it("edits a table cell, sorts by a header and searches", async () => {
    const table = "~~~ selfscribe\nuse data\n~~~\n```data t\nname, n:number\nb, 2\na, 10\nc, 1\n```\n";
    const host = new FakeHost(table);
    const el = await mount(table, host);
    const names = () => Array.from(el.querySelectorAll('tbody td[data-col="0"]')).map((td) => td.textContent);
    expect(names()).toEqual(["b", "a", "c"]);
    (el.querySelectorAll("thead th")[1] as HTMLElement).click();
    expect(names()).toEqual(["c", "b", "a"]);
    const td = el.querySelector('tbody td[data-row="0"][data-col="1"]') as HTMLElement;
    td.click(); // one click edits (v1.5 X11)
    const input = td.querySelector("input") as HTMLInputElement;
    input.value = "5";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    await flush();
    expect(host.text).toContain("b, 5\n");
    const search = el.querySelector(".v-search") as HTMLInputElement;
    search.value = "c";
    search.dispatchEvent(new Event("input"));
    await new Promise((r) => setTimeout(r, 80));
    expect(names()).toEqual(["c"]);
  });

  it("draws a timeline (D104) and moves a bar a day with the arrow keys, both dates in one change", async () => {
    const plan = ["~~~ selfscribe", "use data", "~~~", "```data plan as gantt by start to end", "task, start:date, end:date", "Build, 2026-09-10, 2026-09-20", "Launch, 2026-09-25,", "```", ""].join("\n");
    const host = new FakeHost(plan);
    const el = await mount(plan, host);
    expect(el.querySelectorAll(".v-g-bar")).toHaveLength(1);
    expect(el.querySelectorAll(".v-g-milestone")).toHaveLength(1);
    const bar = el.querySelector(".v-g-bar") as HTMLElement;
    bar.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await flush();
    await flush();
    expect(host.text).toContain("Build, 2026-09-11, 2026-09-21\n");
    expect(host.requests).toHaveLength(1);
  });

  it("picks days along the timeline's dates with one pointer; a second finger pressing meanwhile changes nothing", async () => {
    const plan = ["~~~ selfscribe", "use data", "~~~", "```data plan as gantt by start to end", "task, start:date, end:date", "Build, 2026-09-10, 2026-09-20", "```", ""].join("\n");
    const el = await mount(plan, new FakeHost(plan));
    const track = el.querySelector(".v-g-axis .v-g-track") as HTMLElement;
    const chart = track.closest(".v-gantt-scroll")?.firstElementChild as HTMLElement;
    // happy-dom has no pointer capture.
    track.setPointerCapture = () => undefined;
    const at = (type: string, pointerId: number, clientX: number) => track.dispatchEvent(new PointerEvent(type, { pointerId, clientX, button: 0, bubbles: true }));
    // Laid out by nothing here, the track has no width: x 0 is its first day, any x past it the last.
    at("pointerdown", 1, 0);
    at("pointerdown", 2, 50);
    at("pointermove", 1, 10);
    // From the first day the first finger pressed, to the last: the whole width.
    expect(chart.classList.contains("v-g-has-window")).toBe(true);
    expect(chart.style.getPropertyValue("--v-g-wa")).toBe("0.000%");
    expect(chart.style.getPropertyValue("--v-g-ww")).toBe("100.000%");
    // The second finger lifting is not a click that takes the days away; the first lifting ends the drag.
    at("pointerup", 2, 50);
    at("pointerup", 1, 10);
    expect(chart.classList.contains("v-g-has-window")).toBe(true);
    // A later press and lift without moving (a click) takes them away.
    at("pointerdown", 3, 0);
    at("pointerup", 3, 0);
    expect(chart.classList.contains("v-g-has-window")).toBe(false);
  });

  it("shows a date range on the calendar as one bar across its days (D104)", async () => {
    const plan = ["~~~ selfscribe", "use data", "~~~", "```data plan as calendar by start to end", "task, start:date, end:date", "Trip, 2026-09-10, 2026-09-12", "```", ""].join("\n");
    const el = await mount(plan, new FakeHost(plan));
    // One bar over three days of its week (D259), not a piece in each day.
    const bars = el.querySelectorAll<HTMLElement>(".v-event");
    expect(bars).toHaveLength(1);
    expect(bars[0]!.classList.contains("is-span")).toBe(true);
    const [a, b] = bars[0]!.style.gridColumn.split("/").map((s) => Number(s.trim()));
    expect(b! - a!).toBe(3);
  });

  it("adds a record from the form", async () => {
    const host = new FakeHost(board);
    const el = await mount(board, host);
    (el.querySelector(".v-primary") as HTMLElement).click();
    const form = el.querySelector("form.v-sheet") as HTMLFormElement;
    const inputs = form.querySelectorAll("input, select");
    (inputs[0] as HTMLInputElement).value = "Docs";
    (inputs[1] as HTMLSelectElement).value = "done";
    (inputs[2] as HTMLInputElement).value = "2026-10-01";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    await flush();
    expect(host.text).toContain("Tests, todo, 2026-09-24\nDocs, done, 2026-10-01\n```");
  });

  it("filters with typed chips and writes the view back as text", async () => {
    const doc = "~~~ selfscribe\nuse data\n~~~\n```data t as hidden\nname, n:number\na, 1\nb, 2\n```\nview: t sort n desc\n";
    const host = new FakeHost(doc);
    const el = await mount(doc, host);
    (Array.from(el.querySelectorAll(".v-btn")).find((b) => b.textContent === "Filter") as HTMLElement).click();
    const input = el.querySelector(".v-filter input") as HTMLInputElement;
    input.value = "n > 1";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(el.querySelectorAll(".v-chip").length).toBe(1);
    expect(Array.from(el.querySelectorAll('tbody td[data-col="0"]')).map((t) => t.textContent)).toEqual(["b"]);
    (Array.from(el.querySelectorAll(".v-btn")).find((b) => b.textContent === "Save view") as HTMLElement).click();
    await flush();
    await flush();
    expect(host.text).toContain("view: t sort n desc filter n > 1\n");
  });
});

describe("edits drawn incrementally (v1.7)", () => {
  const doc = "~~~ selfscribe\nuse data\n~~~\n```data t as hidden\nname, n:number\na, 1\nb, 2\nc, 3\n```\nview: t sort n desc sum n\n";
  const names = (el: Element) => Array.from(el.querySelectorAll('tbody td[data-col="0"]')).map((td) => td.textContent);
  const foot = (el: Element) => el.querySelector("tfoot")?.textContent ?? "";

  /** Types `value` into a cell and presses Enter. */
  async function edit(el: Element, row: number, col: number, value: string): Promise<void> {
    const td = el.querySelector(`tbody td[data-row="${row}"][data-col="${col}"]`) as HTMLElement;
    td.click();
    const input = td.querySelector("input") as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    await flush();
  }

  /** The engine draws `text` again into a new element, as the preview does after an edit. */
  async function redraw(text: string, host: EditHost): Promise<{ el: HTMLElement; box: HTMLElement }> {
    const box = document.createElement("div");
    box.innerHTML = render(text).html;
    document.body.replaceChildren(box);
    const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
    await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, edits: host });
    return { el, box };
  }

  it("patches the edited row in place and moves the DOM to the engine's new rendering", async () => {
    const host = new FakeHost(doc);
    const el = await mount(doc, host);
    expect(names(el)).toEqual(["c", "b", "a"]);
    const row = el.querySelector('tbody td[data-row="1"]')!.parentElement;
    await edit(el, 1, 0, "bee longer");
    expect(host.text).toContain("bee longer, 2\n");
    // Not a sort column: the same row element, the order kept.
    expect(el.querySelector('tbody td[data-row="1"]')!.parentElement).toBe(row);
    expect(names(el)).toEqual(["c", "bee longer", "a"]);
    const table = el.querySelector("table");
    const next = await redraw(host.text, host);
    expect(next.el.querySelector("table")).toBe(table);
    expect(el.childNodes.length).toBe(0);
    // The records took the new text positions: an edit after the longer line still fits.
    await edit(next.el, 2, 0, "sea");
    expect(host.text).toContain("bee longer, 2\nsea, 3\n");
    // The old element, parked by the host, shows its own records again once the page is idle.
    for (let i = 0; i < 100 && el.childNodes.length === 0; i++) await new Promise((r) => setTimeout(r, 30));
    expect(names(el)).toEqual(["c", "b", "a"]);
  });

  it("updates totals and sorts again when a sorted column changes", async () => {
    const host = new FakeHost(doc);
    const el = await mount(doc, host);
    expect(foot(el)).toContain("sum 6");
    await edit(el, 0, 1, "9");
    expect(names(el)).toEqual(["a", "c", "b"]);
    expect(foot(el)).toContain("sum 14");
    expect(host.text).toContain("a, 9\n");
  });

  it("draws afresh when the new rendering holds other records (an undo)", async () => {
    const host = new FakeHost(doc);
    const el = await mount(doc, host);
    await edit(el, 1, 0, "bee");
    const table = el.querySelector("table");
    const next = await redraw(doc, host);
    expect(next.el.querySelector("table")).not.toBe(table);
    expect(names(next.el)).toEqual(["c", "b", "a"]);
  });
});
