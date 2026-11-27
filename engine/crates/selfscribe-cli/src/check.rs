//! `self check [FILE|-]... [--strict] [--format human|fixture|json]` (D56).
//!
//! Exit 1 if any document has an error (or a warning with `--strict`), 2 on usage or I/O
//! errors (the other files are still checked), 0 otherwise.

use std::fmt::Write as _;

use selfscribe_core::json::push_str;
use selfscribe_core::{Diagnostic, Severity};

use crate::args::{self, Opt};
use crate::error::{CliError, EXIT_FOUND, EXIT_OK, EXIT_USAGE};
use crate::output;
use crate::project::{self, DiskResolver, Host, Located};

const OPTS: &[Opt] = &[
    Opt::flag("strict"),
    Opt::value("format"),
    Opt::value("root"),
    Opt::value("library"),
    Opt::flag("allow-re"),
];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Format {
    Human,
    Fixture,
    Json,
}

struct Checked {
    loc: Located,
    diagnostics: Vec<Diagnostic>,
}

/// `self check`.
pub fn run(argv: &[String]) -> Result<i32, CliError> {
    let p = args::parse(argv, OPTS)?;
    if p.has("help") {
        output::write_stdout(crate::help::CHECK)?;
        return Ok(EXIT_OK);
    }
    let format = match p.value("format").unwrap_or("human") {
        "human" => Format::Human,
        "fixture" => Format::Fixture,
        "json" => Format::Json,
        f => return Err(CliError::Usage(format!("--format must be human, fixture or json, not '{f}'"))),
    };
    let strict = p.has("strict");
    let allow_re = p.has("allow-re");
    let mut inputs = p.positionals.clone();
    if inputs.is_empty() {
        inputs.push("-".into());
    }
    if inputs.iter().filter(|i| *i == "-").count() > 1 {
        return Err(CliError::Usage("stdin ('-') can only be checked once".into()));
    }
    let registry = selfscribe_plugins::builtins();
    let mut checked = Vec::new();
    let mut io_failed = false;
    for input in &inputs {
        project::set_library(p.value("library"));
        match check_one(input, p.value("root"), &registry, allow_re) {
            Ok(c) => checked.push(c),
            Err(CliError::Usage(m)) => return Err(CliError::Usage(m)),
            Err(e) => {
                output::eprint_line(&format!("self check: {e}"));
                io_failed = true;
            }
        }
    }
    let many = checked.len() > 1;
    let text = match format {
        Format::Human => human(&checked),
        Format::Fixture => fixture(&checked, many),
        Format::Json => json(&checked),
    };
    output::write_stdout(&text)?;
    let found = checked
        .iter()
        .flat_map(|c| &c.diagnostics)
        .any(|d| d.severity == Severity::Error || (strict && d.severity == Severity::Warning));
    Ok(if io_failed {
        EXIT_USAGE
    } else if found {
        EXIT_FOUND
    } else {
        EXIT_OK
    })
}

fn check_one(
    input: &str,
    root: Option<&str>,
    registry: &selfscribe_core::Registry,
    allow_re: bool,
) -> Result<Checked, CliError> {
    let loc = project::locate(input, root)?;
    let bytes = project::read_source(&loc)?;
    let resolver = DiskResolver::new(&loc.root);
    let host = Host { allow_re, ..Host::default() };
    let options = project::options(&loc.root, &loc.key, &resolver, registry, &host);
    let doc = selfscribe_core::parse_bytes(&bytes, &options);
    Ok(Checked { loc, diagnostics: doc.diagnostics })
}

fn human(checked: &[Checked]) -> String {
    let mut out = String::new();
    for c in checked {
        for d in &c.diagnostics {
            out.push_str(&output::human_line(d, &c.loc));
            out.push('\n');
        }
    }
    let all: Vec<Diagnostic> = checked.iter().flat_map(|c| c.diagnostics.iter().cloned()).collect();
    if !all.is_empty() {
        let files = checked.iter().filter(|c| !c.diagnostics.is_empty()).count();
        let s = if files == 1 { "" } else { "s" };
        let _ = writeln!(out, "{} in {files} file{s}", output::summary(&all));
    }
    out
}

fn fixture(checked: &[Checked], headers: bool) -> String {
    let mut out = String::new();
    for c in checked {
        if headers {
            let _ = writeln!(out, "==> {} <==", c.loc.shown);
        }
        for d in &c.diagnostics {
            out.push_str(&d.to_fixture_line());
            out.push('\n');
        }
    }
    out
}

/// `[{"file","path","errors","warnings","diagnostics":[...]}]` on one line.
fn json(checked: &[Checked]) -> String {
    let mut out = String::from("[");
    for (i, c) in checked.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let (errors, warnings) = output::counts(&c.diagnostics);
        out.push_str("{\"file\":");
        push_str(&mut out, &c.loc.shown);
        out.push_str(",\"path\":");
        push_str(&mut out, &c.loc.key);
        let _ = write!(out, ",\"errors\":{errors},\"warnings\":{warnings},\"diagnostics\":");
        output::push_diagnostics(&mut out, &c.diagnostics);
        out.push('}');
    }
    out.push_str("]\n");
    out
}
