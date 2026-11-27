//! `cargo test -p selfscribe-cli --test conformance`: the built `self` binary on every fixture in
//! spec/conformance, compared with the expected files after D57 normalisation, like the Rust
//! runner (`selfscribe-conformance`). HTML comes from `self render --css none` (stdout), or from
//! `self render -o OUT --css separate` for fixtures with a `.css` file; diagnostics from
//! `self check --format fixture`. Folds are not a CLI output and are skipped.
//! Set `SELFSCRIBE_FIXTURE=NNN` to run a subset (substring match).
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::Path;
use std::process::{Command, Output};

use selfscribe_conformance::{fixture_names, fixtures_dir, normalise};

fn cli(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_self")).args(args).output().expect("run self")
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

fn lines(s: &str) -> Vec<String> {
    s.replace("\r\n", "\n")
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.trim_end().to_string())
        .collect()
}

fn check_fixture(dir: &Path, out_dir: &Path, stem: &str) -> Vec<String> {
    let mut failures = Vec::new();
    let file = dir.join(format!("{stem}.self"));
    let file_s = file.to_string_lossy().into_owned();
    let root_s = dir.to_string_lossy().into_owned();
    let lib_s = dir.join("library").to_string_lossy().into_owned();
    let expected_html = std::fs::read_to_string(dir.join(format!("{stem}.html"))).unwrap_or_default();

    // HTML (and CSS).
    let css_expected = std::fs::read_to_string(dir.join(format!("{stem}.css"))).ok();
    let (html, css) = if css_expected.is_some() {
        let out = out_dir.join(format!("{stem}.html"));
        let out_s = out.to_string_lossy().into_owned();
        let o = cli(&[
            "render",
            "--root",
            &root_s,
            "--library",
            &lib_s,
            "--css",
            "separate",
            "-o",
            &out_s,
            &file_s,
        ]);
        if o.status.code() != Some(0) {
            failures.push(format!("render exit {:?}: {}", o.status.code(), text(&o.stderr)));
        }
        let html = std::fs::read_to_string(&out).unwrap_or_default();
        (html, std::fs::read_to_string(out.with_extension("css")).ok())
    } else {
        let o = cli(&["render", "--root", &root_s, "--library", &lib_s, "--css", "none", &file_s]);
        if o.status.code() != Some(0) {
            failures.push(format!("render exit {:?}: {}", o.status.code(), text(&o.stderr)));
        }
        (text(&o.stdout), None)
    };
    if normalise(&expected_html) != normalise(&html) {
        failures.push(format!(
            "html\n  expected: {:?}\n  actual:   {:?}",
            normalise(&expected_html),
            normalise(&html)
        ));
    }
    if let Some(expected) = css_expected {
        let actual = css.unwrap_or_default();
        if normalise(&expected) != normalise(&actual) {
            failures.push(format!(
                "css\n  expected: {:?}\n  actual:   {:?}",
                normalise(&expected),
                normalise(&actual)
            ));
        }
    }

    // Diagnostics, and the exit code they imply (D56).
    let expected_diag =
        std::fs::read_to_string(dir.join(format!("{stem}.diag.txt"))).map(|s| lines(&s)).unwrap_or_default();
    let o = cli(&["check", "--format", "fixture", "--root", &root_s, "--library", &lib_s, &file_s]);
    let actual_diag = lines(&text(&o.stdout));
    if expected_diag != actual_diag {
        failures.push(format!("diagnostics\n  expected: {expected_diag:#?}\n  actual:   {actual_diag:#?}"));
    }
    let want_code = i32::from(expected_diag.iter().any(|l| l.starts_with("error ")));
    if o.status.code() != Some(want_code) {
        failures.push(format!("check exit {:?}, expected {want_code}", o.status.code()));
    }
    failures
}

#[test]
fn cli_conformance() {
    let dir = fixtures_dir();
    let out_dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("cli-conformance");
    std::fs::create_dir_all(&out_dir).unwrap();
    let filter = std::env::var("SELFSCRIBE_FIXTURE").ok();
    let names: Vec<String> =
        fixture_names(&dir).into_iter().filter(|n| filter.as_deref().is_none_or(|f| n.contains(f))).collect();
    assert!(!names.is_empty(), "no fixtures found in {}", dir.display());
    let mut failed = 0;
    for name in &names {
        let failures = check_fixture(&dir, &out_dir, name);
        if !failures.is_empty() {
            failed += 1;
            eprintln!("FAIL {name}");
            for f in &failures {
                eprintln!("  {f}");
            }
        }
    }
    eprintln!("cli conformance: {} passed, {failed} failed, {} total", names.len() - failed, names.len());
    assert_eq!(failed, 0, "{failed} of {} fixtures failed", names.len());
}
