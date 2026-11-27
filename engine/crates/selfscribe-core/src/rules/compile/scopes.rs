//! Per-scope declarations, overrides and `off`, and the final scope tables (02 §6, D13, D37).
//!
//! The default scope is maintained as declarations arrive. A named scope keeps its own
//! declarations; its table is the final default table with those declarations replayed on
//! top, in order (D37). An `off` only reaches rules defined before it (its watermark, D13).

use crate::ast::RuleId;
use crate::rules::{Origin, Pattern, Rule, ScopeTable, Where};

/// What an `off` line disables (D13).
#[derive(Clone, Debug)]
pub(super) enum OffTarget {
    /// `off NAME`, resolved when the line was read.
    Id(RuleId),
    /// `off [WHERE] PATTERN`: `flat` is the pattern compiled for inline, line and word
    /// rules, `block` for block rules.
    Pattern { where_: Option<Where>, flat: Option<Pattern>, block: Option<Pattern> },
}

impl OffTarget {
    /// True if this `off` names `rule`.
    pub(super) fn matches(&self, rule: &Rule) -> bool {
        match self {
            OffTarget::Id(id) => rule.id == *id,
            OffTarget::Pattern { where_, flat, block } => {
                if is_re(rule) || where_.is_some_and(|w| w != rule.where_) {
                    return false;
                }
                let p = if rule.where_ == Where::Block { block } else { flat };
                p.as_ref().is_some_and(|p| p.same_shape(&rule.pattern))
            }
        }
    }
}

/// One declaration in a scope, in textual order.
#[derive(Clone, Debug)]
pub(super) enum Decl {
    Rule(RuleId),
    Off { target: Box<OffTarget>, watermark: RuleId, origin: Origin },
}

/// What happened to a rule while applying declarations.
#[derive(Clone, Debug)]
pub(super) enum Mark {
    Overridden(RuleId),
    Disabled(Origin),
}

/// A scope's name and declarations while compiling.
#[derive(Clone, Debug)]
pub(super) struct ScopeState {
    pub(super) name: Option<String>,
    pub(super) declared: bool,
    pub(super) decls: Vec<Decl>,
}

impl ScopeState {
    pub(super) fn new(name: Option<String>) -> Self {
        ScopeState { name, declared: false, decls: Vec::new() }
    }
}

/// A full-form `re` rule has an empty literal pattern (literal patterns are never empty).
pub(super) fn is_re(rule: &Rule) -> bool {
    rule.pattern.open.is_empty() && rule.pattern.close.is_empty()
}

fn get(rules: &[Rule], id: RuleId) -> Option<&Rule> {
    rules.get((id as usize).checked_sub(1)?)
}

/// Same WHERE and same compiled pattern shape: the override test of 02 §6.
pub(super) fn replaces(new: &Rule, old: &Rule) -> bool {
    new.where_ == old.where_ && !is_re(new) && !is_re(old) && new.pattern.same_shape(&old.pattern)
}

/// Applies one declaration to an active set, recording what it did in `marks`.
pub(super) fn apply(set: &mut Vec<RuleId>, decl: &Decl, rules: &[Rule], marks: &mut Vec<(RuleId, Mark)>) {
    match decl {
        Decl::Rule(id) => {
            if let Some(new) = get(rules, *id) {
                set.retain(|old| {
                    let hit = get(rules, *old).is_some_and(|o| replaces(new, o));
                    if hit {
                        marks.push((*old, Mark::Overridden(*id)));
                    }
                    !hit
                });
            }
            set.push(*id);
        }
        Decl::Off { target, watermark, origin } => {
            set.retain(|old| {
                let hit = *old <= *watermark && get(rules, *old).is_some_and(|o| target.matches(o));
                if hit {
                    marks.push((*old, Mark::Disabled(origin.clone())));
                }
                !hit
            });
        }
    }
}

/// Replays `decls` on top of `start` (D37).
pub(super) fn replay(start: &[RuleId], decls: &[Decl], rules: &[Rule]) -> (Vec<RuleId>, Vec<(RuleId, Mark)>) {
    let mut set = start.to_vec();
    let mut marks = Vec::new();
    for d in decls {
        apply(&mut set, d, rules, &mut marks);
    }
    (set, marks)
}

/// Builds a scope table: lists sorted by pattern length descending, then id descending.
pub(super) fn table(name: Option<String>, declared: bool, set: &[RuleId], rules: &[Rule]) -> ScopeTable {
    let mut ids = set.to_vec();
    let len = |id: &RuleId| get(rules, *id).map_or(0, |r| r.pattern.len);
    ids.sort_by(|a, b| len(b).cmp(&len(a)).then(b.cmp(a)));
    let mut t = ScopeTable { name, declared, ..ScopeTable::default() };
    for id in ids {
        match get(rules, id).map(|r| r.where_) {
            Some(Where::Block) => t.block.push(id),
            Some(Where::Line) => t.line.push(id),
            Some(Where::Inline | Where::Word) => t.inline.push(id),
            None => {}
        }
    }
    t
}
