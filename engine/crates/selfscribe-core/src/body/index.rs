//! Per-parse view of the compiled rule table: interned literals and first-byte buckets.

use std::collections::HashMap;

use crate::ast::{RuleId, ScopeId};
use crate::rules::{AttrValue, PatElem, QPart, Rule, RuleTable, Where};

/// A pattern element with its literal interned.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum CElem<'a> {
    /// Literal text; `run` is true for two or more copies of one character (D35 run alignment).
    Lit {
        id: u32,
        text: &'a str,
        run: bool,
    },
    Slot(u8),
    Digits,
    OptWs,
}

/// A rule prepared for matching.
#[derive(Debug)]
pub(crate) struct CRule<'a> {
    pub rule: &'a Rule,
    pub open: Vec<CElem<'a>>,
    pub close: Vec<CElem<'a>>,
    /// Bit `n` set when slot `n` is referenced by an attribute.
    pub attr_slots: u16,
    /// A full-form `re` rule (D63).
    pub is_re: bool,
    /// A `word` rule with one-word slots (D133).
    pub word_slots: bool,
}

impl CRule<'_> {
    /// Both block segments are free of slots and digit slots (single-line form, D33).
    pub fn all_literal(&self) -> bool {
        let lit = |e: &CElem<'_>| matches!(e, CElem::Lit { .. } | CElem::OptWs);
        self.open.iter().all(lit) && self.close.iter().all(lit)
    }
}

/// Rule ids by the first byte they can match, keeping priority order.
#[derive(Debug)]
pub(crate) struct Buckets(Vec<Vec<RuleId>>);

impl Buckets {
    fn new() -> Self {
        Buckets(vec![Vec::new(); 256])
    }

    fn push_all(&mut self, id: RuleId) {
        for b in &mut self.0 {
            b.push(id);
        }
    }

    fn push(&mut self, byte: u8, id: RuleId) {
        if let Some(b) = self.0.get_mut(byte as usize) {
            b.push(id);
        }
    }

    /// Candidates for a position starting with `byte`, in priority order.
    pub fn get(&self, byte: u8) -> &[RuleId] {
        self.0.get(byte as usize).map_or(&[], Vec::as_slice)
    }
}

/// The active rules of one scope, bucketed.
#[derive(Debug)]
pub(crate) struct ScopeIdx {
    pub block: Buckets,
    pub line: Buckets,
    pub inline: Buckets,
    /// Inline `re` rules; their priority depends on the match length (D63).
    pub re_inline: Vec<RuleId>,
    /// Bytes that start at least one inline or word candidate.
    hot: [bool; 256],
}

impl ScopeIdx {
    fn empty() -> Self {
        ScopeIdx {
            block: Buckets::new(),
            line: Buckets::new(),
            inline: Buckets::new(),
            re_inline: Vec::new(),
            hot: [false; 256],
        }
    }

    /// True if some inline or word rule can start with `byte`.
    pub fn hot(&self, byte: u8) -> bool {
        self.hot.get(byte as usize).copied().unwrap_or(false)
    }
}

/// Everything the body parser needs from the rule table, precomputed once per parse.
#[derive(Debug)]
pub(crate) struct Index<'a> {
    rules: Vec<CRule<'a>>,
    scopes: Vec<ScopeIdx>,
    empty: ScopeIdx,
    /// Number of interned literals.
    pub lit_count: usize,
}

fn is_run(text: &str) -> bool {
    let mut chars = text.chars();
    let Some(first) = chars.next() else { return false };
    let mut n = 1;
    for c in chars {
        if c != first {
            return false;
        }
        n += 1;
    }
    n >= 2
}

fn intern<'a>(elems: &'a [PatElem], lits: &mut HashMap<&'a str, u32>) -> Vec<CElem<'a>> {
    elems
        .iter()
        .filter_map(|e| match e {
            PatElem::Lit(s) if s.is_empty() => None,
            PatElem::Lit(s) => {
                let next = lits.len() as u32;
                let id = *lits.entry(s.as_str()).or_insert(next);
                Some(CElem::Lit { id, text: s.as_str(), run: is_run(s) })
            }
            PatElem::Slot(n) => Some(CElem::Slot(*n)),
            PatElem::Digits => Some(CElem::Digits),
            PatElem::OptWs => Some(CElem::OptWs),
        })
        .collect()
}

