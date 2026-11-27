//! An included file's own rules block (D263).
//!
//! A file written to be included (a printout, a standard paragraph) is often written with
//! rules of its own. Its rules block is compiled as a layer over the rules the including file
//! has where the include is, and that layer reads the included body only:
//! - a rule both define (same WHERE, same pattern shape, 02 §6) is the included file's inside
//!   it, and the including file's everywhere else;
//! - the including file's other rules still apply inside it;
//! - an `as` name the including file (or an earlier included file) already uses stays theirs:
//!   the included rule loses it, with the warning of a duplicate name (D28), and its style
//!   class becomes `self-rN`, so it styles nothing but its own elements;
//! - its styled rules, palette entries and classes reach the document's CSS (a palette entry
//!   or class the document already has stays the document's);
//! - values for `{{name}}` and `{{#if}}`: the host's, then the including file's settings, then
//!   the included file's own.
//!
//! The included file's rules get ids after the document's, in the order they are met, so every
//! node keeps a rule the document's table can find. A file without a rules block is read with
//! the including file's rules, as before.

use crate::ast::{ImportRecord, RuleId, Settings};
use crate::diag::{Diagnostic, Severity};
use crate::options::ParseOptions;
use crate::rules::{ClassStyle, PaletteEntry, Rule, RuleTable, ScopeTable};
use crate::span::{LineIndex, Span};

/// What included files brought into the document, kept for the rest of the parse and added
/// to the document's table at the end: rules after the document's own (ids in order), scopes
/// named only by included files, and palette entries and classes the document lacked.
#[derive(Debug, Default)]
pub(crate) struct Added {
    /// The number of rules and scopes of the document's own table.
    main_rules: usize,
    main_scopes: usize,
    pub rules: Vec<Rule>,
    pub scopes: Vec<String>,
    pub palette: Vec<PaletteEntry>,
    pub classes: Vec<ClassStyle>,
    /// The document's own rules-phase problems: a rulebook an included file uses too reports
    /// them once.
    pub known: Vec<Diagnostic>,
}

impl Added {
    /// Nothing added yet to `table`, the document's table.
    pub fn new(table: &RuleTable) -> Self {
        Added { main_rules: table.rules.len(), main_scopes: table.scopes.len(), ..Added::default() }
    }

    /// An added rule by id.
    pub fn rule(&self, id: RuleId) -> Option<&Rule> {
        self.rules.iter().find(|r| r.id == id)
    }

    /// Adds everything to the document's table once the parse is over.
    pub fn into_table(self, table: &mut RuleTable) {
        table.rules.extend(self.rules);
        for name in self.scopes {
            table.scopes.push(ScopeTable { name: Some(name), declared: true, ..ScopeTable::default() });
        }
        table.palette.extend(self.palette);
        table.classes.extend(self.classes);
    }
}

/// The table and values an included file's body is read with.
pub(crate) struct Part {
    pub table: RuleTable,
    pub settings: Settings,
    /// Rules-phase problems of the included file (and of what it uses).
    pub diagnostics: Vec<Diagnostic>,
    /// Files its rules block used.
    pub imports: Vec<ImportRecord>,
    /// The included files' rules its body reads with (its own and its includers'), for the
    /// files it includes in turn.
    pub view: Vec<RuleId>,
}

/// A full-form `re` rule has an empty literal pattern.
fn is_re(rule: &Rule) -> bool {
    rule.pattern.open.is_empty() && rule.pattern.close.is_empty()
}

/// The override test of 02 §6: same WHERE, same pattern shape.
fn replaces(new: &Rule, old: &Rule) -> bool {
    new.where_ == old.where_ && !is_re(new) && !is_re(old) && new.pattern.same_shape(&old.pattern)
}

