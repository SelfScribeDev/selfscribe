//! No shipped document relies on a rule's style reaching another rule's elements (D264): each
//! example, rulebook and template is parsed and must raise no "for its own elements only"
//! note. A document that meant to share a look writes `class NAME { … }` (D130).
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::{Path, PathBuf};

use selfscribe_core::ParseOptions;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn self_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    let mut entries: Vec<PathBuf> = rd.filter_map(Result::ok).map(|e| e.path()).collect();
    entries.sort();
    for p in entries {
        if p.is_dir() {
            self_files(&p, out);
        } else if p.extension().is_some_and(|e| e == "self") {
            out.push(p);
        }
    }
}

#[test]
fn no_shipped_document_relies_on_a_rule_style_reaching_other_rules() {
    let root = root();
    let mut files = Vec::new();
    for d in ["examples", "templates"] {
        self_files(&root.join(d), &mut files);
    }
    assert!(files.len() > 10, "found {} files under {}", files.len(), root.display());
    let registry = selfscribe_plugins::builtins();
    let base = root.clone();
    let resolver = move |key: &str| -> Option<String> {
        if key.contains("://") || key.starts_with("lib:") {
            return None;
        }
        std::fs::read_to_string(base.join(key)).ok()
    };
    let mut found = Vec::new();
    for f in &files {
        let key = f.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/");
        let text = std::fs::read_to_string(f).unwrap();
        let options = ParseOptions {
            path: key.clone(),
            resolver: Some(&resolver),
            plugins: Some(&registry),
            ..ParseOptions::default()
        };
        let doc = selfscribe_core::parse(&text, &options);
        for d in doc.diagnostics.iter().filter(|d| d.message.contains("for its own elements only")) {
            found.push(format!("{key}: {}", d.to_fixture_line()));
        }
    }
    assert!(found.is_empty(), "{} notes:\n{}", found.len(), found.join("\n"));
}

#[test]
fn every_built_in_rulebook_together_raises_no_note() {
    // Rules of rulebooks the writer did not write collide without a note (D264).
    let mut names: Vec<String> = std::fs::read_dir(root().join("templates"))
        .unwrap()
        .filter_map(Result::ok)
        .filter_map(|e| e.file_name().into_string().ok())
        .filter_map(|n| n.strip_suffix(".self").map(str::to_string))
        .collect();
    names.sort();
    assert!(names.len() > 3, "{names:?}");
    let uses: String = names.iter().fold(String::new(), |mut s, n| {
        s.push_str("use ");
        s.push_str(n);
        s.push('\n');
        s
    });
    let src = format!("~~~ selfscribe\n{uses}~~~\n- [x] done\n\n// - done\n");
    let registry = selfscribe_plugins::builtins();
    let options = ParseOptions { plugins: Some(&registry), ..ParseOptions::default() };
    let doc = selfscribe_core::parse(&src, &options);
    let notes: Vec<String> = doc
        .diagnostics
        .iter()
        .filter(|d| d.message.contains("for its own elements only"))
        .map(selfscribe_core::Diagnostic::to_fixture_line)
        .collect();
    assert!(notes.is_empty(), "{notes:?}");
}
