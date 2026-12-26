//! Rules-phase diagnostics against the conformance fixtures.
//!
//! For every fixture in `spec/conformance`, the rules phase must produce exactly the
//! expected diagnostics that belong to the rules phase, in order (D56). Body-phase
//! diagnostics (block, scope, URL, style attribute, include and limit messages) are
//! filtered out of the expectation; fixtures without a `.diag.txt` expect none.

use std::path::{Path, PathBuf};

use crate::ast::Node;
use crate::options::ParseOptions;
use crate::plugin::{Plugin, PluginCtx, PluginOutput, Registry};
use crate::rules::compile_document;

struct Dummy(&'static str);

impl Plugin for Dummy {
    fn name(&self) -> &str {
        self.0
    }
    fn render(&self, _node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        PluginOutput::Nothing
    }
    // As the real plugins say (D255): these two read their node's text.
    fn reads_node_text(&self) -> bool {
        matches!(self.0, "math" | "mermaid")
    }
}

/// A registry with dummy plugins under the built-in plugin names.
pub(super) fn registry() -> Registry {
    let mut r = Registry::new();
    for n in [
        "emoji",
        "mermaid",
        "math",
        "csv",
        "tsv",
        "var",
        "include",
        "data",
        "view",
        "footref",
        "footnote",
        "citation",
        "bibliography",
        "equation",
        "eqref",
        "numbered",
        "ref",
        "glossary",
        "abbreviation",
        "progress",
    ] {
        r.register(Box::new(Dummy(n)));
    }
    r
}

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../spec/conformance")
}

fn is_body_phase(line: &str) -> bool {
    const BODY: &[&str] = &[
        "unclosed block:",
        "unknown scope ",
        "@end without @scope",
        "unsafe url dropped",
        "unsafe style attribute dropped",
        "include ",
        "cannot resolve include",
        "nesting deeper than",
        "inline nesting deeper",
        "input is not valid UTF-8",
        "invalid size word ",
        // A rule's style for its own elements (D264): found once the included files are in.
        "the style of rule '",
    ];
    let msg = line.splitn(3, ' ').nth(2).unwrap_or("");
    // A style word missing its value (D275) is the rules phase's, though it says "needs".
    if msg.contains(", as in '") {
        return false;
    }
    // Plugin diagnostics of data blocks and views (D80, D81).
    const DATA: &[&str] = &[
        " is not a number",
        " is not a date",
        " is not one of",
        " is not yes or no",
        " is not a rating from ",
        "unsafe url '",
        "unknown type ",
        "record has ",
        "data name ",
        "unknown view kind",
        "unknown chart type",
        "unknown source",
        "unknown column",
        "' needs ",
        "view needs",
        // Column rules and queries (D153, D155).
        "' is required",
        " is already used",
        " does not fit column ",
        "when: ",
        "unknown rule '",
        " takes its records from ",
        // A pivot (D165).
        "'across' fills its columns",
        " cannot take its records from itself",
        // Footnotes, citations, equations and terms (D87-D90).
        "footnote",
        "BibTeX",
        "reference '",
        "citation '",
        "equation",
        // Numbered blocks and references (D140).
        " label '",
        "unknown figure '",
        "unknown table '",
        "unknown theorem '",
        "numbered kind",
        "term '",
        "data needs",
        "repeated option",
        "filter: ",
        "data file",
        "duplicate column",
        "invalid JSON",
        "expected 'field: value'",
        // Calculated columns (D120) name their column.
        "column '",
    ];
    BODY.iter().any(|b| msg.starts_with(b)) || DATA.iter().any(|d| msg.contains(d))
}

fn fixtures(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = std::fs::read_dir(dir)
        .unwrap()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter_map(|n| n.strip_suffix(".self").map(str::to_string))
        .filter(|s| !s.contains('.'))
        .collect();
    v.sort();
    v
}

/// Compiles fixture `stem` with the conformance runner's options (D57).
pub(super) fn compile_fixture(stem: &str) -> crate::rules::Compiled {
    let d = dir();
    let bytes = std::fs::read(d.join(format!("{stem}.self"))).unwrap();
    let source = String::from_utf8_lossy(&bytes).into_owned();
    let base = d.clone();
    let resolver = move |key: &str| -> Option<String> {
        if key.contains("://") || key.split('/').any(|s| s == "..") {
            return None;
        }
        // Library rulebooks (D72): `lib:NAME` is `library/NAME.self`, as in the conformance runners.
        let path = key
            .strip_prefix("lib:")
            .map_or_else(|| base.join(key), |name| base.join("library").join(format!("{name}.self")));
        std::fs::read(path).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
    };
    let reg = registry();
    let options = ParseOptions {
        path: format!("{stem}.self"),
        resolver: Some(&resolver),
        plugins: Some(&reg),
        ..ParseOptions::default()
    };
    compile_document(&source, &options)
}

#[test]
fn rules_phase_diagnostics_match_every_fixture() {
    let d = dir();
    let names = fixtures(&d);
    assert!(names.len() >= 100, "found {} fixtures", names.len());
    let mut failures = Vec::new();
    let mut with_rules_diags = 0;
    for stem in &names {
        let expected: Vec<String> = std::fs::read_to_string(d.join(format!("{stem}.diag.txt")))
            .unwrap_or_default()
            .replace("\r\n", "\n")
            .lines()
            .map(str::trim_end)
            .filter(|l| !l.is_empty() && !is_body_phase(l))
            .map(str::to_string)
            .collect();
        let actual: Vec<String> =
            compile_fixture(stem).diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect();
        if !expected.is_empty() {
            with_rules_diags += 1;
        }
        if expected != actual {
            failures.push(format!("{stem}\n  expected: {expected:?}\n  actual:   {actual:?}"));
        }
    }
    assert!(
        failures.is_empty(),
        "{} of {} fixtures differ:\n{}",
        failures.len(),
        names.len(),
        failures.join("\n")
    );
    assert!(with_rules_diags >= 20, "only {with_rules_diags} fixtures have rules-phase diagnostics");
}

#[test]
fn every_template_compiles_cleanly() {
    for name in crate::templates::BUILTIN_NAMES {
        let src = crate::templates::builtin(name).unwrap();
        let reg = registry();
        let opts = ParseOptions { plugins: Some(&reg), ..ParseOptions::default() };
        let c = compile_document(src, &opts);
        let diags: Vec<String> = c.diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect();
        let expected: &[&str] = if *name == "workbook" { &["warning 4:1 unknown target 'doc'"] } else { &[] };
        assert_eq!(diags, expected, "{name}");
    }
}
