//! `self fmt [FILE|-] [--full|--short] [--write]`: rewrites the rules block with every rule in
//! full form (`--full`) or short form (`--short`, the default), via `rules::fmt::convert_block`.
//! Everything outside the converted rules stays byte-identical.

use std::path::Path;

use crate::args::{self, Opt};
use crate::error::{CliError, EXIT_OK};
use crate::output;
use crate::project;

const OPTS: &[Opt] = &[Opt::flag("full"), Opt::flag("short"), Opt::flag("write").short('w')];

/// `self fmt`.
pub fn run(argv: &[String]) -> Result<i32, CliError> {
    let p = args::parse(argv, OPTS)?;
    if p.has("help") {
        output::write_stdout(crate::help::FMT)?;
        return Ok(EXIT_OK);
    }
    let to_full = match (p.has("full"), p.has("short")) {
        (true, true) => return Err(CliError::Usage("--full and --short cannot be combined".into())),
        (full, _) => full,
    };
    let input = match p.positionals.as_slice() {
        [] => "-".to_string(),
        [one] => one.clone(),
        [_, extra, ..] => return Err(CliError::Usage(format!("unexpected argument '{extra}'"))),
    };
    let write = p.has("write");
    if write && input == "-" {
        return Err(CliError::Usage("--write needs a FILE, not stdin".into()));
    }
    let loc = project::locate(&input, None)?;
    let bytes = project::read_source(&loc)?;
    let Ok(source) = std::str::from_utf8(&bytes) else {
        return Err(CliError::Io(format!("'{input}' is not valid UTF-8; not formatting it")));
    };
    let formatted = selfscribe_core::rules::fmt::convert_block(source, to_full);
    if write {
        if formatted != source {
            let path = Path::new(&input);
            std::fs::write(path, formatted.as_bytes()).map_err(|e| CliError::io("write", path, &e))?;
        }
    } else {
        output::write_stdout(&formatted)?;
    }
    Ok(EXIT_OK)
}
