//! Fuzz smoke (ARCHITECTURE quality gate 1): random rules and bodies for a fixed time.
//! Every parse must terminate, must not panic, and every span must lie inside the source.
//!
//! `cargo test -p selfscribe-conformance --release -- --ignored fuzz_smoke`
//! `SELFSCRIBE_FUZZ_SECS` sets the duration (default 60). `SELFSCRIBE_FUZZ_SEED` fixes the seed; otherwise CI
//! takes a new one each run (`GITHUB_RUN_ID`), printed first, and a panic prints its input, so
//! a failure can be replayed with `SELFSCRIBE_FUZZ_SEED=<seed>`.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing, clippy::panic)]

use std::time::{Duration, Instant};

use selfscribe_core::{Node, ParseOptions};

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        // xorshift64*
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n.max(1) as u64) as usize
    }
    fn pick<'a>(&mut self, items: &[&'a str]) -> &'a str {
        items[self.below(items.len())]
    }
}

const WHERES: &[&str] =
    &["inline", "line", "block", "word", "rule", "use", "set", "off", "scope", "#", "bogus"];
const PIECES: &[&str] = &[
    "_", "_1", "_2", "_#", "*", "**", "`", "[", "]", "(", ")", "...", "\\", "->", "\\->", "<", ">", "~~~",
    "```", "|", "#", "=", ":", "!", "$", "{", "}", "\"", " ", "  ", "a", "b", "é", "\t", "::: ", "<!--",
    "-->",
];
const TARGETS: &[&str] = &[
    "p", "em", "strong", "li", "tr", "code", "pre", "div", "span.x.y", "hidden", "text", "emoji", "csv",
    "mermaid", "math", "var", "include", "script", "blink", "a", "img", "input",
];
const MODS: &[&str] = &[
    "verbatim",
    "keep",
    "bound",
    "nest",
    "group ul",
    "group ol.x",
    "split \"|\" td",
    "fold",
    "fold 2",
    "input=checkbox",
    "input=text checked",
    "as n1",
    "as n2",
    "{ color: red }",
    "{ background: url(x) }",
    "href=_2",
    "src=_1",
    "title=\"a _1 b\"",
    "class=\"c d\"",
    "_1",
    "onclick=x",
    "weird",
];
const BODY: &[&str] = &[
    "- ",
    "* ",
    "1. ",
    "10. ",
    "# ",
    "## ",
    "> ",
    "| a | b |",
    "```",
    "```js",
    "~~~",
    ":::",
    "::: x",
    "<!--",
    "-->",
    "$$",
    "@scope s",
    "@end",
    "@scope",
    "**",
    "*",
    "`",
    "_",
    "__",
    "[a](b)",
    "![i](data:x)",
    "{{v}}",
    ":smile:",
    "\\*",
    "\\",
    "TODO:",
    "  ",
    "\t",
    "\r\n",
    "\r",
    "\n",
    "\n\n",
    "text",
    "é",
    "\u{feff}",
    "!include ./x.self",
    "\\|",
    "<<",
    ">>",
    "(",
    ")",
];

fn gen_rule(r: &mut Rng) -> String {
    let w = r.pick(WHERES);
    let mut pat = String::new();
    for _ in 0..=r.below(6) {
        pat.push_str(r.pick(PIECES));
    }
    match w {
        "rule" => {
            format!("rule x\n  where inline\n  match {pat}\n  out {}\n  {}", r.pick(TARGETS), r.pick(MODS))
        }
        "use" => {
            format!(
                "use {}",
                r.pick(&["markdown", "./x.self", "../y.self", "nope", "https://e/x.self", "form"])
            )
        }
        "set" => format!(
            "set {} {}",
            r.pick(&["slot", "indent", "blanklines", "title", "rules", "k"]),
            r.pick(PIECES)
        ),
        "off" => format!("off {pat}"),
        "scope" => format!("scope {}", r.pick(&["", "s", "t"])),
        _ => {
            let mut s = format!("{w}  {pat}  -> {}", r.pick(TARGETS));
            for _ in 0..r.below(4) {
                s.push(' ');
                s.push_str(r.pick(MODS));
            }
            s
        }
    }
}

