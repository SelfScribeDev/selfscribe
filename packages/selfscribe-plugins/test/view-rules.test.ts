// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// Column rules, who may change what, queries and the column menu (D153-D155), through the real
// engine: what a view writes is applied to the text and parsed again.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { localToday, isoDate, civilFromDays, type Payload } from "../src/client/view/model.js";

const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";

beforeAll(async () => {
  await init(readFileSync(WASM));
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

/** Draws view number `n` of `text` with a host that applies what it writes. */
async function mount(text: string, n = 0, editable = true): Promise<{ el: HTMLElement; host: FakeHost; p: Payload }> {
  // The client remembers a view's state (and hands a redrawn view to the one that wrote it)
  // by its line: each mount here starts from nothing.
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
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = (): string => isoDate(civilFromDays(Math.floor(localToday().key / 86400000)));
const head = "~~~ selfscribe\nuse data\n~~~\n";
const cellOf = (el: HTMLElement, row: number, col: number): HTMLElement => el.querySelector(`td[data-row="${row}"][data-col="${col}"]`) as HTMLElement;
const status = (el: HTMLElement): string => el.querySelector(".v-status")?.textContent ?? "";

/** Types `value` into a table cell and commits it. */
async function type(el: HTMLElement, row: number, col: number, value: string): Promise<void> {
  cellOf(el, row, col).click();
  const input = el.querySelector("td.v-editing input, td.v-editing select") as HTMLInputElement | HTMLSelectElement;
  input.value = value;
  if (input instanceof HTMLSelectElement) input.dispatchEvent(new Event("change"));
  else input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await flush();
  await flush();
}

const TASKS = `${head}\`\`\`data tasks\ntask:text required unique, status:choice(todo|done) default todo, finished:date when status = done then today else '', id:number readonly, created:date default today\nBrief, todo, , 1, 2026-01-05\nRoom, todo, , 2, 2026-01-06\n\`\`\`\n`;

describe("column rules (D153)", () => {
  it("reads the rules into the payload and reports what breaks them", () => {
    const bad = `${head}\`\`\`data t\nname:text required unique, n:number default lots\nAda, 1\n, 2\nada, 3\n\`\`\`\n`;
    const out = render(bad);
    expect(out.errors).toEqual(["5:28 default 'lots' does not fit column 'n'", "7:1 'name' is required", "8:1 'ada' is already used (column 'name' is unique)"]);
  });

  it("a change that makes a `when` test true sets its cell in the same step, and `else` when it stops", async () => {
    const { el, host } = await mount(TASKS);
    await type(el, 0, 1, "done");
    expect(host.requests).toHaveLength(1);
    expect(host.text).toContain(`Brief, done, ${today()}, 1, 2026-01-05\n`);
    // Shown in the reader's short form, the ISO date kept on the element.
    expect(cellOf(el, 0, 2).querySelector("time")?.getAttribute("datetime")).toBe(today());
    // Back to todo: the date is taken out again.
    const again = await mount(host.text);
    await type(again.el, 0, 1, "todo");
    expect(again.host.text).toContain("Brief, todo, , 1, 2026-01-05\n");
    // A cell typed in the same change is left as typed: the rule does not overrule the hand.
    expect(again.host.requests).toHaveLength(1);
  });

  it("refuses an empty required cell and a value a unique column already has, and says why", async () => {
    const { el, host } = await mount(TASKS);
    await type(el, 0, 0, "");
    expect(status(el)).toBe("task is required.");
    await type(el, 0, 0, "room");
    expect(status(el)).toBe("'room' is already used: task is unique.");
    expect(host.requests).toHaveLength(0);
    expect(host.text).toBe(TASKS);
    // Its own value in another spelling is not a clash.
    await type(el, 0, 0, "BRIEF");
    expect(host.text).toContain("BRIEF, todo");
    // What was refused before is no longer said.
    expect(status(el)).toBe("");
  });

  it("does not let a read-only column be typed in", async () => {
    const { el, host } = await mount(TASKS);
    expect(cellOf(el, 0, 3).getAttribute("aria-readonly")).toBe("true");
    cellOf(el, 0, 3).click();
    expect(el.querySelector("td.v-editing")).toBeNull();
    expect(host.requests).toHaveLength(0);
  });

  it("starts a new record with the defaults, and does not add one that breaks a rule", async () => {
    const { el, host } = await mount(TASKS);
    (Array.from(el.querySelectorAll(".v-bar button")).find((b) => b.textContent === "+ New") as HTMLElement).click();
    const fields = Array.from(el.querySelectorAll(".v-sheet .v-field")) as HTMLElement[];
    const input = (k: number) => fields[k]!.querySelector("input, select") as HTMLInputElement;
    expect(fields[0]!.textContent).toContain("Task *");
    expect(input(1).value).toBe("todo");
    expect(input(4).value).toBe(today());
    // The read-only column is shown, not typed in.
    expect(input(3).readOnly).toBe(true);
    const submit = (): void => void (el.querySelector(".v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    submit();
    await flush();
    expect(status(el)).toBe("Not added: task is required.");
    expect(host.requests).toHaveLength(0);
    // The form is still there, as it was filled.
    const name = el.querySelector(".v-sheet input") as HTMLInputElement;
    name.value = "Food";
    name.dispatchEvent(new Event("input"));
    submit();
    await flush();
    await flush();
    expect(host.text).toContain(`\nFood, todo, , , ${today()}\n`);
  });

  it("a new record that already meets a `when` test gets its value", async () => {
    const { el, host } = await mount(TASKS);
    (Array.from(el.querySelectorAll(".v-bar button")).find((b) => b.textContent === "+ New") as HTMLElement).click();
    const inputs = Array.from(el.querySelectorAll(".v-sheet .v-field input, .v-sheet .v-field select")) as HTMLInputElement[];
    inputs[0]!.value = "Done already";
    inputs[0]!.dispatchEvent(new Event("input"));
    inputs[1]!.value = "done";
    inputs[1]!.dispatchEvent(new Event("input"));
    (el.querySelector(".v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    await flush();
    expect(host.text).toContain(`\nDone already, done, ${today()}, , ${today()}\n`);
  });

  it("leaves a hidden column out unless the view names it", async () => {
    const doc = `${head}\`\`\`data t\nname, secret:text hidden\nAda, x\n\`\`\`\n\nview: t columns name, secret\n`;
    const a = await mount(doc, 0);
    expect(a.p.view.columns).toEqual(["name"]);
    const b = await mount(doc, 1);
    expect(b.p.view.columns).toEqual(["name", "secret"]);
  });
});

const JOBS = `${head}\`\`\`data jobs as hidden\njob, client, hours:number, done:bool\nSurvey, Harbour Co, 12, no\nMenu, Cafe Luna, 4, yes\nPlans, Harbour Co, 30, no\nSigns, Cafe Luna, 9, no\n\`\`\`\n\n`;

describe("a form's layout (D170)", () => {
  const FORM = `${head}\`\`\`data jobs as hidden\njob:text required placeholder 'Survey', client:text help 'required for the invoice', hours:number, done:bool\nSurvey, Harbour Co, 12, no\n\`\`\`\n\nview: jobs as form layout Work: job | client, "Time spent": hours\n`;

  it("draws lines of fields under their groups, with help and placeholders", async () => {
    expect(render(FORM).errors).toEqual([]);
    const { el, host } = await mount(FORM);
    expect(Array.from(el.querySelectorAll(".v-set > legend")).map((l) => l.textContent)).toEqual(["Work", "Time spent"]);
    const lines = Array.from(el.querySelectorAll(".v-line"));
    expect(lines.map((l) => Array.from(l.querySelectorAll("input")).map((i) => i.getAttribute("aria-label")))).toEqual([["job", "client"], ["hours"]]);
    const job = el.querySelector('input[aria-label="job"]') as HTMLInputElement;
    expect(job.placeholder).toBe("Survey");
    expect(job.closest("label")?.firstChild?.textContent).toBe("Job *");
    expect(el.querySelector(".v-help")?.textContent).toBe("required for the invoice");
    // A column the layout leaves out is not in the form.
    expect(el.querySelector('input[aria-label="done"]')).toBeNull();
    // Filled in and sent, it is a new record.
    job.value = "Menu";
    job.dispatchEvent(new Event("input"));
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    await flush();
    expect(host.text).toMatch(/\nMenu,/);
  });

  it("`linked card` shows the picked record as a card, `linked none` not at all (D213)", async () => {
    const doc = (how: string): string =>
      `${head}\`\`\`data clients as hidden\nname, rate:number, city, phone, contact\nHarbour Co, 80, Leith, 555 0101, Ana\n\`\`\`\n\n\`\`\`data jobs as hidden\njob, client:choice(from clients.name)\nSurvey, Harbour Co\n\`\`\`\n\nview: jobs as form${how}\n`;
    expect(render(doc(" linked card")).errors).toEqual([]);
    // A form opens on a new record: the client is picked first.
    const picked = async (how: string): Promise<HTMLElement> => {
      const { el } = await mount(doc(how));
      (el.querySelector('[role="combobox"][aria-label="client"]') as HTMLElement).click();
      const search = el.querySelector(".v-pick-search") as HTMLInputElement;
      search.value = "harbour";
      search.dispatchEvent(new Event("input"));
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      return el;
    };
    expect((await picked("")).querySelector(".v-linked")?.textContent).toBe("Rate 80City LeithPhone 555 0101");
    expect((await picked(" linked card")).querySelector(".v-linked.v-linked-card")?.textContent).toBe("Rate 80City LeithPhone 555 0101Contact Ana");
    expect((await picked(" linked none")).querySelector(".v-linked")).toBeNull();
    expect(render(doc(" linked big")).errors.join(" ")).toContain("'linked' is followed by card, line or none");
  });

  it("shows a few choices as buttons and a rating as stars, and works a lookup out as it is typed (D171)", async () => {
    const doc = `${head}\`\`\`data clients as hidden\nname, rate:number, city\nHarbour Co, 80, Leith\nTide Ltd, 95, Oban\n\`\`\`\n\n\`\`\`data jobs as hidden\njob, client:choice(from clients.name), status:choice(draft|sent|won), hours:number, total = hours * client.rate, stars:rating\nSurvey, Harbour Co, sent, 2, 4\n\`\`\`\n\nview: jobs as form\n`;
    expect(render(doc).errors).toEqual([]);
    const { el, host } = await mount(doc);
    const set = (name: string, value: string): void => {
      const input = el.querySelector(`[aria-label="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input"));
    };
    // A column that picks from another table is a picker (D173): its list shows each record
    // with its other fields, and typing any of them finds it.
    const pick = el.querySelector('[role="combobox"][aria-label="client"]') as HTMLElement;
    pick.click();
    const search = el.querySelector(".v-pick-search") as HTMLInputElement;
    expect(Array.from(el.querySelectorAll(".v-pick-opt")).map((o) => Array.from(o.children).map((c) => c.textContent))).toEqual([
      ["Harbour Co", "80", "Leith"],
      ["Tide Ltd", "95", "Oban"],
    ]);
    search.value = "oban";
    search.dispatchEvent(new Event("input"));
    expect(Array.from(el.querySelectorAll(".v-pick-key")).map((o) => o.textContent)).toEqual(["Tide Ltd"]);
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(el.querySelector(".v-pick-pop")).toBeNull();
    expect(pick.querySelector(".v-pick-value")?.textContent).toBe("Tide Ltd");
    // The picked client's other fields show under the field, and the total follows the hours.
    expect(el.querySelector(".v-linked")?.textContent).toBe("Rate 95City Oban");
    set("hours", "3");
    expect((el.querySelector('[aria-label="total"]') as HTMLInputElement).value).toBe("285");
    // Three short choices are buttons side by side; the one clicked is the value.
    const status = el.querySelector('[role="radiogroup"][aria-label="status"]') as HTMLElement;
    const buttons = Array.from(status.querySelectorAll("button")) as HTMLElement[];
    expect(buttons.map((b) => b.textContent)).toEqual(["draft", "sent", "won"]);
    buttons[2]!.click();
    expect(buttons.map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]);
    // Stars: the fourth one clicked is four.
    const stars = Array.from(el.querySelectorAll('[role="radiogroup"][aria-label="stars"] button')) as HTMLElement[];
    stars[3]!.click();
    expect(stars.filter((b) => b.classList.contains("is-on"))).toHaveLength(4);
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    await flush();
    expect(host.text).toMatch(/\n, Tide Ltd, won, 3, 4\n/);
  });

  it("shows another table's records as lines of the record, under their groups, and writes them (D172)", async () => {
    const doc = `${head}\`\`\`data stock as hidden\nitem, group, price:number\nPlank, In stock, 18.50\nScrews, In stock, 0.12\nFitting, Labour, 55\n\`\`\`\n\n\`\`\`data lines as hidden\nquote:choice(from quotes.title), group, item:choice(from stock.item) required, qty:number default 1, total = qty * item.price\nDeck, Materials, Plank, 30\nDeck, Work, Fitting, 2\nShed, Materials, Screws, 100\n\`\`\`\n\n\`\`\`data quotes as hidden\ntitle, sum = sum(lines.total)\nDeck\nShed\n\`\`\`\n\nview: quotes as form layout title | sum, Lines: lines\n`;
    expect(render(doc).errors).toEqual([]);
    const first = await mount(doc);
    // A new record has an empty line ready: its first line adds the record too.
    expect(first.el.querySelectorAll(".v-item.is-new")).toHaveLength(1);
    const choose = first.el.querySelector('select[aria-label="Record to edit"]') as HTMLSelectElement;
    choose.value = "0";
    choose.dispatchEvent(new Event("change"));
    const el = first.el;
    // Deck's lines only, under their groups, each with what it works out; then the sums.
    expect(Array.from(el.querySelectorAll(".v-items-group")).map((g) => g.firstChild?.textContent)).toEqual(["Materials", "Work"]);
    const saved = (): HTMLElement[] => Array.from(el.querySelectorAll(".v-item:not(.is-new)")) as HTMLElement[];
    expect(saved().map((r) => (r.querySelector('[aria-label="total"]') as HTMLInputElement).value)).toEqual(["555.00", "110"]);
    expect(Array.from(el.querySelectorAll(".v-items-foot span")).map((s) => s.textContent)).toEqual(["", "2 lines", "32", "665.00", ""]);
    // A quantity typed follows in the line's total at once, and is written when the field is left.
    const qty = saved()[0]!.querySelector('[aria-label="qty"]') as HTMLInputElement;
    qty.value = "10";
    qty.dispatchEvent(new Event("input"));
    expect((saved()[0]!.querySelector('[aria-label="total"]') as HTMLInputElement).value).toBe("185.00");
    qty.dispatchEvent(new Event("change"));
    await flush();
    await flush();
    expect(first.host.text).toContain("\nDeck, Materials, Plank, 10\n");
    // The empty line of a group becomes a line of it once its item is picked.
    const draft = el.querySelector(".v-item.is-new") as HTMLElement;
    (draft.querySelector('[role="combobox"]') as HTMLElement).click();
    const search = draft.querySelector(".v-pick-search") as HTMLInputElement;
    search.value = "screw";
    search.dispatchEvent(new Event("input"));
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await flush();
    await flush();
    expect(first.host.text).toContain("\nDeck, Materials, Screws, 1\n");
    // The text as it now is reads back without a problem, and the quote's own sum follows.
    expect(render(first.host.text).errors).toEqual([]);
    const again = await mount(first.host.text);
    const pick = again.el.querySelector('select[aria-label="Record to edit"]') as HTMLSelectElement;
    pick.value = "0";
    pick.dispatchEvent(new Event("change"));
    expect((again.el.querySelector('[aria-label="sum"]') as HTMLInputElement).value).toBe("295.12");
  });

  it("moves a line with Alt and an arrow, renames a group, and duplicates a line (D180)", async () => {
    const doc = `${head}\`\`\`data lines as hidden\nquote:choice(from quotes.title), group, what:text required, qty:number default 1\nDeck, Materials, Plank, 30\nDeck, Work, Fitting, 2\nShed, Materials, Screws, 100\n\`\`\`\n\n\`\`\`data quotes as hidden\ntitle\nDeck\nShed\n\`\`\`\n\nview: quotes as form layout title, Lines: lines\n`;
    const open = async (): Promise<{ el: HTMLElement; host: FakeHost; rows: HTMLElement[] }> => {
      const m = await mount(doc);
      const choose = m.el.querySelector('select[aria-label="Record to edit"]') as HTMLSelectElement;
      choose.value = "0";
      choose.dispatchEvent(new Event("change"));
      return { ...m, rows: Array.from(m.el.querySelectorAll(".v-item:not(.is-new)")) as HTMLElement[] };
    };
    const linesOf = (text: string): string[] => text.split("\n").filter((l) => /^(Deck|Shed), /.test(l));
    // Down from the last line of its group: it goes after the next line, into that line's group.
    const moved = await open();
    (moved.rows[0]!.querySelector('[aria-label="qty"]') as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
    await flush();
    await flush();
    expect(linesOf(moved.host.text)).toEqual(["Deck, Work, Fitting, 2", "Deck, Work, Plank, 30", "Shed, Materials, Screws, 100"]);
    expect(render(moved.host.text).errors).toEqual([]);
    // A group renamed: this quote's lines of it, as one step; another quote's keep theirs.
    const renamed = await open();
    (renamed.el.querySelector("button.v-items-groupname") as HTMLElement).click();
    const field = renamed.el.querySelector("input.is-rename") as HTMLInputElement;
    field.value = "Timber";
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await flush();
    await flush();
    expect(linesOf(renamed.host.text)).toEqual(["Deck, Timber, Plank, 30", "Deck, Work, Fitting, 2", "Shed, Materials, Screws, 100"]);
    expect(renamed.host.requests).toHaveLength(1);
    // A line duplicated is a new line with the same cells.
    const copied = await open();
    (copied.rows[0]!.querySelector(".v-item-copy") as HTMLElement).click();
    await flush();
    await flush();
    expect(linesOf(copied.host.text)).toEqual(["Deck, Materials, Plank, 30", "Deck, Work, Fitting, 2", "Shed, Materials, Screws, 100", "Deck, Materials, Plank, 30"]);
  });

  it("keeps a value within its least, most and shape, and says which it broke (D179)", async () => {
    const doc = `${head}\`\`\`data parts as hidden\ncode:text pattern AA-99, qty:number min 1 max 10\nAB-12, 5\n\`\`\`\n\nview: parts as form\n`;
    expect(render(doc).errors).toEqual([]);
    const { el, host } = await mount(doc);
    const set = (name: string, value: string): string => {
      const input = el.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input"));
      return input.closest(".v-field")?.querySelector(".v-error")?.textContent ?? "";
    };
    expect(set("qty", "0")).toBe("'0' is less than 1");
    expect(set("qty", "11")).toBe("'11' is more than 10");
    expect(set("code", "AB12")).toBe("'AB12' does not fit the pattern AA-99");
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(el.querySelector(".v-status")?.textContent).toBe("Not added: 'AB12' does not fit the pattern AA-99 (code).");
    expect(host.requests).toHaveLength(0);
    expect([set("code", "CD-34"), set("qty", "10")]).toEqual(["", ""]);
  });

  it("a whole group is shown on a test of its own, and what it holds is not asked for while it is away (D210)", async () => {
    const doc = `${head}\`\`\`data firms as hidden\nname, kind:choice(firm|person) default person, vat:text required, reg:text, note\nA, person, , ,\n\`\`\`\n\nview: firms as form layout Who: name | kind, "Tax (if kind = firm)": vat | reg, Other: note\n`;
    // `required` is the table's rule, whatever one form shows: the engine still says it.
    expect(render(doc).errors).toEqual(["6:12 'vat' is required"]);
    const { el, host } = await mount(doc);
    const sets = Array.from(el.querySelectorAll(".v-set")) as HTMLElement[];
    expect(sets.map((s) => `${s.querySelector("legend")?.textContent}${s.hidden ? " (away)" : ""}`)).toEqual(["Who", "Tax (away)", "Other"]);
    // Away, its required field does not stop the form.
    const name = el.querySelector('form.v-sheet input[aria-label="name"]') as HTMLInputElement;
    name.value = "B";
    name.dispatchEvent(new Event("input"));
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(host.requests).toHaveLength(1);
    (Array.from(el.querySelectorAll('[role="radiogroup"][aria-label="kind"] button')).find((b) => b.textContent === "firm") as HTMLElement).click();
    expect((el.querySelectorAll(".v-set")[1] as HTMLElement).hidden).toBe(false);
    // A test that cannot be read is said.
    expect(render(doc.replace("kind = firm", "nothing = firm")).errors.join(" ")).toContain("the group 'Tax' has a test that cannot be read");
  });

  it("with `warn` a value outside its limits is written, and marked where it shows (D209)", async () => {
    const doc = `${head}\`\`\`data parts as hidden\ncode:text pattern AA-99, qty:number min 1 max 10 warn\nAB-12, 50\n\`\`\`\n\nview: parts as form\n`;
    const { el, host } = await mount(doc);
    const set = (name: string, value: string): HTMLElement => {
      const input = el.querySelector(`form.v-sheet input[aria-label="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input"));
      return input.closest(".v-field") as HTMLElement;
    };
    set("code", "CD-34");
    const field = set("qty", "11");
    expect([field.querySelector(".v-error")?.textContent, field.classList.contains("is-warn"), field.classList.contains("is-bad")]).toEqual(["'11' is more than 10", true, false]);
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(host.requests).toHaveLength(1);
    // The record already outside its limit shows as it is, with the reason on it.
    const table = await mount(`${head}\`\`\`data parts as table\ncode:text pattern AA-99, qty:number min 1 max 10 warn\nAB-12, 50\n\`\`\`\n`);
    const marked = Array.from(table.el.querySelectorAll(".v-warn")).map((n) => `${n.textContent}: ${n.getAttribute("title")}`);
    expect(marked).toContain("50: '50' is more than 10");
    expect(table.el.querySelectorAll(".v-bad").length).toBe(0);
  });

  it("a group none of whose fields apply is gone, heading and all (D174)", async () => {
    const doc = `${head}\`\`\`data firms as hidden\nname, kind:choice(firm|person) default person, vat:text if kind = firm, reg:text if kind = firm\nA, person, ,\n\`\`\`\n\nview: firms as form layout Who: name | kind, Tax: vat | reg\n`;
    const { el } = await mount(doc);
    const tax = el.querySelectorAll(".v-set")[1] as HTMLElement;
    expect(tax.hidden).toBe(true);
    (Array.from(el.querySelectorAll('[role="radiogroup"][aria-label="kind"] button')).find((b) => b.textContent === "firm") as HTMLElement).click();
    expect(tax.hidden).toBe(false);
  });

  it("a price follows its source until one is typed, and goes back to it (D175)", async () => {
    const doc = `${head}\`\`\`data stock as hidden\nitem, price:number\nPlank, 18.50\nScrews, 0.12\n\`\`\`\n\n\`\`\`data lines as hidden\nquote:choice(from quotes.title), item:choice(from stock.item) required, qty:number default 1, price:number follows item.price, total = qty * price\nDeck, Plank, 2,\nDeck, Screws, 10, 0.10\n\`\`\`\n\n\`\`\`data quotes as hidden\ntitle:text required, sum = sum(lines.total)\nDeck\n\`\`\`\n\nview: quotes as form layout title | sum, Lines: lines\n`;
    expect(render(doc).errors).toEqual([]);
    const { el, host } = await mount(doc);
    const choose = el.querySelector('select[aria-label="Record to edit"]') as HTMLSelectElement;
    choose.value = "0";
    choose.dispatchEvent(new Event("change"));
    const rows = Array.from(el.querySelectorAll(".v-item:not(.is-new)")) as HTMLElement[];
    const price = (k: number): HTMLInputElement => rows[k]!.querySelector('[aria-label="price"]') as HTMLInputElement;
    const total = (k: number): string => (rows[k]!.querySelector('[aria-label="total"]') as HTMLInputElement).value;
    const cell = (k: number): HTMLElement => price(k).closest(".v-cell") as HTMLElement;
    // The first line's price is the plank's; the second was typed over the screws' price.
    expect([price(0).value, price(0).placeholder, cell(0).classList.contains("is-follow"), total(0)]).toEqual(["", "18.50", true, "37.00"]);
    expect([price(1).value, price(1).placeholder, cell(1).classList.contains("is-over"), total(1)]).toEqual(["0.10", "0.12", true, "1.00"]);
    expect((cell(1).querySelector(".v-reset") as HTMLElement).hidden).toBe(false);
    expect((cell(0).querySelector(".v-reset") as HTMLElement).hidden).toBe(true);
    // The quote's sum reads the price each line really has.
    expect((el.querySelector('[aria-label="sum"]') as HTMLInputElement).value).toBe("38.00");
    // A price typed is the line's own from then on.
    price(0).value = "15";
    price(0).dispatchEvent(new Event("input"));
    expect([total(0), cell(0).classList.contains("is-over")]).toEqual(["30", true]);
    price(0).dispatchEvent(new Event("change"));
    await flush();
    await flush();
    expect(host.text).toContain("\nDeck, Plank, 2, 15\n");
    expect(render(host.text).errors).toEqual([]);
    // Drawn again from the text as it now is (the app does after each write): Reset empties
    // the typed price, and the line follows the screws' price again.
    const again = await mount(host.text);
    const pick = again.el.querySelector('select[aria-label="Record to edit"]') as HTMLSelectElement;
    pick.value = "0";
    pick.dispatchEvent(new Event("change"));
    const second = again.el.querySelectorAll(".v-item:not(.is-new)")[1] as HTMLElement;
    (second.querySelector(".v-reset") as HTMLElement).click();
    await flush();
    await flush();
    expect(again.host.text.split("\n").filter((l) => l.startsWith("Deck, Screws"))).toEqual(["Deck, Screws, 10, "]);
    expect([(second.querySelector('[aria-label="price"]') as HTMLInputElement).value, (second.querySelector('[aria-label="total"]') as HTMLInputElement).value]).toEqual(["", "1.20"]);
    expect(render(again.host.text).errors).toEqual([]);
  });

  it("the first line of a record not added yet adds the record first (D172)", async () => {
    const doc = `${head}\`\`\`data stock as hidden\nitem, price:number\nPlank, 18.50\n\`\`\`\n\n\`\`\`data lines as hidden\nquote:choice(from quotes.title), item:choice(from stock.item) required, qty:number default 1\nDeck, Plank, 2\n\`\`\`\n\n\`\`\`data quotes as hidden\ntitle:text required, client:text required\nDeck, Harbour Co\n\`\`\`\n\nview: quotes as form layout title | client, Lines: lines\n`;
    const { el, host } = await mount(doc);
    const pick = (): void => {
      (el.querySelector('.v-item.is-new [role="combobox"]') as HTMLElement).click();
      (el.querySelector(".v-pick-search") as HTMLInputElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    };
    // The record lacks something: the line waits, and says why.
    pick();
    await flush();
    expect(el.querySelector(".v-status")?.textContent).toContain("title is required");
    expect(host.requests).toHaveLength(0);
    for (const [name, value] of [["title", "Shed"], ["client", "Tide Ltd"]] as const) {
      const input = el.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input"));
    }
    pick();
    await flush();
    await flush();
    expect(host.text).toContain("\nShed, Tide Ltd\n");
  });

  const FIRMS = `${head}\`\`\`data firms as hidden\nname:text required, kind:choice(firm|person) default person, vat:text if kind = firm required, street, city:text required\nA, person, , S, C\n\`\`\`\n\n`;

  it("goes through its groups in steps, and shows a field only on its test (D174)", async () => {
    const doc = `${FIRMS}view: firms as form steps layout Who: name | kind, vat, Where: street | city\n`;
    expect(render(doc).errors).toEqual([]);
    const { el, host } = await mount(doc);
    const set = (name: string, value: string): void => {
      const input = el.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event("input"));
    };
    const button = (text: string): HTMLButtonElement => Array.from(el.querySelectorAll(".v-sheet-actions button")).find((b) => b.textContent === text) as HTMLButtonElement;
    const tabs = Array.from(el.querySelectorAll(".v-step")) as HTMLButtonElement[];
    const boxes = Array.from(el.querySelectorAll(".v-set")) as HTMLElement[];
    expect(tabs.map((t) => t.textContent)).toEqual(["1Who", "2Where"]);
    // The second step is shut until the first holds what it must; a new record is added on the last.
    expect([tabs[1]!.disabled, boxes[0]!.hidden, boxes[1]!.hidden, button("Add record").hidden, button("Next").hidden]).toEqual([true, false, true, true, false]);
    // `vat` shows only for a firm.
    const vat = (el.querySelector('input[aria-label="vat"]') as HTMLElement).closest(".v-field") as HTMLElement;
    expect(vat.hidden).toBe(true);
    button("Next").click();
    expect(el.querySelector(".v-field.is-bad .v-error")?.textContent).toBe("Required");
    expect(boxes[0]!.hidden).toBe(false);
    set("name", "B");
    (Array.from(el.querySelectorAll('[role="radiogroup"][aria-label="kind"] button')).find((b) => b.textContent === "firm") as HTMLElement).click();
    expect(vat.hidden).toBe(false);
    // Shown, it is required: the step does not go on without it.
    button("Next").click();
    expect(boxes[0]!.hidden).toBe(false);
    set("vat", "GB1");
    expect(tabs[1]!.disabled).toBe(false);
    button("Next").click();
    expect([boxes[0]!.hidden, boxes[1]!.hidden, button("Add record").hidden, button("Next").hidden, button("Back").hidden]).toEqual([true, false, false, true, false]);
    expect(tabs[0]!.querySelector(".v-step-n")?.textContent).toBe("✓");
    set("city", "X");
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    await flush();
    expect(host.text).toContain("\nB, firm, GB1, , X\n");
    // A person needs no VAT number: the hidden field holds nothing and stops nothing.
    expect(render(`${FIRMS}`).errors).toEqual([]);
  });

  it("folds its groups into sections: the one worked in open, the others a line each (D174)", async () => {
    const doc = `${FIRMS}view: firms as form sections layout Who: name | kind, vat, Where: street | city\n`;
    const { el } = await mount(doc);
    const boxes = Array.from(el.querySelectorAll(".v-set")) as HTMLElement[];
    const folds = Array.from(el.querySelectorAll(".v-fold")) as HTMLElement[];
    const shut = (): boolean[] => boxes.map((b) => b.classList.contains("is-shut"));
    expect(shut()).toEqual([false, true]);
    expect(folds.map((f) => f.querySelector(".v-fold-state")?.textContent)).toEqual(["1 to fill", "1 to fill"]);
    const name = el.querySelector('input[aria-label="name"]') as HTMLInputElement;
    name.value = "Quay Works";
    name.dispatchEvent(new Event("input"));
    folds[1]!.click();
    expect(shut()).toEqual([true, false]);
    // The folded one says what it holds, and that nothing is missing.
    expect(folds[0]!.querySelector(".v-fold-summary")?.textContent).toBe("Quay Works · person");
    expect(folds[0]!.querySelector(".v-fold-state")?.textContent).toBe("✓");
    // Sending it with a group that lacks something opens that group and says what.
    folds[0]!.click();
    (el.querySelector("form.v-sheet") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(shut()).toEqual([true, false]);
    expect(boxes[1]!.querySelector(".v-field.is-bad .v-error")?.textContent).toBe("Required");
  });

  it("keeps the layout when the view's line is saved", async () => {
    const { el, host } = await mount(FORM);
    (Array.from(el.querySelectorAll(".v-kinds button")).find((b) => b.textContent === "Table") as HTMLElement).click();
    (Array.from(el.querySelectorAll(".v-bar button")).find((b) => b.textContent === "Save view") as HTMLElement).click();
    await flush();
    await flush();
    expect(host.text).toContain('view: jobs layout Work: job | client, "Time spent": hours\n');
    expect(render(host.text).errors).toEqual([]);
  });
});

describe("who changes records, by name (D178)", () => {
  const QUOTES = `${head}\`\`\`data quotes editors ana, tom\ntitle, price:number editors ana\nDeck, 5\n\`\`\`\n`;
  /** Draws the first view for a person of that name (null: a host that does not say who it is). */
  async function as(name: string | null): Promise<{ el: HTMLElement; host: FakeHost }> {
    vi.resetModules();
    const { createViewClient } = await import("../src/client/view/view.js");
    const box = document.createElement("div");
    box.innerHTML = render(QUOTES).html;
    document.body.replaceChildren(box);
    const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
    const host = new FakeHost(QUOTES);
    await createViewClient(name === null ? {} : { user: () => name }).hydrate(el, { name: "view", root: box, warnOnce: () => undefined, edits: host });
    return { el, host };
  }

  it("shows the records to anyone else, and says who the editors are", async () => {
    expect(render(QUOTES).errors).toEqual([]);
    for (const name of [null, "", "Kit"]) {
      const { el, host } = await as(name);
      expect(el.querySelector(".v-tag")?.textContent).toBe("Only ana and tom");
      expect(el.querySelector(".v-tag")?.getAttribute("title")).toContain(name ? "change records here." : "Set your name in Settings");
      expect(Array.from(el.querySelectorAll(".v-bar button")).map((b) => b.textContent)).not.toContain("+ New");
      cellOf(el, 0, 0).click();
      expect(el.querySelector("td.v-editing")).toBeNull();
      expect(host.requests).toHaveLength(0);
    }
  });

  it("an editor changes them, whatever the capitals; a column's own editors are fewer", async () => {
    const tom = await as("TOM");
    expect(tom.el.querySelector(".v-tag")).toBeNull();
    await type(tom.el, 0, 0, "Deck two");
    expect(tom.host.text).toContain("\nDeck two, 5\n");
    // Tom is not one of the price's editors: the cell is shown, not typed in.
    expect(cellOf(tom.el, 0, 1).getAttribute("aria-readonly")).toBe("true");
    expect(cellOf(tom.el, 0, 1).getAttribute("title")).toBe("Only ana changes this.");
    const ana = await as("ana");
    await type(ana.el, 0, 1, "7");
    expect(ana.host.text).toContain("\nDeck, 7\n");
  });
});

describe("who may change what (D154)", () => {
  it("`readonly` shows the records and changes none; on the source it holds for every view", async () => {
    const own = await mount(`${JOBS}view: jobs readonly\n`);
    expect(own.el.classList.contains("v-readonly")).toBe(true);
    expect(own.el.querySelector(".v-tag")?.textContent).toBe("Read only");
    expect(Array.from(own.el.querySelectorAll(".v-bar button")).map((b) => b.textContent)).not.toContain("+ New");
    cellOf(own.el, 0, 0).click();
    expect(own.el.querySelector("td.v-editing")).toBeNull();
    const source = await mount(`${JOBS.replace("as hidden", "as hidden readonly")}view: jobs\n`);
    expect(source.p.view.readonly).toBe(true);
    expect(source.el.querySelector(".v-del")).toBeNull();
  });

  it("`locked` never offers Save view; without it a change of sort does", async () => {
    const locked = await mount(`${JOBS}view: jobs locked\n`);
    (locked.el.querySelector("th") as HTMLElement).click();
    const names = (el: HTMLElement): (string | null)[] => Array.from(el.querySelectorAll(".v-bar button")).map((b) => b.textContent);
    expect(names(locked.el)).not.toContain("Save view");
    expect(locked.el.querySelector(".v-tag")?.textContent).toBe("Locked");
    // Records are still edited: locked is about the view's line, not the data.
    await type(locked.el, 0, 2, "13");
    expect(locked.host.text).toContain("Survey, Harbour Co, 13, no");
    const free = await mount(`${JOBS}view: jobs\n`);
    (free.el.querySelector("th") as HTMLElement).click();
    expect(names(free.el)).toContain("Save view");
  });

  it("`unlocked` writes what is changed in the view into its line by itself, keeping its own words", async () => {
    const { el, host } = await mount(`${JOBS}view: jobs unlocked views table, cards title "All jobs"\n`);
    (el.querySelector("th") as HTMLElement).click();
    expect(Array.from(el.querySelectorAll(".v-bar button")).map((b) => b.textContent)).not.toContain("Save view");
    await wait(800);
    expect(host.text).toContain('view: jobs sort job title "All jobs" unlocked views table, cards\n');
    expect(render(host.text).errors).toEqual([]);
  });

  it("`views` chooses the kinds offered, the first being the one drawn; one kind hides the choice", async () => {
    const some = await mount(`${JOBS}view: jobs views cards, table\n`);
    expect(some.p.view.kind).toBe("cards");
    expect(Array.from(some.el.querySelectorAll(".v-kinds button")).map((b) => b.textContent)).toEqual(["Cards", "Table"]);
    const none = await mount(`${JOBS}view: jobs as list views none\n`);
    expect(none.el.querySelector(".v-kinds")).toBeNull();
    // The source says it for all its views.
    const all = await mount(`${JOBS.replace("as hidden", "as hidden views table, list")}view: jobs\n`);
    expect(Array.from(all.el.querySelectorAll(".v-kinds button")).map((b) => b.textContent)).toEqual(["Table", "List"]);
  });
});

describe("queries (D155)", () => {
  const doc = `${JOBS}\`\`\`data open from jobs where not done and hours > 5 as hidden\n% job, cost = hours * 10\n\`\`\`\n\nview: open as table sum cost\n`;

  it("names the records of another source that pass a test, with columns of its own", async () => {
    expect(render(doc).errors).toEqual([]);
    const { p, el } = await mount(doc);
    expect(p.records.map((r) => r[2])).toEqual(["Survey", "Plans", "Signs"]);
    expect(p.columns.map((c) => c.name)).toEqual(["job", "client", "hours", "done", "cost"]);
    expect(el.querySelector("tfoot")?.textContent).toContain("510");
  });

  it("an edit made in a view of the query goes to the source's own line", async () => {
    const { el, host } = await mount(doc);
    await type(el, 0, 2, "20");
    expect(host.text).toContain("Survey, Harbour Co, 20, no\n");
    // The record that no longer passes is gone from the query when the text is read again.
    const next = host.text.replace("Plans, Harbour Co, 30, no", "Plans, Harbour Co, 30, yes");
    expect((await mount(next)).p.records.map((r) => r[2])).toEqual(["Survey", "Signs"]);
  });

  it("says when a query's source is missing or two take from each other", () => {
    const out = render(`${head}\`\`\`data a from b where x = 1\n\`\`\`\n\n\`\`\`data b from a\n\`\`\`\n\n\`\`\`data c from nowhere\n\`\`\`\n`);
    expect(out.errors).toEqual([
      "4:16 'b' takes its records from this source, which takes them from it",
      "7:16 'a' takes its records from this source, which takes them from it",
      "10:16 unknown source 'nowhere'",
    ]);
  });
});

describe("queries that total, and going to a linked record (D156, D157)", () => {
  const doc = `${head}\`\`\`data clients as hidden\nname, rate:number\nHarbour Co, 80\nCafe Luna, 60\n\`\`\`\n\n\`\`\`data jobs\njob, client:choice(from clients.name), hours:number, done:bool\nSurvey, Harbour Co, 12, no\nMenu, Cafe Luna, 4, yes\nPlans, Harbour Co, 30, no\n\`\`\`\n\n\`\`\`data load from jobs where not done per client sum hours avg hours count\n% client, days = sum_hours / 8\n\`\`\`\n\nview: load as table sort sum_hours desc\n`;

  it("one record per value, with totals as columns a view can name; no view can change them", async () => {
    expect(render(doc).errors).toEqual([]);
    const { p, el } = await mount(doc, 1);
    expect(p.columns.map((c) => c.name)).toEqual(["client", "sum_hours", "avg_hours", "records", "days"]);
    expect(p.records.map((r) => r.slice(2))).toEqual([["Harbour Co", "42", "21", "2", "5.25"]]);
    expect(p.view.readonly).toBe(true);
    expect(el.classList.contains("v-readonly")).toBe(true);
    cellOf(el, 0, 1).click();
    expect(el.querySelector("td.v-editing")).toBeNull();
    // A view of it sorts by a total.
    expect((await mount(doc, 2)).p.view.sort).toEqual([["sum_hours", "desc"]]);
  });

  it("a value taken from another source has an arrow that goes to its record", async () => {
    const box = document.createElement("div");
    box.innerHTML = render(doc).html;
    document.body.replaceChildren(box);
    const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
    vi.resetModules();
    const { createViewClient, payloadOf } = await import("../src/client/view/view.js");
    const p = payloadOf(el) as Payload;
    const link = p.columns[1]?.link;
    expect(link?.source).toBe("clients");
    expect(link?.file).toBeNull();
    // The offsets are where the clients' own lines start.
    expect(link?.at.map(([v, at]) => [v, doc.slice(at, at + v.length)])).toEqual([["Harbour Co", "Harbour Co"], ["Cafe Luna", "Cafe Luna"]]);
    const went: [string | null, number][] = [];
    const host = new FakeHost(doc) as FakeHost & { reveal: EditHost["reveal"] };
    host.reveal = (_el, file, offset) => void went.push([file, offset]);
    await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, edits: host });
    (cellOf(el, 1, 1).querySelector(".v-go") as HTMLElement).click();
    expect(went).toEqual([[null, link?.at[1]?.[1]]]);
    // The click went to the record; it did not start editing the cell.
    expect(el.querySelector("td.v-editing")).toBeNull();
  });
});

describe("totals read through the column they are per, and a record of a database table (D161, D162)", () => {
  const doc = `${head}\`\`\`data clients as hidden\nname, rate:number, city\nHarbour Co, 80, Leith\nCafe Luna, 60, Porto\n\`\`\`\n\n\`\`\`data jobs as hidden\njob, client:choice(from clients.name), hours:number\nSurvey, Harbour Co, 12\nMenu, Cafe Luna, 4\nPlans, Harbour Co, 30\n\`\`\`\n\n\`\`\`data bill from jobs per client sum hours\n% client, cost = sum_hours * client.rate, city = client.city\n\`\`\`\n`;

  it("a calculated column of the totals looks up the other source", async () => {
    expect(render(doc).errors).toEqual([]);
    const { p } = await mount(doc);
    expect(p.columns.map((c) => c.name)).toEqual(["client", "sum_hours", "cost", "city"]);
    expect(p.records.map((r) => r.slice(2))).toEqual([["Harbour Co", "42", "3360", "Leith"], ["Cafe Luna", "4", "240", "Porto"]]);
    // The totals' own column still leads to the clients' lines.
    expect(p.columns[0]?.link?.source).toBe("clients");
  });

  it("the arrow of a value from a database table opens a card with that record", async () => {
    // The fixture reads `155-shop.sqlite/clients.csv`, as the desktop app reads a table.
    const html = readFileSync("../../spec/conformance/155-data-table-peek.html", "utf8");
    vi.resetModules();
    const { createViewClient, payloadOf } = await import("../src/client/view/view.js");
    const box = document.createElement("div");
    box.innerHTML = html;
    document.body.replaceChildren(box);
    const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
    const p = payloadOf(el) as Payload;
    expect(p.columns[1]?.link?.peek?.columns).toEqual(["id", "name", "city", "rate"]);
    const went: unknown[] = [];
    const host = new FakeHost("") as FakeHost & { reveal: EditHost["reveal"] };
    host.reveal = (...args) => void went.push(args);
    await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, edits: host });
    const go = cellOf(el, 1, 1).querySelector(".v-go") as HTMLElement;
    expect(go.getAttribute("aria-label")).toBe("Show Cafe Luna of clients");
    go.click();
    const card = el.querySelector(".v-peek") as HTMLElement;
    expect(card.getAttribute("aria-label")).toBe("Cafe Luna, a record of clients");
    expect(Array.from(card.querySelectorAll("dt")).map((n) => n.textContent)).toEqual(["id", "name", "city", "rate"]);
    expect(Array.from(card.querySelectorAll("dd")).map((n) => n.textContent)).toEqual(["2", "Cafe Luna", "Porto", "60"]);
    // Nothing was asked of the host: there is no text to open. No cell went into editing.
    expect(went).toEqual([]);
    expect(el.querySelector("td.v-editing")).toBeNull();
    // Another value replaces the card; Escape closes it.
    (cellOf(el, 0, 1).querySelector(".v-go") as HTMLElement).click();
    expect(el.querySelectorAll(".v-peek")).toHaveLength(1);
    expect(el.querySelector(".v-peek dd")?.textContent).toBe("1");
    el.querySelector(".v-peek")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(el.querySelector(".v-peek")).toBeNull();
  });
});

describe("a column's menu (D154)", () => {
  const open = (el: HTMLElement, col: number): void => (el.querySelector(`th[data-col="${col}"] .v-col-menu`) as HTMLElement).click();
  const shown = (el: HTMLElement): (string | null)[] => Array.from(el.querySelectorAll("tbody td[data-col='0']")).map((td) => td.textContent);

  it("ticks the values to show, as a filter the view can save", async () => {
    const { el, host } = await mount(`${JOBS}view: jobs\n`);
    open(el, 1);
    const boxes = Array.from(el.querySelectorAll(".v-menu-value")) as HTMLElement[];
    expect(boxes.map((b) => b.textContent)).toEqual(["Cafe Luna2", "Harbour Co2"]);
    (boxes[0]!.querySelector("input") as HTMLInputElement).checked = false;
    (Array.from(el.querySelectorAll(".v-menu button")).find((b) => b.textContent === "Show") as HTMLElement).click();
    expect(shown(el)).toEqual(["Survey", "Plans"]);
    expect(el.querySelector(".v-chip")?.textContent).toContain('client = "Harbour Co"');
    expect(el.querySelector('th[data-col="1"] .v-col-menu')?.classList.contains("is-on")).toBe(true);
    // Saved, the line reads back as the same filter, and the menu ticks the same boxes.
    (Array.from(el.querySelectorAll(".v-bar button")).find((b) => b.textContent === "Save view") as HTMLElement).click();
    await flush();
    await flush();
    expect(host.text).toContain('view: jobs filter client = "Harbour Co"\n');
    const again = await mount(host.text);
    expect(render(host.text).errors).toEqual([]);
    expect(shown(again.el)).toEqual(["Survey", "Plans"]);
    open(again.el, 1);
    expect(Array.from(again.el.querySelectorAll(".v-menu-value input")).map((b) => (b as HTMLInputElement).checked)).toEqual([false, true]);
  });

  it("sorts from the menu, and ticking everything clears the filter", async () => {
    const { el } = await mount(`${JOBS}view: jobs filter client = "Cafe Luna"\n`);
    expect(shown(el)).toEqual(["Menu", "Signs"]);
    open(el, 2);
    (Array.from(el.querySelectorAll(".v-menu-item")).find((b) => b.textContent === "Sort highest first") as HTMLElement).click();
    expect(shown(el)).toEqual(["Signs", "Menu"]);
    open(el, 1);
    (Array.from(el.querySelectorAll(".v-menu button")).find((b) => b.textContent === "All") as HTMLElement).click();
    (Array.from(el.querySelectorAll(".v-menu button")).find((b) => b.textContent === "Show") as HTMLElement).click();
    expect(shown(el)).toEqual(["Plans", "Survey", "Signs", "Menu"]);
    expect(el.querySelector(".v-chip")).toBeNull();
  });

  it("completes a text cell from the values the column already repeats", async () => {
    const { el } = await mount(`${JOBS}view: jobs\n`);
    cellOf(el, 0, 1).click();
    await flush();
    const input = el.querySelector("td.v-editing input") as HTMLInputElement;
    const list = el.querySelector(`datalist[id="${input.getAttribute("list")}"]`) as HTMLElement;
    expect(Array.from(list.querySelectorAll("option")).map((o) => o.getAttribute("value")).sort()).toEqual(["Cafe Luna", "Harbour Co"]);
  });
});
