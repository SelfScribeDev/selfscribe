// @vitest-environment happy-dom
// The code highlighter (D84): every grammar compiles and keeps the text, the info string,
// line numbers, the client half, and speed.

import { describe, expect, it } from "vitest";
import { toHtml, tokenize } from "../src/client/highlight/core.js";
import { blockLabel, highlightHtml, parseInfo, tokens } from "../src/client/highlight/index.js";
import { LANGS, grammarOf, langLabel } from "../src/client/highlight/langs.js";
import { createHighlightClient, highlightElement } from "../src/client/highlight/client.js";

const SAMPLES: Record<string, string> = {
  ahk: '#Requires AutoHotkey v2.0\n#n::Run "notepad"  ; open it\n^!s::\n{\n    Send "Sincerely,{enter}John`n"\n    MsgBox A_ScriptDir, "Title", 0x40\n}\n::btw::by the way\nclass Foo extends Bar {\n    static Go(x := 1) => this.y.z\n}\n/*\nblock\n*/\nLabel:\nx := %y%',
  js: 'import { a } from "b";\nconst re = /a[/]b/g; // c\nlet t = `x ${y} \\n`;\nclass A extends B { async m() { return 0x1F + 1.5e3; } }\n/* block */ obj.prop?.call(null, true);',
  ts: "interface A { x: number; y?: string }\ntype B = A | null;\nexport function f<T>(v: T): T { return v as T; }\n@Dec() class C {}",
  python: '@decorator\ndef f(x: int) -> str:\n    """doc"""\n    return f"{x!r} and {y}"  # comment\nclass A(B): pass\nprint(True, None, 0x1f, 1_000)',
  rust: '#[derive(Debug)]\nfn main() -> Result<(), String> {\n    let s: &\'static str = r#"raw"#;\n    println!("{}", s); // c\n    Some(1u8)\n}',
  c: '#include <stdio.h>\nint main(void) { /* c */ printf("%d\\n", 42); return 0; }',
  cpp: '#include "x.h"\ntemplate<typename T> class V { public: auto f() const noexcept -> T; };\nauto s = R"(raw)";',
  cs: 'using System;\n[Serializable]\npublic class A { public string B => $"{x}"; var y = @"c:\\p"; }',
  go: 'package main\nimport "fmt"\nfunc main() { s := `raw`; fmt.Println(len(s), nil) }',
  java: '@Override\npublic static void main(String[] args) { int x = 0b1010; System.out.println("hi"); }',
  kotlin: 'fun main() { val s = "a $b ${c}"; println(s) }',
  swift: 'import Foundation\nstruct A { let x: Int = 1 }\n@main enum App {}',
  php: '<?php\n$x = "a"; // c\n# c2\nfunction f(array $a): ?int { return null; }',
  ruby: 'def hello(name)\n  puts "Hi #{name}" # c\nend\n:sym; @x; $y',
  lua: 'local t = {1, 2} -- c\n--[[ block ]]\nfunction f(a) return a .. "x" end',
  sh: '$ npm install\n#!/bin/bash\nfor f in *.md; do\n  echo "file: $f ${HOME}" > /dev/null 2>&1 # c\ndone\nexport A=1\ngit commit -m \'msg\' --amend',
  powershell: '<# block #>\n$items = Get-ChildItem -Path "C:\\$env:USERNAME" -Recurse # c\nif ($x -eq 1) { Write-Host \'ok\' }\n[string]$s = @"\nhere $x\n"@',
  bat: '@echo off\nrem comment\n:: comment\nset NAME=%1\nif exist "%NAME%" goto :done\n:done',
  sql: "SELECT a.id, COUNT(*) AS n FROM users a -- c\nWHERE a.name = 'x''y' AND created > '2026-01-01'\nGROUP BY a.id;",
  json: '{"a": 1, "b": [true, null, "s\\n"], "c": {"d": -1.5e3}} // c',
  yaml: "---\n# c\nname: Selfscribe\nversion: 1.3\nlist:\n  - a\n  - key: \"v\"\nflag: yes\nref: *anchor\nblock: |\n  text",
  toml: '[package]\nname = "self"\nversion = "0.1.0" # c\n[[bin]]\ndate = 2026-09-12T10:00:00Z',
  ini: "; c\n[section]\nkey = value\nother=2",
  html: '<!DOCTYPE html>\n<!-- c -->\n<div class="a" data-x=\'1\' hidden>Hi &amp; <b>bye</b></div>\n<script>let x = 1;</script>\n<style>.a { color: red }</style>',
  css: '/* c */\n@media (min-width: 600px) {\n  .a:hover, #b > c { color: #fff; margin: 0 1.5em !important; --x: calc(1px + 2%); }\n}',
  md: '# Title\n\nSome **bold**, *em*, `code` and [a link](https://x.y).\n\n- [ ] task\n> quote\n\n```js\nconst x = 1;\n```\n',
  selfscribe: '~~~ selfscribe\nuse markdown\ninline  ==_==  -> mark  { background: gold }  # comment\nblock  ``` _ ... ```  -> code lang=_1  verbatim\n~~~\n# Heading\n@scope s\ntext\n@end',
  diff: "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-old\n+new\n context",
  regex: "^(?<name>[A-Z]\\w+)\\s*(?:,\\d{2,3})?$",
};

