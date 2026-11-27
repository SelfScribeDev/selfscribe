import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { csvField, csvLine, detectDelimiter, fieldSpans, fieldValue, formatCsv, parseCsv, splitLine } from "../src/client/csv.js";

describe("client/csv.ts", () => {
  it("imports nothing", () => {
    expect(readFileSync(new URL("../src/client/csv.ts", import.meta.url), "utf8")).not.toMatch(/^\s*import\s/m);
  });
});

describe("splitLine: a data block's line, as the engine reads it", () => {
  // The cases of the engine's own test (engine/crates/selfscribe-plugins/src/csv.rs, quoting_and_trimming).
  it("matches the engine's parse_line", () => {
    expect(splitLine('name, "age, years" ,note')).toEqual(["name", "age, years", "note"]);
    expect(splitLine('Ada,36,"said ""hi"""')).toEqual(["Ada", "36", 'said "hi"']);
    expect(splitLine("Bob , 7,")).toEqual(["Bob", "7", ""]);
    expect(splitLine('"open, ended')).toEqual(["open, ended"]);
    expect(splitLine('"a" b,c')).toEqual(["ab", "c"]);
    expect(splitLine('a\t "b" \tc', "\t")).toEqual(["a", "b", "c"]);
    expect(splitLine("")).toEqual([""]);
  });
  it("keeps the spaces inside quotes, and quotes only at a field's start", () => {
    expect(splitLine('" a ", b')).toEqual([" a ", "b"]);
    expect(splitLine('say "hi", x')).toEqual(['say "hi"', "x"]);
    expect(splitLine('a"b,c"d')).toEqual(['a"b', 'c"d']);
    expect(splitLine('"a\tb"\tc', "\t")).toEqual(["a\tb", "c"]);
  });
  it("cuts a line where fieldSpans puts its fields", () => {
    const line = 'x , "y, z" ,w';
    expect(fieldSpans(line).map((f) => line.slice(f.start, f.end))).toEqual(["x", '"y, z"', "w"]);
    for (const l of [line, 'Ada,36,"said ""hi"""', "Bob , 7,", '"a" b,c', '" a ", b', "", ",,"]) {
      expect(fieldSpans(l).map((f) => fieldValue(l.slice(f.start, f.end)))).toEqual(splitLine(l));
    }
    expect(fieldValue('"a ""b"" c"')).toBe('a "b" c');
    expect(fieldValue("  plain, with comma ")).toBe("plain, with comma");
  });
});

describe("parseCsv: a whole CSV or TSV text", () => {
  it("lets a quoted field hold the delimiter, line breaks and quotes", () => {
    expect(parseCsv('a,b\n"x, y","two\nlines"\n"say ""hi""",z\n')).toEqual([
      ["a", "b"],
      ["x, y", "two\nlines"],
      ['say "hi"', "z"],
    ]);
  });
  it("ends a row at LF, CR LF or CR, and reads a break inside quotes as LF", () => {
    expect(parseCsv("a,b\r\n1,2\r3,4\n5,6")).toEqual([["a", "b"], ["1", "2"], ["3", "4"], ["5", "6"]]);
    expect(parseCsv('a\r\n"x\r\ny\rz"\r\n')).toEqual([["a"], ["x\ny\nz"]]);
  });
  it("drops a byte-order mark, blank lines and the empty line at the end", () => {
    expect(parseCsv("﻿name,town\r\n\r\nAda,Oslo\r\n,\r\n")).toEqual([["name", "town"], ["Ada", "Oslo"]]);
    expect(parseCsv('﻿"name",town\n')).toEqual([["name", "town"]]);
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("\n\n")).toEqual([]);
  });
  it("trims a field that is not quoted, and finds a quote after spaces, as the engine does", () => {
    expect(parseCsv('Ada, "a, b" , c\n')).toEqual([["Ada", "a, b", "c"]]);
    expect(parseCsv('"a" b,c')).toEqual([["ab", "c"]]);
    expect(parseCsv('a\t"x\ty"\n', { delimiter: "\t" })).toEqual([["a", "x\ty"]]);
  });
  it("runs a quote that never closes to the end of the text", () => {
    expect(parseCsv('a,"b\nc,d')).toEqual([["a", "b\nc,d"]]);
  });
  it("with `quotes: cell`, counts a quote only around a whole cell (a spreadsheet's clipboard)", () => {
    const o = { delimiter: "\t", quotes: "cell" } as const;
    expect(parseCsv('"Hi" she said\tx\n"two\nlines"\t"say ""hi"""', o)).toEqual([
      ['"Hi" she said', "x"],
      ["two\nlines", 'say "hi"'],
    ]);
    expect(parseCsv('"open\tx\ny\tz', o)).toEqual([['"open', "x"], ["y", "z"]]);
    expect(parseCsv('"a" \tb', o)).toEqual([["a", "b"]]);
  });
});

