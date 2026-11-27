//! HTML renderer (D39, D44-D49). Track C.
//!
//! A pure function of the AST: it never adds diagnostics (D58) and never fails. Text is
//! escaped here; `Raw` nodes are trusted plugin output and pass through unchanged.

use super::HtmlOutput;
use crate::ast::{Document, MadeBy, Node, NodeKind, TargetKind};
use crate::safety;
use crate::span::Span;

/// Deepest nesting the renderer descends into. The parser's limits (D55) keep real
/// documents far below this; deeper subtrees of hand-built ASTs render nothing.
pub const MAX_RENDER_DEPTH: usize = 256;

/// Renders the document body and its CSS.
///
/// Each top-level node that renders non-empty HTML is followed by `\n` and recorded in
/// `blocks` with its span (D39, D65). A top-level `hidden` node emits nothing at all.
pub fn render(doc: &Document) -> HtmlOutput {
    render_with(doc, false)
}

/// [`render`], with `spans`: every block-level element carries `data-self-s="A B"`, its
/// source span in bytes relative to the start of its top-level node (D101). Relative, so an
/// edit in one block leaves the HTML of every other block unchanged.
pub fn render_with(doc: &Document, spans: bool) -> HtmlOutput {
    let mut out = HtmlOutput { css: super::css::render(doc), ..HtmlOutput::default() };
    for node in &doc.nodes {
        let html = if spans {
            let mut html = String::new();
            write_node(node, &mut html, 0, Some(node.span));
            html
        } else {
            render_node(node)
        };
        if html.is_empty() {
            continue;
        }
        out.html.push_str(&html);
        out.html.push('\n');
        out.blocks.push((node.span, html));
    }
    out
}

/// Renders one node and its subtree, without a trailing newline.
pub fn render_node(node: &Node) -> String {
    let mut out = String::new();
    write_node(node, &mut out, 0, None);
    out
}

/// Escapes text content: `&`, `<`, `>` (D39).
pub fn escape_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    push_escaped_text(&mut out, s);
    out
}

/// Escapes an attribute value: `&`, `<`, `>`, `"` (D39). The caller adds the quotes.
pub fn escape_attr(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    push_escaped_attr(&mut out, s);
    out
}

/// Appends `s` to `out`, escaped as text.
pub fn push_escaped_text(out: &mut String, s: &str) {
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            c => out.push(c),
        }
    }
}

/// Appends `s` to `out`, escaped as an attribute value.
pub fn push_escaped_attr(out: &mut String, s: &str) {
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            c => out.push(c),
        }
    }
}

/// Writes an opening tag `<NAME class=".." a="b" ..>` in D39 order.
///
/// `classes` come first, deduplicated (first occurrence kept, empties skipped) and omitted
/// when none remain; then `attrs` in order; then `extra` (engine-added attributes). With
/// `bare_empty`, attributes whose value is empty are written as bare names (input controls).
pub fn push_open_tag<'a>(
    out: &mut String,
    name: &str,
    classes: impl IntoIterator<Item = &'a str>,
    attrs: &[(crate::sstr::Str, crate::sstr::Str)],
    extra: &[(&str, &str)],
    bare_empty: bool,
) {
    out.push('<');
    out.push_str(name);
    let mut seen: Vec<&str> = Vec::new();
    for c in classes {
        if !c.is_empty() && !seen.contains(&c) {
            seen.push(c);
        }
    }
    if !seen.is_empty() {
        out.push_str(" class=\"");
        for (i, c) in seen.iter().enumerate() {
            if i > 0 {
                out.push(' ');
            }
            push_escaped_attr(out, c);
        }
        out.push('"');
    }
    for (k, v) in attrs.iter().map(|(k, v)| (k.as_str(), v.as_str())).chain(extra.iter().copied()) {
        out.push(' ');
        out.push_str(k);
        if bare_empty && v.is_empty() {
            continue;
        }
        out.push_str("=\"");
        push_escaped_attr(out, v);
        out.push('"');
    }
    out.push('>');
}

/// Writes `</NAME>`.
pub fn push_close_tag(out: &mut String, name: &str) {
    out.push_str("</");
    out.push_str(name);
    out.push('>');
}

/// `base`: the top-level node's span when source spans are written (D101).
type Base = Option<Span>;

fn write_children(node: &Node, out: &mut String, depth: usize, base: Base) {
    for child in &node.children {
        write_node(child, out, depth + 1, base);
    }
}

