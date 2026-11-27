//! Node construction: classes, attributes, input controls, groups and split cells
//! (D22, D23, D29, D39, D43, D45, D66.1).

use super::engine::{Engine, FileCtx};
use super::index::CRule;
use super::matcher::Caps;
use super::text::{trim_span, LineCtx};
use crate::ast::{MadeBy, Node, NodeKind, ScopeId, TargetKind};
use crate::diag::Severity;
use crate::rules::{AttrValue, InputKind, QPart, Rule};
use crate::safety::{self, ElementCheck};
use crate::span::Span;
use crate::sstr::Str;

/// Escape-processed slot texts, indexed by slot number (only slots used by attributes).
pub(crate) type SlotVals = [Option<Str>; 10];

/// Splits `ul.a.b` into `ul` and `[a, b]`.
pub(crate) fn split_target(s: &str) -> (String, Vec<String>) {
    let mut parts = s.split('.');
    let name = parts.next().unwrap_or("").to_string();
    (name, parts.filter(|p| !p.is_empty()).map(str::to_string).collect())
}

/// Element or unknown, for names the rules phase did not resolve (group and split targets).
pub(crate) fn element_kind(name: &str, unsafe_html: bool) -> TargetKind {
    match safety::check_element(name, unsafe_html) {
        ElementCheck::Allowed => TargetKind::Element,
        ElementCheck::Refused | ElementCheck::Unknown => TargetKind::Unknown,
    }
}

fn dedupe(classes: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(classes.len());
    for c in classes {
        if !out.contains(&c) {
            out.push(c);
        }
    }
    out
}

impl<'a> Engine<'a> {
    /// Slot texts needed by `cr`'s attributes, escape-processed; trimmed for line and block
    /// rules (D32).
    pub(crate) fn slot_values(
        &mut self,
        lc: &LineCtx<'_>,
        cr: &CRule<'_>,
        caps: &Caps,
        trim: bool,
    ) -> SlotVals {
        let mut vals: SlotVals = Default::default();
        if cr.attr_slots == 0 {
            return vals;
        }
        for (n, val) in vals.iter_mut().enumerate() {
            if cr.attr_slots & (1 << n) == 0 {
                continue;
            }
            if let Some(mut s) = caps.slot(n as u8) {
                if trim {
                    s = trim_span(lc.src, s);
                }
                *val = Some(lc.unescape_str(s.start, s.end, &mut self.escapes));
            }
        }
        vals
    }

    /// Evaluates a rule's attributes (D22, D23, D39, D43): empty slot values are omitted,
    /// `class` words are returned separately, unsafe URLs and styles are dropped with a
    /// warning at the match.
    fn eval_attrs(
        &mut self,
        fx: &FileCtx<'_>,
        rule: &Rule,
        vals: &SlotVals,
        at: Span,
    ) -> (Vec<(Str, Str)>, Vec<String>) {
        let mut attrs = Vec::with_capacity(rule.attrs.len());
        let mut words = Vec::new();
        let slot = |n: u8| vals.get(n as usize).and_then(Option::as_ref);
        for (name, v) in &rule.attrs {
            let value = match v {
                AttrValue::Slot(n) => match slot(*n) {
                    Some(s) if !s.is_empty() => s.clone(),
                    _ => continue,
                },
                AttrValue::Quoted(parts) => {
                    let mut s = String::new();
                    for p in parts {
                        match p {
                            QPart::Lit(l) => s.push_str(l),
                            QPart::Slot(n) => s.push_str(slot(*n).map_or("", Str::as_str)),
                        }
                    }
                    Str::from(s)
                }
                AttrValue::Bare(b) => Str::copy_from(b),
            };
            if name == "class" {
                words.extend(value.split_whitespace().map(str::to_string));
                continue;
            }
            if safety::is_url_attr(name) && !safety::url_allowed(name, &rule.target, &value) {
                self.diag(fx, Severity::Warning, at, "unsafe url dropped");
                continue;
            }
            if name == "style" && !safety::style_attr_safe(&value) {
                self.diag(fx, Severity::Warning, at, "unsafe style attribute dropped");
                continue;
            }
            attrs.push((Str::copy_from(name), value));
        }
        (attrs, words)
    }

