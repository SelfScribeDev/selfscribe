//! Small helpers shared by the cross-reference plugins (D87-D91).
// Each helper is used by some plugins only, and plugins are feature-gated.
#![allow(dead_code)]

use selfscribe_core::ast::MadeBy;
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{PluginCtx, PluginOutput};
use selfscribe_core::render::html::push_escaped_attr;
use selfscribe_core::{Node, Span};

/// Writes `<TAG class="ENGINE CLASSES" k="v" ...>`: engine classes first, then the node's,
/// without duplicates; the pairs in the order given (engine attributes, then the rule's).
pub fn open_tag(
    out: &mut String,
    tag: &str,
    engine: &[&str],
    node: &Node,
    pairs: &[(&str, &str)],
    skip: &[&str],
) {
    out.push('<');
    out.push_str(tag);
    let mut seen: Vec<&str> = Vec::new();
    for c in engine.iter().copied().chain(node.classes.iter().map(String::as_str)) {
        if !c.is_empty() && !seen.contains(&c) {
            seen.push(c);
        }
    }
    if !seen.is_empty() {
        out.push_str(" class=\"");
        push_escaped_attr(out, &seen.join(" "));
        out.push('"');
    }
    let rule_attrs =
        node.attrs.iter().map(|(k, v)| (k.as_str(), v.as_str())).filter(|(k, _)| !skip.contains(k));
    for (k, v) in pairs.iter().copied().chain(rule_attrs) {
        out.push(' ');
        out.push_str(k);
        out.push_str("=\"");
        push_escaped_attr(out, v);
        out.push('"');
    }
    out.push('>');
}

/// An element node with engine classes first, then the rule's classes, and `attrs`, then the
/// node's own attributes (except `skip`).
pub fn element(
    tag: &str,
    span: Span,
    engine: &[&str],
    node: Option<&Node>,
    attrs: &[(&str, &str)],
    skip: &[&str],
) -> Node {
    let mut el = Node::element(tag, MadeBy::Other, span);
    let mut classes: Vec<String> = engine.iter().map(|c| (*c).to_string()).collect();
    if let Some(n) = node {
        for c in &n.classes {
            if !classes.contains(c) {
                classes.push(c.clone());
            }
        }
        el.scope = n.scope;
    }
    el.classes = classes.into();
    let mut all: Vec<(selfscribe_core::Str, selfscribe_core::Str)> =
        attrs.iter().map(|(k, v)| ((*k).into(), (*v).into())).collect();
    if let Some(n) = node {
        all.extend(n.attrs.iter().filter(|(k, _)| !skip.contains(&k.as_str())).cloned());
    }
    el.attrs = all.into();
    el
}

/// A text node.
pub fn text(s: &str, span: Span) -> Node {
    Node::text(s, span)
}

/// Runs of whitespace as one space, trimmed.
pub fn collapse(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A line-or-block-only target reached from an inline or word rule: the warning and the
/// matched text (as D80's `view`).
pub fn needs_line(ctx: &mut PluginCtx<'_>, node: &Node, what: &str) -> Option<PluginOutput> {
    if matches!(ctx.made_by, MadeBy::Inline | MadeBy::Word) {
        ctx.diagnostic(Severity::Warning, node.span, format!("{what} needs a line or block rule"));
        return Some(PluginOutput::Text(ctx.source_text(node.span).to_string()));
    }
    None
}

/// Value of attribute `name` on `node`.
pub fn attr<'n>(node: &'n Node, name: &str) -> Option<&'n str> {
    node.attrs.iter().find(|(k, _)| k.as_str() == name).map(|(_, v)| v.as_str())
}

/// The span of the node's content: its first to its last child (the node span without them).
pub fn content_span(node: &Node) -> Span {
    match (node.children.first(), node.children.last()) {
        (Some(a), Some(b)) => Span::new(a.span.start, b.span.end.max(a.span.start)),
        _ => node.span,
    }
}
