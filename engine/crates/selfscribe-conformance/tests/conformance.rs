//! `cargo test -p selfscribe-conformance`: every fixture in spec/conformance must pass.
//! Set `SELFSCRIBE_FIXTURE=NNN` to run a subset (substring match).
//! Writes `target/conformance-rust.json` for the JS runner to compare against.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use selfscribe_conformance::{check, fixture_names, fixtures_dir, results_json};

#[test]
fn conformance() {
    let dir = fixtures_dir();
    let registry = selfscribe_plugins::builtins();
    let filter = std::env::var("SELFSCRIBE_FIXTURE").ok();
    let names: Vec<String> =
        fixture_names(&dir).into_iter().filter(|n| filter.as_deref().is_none_or(|f| n.contains(f))).collect();
    assert!(!names.is_empty(), "no fixtures found in {}", dir.display());
    let verdicts: Vec<_> = names.iter().map(|n| check(&dir, n, &registry)).collect();

    let out = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/conformance-rust.json");
    let _ = std::fs::write(&out, results_json(&verdicts));

    let failed: Vec<_> = verdicts.iter().filter(|v| !v.failures.is_empty()).collect();
    for v in &failed {
        eprintln!("FAIL {}", v.name);
        for f in &v.failures {
            eprintln!("  {f}");
        }
    }
    eprintln!(
        "conformance: {} passed, {} failed, {} total",
        verdicts.len() - failed.len(),
        failed.len(),
        verdicts.len()
    );
    assert!(failed.is_empty(), "{} of {} fixtures failed", failed.len(), verdicts.len());
}