/// The `data-self-s` value of a block-level element inside `base`, if it gets one (D101).
fn source_span(node: &Node, base: Base) -> Option<String> {
    let base = base?;
    let block = matches!(
        node.made_by,
        MadeBy::Paragraph | MadeBy::Line | MadeBy::Block | MadeBy::Group | MadeBy::Cell
    );
    if !block || !base.contains(node.span) {
        return None;
    }
    Some(format!("{} {}", node.span.start - base.start, node.span.end - base.start))
}

/// `span` for inline and word matches, `div` otherwise (D44, D48).
fn marker_tag(made_by: MadeBy) -> &'static str {
    match made_by {
        MadeBy::Inline | MadeBy::Word => "span",
        _ => "div",
    }
}

fn write_node(node: &Node, out: &mut String, depth: usize, base: Base) {
    if depth >= MAX_RENDER_DEPTH {
        return;
    }
    match node.kind {
        NodeKind::Text => push_escaped_text(out, &node.text),
        NodeKind::Raw => out.push_str(&node.text),
        NodeKind::Element => write_element(node, out, depth, base),
    }
}

fn write_element(node: &Node, out: &mut String, depth: usize, base: Base) {
    let classes = node.classes.iter().map(String::as_str);
    let span = source_span(node, base);
    let span_attr: &[(&str, &str)] = match &span {
        Some(v) => &[("data-self-s", v.as_str())],
        None => &[],
    };
    match node.tkind {
        TargetKind::Hidden => {}
        TargetKind::Text => write_children(node, out, depth, base),
        TargetKind::Unknown => {
            let tag = marker_tag(node.made_by);
            let all = std::iter::once("self-unknown").chain(classes);
            let extra = [&[("data-target", node.target.as_str())][..], span_attr].concat();
            push_open_tag(out, tag, all, &node.attrs, &extra, false);
            write_children(node, out, depth, base);
            push_close_tag(out, tag);
        }
        TargetKind::External | TargetKind::Plugin => {
            let tag = marker_tag(node.made_by);
            let extra = [&[("data-self-plugin", node.target.as_str())][..], span_attr].concat();
            push_open_tag(out, tag, classes, &node.attrs, &extra, false);
            write_children(node, out, depth, base);
            push_close_tag(out, tag);
        }
        TargetKind::Element => {
            if !is_tag_name(&node.target) {
                // Not producible by the parser; degrade to the content rather than emit a bad tag.
                write_children(node, out, depth, base);
                return;
            }
            let pre = node.target == "code" && node.made_by == MadeBy::Block;
            // A code block's size (D125) belongs to its box, the `pre`.
            let pre_style = if pre {
                node.attrs.iter().find(|(k, _)| k.as_str() == "style").map(|(_, v)| v.as_str())
            } else {
                None
            };
            let moved: Vec<(crate::sstr::Str, crate::sstr::Str)>;
            let attrs = if let Some(style) = pre_style {
                out.push_str("<pre style=\"");
                push_escaped_attr(out, style);
                out.push_str("\">");
                moved = node.attrs.iter().filter(|(k, _)| k.as_str() != "style").cloned().collect();
                moved.as_slice()
            } else {
                if pre {
                    out.push_str("<pre>");
                }
                node.attrs.as_slice()
            };
            // `details summary=...` draws its summary as a first child (D86).
            let summary = if node.target == "details" {
                node.attrs.iter().find(|(k, _)| k.as_str() == "summary").map(|(_, v)| v.as_str())
            } else {
                None
            };
            if let Some(text) = summary {
                let rest: Vec<(crate::sstr::Str, crate::sstr::Str)> =
                    node.attrs.iter().filter(|(k, _)| k.as_str() != "summary").cloned().collect();
                push_open_tag(out, &node.target, classes, &rest, span_attr, false);
                out.push_str("<summary>");
                push_escaped_text(out, text);
                out.push_str("</summary>");
                write_children(node, out, depth, base);
                push_close_tag(out, &node.target);
                if pre {
                    out.push_str("</pre>");
                }
                return;
            }
            push_open_tag(out, &node.target, classes, attrs, span_attr, node.made_by == MadeBy::Input);
            if !safety::is_void(&node.target) {
                write_children(node, out, depth, base);
                push_close_tag(out, &node.target);
            }
            if pre {
                out.push_str("</pre>");
            }
        }
    }
}

