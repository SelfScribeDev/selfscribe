//! Runs the fixtures in `spec/conformance` (see its README) and reports results.
//!
//! The same result format is written to JSON so the JS runner can compare byte for byte.
#![forbid(unsafe_code)]

use std::fmt::Write as _;
use std::path::{Path, PathBuf};

use selfscribe_core::{ParseOptions, Registry};

/// The conformance directory.
pub fn fixtures_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../spec/conformance")
}

/// Fixture stems (`NNN-name`), sorted: top-level `.self` files whose stem has no `.` (D57).
pub fn fixture_names(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .map(|rd| {
            rd.filter_map(Result::ok)
                .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
                .filter_map(|e| e.file_name().into_string().ok())
                .filter_map(|n| n.strip_suffix(".self").map(str::to_string))
                .filter(|stem| !stem.contains('.'))
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

/// Normalisation from D57: CRLF to LF, `>[ \t]*\n\s*<` to `><`, trim.
pub fn normalise(s: &str) -> String {
    let s = s.replace("\r\n", "\n");
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < chars.len() {
        let c = chars.get(i).copied().unwrap_or(' ');
        out.push(c);
        i += 1;
        if c != '>' {
            continue;
        }
        let mut j = i;
        while matches!(chars.get(j), Some(' ' | '\t')) {
            j += 1;
        }
        if chars.get(j) != Some(&'\n') {
            continue;
        }
        let mut k = j;
        while chars.get(k).is_some_and(|c| c.is_whitespace()) {
            k += 1;
        }
        if chars.get(k) == Some(&'<') {
            i = k;
        }
    }
    out.trim().to_string()
}

/// What an engine produced for one fixture, in comparable form.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Actual {
    pub html: String,
    pub css: String,
    pub diagnostics: Vec<String>,
    pub folds: Vec<String>,
}

/// Runs one fixture through `selfscribe_core` with the built-in plugins.
pub fn run(dir: &Path, stem: &str, registry: &Registry) -> Actual {
    let bytes = std::fs::read(dir.join(format!("{stem}.self"))).unwrap_or_default();
    let source = String::from_utf8_lossy(&bytes).into_owned();
    let base = dir.to_path_buf();
    let resolver = move |key: &str| -> Option<String> {
        if let Some(name) = key.strip_prefix("lib:") {
            // D72: library rulebooks live in spec/conformance/library/NAME.self.
            if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
                return None;
            }
            return std::fs::read_to_string(base.join("library").join(format!("{name}.self"))).ok();
        }
        if key.contains("://") || key.split('/').any(|seg| seg == "..") {
            return None;
        }
        std::fs::read_to_string(base.join(key)).ok()
    };
    let options = ParseOptions {
        path: format!("{stem}.self"),
        resolver: Some(&resolver),
        plugins: Some(registry),
        ..ParseOptions::default()
    };
    let doc = selfscribe_core::parse_bytes(&bytes, &options);
    let out = selfscribe_core::render_html(&doc);
    let index = selfscribe_core::span::LineIndex::new(&source);
    let folds = doc
        .folds
        .iter()
        .map(|f| {
            let (a, _) = index.line_col(&source, f.span.start);
            let (b, _) = index.line_col(&source, f.span.end);
            format!("{} {} {a}-{b}", f.kind.as_str(), f.level)
        })
        .collect();
    Actual {
        html: out.html,
        css: out.css,
        diagnostics: doc.diagnostics.iter().map(selfscribe_core::Diagnostic::to_fixture_line).collect(),
        folds,
    }
}

/// One fixture's verdict.
#[derive(Clone, Debug)]
pub struct Verdict {
    pub name: String,
    pub failures: Vec<String>,
    pub actual: Actual,
}

fn read_lines(path: &Path) -> Option<Vec<String>> {
    let text = std::fs::read_to_string(path).ok()?;
    Some(text.replace("\r\n", "\n").lines().filter(|l| !l.trim().is_empty()).map(str::to_string).collect())
}

/// Compares a fixture's actual output with its expected files.
pub fn check(dir: &Path, stem: &str, registry: &Registry) -> Verdict {
    let actual = run(dir, stem, registry);
    let mut failures = Vec::new();
    let expected_html = std::fs::read_to_string(dir.join(format!("{stem}.html"))).unwrap_or_default();
    if normalise(&expected_html) != normalise(&actual.html) {
        failures.push(format!(
            "html\n  expected: {:?}\n  actual:   {:?}",
            normalise(&expected_html),
            normalise(&actual.html)
        ));
    }
    let expected_diag = read_lines(&dir.join(format!("{stem}.diag.txt"))).unwrap_or_default();
    if expected_diag != actual.diagnostics {
        failures.push(format!(
            "diagnostics\n  expected: {expected_diag:#?}\n  actual:   {:#?}",
            actual.diagnostics
        ));
    }
    if let Ok(css) = std::fs::read_to_string(dir.join(format!("{stem}.css"))) {
        if normalise(&css) != normalise(&actual.css) {
            failures.push(format!(
                "css\n  expected: {:?}\n  actual:   {:?}",
                normalise(&css),
                normalise(&actual.css)
            ));
        }
    }
    if let Some(folds) = read_lines(&dir.join(format!("{stem}.folds.txt"))) {
        if folds != actual.folds {
            failures.push(format!("folds\n  expected: {folds:?}\n  actual:   {:?}", actual.folds));
        }
    }
    Verdict { name: stem.to_string(), failures, actual }
}

/// Serialises results as JSON (`{"NNN-name": {"html":..,"css":..,"diagnostics":[..],"folds":[..]}}`),
/// the format the JS runner compares against.
pub fn results_json(verdicts: &[Verdict]) -> String {
    let mut out = String::from("{\n");
    for (i, v) in verdicts.iter().enumerate() {
        let _ = write!(
            out,
            "  {}: {{\"html\": {}, \"css\": {}, \"diagnostics\": [",
            selfscribe_core::json::string(&v.name),
            selfscribe_core::json::string(&v.actual.html),
            selfscribe_core::json::string(&v.actual.css)
        );
        for (j, d) in v.actual.diagnostics.iter().enumerate() {
            if j > 0 {
                out.push_str(", ");
            }
            out.push_str(&selfscribe_core::json::string(d));
        }
        out.push_str("], \"folds\": [");
        for (j, f) in v.actual.folds.iter().enumerate() {
            if j > 0 {
                out.push_str(", ");
            }
            out.push_str(&selfscribe_core::json::string(f));
        }
        out.push_str("]}");
        out.push_str(if i + 1 < verdicts.len() { ",\n" } else { "\n" });
    }
    out.push('}');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalise_drops_newlines_between_tags_only() {
        assert_eq!(normalise("<p>a</p>\n  <p>b\nc</p>\n"), "<p>a</p><p>b\nc</p>");
        assert_eq!(normalise("<b>x</b> <i>y</i>"), "<b>x</b> <i>y</i>");
        assert_eq!(normalise("<pre>x\n</pre>\r\n<p>"), "<pre>x\n</pre><p>");
    }
}
