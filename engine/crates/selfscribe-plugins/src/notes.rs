//! `footref` and `footnote`: numbered footnotes, linked both ways (D87).

use crate::util::{collapse, element, needs_line, open_tag, text};
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Peer, Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::{push_close_tag, push_escaped_text};
use selfscribe_core::Node;

/// A footnote reference `[^key]`.
pub struct FootRef;
/// A footnote `[^key]: text`.
pub struct Footnote;

fn valid(key: &str) -> bool {
    !key.is_empty() && !key.chars().any(char::is_whitespace)
}

/// The key of a note (its `key` attribute, trimmed).
fn note_key(p: &Peer) -> Option<&str> {
    p.attr("key").map(str::trim)
}

/// The notes of the file that count (the first with each valid key), and the keys in the
/// order they are first referenced (only keys that have a note).
struct Numbers<'p> {
    notes: Vec<(&'p str, &'p Peer)>,
    order: Vec<String>,
}

impl<'p> Numbers<'p> {
    fn of(src: &str, notes: &'p [Peer], refs: &[Peer]) -> Self {
        let mut first: Vec<(&'p str, &'p Peer)> = Vec::new();
        for p in notes {
            if let Some(k) = note_key(p).filter(|k| valid(k)) {
                if !first.iter().any(|(f, _)| *f == k) {
                    first.push((k, p));
                }
            }
        }
        let mut order: Vec<String> = Vec::new();
        for r in refs {
            let k = r.text_in(src).trim();
            if first.iter().any(|(f, _)| *f == k) && !order.iter().any(|o| o == k) {
                order.push(k.to_string());
            }
        }
        Numbers { notes: first, order }
    }

    fn number(&self, key: &str) -> Option<usize> {
        self.order.iter().position(|k| k == key).map(|i| i + 1)
    }

    fn note(&self, key: &str) -> Option<&'p Peer> {
        self.notes.iter().find(|(k, _)| *k == key).map(|(_, p)| *p)
    }
}

impl Plugin for FootRef {
    fn name(&self) -> &'static str {
        "footref"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let key = node.text_content().trim().to_string();
        let notes = ctx.peers("footnote");
        let refs = ctx.peers("footref");
        let nums = Numbers::of(ctx.source, &notes, &refs);
        let (Some(n), Some(note)) = (nums.number(&key), nums.note(&key)) else {
            // A file without notes is not using footnotes: `[^abc]` there is ordinary text
            // (a regular expression's character class, say), with no warning (D87).
            if !notes.is_empty() {
                ctx.diagnostic(Severity::Warning, node.span, format!("unknown footnote '{key}'"));
            }
            return PluginOutput::Text(ctx.source_text(node.span).to_string());
        };
        let nth = refs
            .iter()
            .filter(|r| r.span.start < node.span.start && r.text_in(ctx.source).trim() == key)
            .count()
            + 1;
        let id = if nth == 1 { format!("fnref-{key}") } else { format!("fnref-{key}-{nth}") };
        let title = collapse(note.text_in(ctx.source));
        let mut html = String::new();
        open_tag(
            &mut html,
            "sup",
            &["self-fnref"],
            node,
            &[("id", &id), ("data-self-plugin", "footnote")],
            &[],
        );
        open_tag(
            &mut html,
            "a",
            &[],
            &Node::element("a", node.made_by, node.span),
            &[("href", &format!("#fn-{key}")), ("title", &title)],
            &[],
        );
        push_escaped_text(&mut html, &n.to_string());
        push_close_tag(&mut html, "a");
        push_close_tag(&mut html, "sup");
        PluginOutput::Raw(html)
    }
}

impl Plugin for Footnote {
    fn name(&self) -> &'static str {
        "footnote"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "footnote") {
            return out;
        }
        let span = node.span;
        let Some(key) = crate::util::attr(node, "key").map(|k| k.trim().to_string()) else {
            ctx.diagnostic(Severity::Warning, span, "footnote needs key=");
            let mut body = element("div", span, &["self-fn-body"], None, &[], &[]);
            body.children.clone_from(&node.children);
            let mut div =
                element("div", span, &["self-footnote", "self-fn-unused"], Some(node), &[], &["key"]);
            div.children.push(body);
            return PluginOutput::Nodes(vec![div]);
        };
        let notes = ctx.peers("footnote");
        let refs = ctx.peers("footref");
        let nums = Numbers::of(ctx.source, &notes, &refs);
        let first = nums.note(&key).is_some_and(|p| p.span == span);
        let number = if first { nums.number(&key) } else { None };

        let mut body = element("div", span, &["self-fn-body"], None, &[], &[]);
        body.children.clone_from(&node.children);
        let out = if let Some(n) = number {
            {
                let id = format!("fn-{key}");
                let mut div = element("div", span, &["self-footnote"], Some(node), &[("id", &id)], &["key"]);
                let mut a =
                    element("a", span, &["self-fn-num"], None, &[("href", &format!("#fnref-{key}"))], &[]);
                a.children.push(text(&n.to_string(), span));
                div.children.push(a);
                div.children.push(body);
                div
            }
        } else {
            {
                let id = format!("fn-{key}");
                let attrs: Vec<(&str, &str)> = if first { vec![("id", id.as_str())] } else { Vec::new() };
                if !valid(&key) {
                    ctx.diagnostic(Severity::Warning, span, format!("invalid footnote name '{key}'"));
                } else if first {
                    ctx.diagnostic(Severity::Warning, span, format!("footnote '{key}' is never referenced"));
                } else {
                    ctx.diagnostic(Severity::Warning, span, format!("duplicate footnote '{key}'"));
                }
                let mut div =
                    element("div", span, &["self-footnote", "self-fn-unused"], Some(node), &attrs, &["key"]);
                let mut label = element("span", span, &["self-fn-num"], None, &[], &[]);
                label.children.push(text(&key, span));
                div.children.push(label);
                div.children.push(body);
                div
            }
        };
        PluginOutput::Nodes(vec![out])
    }
}