describe("grammars", () => {
  it("every grammar compiles, keeps the text exactly and colours something", () => {
    for (const [lang, code] of Object.entries(SAMPLES)) {
      const t = tokens(code, lang);
      expect(t, lang).not.toBeNull();
      expect(t!.map((x) => x[1]).join(""), lang).toBe(code);
      expect(t!.some((x) => x[0] !== null), lang).toBe(true);
    }
    for (const [name, g] of Object.entries(LANGS)) {
      if (!g) continue;
      expect(() => tokenize("x = 1 // y\n", g, grammarOf), name).not.toThrow();
    }
  });

  it("colours AutoHotkey the way its documentation reads", () => {
    const t = tokens(SAMPLES.ahk!, "ahk")!;
    const cls = (text: string) => t.find((x) => x[1].includes(text))?.[0];
    expect(cls("#Requires")).toBe("m");
    expect(cls("#n::")).toBe("f");
    expect(cls("^!s::")).toBe("f");
    expect(cls("; open it")).toBe("c");
    expect(cls("MsgBox")).toBe("b");
    expect(cls("A_ScriptDir")).toBe("b");
    expect(cls("0x40")).toBe("n");
    expect(cls("{enter}")).toBe("e");
    expect(cls("`n")).toBe("e");
    expect(cls("::btw::")).toBe("f");
    expect(cls("Foo")).toBe("t");
    expect(cls("extends")).toBe("k");
    expect(cls(":=")).toBe("o");
    expect(cls("block")).toBe("c");
  });

  it("a document that shows its own language in a fence ends (it used to start over forever)", () => {
    const text = ["~~~ selfscribe", "use markdown", "~~~", "", "```selfscribe", "~~~ selfscribe", "use markdown", "~~~", "hello", "```", ""].join("\n");
    const html = highlightHtml(text, "selfscribe");
    expect(html).not.toBeNull();
    expect((html ?? "").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")).toBe(text);
  });

  it("colours palette and class lines (D129, D130)", () => {
    const text = ["~~~ selfscribe", "palette  warm  #c2410c  dark #ff8a4c", "palette", "  soft  color-mix(in srgb, var(--warm) 20%, transparent)", "class badge  { color: white }", "~~~", ""].join("\n");
    const t = tokens(text, "selfscribe")!;
    const cls = (s: string) => t.find((x) => x[1].trim() === s)?.[0];
    expect(cls("palette")).toBe("k");
    expect(cls("warm")).toBe("t");
    expect(cls("#c2410c")).toBe("n");
    expect(cls("dark")).toBe("m");
    expect(cls("soft")).toBe("t");
    expect(cls("class")).toBe("k");
    expect(cls("badge")).toBe("t");
  });

  it("embeds languages in Markdown fences and HTML", () => {
    const md = tokens(SAMPLES.md!, "markdown")!;
    expect(md.find((x) => x[1] === "const")?.[0]).toBe("k");
    const html = tokens(SAMPLES.html!, "html")!;
    expect(html.find((x) => x[1] === "let")?.[0]).toBe("k");
    const own = tokens(SAMPLES.selfscribe!, "selfscribe")!;
    expect(own.find((x) => x[1].includes("->"))?.[0]).toBe("o");
    expect(own.find((x) => x[1].includes("verbatim"))?.[0]).toBe("m");
  });

  it("unknown and plain languages give nothing to colour", () => {
    expect(tokens("x", "klingon")).toBeNull();
    expect(tokens("x", "text")).toBeNull();
    expect(highlightHtml("a < b", "klingon")).toBeNull();
  });
});

describe("html and info", () => {
  it("escapes, and wraps lines without an empty last line", () => {
    const t = tokens("a < 1\nb\n", "js")!;
    const html = toHtml(t, { lines: true, marked: new Set([2]) });
    expect(html).toBe(
      '<span class="selfhl-line">a <span class="selfhl-o">&lt;</span> <span class="selfhl-n">1</span></span>\n<span class="selfhl-line selfhl-mark">b</span>\n',
    );
    const div = document.createElement("div");
    div.innerHTML = html;
    expect(div.textContent).toBe("a < 1\nb\n");
  });

  it("reads the info string", () => {
    const i = parseInfo('ahk lines {2,4-5} title="My script.ahk"');
    expect(i.lang).toBe("ahk");
    expect(i.lines).toBe(true);
    expect([...i.marked]).toEqual([2, 4, 5]);
    expect(i.title).toBe("My script.ahk");
    expect(parseInfo("").lang).toBe("");
    expect(parseInfo("py nolines").lines).toBe(false);
    expect(blockLabel(parseInfo("ahk"))).toBe("AutoHotkey");
    expect(blockLabel(parseInfo("klingon"))).toBe("klingon");
    expect(langLabel("svg")).toBe("SVG");
  });
});

describe("client", () => {
  it("colours a code block, keeps its text, adds a bar without text and line numbers", () => {
    document.body.innerHTML = '<pre><code lang="ahk lines">MsgBox "hi"\nx := 1\n</code></pre>';
    const code = document.querySelector("code")!;
    highlightElement(code, { numbers: "off", copy: true });
    const pre = document.querySelector("pre")!;
    expect(code.textContent).toBe('MsgBox "hi"\nx := 1\n');
    expect(pre.textContent).toBe('MsgBox "hi"\nx := 1\n');
    expect(pre.classList.contains("selfhl-numbered")).toBe(true);
    expect(code.querySelectorAll(".selfhl-line")).toHaveLength(2);
    const bar = pre.querySelector(".selfhl-bar")!;
    expect(bar.getAttribute("data-label")).toBe("AutoHotkey");
    expect(bar.hasAttribute("data-self-interactive")).toBe(true);
    expect(bar.querySelector("button")?.getAttribute("aria-label")).toBe("Copy code");
  });

  it("long blocks get numbers with `long`; unknown languages stay plain", () => {
    const long = Array.from({ length: 14 }, (_, i) => `x${i}`).join("\n");
    document.body.innerHTML = `<pre><code lang="py">${long}</code></pre><pre><code lang="zzz">a &lt; b</code></pre><pre><code>plain</code></pre>`;
    const [a, b, c] = Array.from(document.querySelectorAll("code"));
    const plugin = createHighlightClient({ numbers: "long", copy: true });
    for (const el of [a!, b!, c!]) void plugin.hydrate(el, { name: "highlight", root: document, warnOnce: () => undefined });
    expect(a!.parentElement!.classList.contains("selfhl-numbered")).toBe(true);
    expect(b!.innerHTML).toBe("a &lt; b");
    expect(c!.textContent).toBe("plain");
    expect(plugin.selector).toBe("pre > code");
  });

  it("is fast: 3 000 AutoHotkey blocks in well under a second", () => {
    const code = SAMPLES.ahk!;
    const t0 = performance.now();
    for (let i = 0; i < 3000; i++) highlightHtml(code, "ahk");
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(1500);
  });
});
