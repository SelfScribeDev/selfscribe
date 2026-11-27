//! `equation` and `eqref`: numbered display math and references to it (D89).

use crate::util::{needs_line, open_tag};
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Peer, Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::{push_close_tag, push_escaped_text};
use selfscribe_core::Node;

/// A numbered display equation.
pub struct Equation;
/// A reference to an equation by label.
pub struct EqRef;

/// A label without its leading `eq:`.
fn label_of(raw: &str) -> &str {
    let t = raw.trim();
    t.strip_prefix("eq:").unwrap_or(t)
}

fn valid(label: &str) -> bool {
    !label.chars().any(char::is_whitespace)
}

/// The first equation with each valid, non-empty label: `(label, number, peer)`.
fn labelled(eqs: &[Peer]) -> Vec<(&str, usize, &Peer)> {
    let mut out: Vec<(&str, usize, &Peer)> = Vec::new();
    for (i, p) in eqs.iter().enumerate() {
        let Some(l) = p.attr("label").map(label_of) else { continue };
        if l.is_empty() || !valid(l) || out.iter().any(|(k, _, _)| *k == l) {
            continue;
        }
        out.push((l, i + 1, p));
    }
    out
}

impl Plugin for Equation {
    fn name(&self) -> &'static str {
        "equation"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "equation") {
            return out;
        }
        let eqs = ctx.peers("equation");
        let n = eqs.iter().position(|p| p.span == node.span).map_or(eqs.len().max(1), |i| i + 1);
        let label = crate::util::attr(node, "label").map_or("", label_of).to_string();
        let mut id = None;
        if !label.is_empty() {
            if !valid(&label) {
                ctx.diagnostic(Severity::Warning, node.span, format!("invalid equation label '{label}'"));
            } else if labelled(&eqs).iter().any(|(l, _, p)| *l == label && p.span == node.span) {
                id = Some(format!("eq-{label}"));
            } else {
                ctx.diagnostic(Severity::Warning, node.span, format!("duplicate equation label '{label}'"));
            }
        }
        let body = node.text_content();
        let mut html = String::new();
        let pairs: Vec<(&str, &str)> = id.as_deref().map(|i| vec![("id", i)]).unwrap_or_default();
        open_tag(&mut html, "div", &["self-equation"], node, &pairs, &["label"]);
        html.push_str("<div class=\"self-math self-math-display\" data-self-plugin=\"math\">");
        push_escaped_text(&mut html, body.trim());
        html.push_str("</div><span class=\"self-eqno\">(");
        html.push_str(&n.to_string());
        html.push_str(")</span></div>");
        PluginOutput::Raw(html)
    }
}

impl Plugin for EqRef {
    fn name(&self) -> &'static str {
        "eqref"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let content = node.text_content();
        let label = label_of(&content);
        let eqs = ctx.peers("equation");
        let found = labelled(&eqs)
            .into_iter()
            .find(|(l, _, _)| *l == label)
            .map(|(_, n, p)| (n, p.text_in(ctx.source).trim().to_string()));
        let Some((n, body)) = found else {
            ctx.diagnostic(Severity::Warning, node.span, format!("unknown equation '{label}'"));
            return PluginOutput::Text(ctx.source_text(node.span).to_string());
        };
        let mut html = String::new();
        open_tag(
            &mut html,
            "a",
            &["self-eqref"],
            node,
            &[("href", &format!("#eq-{label}")), ("title", &body), ("data-self-plugin", "equation")],
            &[],
        );
        html.push('(');
        html.push_str(&n.to_string());
        html.push(')');
        push_close_tag(&mut html, "a");
        PluginOutput::Raw(html)
    }
}
