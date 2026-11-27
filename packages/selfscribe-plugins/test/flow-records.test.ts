// @vitest-environment happy-dom
// A flow block's steps tied to records (D224): `set data=`, `record=`, matching by title,
// the status colour, picks both ways and setting a status from the strip.

import { afterEach, describe, expect, it } from "vitest";
import { addRecordSteps, followRecord, setRecord } from "../src/client/flow-edit.js";
import { parseFlow } from "../src/client/flow-parse.js";
import { laneSet, lanesOf, matchSteps, recordSteps, renamedSteps, statusChoices, stepTitle, tieRecords, withLanes, type TieOptions } from "../src/client/flow-records.js";
import { linksChanged, live, picks, recordsKey, type LinkedView } from "../src/client/view/links.js";
import type { Column, Payload, Row } from "../src/client/view/model.js";
import { statusColumn, titleColumn } from "../src/client/view/plan.js";

const col = (name: string, type: Column["type"] = "text", choices?: string[]): Column => ({ name, type, ...(choices ? { choices } : {}) });

describe("reading the tie", () => {
  it("reads set data= and a step's record=", () => {
    const { diagram, errors } = parseFlow('set data=tasks\nnode a "Book the ferry"\nnode b "Pack" record="Pack the bags"\n');
    expect(errors).toEqual([]);
    expect(diagram.data).toBe("tasks");
    expect(diagram.nodes[1]?.record).toBe("Pack the bags");
    expect(parseFlow("set data=shop.sqlite/tasks\nnode a").diagram.data).toBe("shop.sqlite/tasks");
  });

  it("matches steps to records by title, any case, the record= first", () => {
    expect(stepTitle({ text: "Book the ferry\n2 days" })).toBe("Book the ferry");
    const m = matchSteps(
      [
        { id: "a", text: "book the FERRY" },
        { id: "b", text: "Pack", record: "Pack the bags" },
        { id: "c", text: "Nothing like it" },
      ],
      ["Pack the bags", "Book the ferry", "Book the ferry"],
    );
    expect([...m]).toEqual([
      ["a", 1],
      ["b", 0],
    ]);
  });

  it("finds the title and status columns", () => {
    expect(statusColumn([col("Task"), col("Who", "choice", ["Ana"]), col("Status", "choice", ["todo"])])).toBe(2);
    expect(statusColumn([col("Task"), col("Stage", "choice", ["a"])])).toBe(1);
    expect(statusColumn([col("Task"), col("Notes")])).toBe(-1);
    expect(titleColumn([col("When", "date"), col("Task")])).toBe(1);
    expect(titleColumn([col("When", "date"), col("Notes")])).toBe(1);
    expect(statusChoices(undefined, ["doing", "", "done", "doing"])).toEqual(["doing", "done"]);
    expect(statusChoices(["todo", "done"], ["x"])).toEqual(["todo", "done"]);
  });
});