/// `[a-z][a-z0-9]*`: the shape of every allowlisted and refused element name (D43).
fn is_tag_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::span::Span;

    fn sp(a: usize, b: usize) -> Span {
        Span::new(a, b)
    }

    #[test]
    fn escaping() {
        assert_eq!(escape_text("<b>Tom & \"J\"</b>"), "&lt;b&gt;Tom &amp; \"J\"&lt;/b&gt;");
        assert_eq!(escape_attr("say \"hi\" & <go>"), "say &quot;hi&quot; &amp; &lt;go&gt;");
        let mut s = String::new();
        push_escaped_text(&mut s, "a>b");
        push_escaped_attr(&mut s, "\"");
        assert_eq!(s, "a&gt;b&quot;");
    }

    #[test]
    fn open_tag_order_and_dedupe() {
        let mut s = String::new();
        let attrs: Vec<(crate::sstr::Str, crate::sstr::Str)> =
            vec![("href".into(), "x".into()), ("checked".into(), "".into())];
        push_open_tag(&mut s, "a", ["m", "a", "m", ""], &attrs, &[("data-k", "v")], false);
        push_close_tag(&mut s, "a");
        assert_eq!(s, "<a class=\"m a\" href=\"x\" checked=\"\" data-k=\"v\"></a>");
        let mut s = String::new();
        push_open_tag(&mut s, "input", [], &attrs, &[], true);
        assert_eq!(s, "<input href=\"x\" checked>");
    }

    #[test]
    fn render_node_handles_every_target_kind() {
        let mut n = Node::element("shout", MadeBy::Inline, sp(0, 3));
        n.tkind = TargetKind::Unknown;
        n.classes = vec!["x".into()].into();
        n.children.push(Node::text("a<", sp(1, 2)));
        assert_eq!(render_node(&n), "<span class=\"self-unknown x\" data-target=\"shout\">a&lt;</span>");
        n.tkind = TargetKind::External;
        n.made_by = MadeBy::Line;
        assert_eq!(render_node(&n), "<div class=\"x\" data-self-plugin=\"shout\">a&lt;</div>");
        n.tkind = TargetKind::Plugin;
        assert_eq!(render_node(&n), "<div class=\"x\" data-self-plugin=\"shout\">a&lt;</div>");
        n.tkind = TargetKind::Text;
        assert_eq!(render_node(&n), "a&lt;");
        n.tkind = TargetKind::Hidden;
        assert_eq!(render_node(&n), "");
        let mut img = Node::element("img", MadeBy::Inline, sp(0, 3));
        img.attrs.push(("alt".into(), "".into()));
        img.children.push(Node::text("ignored", sp(0, 1)));
        assert_eq!(render_node(&img), "<img alt=\"\">");
        assert_eq!(render_node(&Node::raw("<b>x</b>", sp(0, 1), None)), "<b>x</b>");
        let mut bad = Node::element("x y", MadeBy::Line, sp(0, 1));
        bad.children.push(Node::text("t", sp(0, 1)));
        assert_eq!(render_node(&bad), "t");
    }

    #[test]
    fn source_spans_are_relative_to_the_top_level_node() {
        let mut ul = Node::element("ul", MadeBy::Group, sp(10, 30));
        let mut li = Node::element("li", MadeBy::Line, sp(12, 20));
        let mut b = Node::element("b", MadeBy::Inline, sp(14, 18));
        b.children.push(Node::text("x", sp(16, 17)));
        li.children.push(b);
        ul.children.push(li);
        let mut out = String::new();
        write_node(&ul, &mut out, 0, Some(ul.span));
        assert_eq!(out, r#"<ul data-self-s="0 20"><li data-self-s="2 10"><b>x</b></li></ul>"#);
        // Off by default, and never for a span outside the top-level node (an include).
        assert_eq!(render_node(&ul), "<ul><li><b>x</b></li></ul>");
        let mut out = String::new();
        write_node(&ul.children[0], &mut out, 0, Some(sp(0, 5)));
        assert_eq!(out, "<li><b>x</b></li>");
    }

    #[test]
    fn depth_is_bounded() {
        let mut n = Node::text("x", sp(0, 1));
        for _ in 0..(MAX_RENDER_DEPTH + 10) {
            let mut e = Node::element("b", MadeBy::Inline, sp(0, 1));
            e.children.push(n);
            n = e;
        }
        let html = render_node(&n);
        assert!(html.starts_with("<b><b>") && !html.contains('x'));
    }
}
