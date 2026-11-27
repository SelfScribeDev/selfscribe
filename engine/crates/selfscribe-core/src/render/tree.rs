//! The element tree (D114): the rendered document as data instead of an HTML string, for hosts
//! that build their page with DOM calls (a strict CSP, an Obsidian plugin, native views).
//!
//! It is read back from the engine's own HTML, so the tree and the HTML can never disagree:
//! whatever a rule or a plugin draws is in both. The reader only has to understand what the
//! engine writes (escaped text, quoted attributes, void elements, `<script>`/`<style>` raw text,
//! self-closing SVG), and it degrades rather than fails on anything else: an unmatched end tag
//! is dropped, an unclosed element closes at the end, a stray `<` is text.
//!
//! JSON is JsonML with the attributes always present: an element is `["tag", {attrs},
//! ...children]`, text is a string. The document is
//! `{"format":"selfscribe-tree","version":1,"css":"…","blocks":[{"span":[A,B],"nodes":[…]}]}`.

use super::HtmlOutput;
use crate::json::push_str;
use std::fmt::Write;

/// A node of the tree.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TreeNode {
    Element(Element),
    Text(String),
}

/// An element: its name as written, attributes in order, children.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Element {
    pub name: String,
    pub attrs: Vec<(String, String)>,
    pub children: Vec<TreeNode>,
}

const VOID: &[&str] = &[
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track",
    "wbr",
];
const RAW_TEXT: &[&str] = &["script", "style", "textarea", "title"];

fn is_void(name: &str) -> bool {
    VOID.iter().any(|v| v.eq_ignore_ascii_case(name))
}

fn is_raw(name: &str) -> bool {
    RAW_TEXT.iter().any(|v| v.eq_ignore_ascii_case(name))
}

/// Decodes the character references the engine and its plugins write (`&amp;` `&lt;` `&gt;`
/// `&quot;` `&apos;` `&nbsp;`, decimal and hex). Others stay as written.
pub fn decode_entities(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(at) = rest.find('&') {
        out.push_str(rest.get(..at).unwrap_or(""));
        let tail = rest.get(at..).unwrap_or("");
        let end = tail.get(1..).and_then(|t| t.find(';')).filter(|&i| i <= 10);
        let decoded = end.and_then(|i| {
            let name = tail.get(1..=i)?;
            let c = match name {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => '\u{a0}',
                n if n.starts_with("#x") || n.starts_with("#X") => {
                    char::from_u32(u32::from_str_radix(n.get(2..)?, 16).ok()?)?
                }
                n if n.starts_with('#') => char::from_u32(n.get(1..)?.parse().ok()?)?,
                _ => return None,
            };
            Some((c, i + 2))
        });
        if let Some((c, len)) = decoded {
            out.push(c);
            rest = tail.get(len..).unwrap_or("");
        } else {
            out.push('&');
            rest = tail.get(1..).unwrap_or("");
        }
    }
    out.push_str(rest);
    out
}

/// A tag's name and attributes, from the text between `<` and `>`.
fn parse_tag(inner: &str) -> (String, Vec<(String, String)>) {
    let inner = inner.trim_end_matches('/');
    let name_end = inner.find(|c: char| c.is_whitespace()).unwrap_or(inner.len());
    let name = inner.get(..name_end).unwrap_or("").to_string();
    let mut attrs = Vec::new();
    let mut rest = inner.get(name_end..).unwrap_or("").trim_start();
    while !rest.is_empty() {
        let key_end = rest.find(|c: char| c.is_whitespace() || c == '=').unwrap_or(rest.len());
        let key = rest.get(..key_end).unwrap_or("").to_string();
        rest = rest.get(key_end..).unwrap_or("").trim_start();
        let mut value = String::new();
        if let Some(r) = rest.strip_prefix('=') {
            let r = r.trim_start();
            let (v, after) = if let Some(q @ ('"' | '\'')) = r.chars().next() {
                let body = r.get(1..).unwrap_or("");
                let close = body.find(q).unwrap_or(body.len());
                (body.get(..close).unwrap_or(""), body.get(close + 1..).unwrap_or(""))
            } else {
                let e = r.find(char::is_whitespace).unwrap_or(r.len());
                (r.get(..e).unwrap_or(""), r.get(e..).unwrap_or(""))
            };
            value = decode_entities(v);
            rest = after.trim_start();
        }
        if key.is_empty() {
            // Not an attribute: skip one character so the loop always moves.
            rest = rest.get(rest.chars().next().map_or(1, char::len_utf8)..).unwrap_or("");
            continue;
        }
        attrs.push((key, value));
    }
    (name, attrs)
}

/// The end of a tag starting at `<`: the byte after its `>`, skipping `>` inside quotes.
fn tag_end(s: &str) -> Option<usize> {
    let mut quote: Option<char> = None;
    for (i, c) in s.char_indices() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), _) => {}
            (None, '"' | '\'') => quote = Some(c),
            (None, '>') => return Some(i + 1),
            _ => {}
        }
    }
    None
}