describe("a drawn flow tied to records", () => {
  const made: LinkedView[] = [];
  afterEach(() => {
    for (const v of made) live.delete(v);
    made.length = 0;
    picks.clear();
    document.body.replaceChildren();
  });

  function tasks(): { view: LinkedView; writes: [string, number, string][]; picked: (number | null)[] } {
    const columns = [col("Task"), col("Status", "choice", ["todo", "doing", "done", "blocked"])];
    const p = { source: { name: "tasks", file: null, format: "csv", body: [0, 0], view: [0, 0] }, columns, records: [], view: {} } as unknown as Payload;
    const rows: Row[] = [
      ["Book the ferry", "done"],
      ["Pack the bags", "doing"],
    ].map((cells, index) => ({ index, start: 0, end: 0, cells }));
    const el = document.createElement("div");
    document.body.append(el);
    const writes: [string, number, string][] = [];
    const picked: (number | null)[] = [];
    const view: LinkedView = {
      p,
      rows,
      el,
      readonly: false,
      pickRecord(i) {
        picked.push(i);
        if (i === null) picks.delete(recordsKey(p));
        else picks.set(recordsKey(p), i);
      },
      showPick() {},
      windowHook: null,
      write: async (_label, r, changed) => {
        for (const [c, v] of changed) writes.push([String(r.index), c, v]);
      },
      openSheet() {},
    };
    live.add(view);
    made.push(view);
    return { view, writes, picked };
  }

  function drawn(src: string): { element: HTMLElement; off: () => void } {
    const element = document.createElement("div");
    element.className = "selfp selfp-flow";
    const d = parseFlow(src).diagram;
    for (const n of d.nodes) {
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", "selfp-fl-node");
      g.setAttribute("data-id", n.id);
      g.setAttribute("aria-label", n.text);
      element.append(g);
    }
    document.body.append(element);
    return { element, off: tieRecords(document, element, d, { interactive: true, editable: false }) };
  }

  it("colours each step by its record's status and picks the record on a click", async () => {
    const { writes, picked } = tasks();
    const { element, off } = drawn('set data=tasks\nnode a "Book the ferry"\nnode b "Pack" record="Pack the bags"\nnode c "Sleep"\n');
    const a = element.querySelector<SVGGElement>('[data-id="a"]')!;
    const b = element.querySelector<SVGGElement>('[data-id="b"]')!;
    const c = element.querySelector<SVGGElement>('[data-id="c"]')!;
    expect(a.getAttribute("data-status")).toBe("done");
    expect(a.classList.contains("is-tinted")).toBe(true);
    expect(a.style.getPropertyValue("--selfp-fl")).toContain("success");
    expect(b.getAttribute("data-status")).toBe("doing");
    expect(b.getAttribute("aria-label")).toBe("Pack (doing)");
    expect(c.hasAttribute("data-record")).toBe(false);

    b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(picked).toEqual([1]);
    expect(b.classList.contains("is-picked")).toBe(true);
    const strip = element.querySelector<HTMLElement>(".selfp-fl-record")!;
    expect(strip.hidden).toBe(false);
    expect(strip.querySelector(".selfp-fl-record-title")?.textContent).toBe("Pack the bags");
    const buttons = [...strip.querySelectorAll<HTMLButtonElement>(".selfp-fl-record-btn")];
    expect(buttons.map((x) => x.textContent)).toEqual(["todo", "doing", "done", "blocked"]);
    expect(buttons[1]?.getAttribute("aria-pressed")).toBe("true");
    buttons[2]?.click();
    expect(writes).toEqual([["1", 1, "done"]]);

    // A second click lets the pick go.
    b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(picked).toEqual([1, null]);
    off();
    expect(element.querySelector(".selfp-fl-record")).toBeNull();
  });

  it("leaves the steps as drawn when the records are not on the page", () => {
    const { element, off } = drawn('set data=nowhere\nnode a "Book the ferry"\n');
    expect(element.querySelector("[data-record]")).toBeNull();
    expect(element.querySelector<HTMLElement>(".selfp-fl-record")?.hidden).toBe(true);
    off();
  });
});

// ---------------------------------------------------------------- D251: steps placed and made from records

describe("lane= in the text (D251)", () => {
  it("reads set data=tasks lane=status", () => {
    const { diagram, errors } = parseFlow('set data=tasks lane=status\nnode a "Book the ferry"\n');
    expect(errors).toEqual([]);
    expect(diagram.laneColumn).toBe("status");
    expect(parseFlow("set data=tasks lanes=who\nnode a").diagram.laneColumn).toBe("who");
  });

  it("says in plain words what is wrong with it", () => {
    const alone = parseFlow('set lane=status\nnode a "A"\n');
    expect(alone.errors).toEqual([{ line: 1, message: "lane=status sorts the steps by a column of their records, and this diagram names none: write it with data=, like set data=tasks lane=status" }]);
    expect(alone.diagram.laneColumn).toBeUndefined();
    expect(parseFlow("set data=tasks lane=\nnode a").errors[0]?.message).toBe("lane names a column of the records to sort the steps by, like set data=tasks lane=status");
  });
});

