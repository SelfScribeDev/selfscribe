//! `numbered` and `ref`: one mechanism for numbered things (figures, tables, theorems, any kind
//! a rule names) and references to them, equations included (D140).

use crate::util::{attr, collapse, element, needs_line, text};
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Peer, Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::{push_close_tag, push_escaped_text};
use selfscribe_core::Node;

/// A numbered block: `kind=` (a word, `figure` by default), `label=`, `caption=`, `name=`.
pub struct Numbered;
/// A reference to a numbered block or an equation by label.
pub struct Ref;

/// Kinds whose block is a `<figure>` with a `<figcaption>`; the others are a `<div>` that opens
/// with their name and number, as a theorem does.
const FIGURES: &[&str] = &["figure", "table", "listing", "chart", "diagram", "photo", "map", "plate"];
/// Kinds whose caption goes above the content, as tables' do in print.
const ABOVE: &[&str] = &["table", "listing"];

/// The kind a reference prefix means (`fig:map`), in the words pandoc-crossref uses.
fn prefix_kind(prefix: &str) -> Option<&'static str> {
    Some(match prefix {
        "fig" => "figure",
        "tbl" | "tab" => "table",
        "thm" => "theorem",
        "lem" => "lemma",
        "def" => "definition",
        "cor" => "corollary",
        "prop" => "proposition",
        "ex" => "example",
        "lst" => "listing",
        "eq" => "equation",
        _ => return None,
    })
}

/// A kind: one word of letters, digits and `-`, in lower case; `figure` when missing.
fn kind_of(raw: Option<&str>) -> Option<String> {
    let k = raw.map_or("figure", str::trim).to_lowercase();
    let k = if k.is_empty() { "figure".to_string() } else { k };
    k.chars().all(|c| c.is_alphanumeric() || c == '-').then_some(k)
}

/// The name a kind shows: `name=` when given, else the kind with a capital letter.
fn display_name(kind: &str, name: Option<&str>) -> String {
    if let Some(n) = name.map(str::trim).filter(|n| !n.is_empty()) {
        return n.to_string();
    }
    let mut c = kind.chars();
    c.next().map_or_else(String::new, |f| f.to_uppercase().chain(c).collect())
}

/// A label without a kind prefix the same kind would add (`fig:map` in a figure is `map`).
fn bare_label(raw: &str) -> &str {
    let t = raw.trim();
    t.trim_start_matches('#')
}

fn valid(label: &str) -> bool {
    !label.is_empty() && !label.chars().any(char::is_whitespace)
}

/// The id of a labelled block: `KIND-LABEL`.
fn id_of(kind: &str, label: &str) -> String {
    format!("{kind}-{label}")
}

/// One numbered block as the references see it.
struct Entry {
    kind: String,
    label: String,
    number: usize,
    name: String,
    title: String,
    span: selfscribe_core::Span,
}

/// Every numbered block of the file with its number (per kind, in document order), and its
/// label when it is the first valid use of it in its kind.
fn entries(peers: &[Peer], src: &str) -> (Vec<Entry>, Vec<(selfscribe_core::Span, usize)>) {
    let mut counts: Vec<(String, usize)> = Vec::new();
    let mut labelled: Vec<Entry> = Vec::new();
    let mut numbers = Vec::new();
    for p in peers {
        let Some(kind) = kind_of(p.attr("kind")) else { continue };
        let n = if let Some((_, c)) = counts.iter_mut().find(|(k, _)| *k == kind) {
            *c += 1;
            *c
        } else {
            counts.push((kind.clone(), 1));
            1
        };
        numbers.push((p.span, n));
        let label = p.attr("label").map_or("", bare_label);
        let label = strip_own_prefix(label, &kind);
        if !valid(label) || labelled.iter().any(|e| e.kind == kind && e.label == label) {
            continue;
        }
        let caption = p.attr("caption").map(collapse).unwrap_or_default();
        let title = if caption.is_empty() { short(&collapse(p.text_in(src))) } else { caption };
        labelled.push(Entry {
            name: display_name(&kind, p.attr("name")),
            kind,
            label: label.to_string(),
            number: n,
            title,
            span: p.span,
        });
    }
    (labelled, numbers)
}