/// Reads HTML the engine wrote into nodes.
pub fn parse(html: &str) -> Vec<TreeNode> {
    // A stack of open elements; the bottom is the root's children.
    let mut stack: Vec<Element> =
        vec![Element { name: String::new(), attrs: Vec::new(), children: Vec::new() }];
    let mut text = String::new();
    let mut rest = html;
    let flush = |text: &mut String, stack: &mut Vec<Element>| {
        if !text.is_empty() {
            let t = decode_entities(text);
            text.clear();
            if let Some(top) = stack.last_mut() {
                top.children.push(TreeNode::Text(t));
            }
        }
    };
    while let Some(lt) = rest.find('<') {
        text.push_str(rest.get(..lt).unwrap_or(""));
        let at = rest.get(lt..).unwrap_or("");
        if let Some(c) = at.strip_prefix("<!--") {
            flush(&mut text, &mut stack);
            let end = c.find("-->").map_or(c.len(), |i| i + 3);
            rest = c.get(end..).unwrap_or("");
            continue;
        }
        let next = at.chars().nth(1);
        let is_tag = matches!(next, Some(c) if c.is_ascii_alphabetic() || c == '/' || c == '!');
        let Some(end) = is_tag.then(|| tag_end(at)).flatten() else {
            text.push('<');
            rest = at.get(1..).unwrap_or("");
            continue;
        };
        flush(&mut text, &mut stack);
        let inner = at.get(1..end - 1).unwrap_or("");
        rest = at.get(end..).unwrap_or("");
        if inner.starts_with('!') {
            continue;
        }
        if let Some(name) = inner.strip_prefix('/') {
            let name = name.trim();
            // Close the nearest open element of that name; an unmatched end tag is dropped.
            if let Some(pos) =
                stack.iter().rposition(|e| e.name.eq_ignore_ascii_case(name)).filter(|&p| p > 0)
            {
                while stack.len() > pos {
                    let Some(done) = stack.pop() else { break };
                    if let Some(parent) = stack.last_mut() {
                        parent.children.push(TreeNode::Element(done));
                    }
                }
            }
            continue;
        }
        let self_closing = inner.trim_end().ends_with('/');
        let (name, attrs) = parse_tag(inner);
        let mut el = Element { name, attrs, children: Vec::new() };
        if is_raw(&el.name) && !self_closing {
            let close = format!("</{}", el.name);
            let body_end = find_ci(rest, &close).unwrap_or(rest.len());
            let body = rest.get(..body_end).unwrap_or("");
            if !body.is_empty() {
                // Script and style bodies are not escaped; textarea and title are.
                let t = if el.name.eq_ignore_ascii_case("script") || el.name.eq_ignore_ascii_case("style") {
                    body.to_string()
                } else {
                    decode_entities(body)
                };
                el.children.push(TreeNode::Text(t));
            }
            let after = rest.get(body_end..).unwrap_or("");
            rest = after.find('>').map_or("", |i| after.get(i + 1..).unwrap_or(""));
            if let Some(top) = stack.last_mut() {
                top.children.push(TreeNode::Element(el));
            }
            continue;
        }
        if self_closing || is_void(&el.name) {
            if let Some(top) = stack.last_mut() {
                top.children.push(TreeNode::Element(el));
            }
        } else {
            stack.push(el);
        }
    }
    text.push_str(rest);
    flush(&mut text, &mut stack);
    while stack.len() > 1 {
        let Some(done) = stack.pop() else { break };
        if let Some(parent) = stack.last_mut() {
            parent.children.push(TreeNode::Element(done));
        }
    }
    stack.pop().map(|root| root.children).unwrap_or_default()
}

/// The first position of `needle` in `hay`, ignoring ASCII case.
fn find_ci(hay: &str, needle: &str) -> Option<usize> {
    let n = needle.len();
    (0..=hay.len().saturating_sub(n))
        .find(|&i| hay.get(i..i + n).is_some_and(|w| w.eq_ignore_ascii_case(needle)))
}

/// Appends nodes as JsonML.
pub fn push_json(out: &mut String, nodes: &[TreeNode]) {
    out.push('[');
    for (i, n) in nodes.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        match n {
            TreeNode::Text(t) => push_str(out, t),
            TreeNode::Element(e) => {
                out.push('[');
                push_str(out, &e.name);
                out.push_str(",{");
                for (j, (k, v)) in e.attrs.iter().enumerate() {
                    if j > 0 {
                        out.push(',');
                    }
                    push_str(out, k);
                    out.push(':');
                    push_str(out, v);
                }
                out.push('}');
                for c in &e.children {
                    out.push(',');
                    push_json_one(out, c);
                }
                out.push(']');
            }
        }
    }
    out.push(']');
}

