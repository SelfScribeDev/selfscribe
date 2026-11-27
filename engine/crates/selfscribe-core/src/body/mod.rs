//! Stage 4: body parsing (03 §1). Track B owns this module.
//!
//! The body is walked line by line: `@scope`/`@end` directives, then block rules, then line
//! rules, else paragraph lines (D29-D34). Text is scanned for inline and word rules in one
//! left-to-right pass per line (D35). Nesting, grouping, splitting, folds and limits follow
//! D29-D31, D51, D54, D55. Plugins run last as an AST transform (D47), with `include`
//! served by the parser itself (D49).

mod build;
mod conditions;
mod engine;
mod folds;
mod index;
mod inline;
mod matcher;
mod opts;
mod parts;
mod plugins;
mod region;
mod rewrite;
mod styles;
mod text;

#[cfg(test)]
mod testkit;
#[cfg(test)]
mod tests;

use crate::ast::{DecoKind, Decoration, Document};
use crate::options::ParseOptions;
use crate::rules::{kernel, Compiled};
use crate::span::Span;

use engine::{Engine, FileCtx};
use index::Index;

fn mark_decos(spans: Vec<Span>, class: &str) -> impl Iterator<Item = Decoration> + '_ {
    spans.into_iter().map(move |span| Decoration {
        span,
        class: class.to_string(),
        rule: None,
        kind: DecoKind::Mark,
    })
}

/// Parses the body of `source` with the compiled rules, runs plugins, and builds the document.
pub fn parse_body(source: &str, compiled: Compiled, options: &ParseOptions<'_>) -> Document {
    let Compiled { table, settings, diagnostics, imports, body_start, rules_span, rules_decorations } =
        compiled;
    let index = Index::new(&table);
    let start = if body_start == 0 { kernel::bom_len(source) } else { body_start };
    // `{{#if}}` text is chosen before the lines are read (D137), keeping every byte where it
    // was; the rules block and its folds are read from the source as written.
    let written = source;
    let chosen = if conditions::opted_in(&table) {
        let values = conditions::Values { host: &options.vars, settings: &settings };
        conditions::choose(source, start, &values, true)
    } else {
        None
    };
    let source = chosen.as_deref().unwrap_or(source);
    let fx = FileCtx::new(source, options.path.clone(), true, start.min(source.len()), settings.indent)
        .written(written);

    let mut eng = Engine::new(&table, &settings, options, &index);
    eng.added.known.clone_from(&diagnostics);
    eng.stack.push(options.path.clone());
    let mut nodes = eng.parse_region(&fx, &fx.lines, 1, 0);
    if table.rules.iter().any(|r| r.tkind == crate::ast::TargetKind::Plugin) {
        eng.run_file_plugins(&fx, &mut nodes, 1);
        eng.mark_terms(source, &mut nodes);
    }
    if settings.blanklines_keep {
        nodes = folds::blank_breaks(&fx.lines, nodes);
    }

    let mut all_folds = Vec::new();
    if let Some(f) = rules_span.and_then(|s| folds::rules_fold(written, s)) {
        all_folds.push(f);
    }
    if let Some(s) = rules_span {
        all_folds.extend(folds::region_folds(written, s));
    }
    all_folds.append(&mut eng.folds);
    all_folds.extend(folds::section_folds(&fx.lines, &mut eng.sections));
    all_folds.sort_by_key(|f| f.span.start);

    let mut diags = diagnostics;
    let rules_phase = diags.len();
    diags.append(&mut eng.diags);

    let mut escapes = std::mem::take(&mut eng.escapes);
    escapes.sort_by_key(|s| s.start);
    escapes.dedup();
    let directives = std::mem::take(&mut eng.directives);
    let marks = std::mem::take(&mut eng.marks);
    let mut extra = rules_decorations;
    extra.extend(mark_decos(escapes, "self-escape"));
    extra.extend(mark_decos(directives, "self-directive"));

    let mut all_imports = imports;
    for rec in std::mem::take(&mut eng.imports) {
        if !all_imports.iter().any(|r| r.key == rec.key) {
            all_imports.push(rec);
        }
    }
    let added = std::mem::take(&mut eng.added);
    drop(eng);
    drop(index);
    // Rules, scopes and styles of included files with rules of their own (D263).
    let mut table = table;
    added.into_table(&mut table);
    // A styled rule whose name another rule writes as a class styles only its own elements
    // (D264); its note goes with the rules-phase problems.
    let notes = styles::isolate(&mut table, &mut nodes, &options.path, written);
    for (i, note) in notes.into_iter().enumerate() {
        diags.insert(rules_phase + i, note);
    }

    Document {
        nodes,
        folds: all_folds,
        diagnostics: diags,
        settings,
        table,
        imports: all_imports,
        rules_span,
        extra_decorations: extra,
        marks,
        source_len: source.len(),
    }
}
