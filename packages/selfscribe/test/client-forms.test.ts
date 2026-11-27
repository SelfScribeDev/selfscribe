// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { bind, collect, formControls } from "../src/client/index.js";

// Expected engine output, read from the conformance suite at transform time (Vite glob).
type Glob = (pattern: string, options: { query: string; import: string; eager: true }) => Record<string, string>;
const FIXTURES = (import.meta as unknown as { glob: Glob }).glob("../../../spec/conformance/*.html", {
  query: "?raw",
  import: "default",
  eager: true,
});
const fixture = (name: string): string => {
  const html = FIXTURES[`../../../spec/conformance/${name}`];
  if (html === undefined) throw new Error(`missing fixture ${name}`);
  return html;
};

// Exactly the engine's output for fixture 083 (forms off: every control is disabled).
const FORM_083 = fixture("083-use-form.html");

let root: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = "";
  root = document.createElement("div");
  document.body.append(root);
});

describe("formControls", () => {
  it("finds the input= controls of fixture 083, keyed by label text", () => {
    root.innerHTML = FORM_083;
    const found = formControls(root).map(({ key, kind, label }) => [key, kind, label.localName]);
    expect(found).toEqual([
      ["Your name", "text", "label"],
      ["Subscribe", "checkbox", "label"],
      ["Maybe", "radio", "label"],
    ]);
  });

  it("keys list items and excludes nested blocks from the label text (058, 095)", () => {
    root.innerHTML = fixture("058-group-shared-input.html") + fixture("095-full-form-modifiers.html");
    expect(formControls(root).map((c) => c.key)).toEqual(["a", "b", "a", "b"]);
  });

  it("a nested list without controls does not leak into the parent key", () => {
    root.innerHTML = '<ul><li><input type="checkbox" disabled>parent <em>item</em><ul><li>child</li></ul></li></ul>';
    expect(formControls(root).map((c) => c.key)).toEqual(["parent item"]);
  });

  it("ignores inputs that are not a leading input= control", () => {
    root.innerHTML =
      '<p>text <input type="text"> after</p>' + // not prepended by the engine
      '<p><input type="range">Volume</p>' + // not an input= kind
      '<p><input type="text"></p>' + // empty label
      '<label> <input type="text">Spaced</label>'; // leading whitespace is fine
    expect(formControls(root).map((c) => c.key)).toEqual(["Spaced"]);
  });
});

describe("collect", () => {
  it("reads fixture 083's defaults: disabled controls are read too", () => {
    root.innerHTML = FORM_083;
    expect(root.querySelectorAll("input[disabled]")).toHaveLength(3);
    expect(collect(root)).toEqual({ "Your name": "", Subscribe: false, Maybe: false });
  });

  it("reads `checked` from the markup (058)", () => {
    root.innerHTML = fixture("058-group-shared-input.html");
    expect(collect(root)).toEqual({ a: false, b: true });
  });

  it("reads what the user typed and ticked (forms enabled)", () => {
    root.innerHTML = FORM_083.replaceAll(" disabled", "");
    const [name, subscribe] = Array.from(root.querySelectorAll("input"));
    name!.value = "Grace";
    subscribe!.checked = true;
    expect(collect(root)).toEqual({ "Your name": "Grace", Subscribe: true, Maybe: false });
  });

  it("the later control wins when two share a label", () => {
    root.innerHTML = '<label><input type="text">Name</label><label><input type="text">Name</label>';
    root.querySelectorAll("input")[1]!.value = "second";
    expect(collect(root)).toEqual({ Name: "second" });
  });

  it("an empty root gives an empty object", () => {
    expect(collect(root)).toEqual({});
  });
});

describe("bind", () => {
  it("round-trips through fixture 083's markup", () => {
    root.innerHTML = FORM_083;
    const data = { "Your name": "Ada", Subscribe: true, Maybe: false };
    expect(bind(root, data)).toBe(3);
    expect(collect(root)).toEqual(data);

    // A fresh render of the same document takes the same data back.
    const other = document.createElement("div");
    other.innerHTML = FORM_083;
    bind(other, collect(root));
    expect(collect(other)).toEqual(data);
  });

  it("leaves controls whose key is missing or undefined", () => {
    root.innerHTML = FORM_083;
    bind(root, { "Your name": "Ada", Subscribe: true });
    expect(bind(root, { "Your name": undefined, Unknown: "x" })).toBe(0);
    expect(collect(root)).toEqual({ "Your name": "Ada", Subscribe: true, Maybe: false });
  });

  it("coerces values by control kind", () => {
    root.innerHTML = FORM_083;
    bind(root, { "Your name": 42, Subscribe: "yes", Maybe: "false" });
    expect(collect(root)).toEqual({ "Your name": "42", Subscribe: true, Maybe: false });
    bind(root, { "Your name": null, Subscribe: 0, Maybe: 1 });
    expect(collect(root)).toEqual({ "Your name": "", Subscribe: false, Maybe: true });
    bind(root, { Subscribe: "off", Maybe: "" });
    expect(collect(root)).toEqual({ "Your name": "", Subscribe: false, Maybe: false });
  });

  it("sets every control that shares a key", () => {
    root.innerHTML = fixture("058-group-shared-input.html") + fixture("095-full-form-modifiers.html");
    expect(bind(root, { a: true, b: false })).toBe(4);
    const checked = Array.from(root.querySelectorAll("input")).map((i) => i.checked);
    expect(checked).toEqual([true, false, true, false]);
  });

  it("does not read inherited properties of the data object", () => {
    root.innerHTML = '<label><input type="text">toString</label>';
    expect(bind(root, {})).toBe(0);
    expect(collect(root)).toEqual({ toString: "" });
  });
});
