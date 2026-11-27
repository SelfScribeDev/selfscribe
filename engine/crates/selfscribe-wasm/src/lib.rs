//! WASM binding for the Selfscribe engine (03 §5, Phase 2 track E).
//!
//! This layer is deliberately thin. The public JS API lives in `packages/selfscribe`, which
//! converts spans to UTF-16 (D53) and shapes options; this crate only moves data across the
//! boundary:
//!
//! - [`parse`] / [`parse_bytes`] take flat arguments (no serde) and return a [`Doc`] handle
//!   that owns the parsed `selfscribe_core::Document`.
//! - Structured data leaves as JSON text written with `selfscribe_core`'s own JSON writer (D52), so
//!   the JS side does one `JSON.parse` and the byte spans stay exactly the engine's; the
//!   bulky parts (block spans, decorations) leave as flat `u32` arrays.
//! - The resolver is a JS function called synchronously (D17). Anything it throws or
//!   returns that is not a string counts as "not found": the engine never fails.
#![forbid(unsafe_code)]
#![deny(clippy::panic, clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing)]

use selfscribe_core::ast::DecoKind;
use selfscribe_core::{DefaultRules, Document, Level, ParseOptions};
use wasm_bindgen::prelude::*;

/// `flags` bit: enable `re` rules (only effective when built with the `re` feature).
pub const FLAG_ALLOW_RE: u32 = 1;
/// `flags` bit: pass `scheme://` imports to the resolver.
pub const FLAG_ALLOW_REMOTE: u32 = 1 << 1;
/// `flags` bit: admit refused elements (D43).
pub const FLAG_UNSAFE_HTML: u32 = 1 << 2;
/// `flags` bit: render `input=` controls enabled (D45).
pub const FLAG_FORMS: u32 = 1 << 3;

#[wasm_bindgen]
extern "C" {
    /// A JS function `(key: string) => string | null | undefined`, called synchronously.
    #[wasm_bindgen(typescript_type = "((key: string) => string | null | undefined)")]
    pub type JsResolver;

    /// `resolver.call(undefined, key)`; a thrown exception or a non-string result is caught.
    #[wasm_bindgen(method, catch, js_name = call)]
    fn call_with(this: &JsResolver, this_arg: &JsValue, key: &str) -> Result<Option<String>, JsValue>;
}

/// Everything `ParseOptions` needs except the resolver and plugin registry, which borrow.
struct Flat {
    path: Option<String>,
    flags: u32,
    plugins: Vec<String>,
    vars: Vec<String>,
    defaults: Vec<String>,
}