fn attr_slots(rule: &Rule) -> u16 {
    let mut mask = 0u16;
    let mut set = |n: u8| {
        if n < 16 {
            mask |= 1 << n;
        }
    };
    for (_, v) in &rule.attrs {
        match v {
            AttrValue::Slot(n) => set(*n),
            AttrValue::Quoted(parts) => {
                for p in parts {
                    if let QPart::Slot(n) = p {
                        set(*n);
                    }
                }
            }
            AttrValue::Bare(_) => {}
        }
    }
    mask
}

#[cfg(feature = "re")]
fn rule_is_re(rule: &Rule) -> bool {
    rule.regex.is_some()
}

#[cfg(not(feature = "re"))]
fn rule_is_re(_rule: &Rule) -> bool {
    false
}

fn bucket(buckets: &mut Buckets, cr: &CRule<'_>) {
    let id = cr.rule.id;
    if cr.is_re {
        buckets.push_all(id);
        return;
    }
    match cr.open.first() {
        Some(CElem::Lit { text, .. }) => {
            if let Some(&b) = text.as_bytes().first() {
                buckets.push(b, id);
            }
        }
        Some(CElem::Digits) => {
            for b in b'0'..=b'9' {
                buckets.push(b, id);
            }
        }
        // A word slot starts with a letter, digit or `_` (D133); any byte of a multi-byte
        // character is a candidate, and the scan skips the ones that are not char starts.
        Some(CElem::Slot(_)) if cr.word_slots => {
            for b in (b'0'..=b'9').chain(b'A'..=b'Z').chain(b'a'..=b'z').chain(0x80..=0xFF) {
                buckets.push(b, id);
            }
            buckets.push(b'_', id);
        }
        Some(CElem::Slot(_) | CElem::OptWs) => buckets.push_all(id),
        None => {}
    }
}

impl<'a> Index<'a> {
    /// Prepares every rule of `table` and buckets each scope's active lists.
    pub fn new(table: &'a RuleTable) -> Self {
        let mut lits: HashMap<&'a str, u32> = HashMap::new();
        let rules: Vec<CRule<'a>> = table
            .rules
            .iter()
            .map(|rule| CRule {
                rule,
                open: intern(&rule.pattern.open, &mut lits),
                close: intern(&rule.pattern.close, &mut lits),
                attr_slots: attr_slots(rule),
                is_re: rule_is_re(rule),
                word_slots: rule.where_ == Where::Word
                    && rule.pattern.open.iter().any(|e| matches!(e, PatElem::Slot(_))),
            })
            .collect();
        let get = |id: RuleId| rules.get((id as usize).wrapping_sub(1)).filter(|c| c.rule.id == id);
        let mut scopes = Vec::with_capacity(table.scopes.len());
        for sc in &table.scopes {
            let mut idx = ScopeIdx::empty();
            for &id in &sc.block {
                if let Some(cr) = get(id).filter(|c| c.rule.where_ == Where::Block && !c.is_re) {
                    bucket(&mut idx.block, cr);
                }
            }
            for &id in &sc.line {
                if let Some(cr) = get(id).filter(|c| c.rule.where_ == Where::Line) {
                    bucket(&mut idx.line, cr);
                }
            }
            for &id in &sc.inline {
                let Some(cr) = get(id).filter(|c| matches!(c.rule.where_, Where::Inline | Where::Word))
                else {
                    continue;
                };
                if cr.is_re {
                    idx.re_inline.push(id);
                } else {
                    bucket(&mut idx.inline, cr);
                }
            }
            for b in 0..=255u8 {
                if let Some(h) = idx.hot.get_mut(b as usize) {
                    *h = !idx.inline.get(b).is_empty();
                }
            }
            scopes.push(idx);
        }
        let lit_count = lits.len();
        Index { rules, scopes, empty: ScopeIdx::empty(), lit_count }
    }

    /// The prepared rule with this id.
    pub fn rule(&self, id: RuleId) -> Option<&CRule<'a>> {
        self.rules.get((id as usize).checked_sub(1)?).filter(|c| c.rule.id == id)
    }

    /// The bucketed tables of a scope, falling back to the default scope, then to nothing.
    pub fn scope(&self, id: ScopeId) -> &ScopeIdx {
        self.scopes.get(id as usize).or_else(|| self.scopes.first()).unwrap_or(&self.empty)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runs() {
        assert!(is_run("**") && is_run(">>>") && is_run("««"));
        assert!(!is_run("*") && !is_run("*_") && !is_run(""));
    }

    #[test]
    fn empty_table_has_an_empty_scope() {
        let table = RuleTable::default();
        let idx = Index::new(&table);
        assert!(idx.scope(3).inline.get(b'*').is_empty());
        assert!(idx.rule(1).is_none());
    }
}