describe("steps made from records (D251)", () => {
  const records = [
    { title: "Book the ferry", after: [] },
    { title: "Pack the bags", after: ["Book the ferry"] },
    { title: "Catch the train", after: ["Pack the bags"] },
  ];

  it("writes a step for each record not drawn, with links from the after column", () => {
    const r = addRecordSteps('set data=tasks\nnode ferry "Book the ferry"\n', records);
    expect(r.added).toEqual(["pack-the-bags", "catch-the-trai"]);
    expect(r.links).toBe(2);
    expect(r.text).toBe(
      [
        "set data=tasks",
        'node ferry "Book the ferry"',
        'node pack-the-bags "Pack the bags" record="Pack the bags"',
        'node catch-the-trai "Catch the train" record="Catch the train"',
        "ferry -> pack-the-bags",
        "pack-the-bags -> catch-the-trai",
        "",
      ].join("\n"),
    );
    // Read back: the steps stand for their records, and the links are there.
    const d = parseFlow(r.text).diagram;
    expect([...matchSteps(d.nodes, records.map((x) => x.title))]).toEqual([
      ["ferry", 0],
      ["pack-the-bags", 1],
      ["catch-the-trai", 2],
    ]);
    expect(d.links.map((L) => `${L.from}>${L.to}`)).toEqual(["ferry>pack-the-bags", "pack-the-bags>catch-the-trai"]);
  });

  it("puts nothing over what is drawn: no place is written, the layout gives one", () => {
    const placed = 'set data=tasks\nnode ferry "Book the ferry" at 40,40\nnode sea "Cross the sea" at 240,40\nferry -> sea\n';
    const r = addRecordSteps(placed, records);
    const d = parseFlow(r.text).diagram;
    for (const id of r.added) expect(d.nodes.find((n) => n.id === id)?.x).toBeUndefined();
    // New links go after the links that were there; a link already drawn is not written twice.
    expect(r.text.split("\n").slice(3)).toEqual(['node pack-the-bags "Pack the bags" record="Pack the bags"', 'node catch-the-trai "Catch the train" record="Catch the train"', "ferry -> sea", "ferry -> pack-the-bags", "pack-the-bags -> catch-the-trai", ""]);
    const again = addRecordSteps('node a "Book the ferry"\nnode b "Pack the bags"\na -> b\n', records);
    expect(again.text).not.toContain("a -> b\na -> b");
    expect(again.added).toEqual(["catch-the-trai"]);
    expect(again.text).toContain("b -> catch-the-trai");
  });

  it("changes nothing when every record is drawn, and skips empty and repeated titles", () => {
    const all = 'node a "Book the ferry"\nnode b "Pack" record="Pack the bags"\nnode c "catch the TRAIN"\n';
    expect(addRecordSteps(all, records)).toEqual({ text: all, added: [], links: 0 });
    expect(addRecordSteps("node a", [{ title: "  " }, { title: "Rest" }, { title: "rest" }]).added).toEqual(["rest"]);
  });

  it("reads the records as steps: titles and what each comes after", () => {
    const columns = [col("task"), col("status", "choice", ["todo", "done"]), col("after")];
    expect(recordSteps(columns, [{ cells: ["Pack", "todo", "Book; Shop"] }, { cells: ["Book", "done", ""] }])).toEqual([
      { title: "Pack", after: ["Book", "Shop"] },
      { title: "Book", after: [] },
    ]);
    expect(recordSteps([col("task")], [{ cells: ["Pack"] }])).toEqual([{ title: "Pack", after: [] }]);
  });
});

describe("a step following its record's new title (D251)", () => {
  it("rewrites record= (and the text when it was the title), else the text's first line", () => {
    expect(followRecord('node bags "Pack" record="Pack the bags"', "bags", "Pack the bags", "Pack the big bags")).toBe('node bags "Pack" record="Pack the big bags"');
    expect(followRecord('node p "Pack the bags" record="Pack the bags"', "p", "pack the bags", "Pack the big bags")).toBe('node p "Pack the big bags" record="Pack the big bags"');
    expect(followRecord('node f "Book the ferry\\n2 days" at 10,10', "f", "Book the ferry", "Book the night ferry")).toBe('node f "Book the night ferry\\n2 days" at 10,10');
    // A step that stands for something else, or a name not there, stays.
    expect(followRecord('node f "Book the ferry"', "f", "Pack the bags", "x")).toBe('node f "Book the ferry"');
    expect(followRecord('node f "Book the ferry"', "g", "Book the ferry", "x")).toBe('node f "Book the ferry"');
    expect(setRecord('node f "F" record="A" // the ferry', "f", "")).toBe('node f "F" // the ferry');
  });

  it("sees a new title, not a record taken out or another record", () => {
    const before = new Map([["bags", { index: 1, cells: ["Pack the bags", "doing"], count: 3 }]]);
    const rows = (title: string, st = "doing") => [{ cells: ["Book", "done"] }, { cells: [title, st] }, { cells: ["Catch", "todo"] }];
    expect(renamedSteps(before, new Set(), rows("Pack the big bags"), 0)).toEqual([{ id: "bags", from: "Pack the bags", to: "Pack the big bags" }]);
    // Tied still (only its case changed), more changed than the title, or a record gone: none.
    expect(renamedSteps(before, new Set(["bags"]), rows("Pack the bags"), 0)).toEqual([]);
    expect(renamedSteps(before, new Set(), rows("Pack the big bags", "done"), 0)).toEqual([]);
    expect(renamedSteps(before, new Set(), rows("Catch").slice(0, 2), 0)).toEqual([]);
  });
});