/// One list of a scope: the including file's rules a part's rule does not replace, and the
/// part's, by priority (pattern length, then the later rule). `part` holds the part's rules by
/// their ids in the document; a rule the including file already has (`theirs`: a rulebook both
/// use) is left to the including file's list, so it neither comes back nor overrides the
/// including file's own later rules.
fn merge(base: &[RuleId], part: &[RuleId], theirs: &dyn Fn(RuleId) -> bool, rules: &[Rule]) -> Vec<RuleId> {
    let get = |id: RuleId| rules.get((id as usize).checked_sub(1)?);
    let part: Vec<RuleId> = part.iter().copied().filter(|id| !theirs(*id)).collect();
    let mut out: Vec<RuleId> = base
        .iter()
        .copied()
        .filter(|b| !part.iter().any(|p| get(*p).zip(get(*b)).is_some_and(|(p, b)| replaces(p, b))))
        .collect();
    out.extend(part);
    let len = |id: &RuleId| get(*id).map_or(0, |r| r.pattern.len);
    out.sort_by(|a, b| len(b).cmp(&len(a)).then(b.cmp(a)));
    out
}

/// Compiles the rules block of the included file `key` (whose text is `text`) and lays it
/// over `base`, the including file's table, whose values are `base_settings` and whose
/// included files' rules are `view` (empty for the document itself). The part's new rules are
/// recorded in `added` with their ids.
#[allow(clippy::too_many_arguments)]
pub(crate) fn layer(
    base: &RuleTable,
    base_settings: &Settings,
    added: &mut Added,
    view: &[RuleId],
    text: &str,
    key: &str,
    options: &ParseOptions<'_>,
) -> Part {
    let opts = ParseOptions {
        path: key.to_string(),
        resolver: options.resolver,
        plugins: options.plugins,
        external_plugins: options.external_plugins.clone(),
        allow_re: options.allow_re,
        allow_remote: options.allow_remote,
        unsafe_html: options.unsafe_html,
        forms: options.forms,
        vars: Vec::new(),
        // The project's own rules are already in the including file's table.
        defaults: Vec::new(),
    };
    let compiled = crate::rules::compile_document(text, &opts);
    let mut diagnostics: Vec<Diagnostic> = compiled
        .diagnostics
        .into_iter()
        .map(|mut d| {
            d.file.get_or_insert_with(|| key.to_string());
            d
        })
        .collect();

    // Every rule the document has so far: the including file's table, then what other
    // included files added after it was made.
    let mut rules: Vec<Rule> = base.rules.clone();
    let skip = base.rules.len().saturating_sub(added.main_rules);
    rules.extend(added.rules.iter().skip(skip).cloned());
    // The rules the including file reads with: the document's own, and those of each included
    // file it is inside (`view`). Not the ones a file included beside it brought.
    let main_rules = added.main_rules as RuleId;
    let theirs = |id: RuleId| id <= main_rules || view.contains(&id);

    // Scope names by id: the including file's, then the ones included files added since, then
    // the ones only this file names.
    let mut names: Vec<Option<String>> = base.scopes.iter().map(|s| s.name.clone()).collect();
    let skip = base.scopes.len().saturating_sub(added.main_scopes);
    names.extend(added.scopes.iter().skip(skip).map(|n| Some(n.clone())));
    for s in compiled.table.scopes.iter().skip(1) {
        if !names.contains(&s.name) {
            if let Some(n) = &s.name {
                added.scopes.push(n.clone());
            }
            names.push(s.name.clone());
        }
    }
    let scope_of = |part_scope: u32| {
        let name = compiled.table.scopes.get(part_scope as usize).and_then(|s| s.name.clone());
        names.iter().position(|n| *n == name).unwrap_or(0) as u32
    };

    // Each of the part's rules by its id in the document. A rule written at the same place
    // as one the document has (a rulebook both use, or this file included before) is that
    // rule: it is not added again and keeps its name and style class. The others get new ids
    // after every rule the document has.
    let same = |r: &Rule, b: &Rule| {
        b.origin.file == r.origin.file
            && b.origin.line == r.origin.line
            && b.origin.col == r.origin.col
            && b.where_ == r.where_
            && b.text == r.text
    };
    let mut next = rules.len() as RuleId;
    let ids: Vec<RuleId> = compiled
        .table
        .rules
        .iter()
        .map(|r| {
            if let Some(b) = rules.iter().find(|b| same(r, b)) {
                b.id
            } else {
                next += 1;
                next
            }
        })
        .collect();
    let id_of = |old: RuleId| ids.get((old as usize).wrapping_sub(1)).copied().unwrap_or(old);
    let first_new = rules.len() as RuleId;

    let index = LineIndex::new(text);
    let mut own: Vec<Rule> =
        compiled.table.rules.iter().filter(|r| id_of(r.id) > first_new).cloned().collect();
    for r in &mut own {
        let old = r.id;
        let new = id_of(old);
        r.id = new;
        r.overridden_by = r.overridden_by.map(id_of);
        r.scope = scope_of(r.scope);
        if r.style_class.as_deref() == Some(format!("self-r{old}").as_str()) {
            r.style_class = Some(format!("self-r{new}"));
        }
        let Some(name) = r.name.clone() else { continue };
        if !rules.iter().any(|b| b.name.as_deref() == Some(name.as_str())) {
            continue;
        }
        // The name is the including file's: this rule gives it up (D28), and with it the class.
        // One warning per rule, also when the part's own rules block already gave one (its
        // rulebook named a rule so too).
        let message = format!("duplicate rule name '{name}'");
        let said = diagnostics.iter().any(|d| {
            d.file.as_deref() == Some(r.origin.file.as_str())
                && d.line == r.origin.line
                && d.message == message
        });
        if !said {
            let at = if r.origin.file == key { index.line_start(r.origin.line).unwrap_or(0) } else { 0 };
            diagnostics.push(Diagnostic {
                severity: Severity::Warning,
                message,
                span: Span::empty(at),
                file: Some(r.origin.file.clone()),
                line: r.origin.line,
                col: r.origin.col,
            });
        }
        r.name = None;
        if r.style_class.as_deref() == Some(name.as_str()) {
            r.style_class = Some(format!("self-r{new}"));
        }
    }
    added.rules.extend(own.iter().cloned());
    rules.extend(own);

    let part_default = compiled.table.scopes.first();
    let mut scopes = Vec::with_capacity(names.len());
    for (j, name) in names.iter().enumerate() {
        let b = base.scopes.get(j).or_else(|| base.scopes.first());
        let named = compiled.table.scopes.iter().find(|s| s.name == *name);
        let p = named.or(part_default);
        let list = |f: fn(&ScopeTable) -> &Vec<RuleId>| {
            let part: Vec<RuleId> =
                p.map_or(&[][..], |t| f(t).as_slice()).iter().map(|id| id_of(*id)).collect();
            merge(b.map_or(&[][..], |t| f(t).as_slice()), &part, &theirs, &rules)
        };
        scopes.push(ScopeTable {
            name: name.clone(),
            declared: b.is_some_and(|t| t.declared && j < base.scopes.len())
                || named.is_some_and(|t| t.declared),
            block: list(|t| &t.block),
            line: list(|t| &t.line),
            inline: list(|t| &t.inline),
        });
    }

    // Palette entries and classes the document (or an earlier included file) does not have.
    let mut palette = base.palette.clone();
    for e in compiled.table.palette {
        if !palette.iter().chain(&added.palette).any(|p| p.name == e.name) {
            added.palette.push(e.clone());
            palette.push(e);
        }
    }
    let mut classes = base.classes.clone();
    for c in compiled.table.classes {
        if !classes.iter().chain(&added.classes).any(|k| k.name == c.name && k.selector == c.selector) {
            added.classes.push(c.clone());
            classes.push(c);
        }
    }

    let mut settings = base_settings.clone();
    for (k, v) in &compiled.settings.values {
        if settings.get(k).is_none() {
            settings.values.push((k.clone(), v.clone()));
        }
    }
    let mut view = view.to_vec();
    view.extend(ids.iter().copied().filter(|id| *id > main_rules));
    view.sort_unstable();
    view.dedup();
    Part {
        table: RuleTable { rules, scopes, palette, classes },
        settings,
        diagnostics,
        imports: compiled.imports,
        view,
    }
}