    /// An element node for a rule match with final classes and checked attributes.
    /// Unknown targets get no attributes and no attribute diagnostics.
    pub(crate) fn rule_node(
        &mut self,
        fx: &FileCtx<'_>,
        rule: &Rule,
        made_by: MadeBy,
        span: Span,
        scope: ScopeId,
        vals: &SlotVals,
    ) -> Node {
        let mut node = Node::element(rule.target.as_str(), made_by, span);
        node.tkind = rule.tkind;
        node.rule = Some(rule.id);
        node.scope = scope;
        if rule.attrs.is_empty() && rule.classes.is_empty() && rule.style_class.is_none() {
            return node;
        }
        let mut classes = rule.classes.clone();
        if rule.tkind != TargetKind::Unknown && !rule.attrs.is_empty() {
            let (attrs, words) = self.eval_attrs(fx, rule, vals, span);
            node.attrs = attrs.into();
            classes.extend(words);
        }
        if let Some(sc) = &rule.style_class {
            classes.push(sc.clone());
        }
        node.classes = dedupe(classes).into();
        node
    }

    /// The control prepended by `input=KIND` (D45).
    pub(crate) fn input_node(&self, kind: InputKind, checked: bool, at: usize, scope: ScopeId) -> Node {
        let mut node = Node::element("input", MadeBy::Input, Span::empty(at));
        node.scope = scope;
        let mut attrs = Vec::with_capacity(3);
        attrs.push((Str::from("type"), Str::from(kind.as_str())));
        if checked {
            attrs.push((Str::from("checked"), Str::new()));
        }
        if !self.options.forms {
            attrs.push((Str::from("disabled"), Str::new()));
        }
        node.attrs = attrs.into();
        node
    }