describe("steps in lanes by a column of their records (D251)", () => {
  it("puts each tied step in its value's lane, in the choices' order", () => {
    const d = parseFlow('set data=tasks lane=status\ngroup g "Kept" {\n  node shop "Shop"\n}\nnode ferry "Book the ferry"\nnode bags "Pack" record="Pack the bags"\nnode sea "Cross the sea"\n').diagram;
    const rows = [{ cells: ["Book the ferry", "Done"] }, { cells: ["Pack the bags", "doing"] }, { cells: ["Shop", "todo"] }];
    const s = laneSet(d.nodes, rows, 0, 1, ["todo", "doing", "done"]);
    expect([...s.of]).toEqual([
      ["shop", "todo"],
      ["ferry", "done"],
      ["bags", "doing"],
    ]);
    const laned = withLanes(d, s);
    // Only the lanes that hold a step, in order; a step written in a group stays in it.
    expect(laned.groups.map((g) => [g.id, g.text, g.lane])).toEqual([
      ["g", "Kept", false],
      ["lane-doing", "doing", true],
      ["lane-done", "done", true],
    ]);
    expect(laned.nodes.map((n) => [n.id, n.parent])).toEqual([
      ["shop", "g"],
      ["ferry", "lane-done"],
      ["bags", "lane-doing"],
      ["sea", undefined],
    ]);
    // The text's own diagram is not touched.
    expect(d.groups).toHaveLength(1);
    expect(withLanes(d, undefined)).toBe(d);
  });

  it("orders lanes as the records first use the values when the column has no choices, and keeps names apart", () => {
    const d = parseFlow('node lane-ada "x"\nnode a "One"\nnode b "Two"\n').diagram;
    const s = laneSet(d.nodes, [{ cells: ["Two", "Bo"] }, { cells: ["One", "Ada"] }], 0, 1);
    expect(s.order).toEqual(["Bo", "Ada"]);
    expect(withLanes(d, s).groups.map((g) => g.id)).toEqual(["lane-bo", "lane-ada-2"]);
  });
});

