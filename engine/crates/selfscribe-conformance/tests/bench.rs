//! Parse budget (03 §4): 10 000 lines under 5 ms native.
//!
//! `cargo test -p selfscribe-conformance --release -- --ignored bench_10k --nocapture`
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::time::{Duration, Instant};

use selfscribe_core::ParseOptions;

/// Native binaries use mimalloc (D68); measure what ships.
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

/// A realistic mixed Markdown document of exactly `lines` lines.
pub fn markdown_doc(lines: usize) -> String {
    let block = [
        "# Heading with *emphasis* and `code`",
        "",
        "A paragraph line with **bold**, *em*, a [link](https://example.com/x) and ~~del~~.",
        "Another line of the same paragraph, snake_case_word and __strong__ text.",
        "",
        "- item one with `inline code`",
        "- item two",
        "  - nested item with [a link](/x)",
        "1. first",
        "2. second",
        "> quoted *line*",
        "| a | b | c |",
        "|---|---|---|",
        "| 1 | 2 | 3 |",
        "```rust",
        "fn main() { println!(\"**not bold**\"); }",
        "```",
        "---",
        "![image](img.png) trailing text",
        "",
    ];
    let mut out = String::new();
    for i in 0..lines {
        out.push_str(block[i % block.len()]);
        out.push('\n');
    }
    out
}

#[test]
#[ignore = "timing; run in release as part of the phase gate"]
fn bench_10k() {
    let src = markdown_doc(10_000);
    let registry = selfscribe_plugins::builtins();
    let options = ParseOptions { plugins: Some(&registry), ..ParseOptions::default() };
    for _ in 0..5 {
        let _ = selfscribe_core::parse(&src, &options);
    }
    let runs = 60u32;
    let mut best = Duration::MAX;
    let mut total = Duration::ZERO;
    for _ in 0..runs {
        let t = Instant::now();
        let doc = selfscribe_core::parse(&src, &options);
        let el = t.elapsed();
        std::hint::black_box(&doc);
        best = best.min(el);
        total += el;
    }
    let t = Instant::now();
    let doc = selfscribe_core::parse(&src, &options);
    let html = selfscribe_core::render_html(&doc);
    let render = t.elapsed();
    eprintln!(
        "bench_10k: parse best {:?}, mean {:?}; parse+render {:?}; {} bytes in, {} bytes html, {} nodes",
        best,
        total / runs,
        render,
        src.len(),
        html.html.len(),
        doc.nodes.len()
    );
    assert!(best < Duration::from_millis(5), "parse of 10k lines took {best:?} (budget 5 ms)");
}
