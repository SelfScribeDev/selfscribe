//! Selfscribe engine core.
//!
//! A Selfscribe document may start with a rules block describing its own syntax. This crate
//! reads that block, parses the body into an AST whose spans point into the original source,
//! and renders HTML, AST JSON and editor decorations. It never does I/O, never evaluates
//! code from documents, and never panics: bad input yields diagnostics and degraded output.
//!
//! The public API is the same four functions in every binding (03 §5):
//! [`parse`], [`render_html`], [`render_ast`], [`decorations`].
#![forbid(unsafe_code)]
#![deny(
    clippy::indexing_slicing,
    clippy::string_slice,
    clippy::panic,
    clippy::unwrap_used,
    clippy::expect_used
)]
#![cfg_attr(
    test,
    allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing, clippy::string_slice)
)]

pub mod ast;
pub mod body;
pub mod diag;
pub mod few;
pub mod json;
pub mod limits;
pub mod options;
pub mod paths;
pub mod plugin;
pub mod render;
pub mod rules;
pub mod safety;
pub mod span;
pub mod sstr;
pub mod templates;

pub use ast::{Decoration, Document, Fold, Node, NodeKind, RuleId, Settings};
pub use diag::{Diagnostic, Severity};
pub use few::Few;
pub use options::{DefaultRules, Level, ParseOptions, Resolver};
pub use plugin::{FileText, Peer, Plugin, PluginCtx, PluginOutput, Registry, Scratch};
pub use render::HtmlOutput;
pub use rules::{Rule, RuleTable};
pub use span::Span;
pub use sstr::Str;

/// Parses a document (03 §1). Total: any input gives a document plus diagnostics.
pub fn parse(source: &str, options: &ParseOptions<'_>) -> Document {
    let compiled = rules::compile_document(source, options);
    body::parse_body(source, compiled, options)
}

/// Parses raw bytes, decoding invalid UTF-8 lossily with an error diagnostic (D8).
pub fn parse_bytes(bytes: &[u8], options: &ParseOptions<'_>) -> Document {
    if let Ok(s) = std::str::from_utf8(bytes) {
        return parse(s, options);
    }
    let text = String::from_utf8_lossy(bytes);
    let mut doc = parse(&text, options);
    let d =
        diag::DiagSource::new(&text, None).make(Severity::Error, Span::empty(0), "input is not valid UTF-8");
    doc.diagnostics.insert(0, d);
    doc
}

/// Renders HTML, CSS and per-block HTML (D39, D41, D65).
pub fn render_html(doc: &Document) -> HtmlOutput {
    render::html::render(doc)
}

/// [`render_html`] with source spans on block-level elements, for editors (D101).
pub fn render_html_spans(doc: &Document) -> HtmlOutput {
    render::html::render_with(doc, true)
}

/// The rendered document as an element tree (D114): JSON of its CSS and each block's span
/// and nodes (JsonML), read back from the HTML so the two always agree. With `spans`, block
/// elements carry `data-self-s` as in [`render_html_spans`].
pub fn render_tree(doc: &Document, spans: bool) -> String {
    render::tree::render(&render::html::render_with(doc, spans))
}

/// Renders the AST as JSON (D52).
pub fn render_ast(doc: &Document) -> String {
    render::json::render(doc)
}

/// Editor decorations, optionally limited to a byte range (D50).
pub fn decorations(doc: &Document, range: Option<(usize, usize)>) -> Vec<Decoration> {
    render::decorations::collect(doc, range)
}

/// Plain text (D64). Rust and CLI only; not one of the four API functions.
pub fn render_text(doc: &Document) -> String {
    render::text::render(doc)
}