fn push_json_one(out: &mut String, n: &TreeNode) {
    let mut one = String::new();
    push_json(&mut one, std::slice::from_ref(n));
    // `[x]` → `x`
    out.push_str(one.get(1..one.len().saturating_sub(1)).unwrap_or(""));
}

/// The document as the D114 JSON: its CSS and each block's span and nodes.
pub fn render(out: &HtmlOutput) -> String {
    let mut s = String::from("{\"format\":\"selfscribe-tree\",\"version\":1,\"css\":");
    push_str(&mut s, &out.css);
    s.push_str(",\"blocks\":[");
    for (i, (span, html)) in out.blocks.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        let _ = write!(s, "{{\"span\":[{},{}],\"nodes\":", span.start, span.end);
        push_json(&mut s, &parse(html));
        s.push('}');
    }
    s.push_str("]}");
    s
}

/// Writes nodes back as HTML (escaped the engine's way). For tests and for hosts that hold a
/// tree and need a string.
pub fn to_html(nodes: &[TreeNode]) -> String {
    let mut out = String::new();
    for n in nodes {
        match n {
            TreeNode::Text(t) => super::html::push_escaped_text(&mut out, t),
            TreeNode::Element(e) => {
                out.push('<');
                out.push_str(&e.name);
                for (k, v) in &e.attrs {
                    out.push(' ');
                    out.push_str(k);
                    out.push_str("=\"");
                    super::html::push_escaped_attr(&mut out, v);
                    out.push('"');
                }
                out.push('>');
                if is_void(&e.name) {
                    continue;
                }
                if is_raw(&e.name)
                    && (e.name.eq_ignore_ascii_case("script") || e.name.eq_ignore_ascii_case("style"))
                {
                    for c in &e.children {
                        if let TreeNode::Text(t) = c {
                            out.push_str(t);
                        }
                    }
                } else {
                    out.push_str(&to_html(&e.children));
                }
                out.push_str("</");
                out.push_str(&e.name);
                out.push('>');
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn el(name: &str, attrs: &[(&str, &str)], children: Vec<TreeNode>) -> TreeNode {
        TreeNode::Element(Element {
            name: name.into(),
            attrs: attrs.iter().map(|(k, v)| ((*k).into(), (*v).into())).collect(),
            children,
        })
    }
    fn t(s: &str) -> TreeNode {
        TreeNode::Text(s.into())
    }

    #[test]
    fn reads_elements_text_entities_and_void() {
        let n = parse(
            "<p class=\"a b\" data-x=\"1 &amp; 2\">Tom &amp; <em>Jerry</em><br>&lt;3 &#39;ok&#x27;</p>",
        );
        assert_eq!(
            n,
            vec![el(
                "p",
                &[("class", "a b"), ("data-x", "1 & 2")],
                vec![t("Tom & "), el("em", &[], vec![t("Jerry")]), el("br", &[], vec![]), t("<3 'ok'")]
            )]
        );
    }

    #[test]
    fn raw_text_svg_and_bare_attributes() {
        let n = parse("<script type=\"application/json\">{\"a\":\"<b>\"}</script><svg viewBox=\"0 0 1 1\"><path d=\"M0 0\"/></svg><input type=\"checkbox\" checked disabled>");
        assert_eq!(
            n,
            vec![
                el("script", &[("type", "application/json")], vec![t("{\"a\":\"<b>\"}")]),
                el("svg", &[("viewBox", "0 0 1 1")], vec![el("path", &[("d", "M0 0")], vec![])]),
                el("input", &[("type", "checkbox"), ("checked", ""), ("disabled", "")], vec![]),
            ]
        );
    }

    #[test]
    fn degrades_on_bad_html() {
        assert_eq!(parse("a < b</i>"), vec![t("a < b")]);
        assert_eq!(parse("<div><p>x</div>"), vec![el("div", &[], vec![el("p", &[], vec![t("x")])])]);
        assert_eq!(parse("<b>open"), vec![el("b", &[], vec![t("open")])]);
        assert_eq!(parse("<!-- note -->x"), vec![t("x")]);
    }

    #[test]
    fn json_is_jsonml() {
        let mut s = String::new();
        push_json(&mut s, &parse("<p id=\"x\">a<br>b</p>"));
        assert_eq!(s, "[[\"p\",{\"id\":\"x\"},\"a\",[\"br\",{}],\"b\"]]");
    }

    #[test]
    fn every_conformance_page_reads_back_the_same() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../spec/conformance");
        let mut n = 0;
        for entry in std::fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|e| e.to_str()) != Some("html") {
                continue;
            }
            let html = std::fs::read_to_string(&path).unwrap();
            let tree = parse(&html);
            assert_eq!(parse(&to_html(&tree)), tree, "{}", path.display());
            n += 1;
        }
        assert!(n > 100);
    }

    #[test]
    fn round_trips() {
        let html = "<ul class=\"l\"><li>a &amp; b</li><li><a href=\"x?a=1&amp;b=2\">x</a></li></ul>";
        assert_eq!(to_html(&parse(html)), html);
    }
}
