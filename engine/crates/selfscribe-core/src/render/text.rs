//! Plain-text renderer (D64). Track C.
//!
//! The text content of each top-level node, separated by blank lines. List items start a
//! line prefixed `- ` (nested items indented two spaces per level), table rows start a line
//! with cells separated by a tab, `br` breaks the line, `hidden` nodes are omitted and raw
//! plugin HTML contributes its text with tags removed. Rust and CLI only; not
//! conformance-tested.

use super::html::MAX_RENDER_DEPTH;
use crate::ast::{Document, MadeBy, Node, NodeKind, TargetKind};

/// The document's text content.
pub fn render(doc: &Document) -> String {
    let mut blocks: Vec<String> = Vec::new();
    for node in &doc.nodes {
        let mut s = String::new();
        write(node, &mut s, 0, 0);
        let s = s.trim_matches('\n');
        if !s.trim().is_empty() {
            blocks.push(s.to_string());
        }
    }
    let mut out = blocks.join("\n\n");
    if !out.is_empty() {
        out.push('\n');
    }
    out
}

fn new_line(out: &mut String) {
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
}

fn write(node: &Node, out: &mut String, depth: usize, list: usize) {
    if depth >= MAX_RENDER_DEPTH {
        return;
    }
    match node.kind {
        NodeKind::Text => out.push_str(&node.text),
        NodeKind::Raw => push_raw_text(out, &node.text),
        NodeKind::Element => {
            if node.tkind == TargetKind::Hidden || node.made_by == MadeBy::Input {
                return;
            }
            let mut list = list;
            match node.target.as_str() {
                "li" if node.tkind == TargetKind::Element => {
                    new_line(out);
                    for _ in 0..list {
                        out.push_str("  ");
                    }
                    out.push_str("- ");
                    list += 1;
                }
                "tr" => new_line(out),
                "td" | "th" if !out.is_empty() && !out.ends_with('\n') => out.push('\t'),
                "br" => out.push('\n'),
                "details" if node.tkind == TargetKind::Element => {
                    // The summary is shown (D86).
                    if let Some((_, v)) = node.attrs.iter().find(|(k, _)| k.as_str() == "summary") {
                        new_line(out);
                        out.push_str(v);
                        out.push('\n');
                    }
                }
                _ => {}
            }
            for child in &node.children {
                write(child, out, depth + 1, list);
            }
        }
    }
}

/// Appends the text of trusted plugin HTML: tags dropped, the four entities decoded.
fn push_raw_text(out: &mut String, html: &str) {
    let mut in_tag = false;
    let mut text = String::new();
    for c in html.chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            c if !in_tag => text.push(c),
            _ => {}
        }
    }
    let decoded =
        text.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&amp;", "&");
    out.push_str(&decoded);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::render::test_util::{doc, el, elk, input, p, sp, t};

    #[test]
    fn blocks_lists_hidden_and_raw() {
        let inner =
            el("ul", MadeBy::Group, None, &[], vec![el("li", MadeBy::Line, Some(1), &[], vec![t("c")])]);
        let list = el(
            "ul",
            MadeBy::Group,
            None,
            &[],
            vec![
                el("li", MadeBy::Line, Some(1), &[], vec![input("checkbox", false), t("a")]),
                el("li", MadeBy::Line, Some(1), &[], vec![t("b"), inner]),
            ],
        );
        let hidden = elk("p", TargetKind::Hidden, MadeBy::Line, Some(2), &[], vec![t("secret")]);
        let raw = Node::raw("<pre class=\"mermaid\">a --&gt; b\n</pre>", sp(0, 1), Some(3));
        let table = el(
            "table",
            MadeBy::Group,
            None,
            &[],
            vec![
                el(
                    "tr",
                    MadeBy::Line,
                    Some(4),
                    &[],
                    vec![el("td", MadeBy::Cell, Some(4), &[], vec![t("x")])],
                ),
                el(
                    "tr",
                    MadeBy::Line,
                    Some(4),
                    &[],
                    vec![
                        el("td", MadeBy::Cell, Some(4), &[], vec![t("y")]),
                        el("td", MadeBy::Cell, Some(4), &[], vec![t("z")]),
                    ],
                ),
            ],
        );
        let d = doc(vec![p(vec![t("one\ntwo")]), hidden, list, raw, table]);
        assert_eq!(render(&d), "one\ntwo\n\n- a\n- b\n  - c\n\na --> b\n\nx\ny\tz\n");
        assert_eq!(render(&doc(Vec::new())), "");
    }
}