/// `fig:map` in a figure is `map`: a label may repeat the prefix of its own kind.
fn strip_own_prefix<'a>(label: &'a str, kind: &str) -> &'a str {
    match label.split_once(':') {
        Some((p, rest)) if prefix_kind(p).is_some_and(|k| k == kind) => rest,
        _ => label,
    }
}

/// At most 120 characters of a title, cut at a word.
fn short(s: &str) -> String {
    if s.chars().count() <= 120 {
        return s.to_string();
    }
    let cut: String = s.chars().take(120).collect();
    let at = cut.rfind(' ').unwrap_or(cut.len());
    format!("{}…", cut.get(..at).unwrap_or(&cut))
}

impl Plugin for Numbered {
    fn name(&self) -> &'static str {
        "numbered"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "numbered") {
            return out;
        }
        let span = node.span;
        let Some(kind) = kind_of(attr(node, "kind")) else {
            let raw = attr(node, "kind").unwrap_or("").to_string();
            ctx.diagnostic(Severity::Warning, span, format!("invalid numbered kind '{raw}'"));
            let mut div = element("div", span, &[], Some(node), &[], &["kind", "label", "caption", "name"]);
            div.children.clone_from(&node.children);
            return PluginOutput::Nodes(vec![div]);
        };
        let peers = ctx.peers("numbered");
        let (labelled, numbers) = entries(&peers, ctx.source);
        let n = numbers.iter().find(|(s, _)| *s == span).map_or(1, |(_, n)| *n);
        let raw_label = attr(node, "label").map_or("", bare_label).to_string();
        let label = strip_own_prefix(&raw_label, &kind).to_string();
        let mut id = None;
        if !label.is_empty() {
            if !valid(&label) {
                ctx.diagnostic(Severity::Warning, span, format!("invalid {kind} label '{label}'"));
            } else if labelled.iter().any(|e| e.kind == kind && e.label == label && e.span == span) {
                id = Some(id_of(&kind, &label));
            } else {
                ctx.diagnostic(Severity::Warning, span, format!("duplicate {kind} label '{label}'"));
            }
        }
        let name = display_name(&kind, attr(node, "name"));
        let caption = attr(node, "caption").map_or("", str::trim).to_string();
        let number = n.to_string();
        let kind_class = format!("self-kind-{kind}");
        let mut attrs: Vec<(&str, &str)> = vec![("data-kind", kind.as_str()), ("data-num", number.as_str())];
        if let Some(i) = id.as_deref() {
            attrs.insert(0, ("id", i));
        }
        let skip = ["kind", "label", "caption", "name"];
        let figure = FIGURES.contains(&kind.as_str());
        let mut outer = element(
            if figure { "figure" } else { "div" },
            span,
            &["self-numbered", &kind_class],
            Some(node),
            &attrs,
            &skip,
        );
        let mut tag = element("span", span, &["self-num"], None, &[], &[]);
        tag.children.push(text(&format!("{name} {n}"), span));
        if figure {
            let mut cap = element("figcaption", span, &["self-num-caption"], None, &[], &[]);
            cap.children.push(tag);
            if !caption.is_empty() {
                cap.children.push(text(&format!(". {caption}"), span));
            }
            if ABOVE.contains(&kind.as_str()) {
                outer.children.push(cap);
                outer.children.extend(node.children.iter().cloned());
            } else {
                outer.children.extend(node.children.iter().cloned());
                outer.children.push(cap);
            }
        } else {
            // A theorem: its name, number and caption run into its first paragraph, as in print
            // ("Theorem 1 (Pythagoras). In a right triangle…"); a paragraph of their own when
            // the block does not open with one.
            let mut head = element("span", span, &["self-num-head"], None, &[], &[]);
            head.children.push(tag);
            if !caption.is_empty() {
                let mut c = element("span", span, &["self-num-title"], None, &[], &[]);
                c.children.push(text(&format!(" ({caption})"), span));
                head.children.push(c);
            }
            head.children.push(text(".", span));
            let mut rest =
                node.children.iter().cloned().skip_while(|c| {
                    c.kind == selfscribe_core::ast::NodeKind::Text && c.text.trim().is_empty()
                });
            match rest.next() {
                Some(mut first)
                    if first.kind == selfscribe_core::ast::NodeKind::Element
                        && first.target.as_str() == "p" =>
                {
                    first.children.insert(0, text(" ", span));
                    first.children.insert(0, head);
                    outer.children.push(first);
                }
                other => {
                    let mut p = element("p", span, &[], None, &[], &[]);
                    p.children.push(head);
                    outer.children.push(p);
                    outer.children.extend(other);
                }
            }
            outer.children.extend(rest);
        }
        PluginOutput::Nodes(vec![outer])
    }
}