describe("the strip of a diagram that can be changed (D251)", () => {
  const made: LinkedView[] = [];
  afterEach(() => {
    for (const v of made) live.delete(v);
    made.length = 0;
    picks.clear();
    document.body.replaceChildren();
  });
  const frame = () => new Promise((r) => setTimeout(r, 40));

  function tasks(rows: string[][]): { view: LinkedView; rows: Row[] } {
    const columns = [col("task"), col("status", "choice", ["todo", "doing", "done", "blocked"]), col("after")];
    const p = { source: { name: "tasks", file: null, format: "csv", body: [0, 0], view: [0, 0] }, columns, records: [], view: {} } as unknown as Payload;
    const list: Row[] = rows.map((cells, index) => ({ index, start: 0, end: 0, cells: [...cells] }));
    const el = document.createElement("div");
    document.body.append(el);
    const view: LinkedView = { p, rows: list, el, readonly: false, pickRecord() {}, showPick() {}, windowHook: null, write: async () => undefined, openSheet() {} };
    live.add(view);
    made.push(view);
    return { view, rows: list };
  }

  /** A diagram drawn from its text (as the editor draws it), tied with a write that takes the text. */
  function tied(src: string, extra: Partial<TieOptions> = {}) {
    const state = { text: src, writes: [] as [string, string][], redraws: 0 };
    const element = document.createElement("div");
    const draw = () => {
      element.querySelectorAll(".selfp-fl-node").forEach((g) => g.remove());
      for (const n of parseFlow(state.text).diagram.nodes) {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("class", "selfp-fl-node");
        g.setAttribute("data-id", n.id);
        g.setAttribute("aria-label", n.text);
        element.append(g);
      }
    };
    draw();
    document.body.append(element);
    const off = tieRecords(document, element, parseFlow(src).diagram, {
      interactive: true,
      editable: true,
      text: () => state.text,
      write: async (next, label) => {
        state.writes.push([label, next]);
        state.text = next;
        draw();
        return true;
      },
      redraw: () => {
        state.redraws++;
        draw();
      },
      followAfter: 0,
      ...extra,
    });
    const strip = () => element.querySelector<HTMLElement>(".selfp-fl-record") as HTMLElement;
    return { element, off, state, strip };
  }

  const ROWS = [
    ["Book the ferry", "done", ""],
    ["Pack the bags", "doing", "Book the ferry"],
    ["Catch the train", "todo", "Pack the bags"],
  ];

  it("says how many records are drawn, and adds the rest as one write", async () => {
    tasks(ROWS);
    const { state, strip, off } = tied('set data=tasks\nnode ferry "Book the ferry"\n');
    expect(strip().hidden).toBe(false);
    expect(strip().querySelector(".selfp-fl-record-count")?.textContent).toBe("1 of 3 records drawn");
    strip().querySelector<HTMLButtonElement>('[data-testid="flow-records-add"]')?.click();
    await frame();
    expect(state.writes.map(([label]) => label)).toEqual(["Add 2 records as steps"]);
    expect(state.text).toContain('node pack-the-bags "Pack the bags" record="Pack the bags"');
    expect(state.text).toContain("pack-the-bags -> catch-the-trai");
    expect(strip().querySelector(".selfp-fl-record-note")?.textContent).toBe("Added 2 steps for the records not drawn, and 2 links from their after column.");
    expect(strip().querySelector(".selfp-fl-record-count")?.textContent).toBe("3 of 3 records drawn");
    // Every record drawn: nothing is written, and it says so.
    strip().querySelector<HTMLButtonElement>('[data-testid="flow-records-add"]')?.click();
    await frame();
    expect(state.writes).toHaveLength(1);
    expect(strip().querySelector(".selfp-fl-record-note")?.textContent).toBe("Every record of tasks has a step already: nothing to add.");
    off();
  });

  it("says when the diagram could not be changed", async () => {
    tasks(ROWS);
    const { strip, off } = tied('set data=tasks\nnode ferry "Book the ferry"\n', { write: async () => false });
    strip().querySelector<HTMLButtonElement>('[data-testid="flow-records-add"]')?.click();
    await frame();
    expect(strip().querySelector(".selfp-fl-record-note")?.textContent).toBe("Not added: the diagram's text could not be changed. Try again.");
    off();
  });

  it("draws the steps in lanes and moves a step when its record's value changes", async () => {
    const { rows } = tasks(ROWS);
    const { element, state, off } = tied('set data=tasks lane=status\nnode ferry "Book the ferry"\nnode bags "Pack" record="Pack the bags"\nnode sea "Cross the sea"\n');
    expect(state.redraws).toBe(1);
    expect([...(lanesOf(element)?.of ?? [])]).toEqual([
      ["ferry", "done"],
      ["bags", "doing"],
    ]);
    // A draw of the same lanes is not asked for again.
    linksChanged();
    await frame();
    expect(state.redraws).toBe(1);
    (rows[1] as Row).cells[1] = "done";
    linksChanged();
    await frame();
    expect(state.redraws).toBe(2);
    expect(lanesOf(element)?.of.get("bags")).toBe("done");
    off();
  });

  it("says when the records have no such column, and draws no lanes", () => {
    tasks(ROWS);
    const { element, state, strip, off } = tied('set data=tasks lane=stage\nnode ferry "Book the ferry"\n');
    expect(state.redraws).toBe(0);
    expect(lanesOf(element)).toBeUndefined();
    expect(strip().querySelector(".selfp-fl-record-note")?.textContent).toBe("tasks has no column called “stage”, so the steps are not put in lanes. Its columns are task, status, after.");
    off();
  });

  it("rewrites a step's tie when its record gets a new title, as its own write with a note", async () => {
    const { rows } = tasks(ROWS);
    const { element, state, strip, off } = tied('set data=tasks\nnode ferry "Book the ferry"\nnode bags "Pack" record="Pack the bags"\n');
    (rows[1] as Row).cells[0] = "Pack the big bags";
    linksChanged();
    await frame();
    await frame();
    expect(state.writes).toEqual([["Step follows “Pack the big bags”", 'set data=tasks\nnode ferry "Book the ferry"\nnode bags "Pack" record="Pack the big bags"\n']]);
    expect(element.querySelector('[data-id="bags"]')?.getAttribute("data-status")).toBe("doing");
    expect(strip().textContent).toContain("“Pack the bags” is now “Pack the big bags”: its step follows it.");
    // A step tied by its words alone gets the new words.
    (rows[0] as Row).cells[0] = "Book the night ferry";
    linksChanged();
    await frame();
    await frame();
    expect(state.text).toContain('node ferry "Book the night ferry"');
    expect(state.writes).toHaveLength(2);
    off();
  });

  it("only says so where the diagram cannot be changed", async () => {
    const { rows } = tasks(ROWS);
    const element = document.createElement("div");
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "selfp-fl-node");
    g.setAttribute("data-id", "bags");
    element.append(g);
    document.body.append(element);
    const off = tieRecords(document, element, parseFlow('set data=tasks\nnode bags "Pack the bags"\n').diagram, { interactive: true, editable: false });
    (rows[1] as Row).cells[0] = "Pack the big bags";
    linksChanged();
    await frame();
    expect(element.querySelector(".selfp-fl-record-note")?.textContent).toBe("“Pack the bags” is now “Pack the big bags”: its step no longer stands for it; this diagram cannot be changed here.");
    off();
  });
});
