//! `citation` and `bibliography`: citations from a BibTeX file or a data block, and the list
//! of references (D88).

pub mod bib;
pub mod entry;

use crate::util::{needs_line, open_tag};
use entry::Reference;
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::{push_close_tag, push_escaped_text};
use selfscribe_core::{Node, Span};
use std::cell::RefCell;
use std::rc::Rc;

/// An in-text citation.
pub struct Citation;
/// A list of references.
pub struct Bibliography;

type Refs = Rc<Vec<Reference>>;
/// A parsed file: key, text, references and problems.
type Parsed = (String, String, Refs, Vec<bib::BibProblem>);

thread_local! {
    /// Parsed BibTeX files by key and text (a file is parsed once however often it is cited).
    static BIB_CACHE: RefCell<Vec<Parsed>> = const { RefCell::new(Vec::new()) };
}

fn is_path(s: &str) -> bool {
    s.contains('/') || s.to_ascii_lowercase().ends_with(".bib")
}

/// `SOURCE [all]`: the source word and whether every reference is listed.
fn spec(content: &str) -> (String, bool) {
    let mut words = content.split_whitespace();
    let source = words.next().unwrap_or("").to_string();
    let all = words.any(|w| w == "all");
    (source, all)
}

enum Loaded {
    Refs(Refs),
    Unreadable,
    Unknown,
}

fn load_bib(ctx: &mut PluginCtx<'_>, path: &str) -> Loaded {
    let Some(file) = ctx.read_file(path) else { return Loaded::Unreadable };
    let cached = BIB_CACHE.with(|c| {
        c.borrow()
            .iter()
            .find(|(k, t, _, _)| *k == file.key && *t == file.text)
            .map(|(_, _, r, p)| (r.clone(), p.clone()))
    });
    let (refs, problems) = if let Some(x) = cached {
        x
    } else {
        let (entries, problems) = bib::parse(&file.text);
        let refs: Refs = Rc::new(
            entries.into_iter().map(|e| Reference { key: e.key, fields: e.fields, records: false }).collect(),
        );
        BIB_CACHE.with(|c| {
            let mut c = c.borrow_mut();
            c.push((file.key.clone(), file.text.clone(), refs.clone(), problems.clone()));
            if c.len() > 4 {
                c.remove(0);
            }
        });
        (refs, problems)
    };
    if ctx.first_time(&format!("bib:{}", file.key)) {
        for p in problems {
            ctx.diagnostic_in(&file.key, &file.text, Severity::Warning, Span::empty(p.at), p.message);
        }
    }
    Loaded::Refs(refs)
}

#[cfg(feature = "data")]
fn load_block(ctx: &mut PluginCtx<'_>, name: &str) -> Loaded {
    let Some(t) = crate::data::block_records(ctx, name) else { return Loaded::Unknown };
    let key_col = t.column("key").or_else(|| t.column("id")).unwrap_or(0);
    let refs: Vec<Reference> = t
        .records
        .iter()
        .filter_map(|r| {
            let key = t.cell(r, key_col).trim().to_string();
            if key.is_empty() {
                return None;
            }
            let fields = t
                .columns
                .iter()
                .enumerate()
                .map(|(i, c)| (c.name.to_lowercase(), t.cell(r, i).to_string()))
                .collect();
            Some(Reference { key, fields, records: true })
        })
        .collect();
    Loaded::Refs(Rc::new(refs))
}

#[cfg(not(feature = "data"))]
fn load_block(_ctx: &mut PluginCtx<'_>, _name: &str) -> Loaded {
    Loaded::Unknown
}

fn load(ctx: &mut PluginCtx<'_>, source: &str) -> Loaded {
    if source.is_empty() {
        Loaded::Unknown
    } else if is_path(source) {
        load_bib(ctx, source)
    } else {
        load_block(ctx, source)
    }
}

/// Every source of the file, in document order.
fn sources(ctx: &mut PluginCtx<'_>) -> Vec<Refs> {
    let src = ctx.source;
    let words: Vec<String> = ctx.peers("bibliography").iter().map(|p| spec(p.text_in(src)).0).collect();
    let mut out = Vec::new();
    for w in words {
        if let Loaded::Refs(r) = load(ctx, &w) {
            out.push(r);
        }
    }
    out
}

fn find<'r>(all: &'r [Refs], key: &str) -> Option<&'r Reference> {
    all.iter().find_map(|refs| refs.iter().find(|r| r.key == key))
}

/// One item of a citation: prefix, key and locator.
struct Item {
    prefix: String,
    key: String,
    locator: String,
}

fn key_char(c: char) -> bool {
    c.is_alphanumeric() || "_:.-/".contains(c)
}

fn items(content: &str) -> Vec<Item> {
    let mut out = Vec::new();
    for raw in content.split(';') {
        let raw = raw.trim();
        let (prefix, rest) = match raw.find('@') {
            Some(i) => (raw.get(..i).unwrap_or("").trim(), raw.get(i + 1..).unwrap_or("")),
            None => ("", raw),
        };
        let end = rest.char_indices().find(|(_, c)| !key_char(*c)).map_or(rest.len(), |(i, _)| i);
        let mut key = rest.get(..end).unwrap_or("");
        while let Some(k) = key.strip_suffix('.').or_else(|| key.strip_suffix(':')) {
            key = k;
        }
        let after = rest.get(end..).unwrap_or("").trim_start();
        let locator = after.strip_prefix(',').map_or("", str::trim).to_string();
        out.push(Item { prefix: prefix.to_string(), key: key.to_string(), locator });
    }
    out
}