/// Runs `f` with fully built `ParseOptions` (built-in plugins, JS resolver bridged).
fn with_options<R>(flat: Flat, resolver: Option<&JsResolver>, f: impl FnOnce(&ParseOptions<'_>) -> R) -> R {
    let registry = selfscribe_plugins::builtins();
    let bridge = resolver.map(|js| {
        move |key: &str| -> Option<String> { js.call_with(&JsValue::UNDEFINED, key).ok().flatten() }
    });
    let options = ParseOptions {
        path: flat.path.filter(|p| !p.is_empty()).unwrap_or_else(|| "document.self".to_string()),
        resolver: bridge.as_ref().map(|b| b as &dyn selfscribe_core::Resolver),
        plugins: Some(&registry),
        external_plugins: flat.plugins,
        allow_re: flat.flags & FLAG_ALLOW_RE != 0,
        allow_remote: flat.flags & FLAG_ALLOW_REMOTE != 0,
        unsafe_html: flat.flags & FLAG_UNSAFE_HTML != 0,
        forms: flat.flags & FLAG_FORMS != 0,
        vars: pairs(flat.vars),
        defaults: pairs(flat.defaults)
            .into_iter()
            .map(|(key, level)| DefaultRules {
                key,
                level: if level == "workbook" { Level::Workbook } else { Level::Project },
            })
            .collect(),
    };
    f(&options)
}

/// `[k1, v1, k2, v2, ..]` to pairs; an odd trailing element is dropped.
fn pairs(flat: Vec<String>) -> Vec<(String, String)> {
    let mut out = Vec::with_capacity(flat.len() / 2);
    let mut it = flat.into_iter();
    while let (Some(k), Some(v)) = (it.next(), it.next()) {
        out.push((k, v));
    }
    out
}

/// Parses a document given as text (03 §5).
///
/// `vars` and `defaults` are flattened pairs: `[name, value, ..]` and `[key, level, ..]`
/// (level `project` or `workbook`). `flags` is a bit set of the `FLAG_*` constants.
#[wasm_bindgen]
#[allow(clippy::needless_pass_by_value)] // wasm-bindgen passes imported JS objects by value
pub fn parse(
    source: &str,
    path: Option<String>,
    resolver: Option<JsResolver>,
    flags: u32,
    plugins: Vec<String>,
    vars: Vec<String>,
    defaults: Vec<String>,
) -> Doc {
    let flat = Flat { path, flags, plugins, vars, defaults };
    let doc = with_options(flat, resolver.as_ref(), |o| selfscribe_core::parse(source, o));
    Doc { doc, decoded: None }
}

/// Parses raw bytes: invalid UTF-8 is decoded lossily with an error diagnostic (D8, D67).
/// Same arguments as [`parse`].
#[wasm_bindgen]
#[allow(clippy::needless_pass_by_value)] // wasm-bindgen passes imported JS objects by value
pub fn parse_bytes(
    bytes: &[u8],
    path: Option<String>,
    resolver: Option<JsResolver>,
    flags: u32,
    plugins: Vec<String>,
    vars: Vec<String>,
    defaults: Vec<String>,
) -> Doc {
    let flat = Flat { path, flags, plugins, vars, defaults };
    let doc = with_options(flat, resolver.as_ref(), |o| selfscribe_core::parse_bytes(bytes, o));
    // Spans index the decoded text; keep it so JS converts with exactly the same string.
    let decoded = match std::str::from_utf8(bytes) {
        Ok(_) => None,
        Err(_) => Some(String::from_utf8_lossy(bytes).into_owned()),
    };
    Doc { doc, decoded }
}

/// A parsed document. Call `free()` from JS when done.
#[wasm_bindgen]
pub struct Doc {
    doc: Document,
    /// The lossily decoded source, only when the input bytes were not valid UTF-8.
    decoded: Option<String>,
}

#[wasm_bindgen]
impl Doc {
    /// The decoded source when `parse_bytes` got invalid UTF-8, else `undefined`.
    pub fn decoded_source(&self) -> Option<String> {
        self.decoded.clone()
    }

    /// Length of the parsed source in UTF-8 bytes.
    pub fn source_len(&self) -> usize {
        self.doc.source_len
    }

    /// HTML, CSS and per-block HTML (D39, D41, D65).
    pub fn render_html(&self) -> Rendered {
        rendered(selfscribe_core::render_html(&self.doc))
    }

    /// `render_html` with source spans on block-level elements (D101), for editors.
    pub fn render_html_spans(&self) -> Rendered {
        rendered(selfscribe_core::render_html_spans(&self.doc))
    }

    /// The element tree (D114): JSON of the CSS and each block's span and JsonML nodes. With
    /// `spans`, block elements carry `data-self-s` (D101).
    pub fn render_tree(&self, spans: bool) -> String {
        selfscribe_core::render_tree(&self.doc, spans)
    }

    /// The full AST as D52 JSON (UTF-8 byte spans).
    pub fn render_ast(&self) -> String {
        selfscribe_core::render_ast(&self.doc)
    }

    /// Plain text (03 §4), as `self render --text` prints it.
    pub fn render_text(&self) -> String {
        selfscribe_core::render_text(&self.doc)
    }

    /// D52 JSON of everything but the nodes (`"nodes":[]`): folds, diagnostics, settings,
    /// rules, imports. Cheaper than `render_ast` for the JS `Document` getters.
    pub fn meta_json(&mut self) -> String {
        let nodes = std::mem::take(&mut self.doc.nodes);
        let json = selfscribe_core::render_ast(&self.doc);
        self.doc.nodes = nodes;
        json
    }

    /// Decorations (D50), byte offsets, limited to those intersecting `from..to` when both
    /// are given. Flat numbers rather than JSON: a large document has tens of thousands.
    pub fn decorations(&self, from: Option<u32>, to: Option<u32>) -> Decos {
        let range = match (from, to) {
            (Some(a), Some(b)) => Some((a as usize, b as usize)),
            _ => None,
        };
        let decos = selfscribe_core::decorations(&self.doc, range);
        let mut data = Vec::with_capacity(decos.len() * DECO_STRIDE);
        let mut classes: Vec<String> = Vec::new();
        for d in &decos {
            let class = classes.iter().position(|c| *c == d.class).unwrap_or_else(|| {
                classes.push(d.class.clone());
                classes.len() - 1
            });
            data.extend_from_slice(&[
                d.span.start as u32,
                d.span.end as u32,
                d.rule.unwrap_or(0),
                match d.kind {
                    DecoKind::Node => 0,
                    DecoKind::Mark => 1,
                    DecoKind::Rules => 2,
                },
                class as u32,
            ]);
        }
        Decos { data, classes }
    }
}

/// Numbers per decoration in [`Decos::data`].
const DECO_STRIDE: usize = 5;

/// The result of [`Doc::decorations`]. Call `free()` from JS when done.
#[wasm_bindgen]
pub struct Decos {
    data: Vec<u32>,
    classes: Vec<String>,
}

#[wasm_bindgen]
impl Decos {
    /// Five numbers per decoration: start, end (UTF-8 bytes), rule id (0: none; ids are
    /// 1-based, D28), kind (0 node, 1 mark, 2 rules), index into `classes`.
    pub fn data(&self) -> Vec<u32> {
        self.data.clone()
    }

    /// Distinct class names, indexed by `data`.
    pub fn classes(&self) -> Vec<String> {
        self.classes.clone()
    }
}

/// Flattens an `HtmlOutput` for JS: block spans as `[start0, end0, ..]`.
fn rendered(out: selfscribe_core::HtmlOutput) -> Rendered {
    let mut spans = Vec::with_capacity(out.blocks.len() * 2);
    let mut blocks = Vec::with_capacity(out.blocks.len());
    for (span, html) in out.blocks {
        spans.push(span.start as u32);
        spans.push(span.end as u32);
        blocks.push(html);
    }
    Rendered { html: out.html, css: out.css, spans, blocks }
}

/// The result of [`Doc::render_html`]. Call `free()` from JS when done.
#[wasm_bindgen]
pub struct Rendered {
    html: String,
    css: String,
    spans: Vec<u32>,
    blocks: Vec<String>,
}

#[wasm_bindgen]
impl Rendered {
    /// Body HTML: every block followed by `\n`.
    pub fn html(&self) -> String {
        self.html.clone()
    }

    /// The `<style>` contents, without the tags.
    pub fn css(&self) -> String {
        self.css.clone()
    }

    /// Block spans as `[start0, end0, start1, end1, ..]` (UTF-8 byte offsets).
    pub fn spans(&self) -> Vec<u32> {
        self.spans.clone()
    }

    /// Each block's HTML, in the order of `spans`.
    pub fn blocks(&self) -> Vec<String> {
        self.blocks.clone()
    }
}

/// Rewrites the rules block of `source` so every rule is in full form (`full`) or short
/// form (02 §5, 06 §4). Everything outside the rules block is returned byte-identical.
#[wasm_bindgen]
pub fn fmt_block(source: &str, full: bool) -> String {
    selfscribe_core::rules::fmt::convert_block(source, full)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(s: &str) -> Doc {
        parse(s, None, None, 0, Vec::new(), Vec::new(), Vec::new())
    }

    #[test]
    fn pairs_drops_odd_tail() {
        let v = vec!["a".to_string(), "1".to_string(), "b".to_string()];
        assert_eq!(pairs(v), vec![("a".to_string(), "1".to_string())]);
    }

    #[test]
    fn parse_render_and_meta() {
        let mut d = text("# Hi\n");
        let html = d.render_html();
        assert_eq!(html.html(), "<h1>Hi</h1>\n");
        assert_eq!(html.spans(), vec![0, 4]);
        assert_eq!(html.blocks(), vec!["<h1>Hi</h1>".to_string()]);
        assert_eq!(html.css(), "");
        assert!(d.meta_json().starts_with("{\"nodes\":[],\"folds\":[]"));
        assert!(d.render_ast().starts_with("{\"nodes\":[{"));
        assert_eq!(d.source_len(), 5);
    }

    #[test]
    fn decorations_flat_and_range() {
        let d = text("# Hi\n");
        let all = d.decorations(None, None);
        let classes = all.classes();
        assert_eq!(classes, vec!["self-t-h1".to_string(), "self-mark".to_string()]);
        assert_eq!(all.data(), vec![0, 4, 1, 0, 0, 0, 2, 1, 1, 1]);
        assert_eq!(d.decorations(Some(10), Some(20)).data(), [] as [u32; 0]);
    }

    #[test]
    fn bytes_invalid_utf8_keeps_decoded_source() {
        let d = parse_bytes(b"a\xffb", None, None, 0, Vec::new(), Vec::new(), Vec::new());
        assert_eq!(d.decoded_source().as_deref(), Some("a\u{fffd}b"));
        assert_eq!(d.source_len(), 5);
        assert!(d.render_ast().contains("input is not valid UTF-8"));
        let ok = parse_bytes(b"ab", None, None, 0, Vec::new(), Vec::new(), Vec::new());
        assert_eq!(ok.decoded_source(), None);
    }

    #[test]
    fn fmt_block_converts_rules_only() {
        let src = "~~~ selfscribe
inline  *_*  -> em
~~~
*x*
";
        let full = fmt_block(src, true);
        assert!(
            full.contains("rule")
                && full.ends_with(
                    "~~~
*x*
"
                )
        );
        assert!(fmt_block(&full, false).contains("inline"));
    }

    #[test]
    fn options_flatten() {
        let flat = Flat {
            path: Some(String::new()),
            flags: FLAG_FORMS | FLAG_ALLOW_REMOTE,
            plugins: vec!["chart".into()],
            vars: vec!["name".into(), "Ada".into()],
            defaults: vec!["p.self".into(), "workbook".into(), "q.self".into(), "project".into()],
        };
        with_options(flat, None, |o| {
            assert_eq!(o.path, "document.self");
            assert!(o.forms && o.allow_remote && !o.allow_re && !o.unsafe_html);
            assert_eq!(o.external_plugins, vec!["chart".to_string()]);
            assert_eq!(o.vars, vec![("name".to_string(), "Ada".to_string())]);
            assert_eq!(o.defaults.len(), 2);
            assert_eq!(o.defaults.first().map(|d| d.level), Some(Level::Workbook));
            assert!(o.plugins.is_some_and(|r| r.get("mermaid").is_some()));
        });
    }
}
