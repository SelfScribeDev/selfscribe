//! `glossary` and `abbreviation`: defined terms, marked `<abbr>` wherever they are used (D90).

use crate::util::{attr, collapse, element, needs_line, text};
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::Node;

/// A term shown as a glossary entry.
pub struct Glossary;
/// A term defined without being shown.
pub struct Abbreviation;

/// The term in lower case, runs of other characters than letters and digits as `-`.
pub fn slug(term: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for c in term.chars() {
        if c.is_alphanumeric() {
            if dash && !out.is_empty() {
                out.push('-');
            }
            dash = false;
            out.extend(c.to_lowercase());
        } else {
            dash = true;
        }
    }
    out
}

/// Defines the node's term; `None` (with a warning) when it has none. The bool is true for the
/// first definition.
fn define(node: &Node, ctx: &mut PluginCtx<'_>, what: &str) -> Option<(String, bool)> {
    let term = attr(node, "key").map(|k| k.trim().to_string()).unwrap_or_default();
    if term.is_empty() {
        ctx.diagnostic(Severity::Warning, node.span, format!("{what} needs key="));
        return None;
    }
    let first = ctx.define_term(&term, &collapse(&node.text_content()));
    if !first {
        ctx.diagnostic(Severity::Warning, node.span, format!("duplicate term '{term}'"));
    }
    Some((term, first))
}

impl Plugin for Glossary {
    fn name(&self) -> &'static str {
        "glossary"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "glossary") {
            return out;
        }
        let span = node.span;
        let (term, first) = define(node, ctx, "glossary").unwrap_or_default();
        let id = format!("term-{}", slug(&term));
        let attrs: Vec<(&str, &str)> = if first { vec![("id", id.as_str())] } else { Vec::new() };
        let mut div = element("div", span, &["self-term-def"], Some(node), &attrs, &["key"]);
        let mut dt = element("dt", span, &[], None, &[], &[]);
        dt.children.push(text(&term, span));
        let mut dd = element("dd", span, &[], None, &[], &[]);
        dd.children.clone_from(&node.children);
        div.children.push(dt);
        div.children.push(dd);
        PluginOutput::Nodes(vec![div])
    }
}

impl Plugin for Abbreviation {
    fn name(&self) -> &'static str {
        "abbreviation"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "abbreviation") {
            return out;
        }
        define(node, ctx, "abbreviation");
        PluginOutput::Nothing
    }
}

#[cfg(test)]
mod tests {
    use super::slug;

    #[test]
    fn slugs() {
        assert_eq!(slug("WAI-ARIA"), "wai-aria");
        assert_eq!(slug("  C++ / C# "), "c-c");
        assert_eq!(slug("Élan vital"), "élan-vital");
    }
}