impl Plugin for Ref {
    fn name(&self) -> &'static str {
        "ref"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let content = collapse(&node.text_content());
        let raw = bare_label(&content);
        // The kind: `kind=` on the rule, else the label's prefix (`fig:map`), else any kind.
        let (mut kind, mut label) = (attr(node, "kind").and_then(|k| kind_of(Some(k))), raw.to_string());
        if let Some((p, rest)) = raw.split_once(':') {
            if let Some(k) = prefix_kind(p) {
                if kind.as_deref().map_or(true, |have| have == k) {
                    kind = Some(k.to_string());
                    label = rest.to_string();
                }
            }
        }
        let found = if kind.as_deref() == Some("equation") {
            equation(ctx, &label)
        } else {
            let peers = ctx.peers("numbered");
            let (labelled, _) = entries(&peers, ctx.source);
            let hit = labelled
                .into_iter()
                .find(|e| e.label == label && kind.as_deref().map_or(true, |k| k == e.kind));
            match hit {
                Some(e) => {
                    Some((id_of(&e.kind, &e.label), format!("{} {}", e.name, e.number), e.title, e.kind))
                }
                None if kind.is_none() => equation(ctx, &label),
                None => None,
            }
        };
        let Some((href, shown, title, kind)) = found else {
            let what = kind.unwrap_or_else(|| "label".to_string());
            ctx.diagnostic(Severity::Warning, node.span, format!("unknown {what} '{label}'"));
            return PluginOutput::Text(ctx.source_text(node.span).to_string());
        };
        let mut html = String::new();
        crate::util::open_tag(
            &mut html,
            "a",
            &["self-ref"],
            node,
            &[("href", &format!("#{href}")), ("title", &title), ("data-kind", &kind)],
            &["kind"],
        );
        push_escaped_text(&mut html, &shown);
        push_close_tag(&mut html, "a");
        PluginOutput::Raw(html)
    }
}

/// An equation as a reference shows it: `(N)`, its id and its body.
fn equation(ctx: &mut PluginCtx<'_>, label: &str) -> Option<(String, String, String, String)> {
    let label = label.strip_prefix("eq:").unwrap_or(label);
    let eqs = ctx.peers("equation");
    let mut seen: Vec<&str> = Vec::new();
    for (i, p) in eqs.iter().enumerate() {
        let Some(l) = p.attr("label").map(|l| l.trim().strip_prefix("eq:").unwrap_or(l.trim())) else {
            continue;
        };
        if l.is_empty() || seen.contains(&l) {
            continue;
        }
        seen.push(l);
        if l == label {
            return Some((
                format!("eq-{label}"),
                format!("({})", i + 1),
                p.text_in(ctx.source).trim().to_string(),
                "equation".to_string(),
            ));
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kinds_and_names() {
        assert_eq!(kind_of(None).as_deref(), Some("figure"));
        assert_eq!(kind_of(Some(" Theorem ")).as_deref(), Some("theorem"));
        assert_eq!(kind_of(Some("two words")), None);
        assert_eq!(display_name("theorem", None), "Theorem");
        assert_eq!(display_name("figure", Some("Abbildung")), "Abbildung");
        assert_eq!(strip_own_prefix("fig:map", "figure"), "map");
        assert_eq!(strip_own_prefix("fig:map", "table"), "fig:map");
        assert_eq!(prefix_kind("tbl"), Some("table"));
        assert!(short(&"word ".repeat(40)).chars().count() <= 121);
    }
}