describe("detectDelimiter", () => {
  it("takes the delimiter most lines agree on", () => {
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
    expect(detectDelimiter("a;b;c\n1;2;3\n4;5;6")).toBe(";");
    expect(detectDelimiter('name,note\nAda,"x; y; z"\nBo,w')).toBe(",");
    expect(detectDelimiter("a | b\n1 | 2")).toBe("|");
    expect(detectDelimiter("one\ntwo")).toBeNull();
    expect(detectDelimiter("a,b\nc\td")).toBeNull();
    expect(detectDelimiter("a;b\n1;2", [",", "\t"])).toBeNull();
  });
});

describe("csvField and the lines it makes", () => {
  it("quotes a CSV field only when it would not read back as itself (RFC 4180)", () => {
    expect(["plain", "a, b", 'say "hi"', " padded", "end ", "two\nlines", "cr\rhere", ""].map((v) => csvField(v))).toEqual([
      "plain",
      '"a, b"',
      '"say ""hi"""',
      '" padded"',
      '"end "',
      '"two\nlines"',
      '"cr\rhere"',
      "",
    ]);
  });
  it("quotes every field with `always`", () => {
    expect(csvLine(["a", 'b "c"', ""], { quote: "always" })).toBe('"a","b ""c""",""');
  });
  it("puts a record on one line with `oneLine`: a break and the spaces around it become a space", () => {
    expect(csvField("line one\nline two", { oneLine: true })).toBe("line one line two");
    expect(csvField("a \r\n  b\n\nc", { oneLine: true })).toBe("a b c");
    expect(csvField("a, b\nc", { oneLine: true })).toBe('"a, b c"');
  });
  it("in TSV, turns tabs and breaks into spaces and quotes a quote or outer spaces; `never` quotes nothing", () => {
    const tsv = { delimiter: "\t" };
    expect(["a\tb", "a\t\tb\nc", 'say "hi"', " pad", "plain, comma"].map((v) => csvField(v, tsv))).toEqual(["a b", "a b c", '"say ""hi"""', '" pad"', "plain, comma"]);
    expect(["a\t\tb\nc", 'say "hi"', " pad"].map((v) => csvField(v, { ...tsv, quote: "never" }))).toEqual(["a b c", 'say "hi"', " pad"]);
  });
  it("joins a line with the separator, and a file with its line ends and an optional byte-order mark", () => {
    expect(csvLine(["Ada", "a, b", ""], { separator: ", " })).toBe('Ada, "a, b", ');
    expect(formatCsv([["name", "town"], ["Ada", "Oslo"], ["Bo, Jr", ""]], { eol: "\r\n", bom: true })).toBe('﻿name,town\r\nAda,Oslo\r\n"Bo, Jr",\r\n');
    expect(formatCsv([["a", "b"], ["1", "2"]], { delimiter: "\t" })).toBe("a\tb\n1\t2\n");
  });
  it("reads back what it writes", () => {
    const chars = ["a", " ", ",", '"', "\n", "\t", ";", "é", "x"];
    let seed = 11;
    const pick = (): string => chars[(seed = (seed * 48271) % 2147483647) % chars.length] as string;
    for (let n = 0; n < 300; n++) {
      const row = Array.from({ length: 3 }, () => Array.from({ length: 5 }, pick).join(""));
      // Rows with a value: an empty row is dropped on reading.
      if (row.every((v) => v === "")) continue;
      expect(parseCsv(formatCsv([row]))).toEqual([row]);
      expect(parseCsv(formatCsv([row], { eol: "\r\n" }))).toEqual([row]);
      // On one line, a value reads back with its breaks as spaces (and, in TSV, its tabs).
      const flat = row.map((v) => v.replace(/\s*\n\s*/g, " "));
      expect(splitLine(csvLine(row, { oneLine: true, separator: ", " }))).toEqual(flat);
      expect(splitLine(csvLine(row, { delimiter: "\t" }), "\t")).toEqual(flat.map((v) => v.replace(/\t+/g, " ")));
    }
  });
});