fn gen_doc(r: &mut Rng) -> String {
    let mut s = String::new();
    if r.below(4) != 0 {
        s.push_str("~~~ selfscribe\n");
        for _ in 0..r.below(8) {
            s.push_str(&gen_rule(r));
            s.push('\n');
        }
        if r.below(10) != 0 {
            s.push_str("~~~\n");
        }
    }
    for _ in 0..r.below(60) {
        if r.below(3) == 0 {
            s.push_str(&"  ".repeat(r.below(5)));
        }
        s.push_str(r.pick(BODY));
    }
    s
}

fn check_spans(nodes: &[Node], len: usize) {
    for n in nodes {
        assert!(
            n.span.start <= n.span.end && n.span.end <= len,
            "span {:?} outside source of {len} bytes",
            n.span
        );
        check_spans(&n.children, len);
    }
}

#[test]
#[ignore = "runs for SELFSCRIBE_FUZZ_SECS (default 60); part of the phase gate"]
fn fuzz_smoke() {
    let secs = std::env::var("SELFSCRIBE_FUZZ_SECS").ok().and_then(|s| s.parse().ok()).unwrap_or(60u64);
    let seed = std::env::var("SELFSCRIBE_FUZZ_SEED")
        .ok()
        .and_then(|s| s.parse().ok())
        .or_else(|| {
            std::env::var("GITHUB_RUN_ID")
                .ok()
                .and_then(|s| s.parse::<u64>().ok())
                .map(|id| id ^ 0x9E37_79B9_7F4A_7C15)
        })
        .unwrap_or(0x9E37_79B9_7F4A_7C15u64);
    eprintln!("fuzz_smoke: seed {seed} (replay with SELFSCRIBE_FUZZ_SEED={seed})");
    let registry = selfscribe_plugins::builtins();
    let resolver = |key: &str| -> Option<String> {
        match key {
            "x.self" => Some(
                "~~~ selfscribe\nuse ./x.self\ninline *_* -> em\n~~~\n!include ./x.self\n*b*".to_string(),
            ),
            _ => None,
        }
    };
    let deadline = Instant::now() + Duration::from_secs(secs);
    let mut r = Rng(seed);
    let mut count = 0u64;
    let mut slowest = Duration::ZERO;
    while Instant::now() < deadline {
        let doc_src = gen_doc(&mut r);
        let options = ParseOptions {
            resolver: Some(&resolver),
            plugins: Some(&registry),
            allow_re: r.below(2) == 0,
            ..ParseOptions::default()
        };
        let t = Instant::now();
        let run = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let doc = selfscribe_core::parse(&doc_src, &options);
            let _ = selfscribe_core::render_html(&doc);
            let _ = selfscribe_core::render_ast(&doc);
            let _ = selfscribe_core::decorations(&doc, None);
            doc
        }));
        let Ok(doc) = run else {
            panic!("the engine panicked (seed {seed}, document {count}) on input {doc_src:?}");
        };
        let took = t.elapsed();
        slowest = slowest.max(took);
        assert!(took < Duration::from_secs(2), "parse took {took:?} for input {doc_src:?}");
        check_spans(&doc.nodes, doc_src.len());
        count += 1;
    }
    eprintln!("fuzz_smoke: {count} documents in {secs}s, slowest {slowest:?}, seed {seed}");
}

#[test]
fn raw_bytes_never_panic() {
    let mut r = Rng(42);
    let registry = selfscribe_plugins::builtins();
    for _ in 0..2000 {
        let len = r.below(200);
        let bytes: Vec<u8> = (0..len).map(|_| (r.next() & 0xff) as u8).collect();
        let options = ParseOptions { plugins: Some(&registry), ..ParseOptions::default() };
        let doc = selfscribe_core::parse_bytes(&bytes, &options);
        let _ = selfscribe_core::render_html(&doc);
    }
}