fn numeric(ctx: &PluginCtx<'_>) -> bool {
    ctx.var("cite-style").is_some_and(|v| v.trim().eq_ignore_ascii_case("numeric"))
}

/// Keys in the order they are first cited in the file (those that resolve).
fn cited_order(ctx: &mut PluginCtx<'_>, all: &[Refs]) -> Vec<String> {
    let src = ctx.source;
    let mut order: Vec<String> = Vec::new();
    for p in ctx.peers("citation") {
        for it in items(p.text_in(src)) {
            if find(all, &it.key).is_some() && !order.contains(&it.key) {
                order.push(it.key);
            }
        }
    }
    order
}

impl Plugin for Citation {
    fn name(&self) -> &'static str {
        "citation"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let all = sources(ctx);
        let numeric = numeric(ctx);
        let order = if numeric { cited_order(ctx, &all) } else { Vec::new() };
        let mut html = String::new();
        open_tag(&mut html, "span", &["self-cite"], node, &[("data-self-plugin", "citation")], &[]);
        html.push(if numeric { '[' } else { '(' });
        for (i, it) in items(&node.text_content()).into_iter().enumerate() {
            if i > 0 {
                html.push_str("; ");
            }
            if !it.prefix.is_empty() {
                push_escaped_text(&mut html, &it.prefix);
                html.push(' ');
            }
            let Some(r) = find(&all, &it.key) else {
                ctx.diagnostic(Severity::Warning, node.span, format!("unknown citation '{}'", it.key));
                html.push_str("<span class=\"self-bad\">");
                push_escaped_text(&mut html, &it.key);
                html.push_str("</span>");
                continue;
            };
            let mut label = if numeric {
                order.iter().position(|k| *k == it.key).map_or_else(String::new, |n| (n + 1).to_string())
            } else {
                format!("{} {}", r.authors_short(), r.year())
            };
            if !it.locator.is_empty() {
                label.push_str(", ");
                label.push_str(&it.locator);
            }
            let (_, text) = r.entry();
            open_tag(
                &mut html,
                "a",
                &[],
                &Node::element("a", node.made_by, node.span),
                &[("href", &format!("#ref-{}", r.key)), ("title", &text)],
                &[],
            );
            push_escaped_text(&mut html, &label);
            push_close_tag(&mut html, "a");
        }
        html.push(if numeric { ']' } else { ')' });
        push_close_tag(&mut html, "span");
        PluginOutput::Raw(html)
    }
}

impl Plugin for Bibliography {
    fn name(&self) -> &'static str {
        "bibliography"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = needs_line(ctx, node, "bibliography") {
            return out;
        }
        let content = node.text_content();
        let (source, all_flag) = spec(&content);
        let at = crate::util::content_span(node);
        let at = Span::empty(at.start + content.len() - content.trim_start().len());
        let refs = match load(ctx, &source) {
            Loaded::Refs(r) => r,
            other => {
                match other {
                    Loaded::Unreadable => {
                        ctx.diagnostic(
                            Severity::Error,
                            at,
                            format!("cannot resolve bibliography '{source}'"),
                        );
                    }
                    _ => ctx.diagnostic(Severity::Warning, at, format!("unknown source '{source}'")),
                }
                let mut html = String::from("<p class=\"self-bibliography-missing\">");
                push_escaped_text(&mut html, &source);
                html.push_str("</p>");
                return PluginOutput::Raw(html);
            }
        };
        let everything = sources(ctx);
        let numeric = numeric(ctx);
        let order = cited_order(ctx, &everything);
        let mut listed: Vec<(Option<usize>, &Reference)> = refs
            .iter()
            .filter_map(|r| {
                let n = order.iter().position(|k| *k == r.key);
                (n.is_some() || all_flag).then_some((n, r))
            })
            .collect();
        if listed.is_empty() {
            return PluginOutput::Raw(
                "<p class=\"self-bibliography-empty\">No references cited</p>".to_string(),
            );
        }
        if numeric {
            listed.sort_by_key(|(n, _)| n.unwrap_or(usize::MAX));
        } else {
            listed.sort_by_cached_key(|(_, r)| r.sort_key());
        }
        let mut html = String::new();
        open_tag(&mut html, "ul", &["self-bibliography"], node, &[], &[]);
        for (n, r) in listed {
            html.push_str("<li id=\"ref-");
            selfscribe_core::render::html::push_escaped_attr(&mut html, &r.key);
            html.push_str("\">");
            if let (true, Some(n)) = (numeric, n) {
                html.push_str("<span class=\"self-bib-num\">[");
                html.push_str(&(n + 1).to_string());
                html.push_str("]</span> ");
            }
            html.push_str(&r.entry().0);
            html.push_str("</li>");
        }
        push_close_tag(&mut html, "ul");
        PluginOutput::Raw(html)
    }
}

#[cfg(test)]
mod tests {
    use super::items;

    #[test]
    fn parses_items() {
        let v = items("a1, p. 12; see @b:x., ch. 2; @c");
        assert_eq!(v.len(), 3);
        assert_eq!((v[0].prefix.as_str(), v[0].key.as_str(), v[0].locator.as_str()), ("", "a1", "p. 12"));
        assert_eq!((v[1].prefix.as_str(), v[1].key.as_str(), v[1].locator.as_str()), ("see", "b:x", "ch. 2"));
        assert_eq!(v[2].key, "c");
    }
}
