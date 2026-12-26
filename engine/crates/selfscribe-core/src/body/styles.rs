//! A rule's style is for its own elements (D264).
//!
//! A styled rule's class is its `as` name (D41). When another rule writes that name as a class
//! of its own elements (its target's classes, its `group` or `split` element, a literal
//! `class=`), `.NAME { … }` would style those too. Then the styled rule's class is `self-rN`
//! instead, its elements carry both NAME and `self-rN`, and an `info` note at the rule says
//! what changed and how to style every `.NAME` (a `class NAME { … }` line, D130). Rules of
//! imported rulebooks and of included files count as other rules; a rule whose name nothing
//! else writes, two rules of one name (D28) and `class` lines are unchanged.

use crate::ast::{Node, NodeKind, RuleId};
use crate::diag::{Diagnostic, Severity};
use crate::rules::{AttrValue, QPart, Rule, RuleTable};
use crate::span::{LineIndex, Span};

/// The element `other` puts class `name` on, as it is written (`div.box`, `ul.box`), if it
/// does.
fn writes(other: &Rule, name: &str) -> Option<String> {
    if other.classes.iter().any(|c| c == name) {
        let mut on = other.target.clone();
        for c in &other.classes {
            on.push('.');
            on.push_str(c);
        }
        return Some(on);
    }
    let wrapped = |t: &str| super::build::split_target(t).1.iter().any(|c| c == name);
    if let Some(g) = other.modifiers.group.as_deref().filter(|g| wrapped(g)) {
        return Some(g.to_string());
    }
    if let Some((_, t)) = other.modifiers.split.as_ref().filter(|(_, t)| wrapped(t)) {
        return Some(t.clone());
    }
    for (k, v) in &other.attrs {
        if k != "class" {
            continue;
        }
        let text = match v {
            AttrValue::Bare(b) => b.clone(),
            AttrValue::Quoted(parts) => parts
                .iter()
                .map(|p| match p {
                    QPart::Lit(l) => l.as_str(),
                    QPart::Slot(_) => " ",
                })
                .collect(),
            AttrValue::Slot(_) => continue,
        };
        if text.split_whitespace().any(|w| w == name) {
            return Some(format!("{}.{name}", other.target));
        }
    }
    None
}

/// One styled rule whose name another rule writes.
struct Clash {
    id: RuleId,
    name: String,
    /// The note and the document's own line and column it is at; `None` when neither rule is
    /// the document's own (two rulebooks' rules: the writer can fix neither, so it is said
    /// where it can be, in the rulebook opened as the document).
    note: Option<(String, u32, u32)>,
}

/// Finds the clashes of `table`, gives each such rule the class `self-rN` (its elements keep
/// NAME and get `self-rN` beside it), and returns one note per clash that a rule of the
/// document itself takes part in. `main_key` and `main_src` are the document's key and text.
pub(crate) fn isolate(
    table: &mut RuleTable,
    nodes: &mut [Node],
    main_key: &str,
    main_src: &str,
) -> Vec<Diagnostic> {
    let own = |r: &Rule| r.origin.file == main_key;
    let mut clashes = Vec::new();
    for r in table.rules.iter().filter(|r| r.is_active()) {
        let (Some(name), Some(class)) = (r.name.as_deref(), r.style_class.as_deref()) else { continue };
        let decls: Vec<&str> = r.style.iter().map(|d| d.trim()).filter(|d| !d.is_empty()).collect();
        if name != class || decls.is_empty() {
            continue;
        }
        let writers: Vec<(&Rule, String)> = table
            .rules
            .iter()
            .filter(|o| o.id != r.id && o.is_active())
            .filter_map(|o| Some((o, writes(o, name)?)))
            .collect();
        let Some((first, first_on)) = writers.first() else { continue };
        // Quote what the writer wrote, words and all (D275), so the fix is a copy.
        let css = if r.style_src.is_empty() { decls.join("; ") } else { r.style_src.join("; ") };
        let note = if own(r) {
            // At the styled rule, naming the first rule that writes the class.
            let at = if first.origin.file == r.origin.file {
                format!("the rule at line {}", first.origin.line)
            } else {
                format!("the rule at line {} of {}", first.origin.line, first.origin.file)
            };
            Some((
                format!("the style of rule '{name}' is for its own elements only; '{first_on}' from {at} no longer takes it. To style every .{name}, write: class {name} {{ {css} }}"),
                r.origin.line,
                r.origin.col,
            ))
        } else {
            // The styled rule is a rulebook's: the note goes at the document's own rule that
            // writes the class, the line the writer can change.
            writers.iter().find(|(o, _)| own(o)).map(|(o, on)| {
                (
                    format!("the style of rule '{name}' (line {} of {}) is for its own elements only; '{on}' here no longer takes it. To style every .{name}, write: class {name} {{ {css} }}", r.origin.line, r.origin.file),
                    o.origin.line,
                    o.origin.col,
                )
            })
        };
        clashes.push(Clash { id: r.id, name: name.to_string(), note });
    }
    if clashes.is_empty() {
        return Vec::new();
    }
    let index = LineIndex::new(main_src);
    let mut notes = Vec::new();
    for c in &clashes {
        if let Some(r) = table.rules.iter_mut().find(|r| r.id == c.id) {
            r.style_class = Some(format!("self-r{}", c.id));
        }
        let Some((message, line, col)) = &c.note else { continue };
        let start = index.line_start(*line).unwrap_or(0);
        let at = main_src
            .get(start..)
            .unwrap_or("")
            .char_indices()
            .nth(col.saturating_sub(1) as usize)
            .map_or(0, |(i, _)| i);
        notes.push(Diagnostic {
            severity: Severity::Info,
            message: message.clone(),
            span: Span::empty(start + at),
            file: None,
            line: *line,
            col: *col,
        });
    }
    mark(nodes, &clashes);
    notes
}

/// Puts `self-rN` beside NAME on the elements of each clashing rule.
fn mark(nodes: &mut [Node], clashes: &[Clash]) {
    for n in nodes.iter_mut() {
        if n.kind == NodeKind::Element {
            if let Some(c) = n.rule.and_then(|id| clashes.iter().find(|c| c.id == id)) {
                let own = format!("self-r{}", c.id);
                if let Some(at) = n.classes.iter().position(|k| *k == c.name) {
                    if !n.classes.contains(&own) {
                        n.classes.insert(at + 1, own);
                    }
                }
            }
        }
        mark(&mut n.children, clashes);
    }
}