    /// Splits `range` on unescaped `sep` into trimmed cells of target `t` (D66.1). No piece
    /// is dropped; empty content gives one empty cell.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn split_cells(
        &mut self,
        fx: &FileCtx<'_>,
        lc: &LineCtx<'_>,
        rule: &Rule,
        range: Span,
        (sep, t): (&str, &str),
        scope: ScopeId,
        out: &mut Vec<Node>,
    ) {
        let mut parts = t.split('.');
        let name = parts.next().unwrap_or("");
        let classes: crate::few::Few<String> = parts.filter(|p| !p.is_empty()).map(str::to_string).collect();
        let tkind = element_kind(name, self.options.unsafe_html);
        let mut start = range.start;
        loop {
            let found =
                if sep.is_empty() { None } else { super::matcher::find_lit(lc, sep, start, range.end) };
            let piece = trim_span(lc.src, Span::new(start, found.unwrap_or(range.end)));
            let mut cell = Node::element(name, MadeBy::Cell, piece);
            cell.tkind = tkind;
            cell.classes.clone_from(&classes);
            cell.rule = Some(rule.id);
            cell.scope = scope;
            if rule.modifiers.verbatim {
                if !piece.is_empty() {
                    cell.children.push(Node::text(lc.str(piece.start, piece.end), piece));
                }
            } else {
                self.scan(fx, lc, piece, 0, scope, &mut cell.children);
            }
            out.push(cell);
            match found {
                Some(at) => start = at + sep.len(),
                None => break,
            }
        }
    }

    fn group_of(&self, n: &Node) -> Option<&'a str> {
        if n.kind != NodeKind::Element || !matches!(n.made_by, MadeBy::Line | MadeBy::Block) {
            return None;
        }
        let table: &'a crate::rules::RuleTable = self.table;
        table.get(n.rule?)?.modifiers.group.as_deref()
    }

    fn wrap(&self, group: &str, mut members: Vec<Node>) -> Node {
        let (name, classes) = split_target(group);
        let span = members.iter().map(|m| m.span).reduce(Span::cover).unwrap_or_default();
        let mut w = Node::element(name.clone(), MadeBy::Group, span);
        w.tkind = element_kind(&name, self.options.unsafe_html);
        w.classes = classes.into();
        w.scope = members.first().map_or(0, |m| m.scope);
        // `group-NAME=` attributes belong to the wrapper, from its first member (D141): a list
        // that starts at `5.` is `<ol start="5">`. `start` 1 is an `ol`'s own, so it is left out.
        let mut lifted: Vec<(Str, Str)> = Vec::new();
        for (i, m) in members.iter_mut().enumerate() {
            if !m.attrs.iter().any(|(k, _)| k.starts_with("group-")) {
                continue;
            }
            let all = std::mem::take(&mut m.attrs);
            let mut keep = crate::few::Few::new();
            for (k, v) in all {
                match k.strip_prefix("group-") {
                    Some(inner) if i == 0 && !inner.is_empty() => {
                        let unsafe_url = safety::is_url_attr(inner) && !safety::url_allowed(inner, &name, &v);
                        let unsafe_style = inner == "style" && !safety::style_attr_safe(&v);
                        let default = inner == "start" && name == "ol" && v.as_str() == "1";
                        if !unsafe_url && !unsafe_style && !default && w.tkind == TargetKind::Element {
                            lifted.push((Str::copy_from(inner), v));
                        }
                    }
                    Some(_) => {}
                    None => keep.push((k, v)),
                }
            }
            m.attrs = keep;
        }
        w.attrs = lifted.into();
        w.children = members;
        w
    }

    /// Adds one sibling, wrapping maximal runs of siblings sharing `group X` as they arrive
    /// (D29). `hidden` nodes between members are included; any other node breaks the run.
    pub(crate) fn group_push(&self, g: &mut Grouper<'a>, n: Node) {
        let group = self.group_of(&n);
        if group.is_none() && g.run.is_none() {
            g.out.push(n);
            return;
        }
        if let Some(name) = group {
            match &mut g.run {
                Some((rg, members)) if *rg == name => {
                    members.append(&mut g.hidden);
                    members.push(n);
                }
                _ => {
                    self.close_run(g);
                    g.run = Some((name, vec![n]));
                }
            }
        } else if n.kind == NodeKind::Element && n.tkind == TargetKind::Hidden {
            g.hidden.push(n);
        } else {
            self.close_run(g);
            g.out.push(n);
        }
    }

    fn close_run(&self, g: &mut Grouper<'a>) {
        if let Some((rg, members)) = g.run.take() {
            g.out.push(self.wrap(rg, members));
        }
        g.out.append(&mut g.hidden);
    }

    /// Closes any open run and returns the siblings.
    pub(crate) fn group_finish(&self, mut g: Grouper<'a>) -> Vec<Node> {
        self.close_run(&mut g);
        g.out
    }
}

/// Siblings being collected by [`Engine::group_push`].
#[derive(Default)]
pub(crate) struct Grouper<'a> {
    out: Vec<Node>,
    run: Option<(&'a str, Vec<Node>)>,
    hidden: Vec<Node>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn targets() {
        assert_eq!(split_target("ul.a..b"), ("ul".to_string(), vec!["a".to_string(), "b".to_string()]));
        assert_eq!(split_target("td"), ("td".to_string(), vec![]));
        assert_eq!(element_kind("ul", false), TargetKind::Element);
        assert_eq!(element_kind("script", false), TargetKind::Unknown);
        assert_eq!(element_kind("script", true), TargetKind::Element);
    }

    #[test]
    fn dedupe_keeps_first() {
        let v = dedupe(vec!["a".into(), "b".into(), "a".into()]);
        assert_eq!(v, vec!["a".to_string(), "b".to_string()]);
    }
}
