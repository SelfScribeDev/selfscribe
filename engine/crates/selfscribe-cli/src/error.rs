//! Errors that stop a command. Document problems are never errors here: they are
//! diagnostics. Both variants exit with status 2.

use std::fmt;
use std::path::Path;

/// A usage or I/O failure (exit status 2).
#[derive(Debug)]
pub enum CliError {
    /// Bad command line.
    Usage(String),
    /// A file could not be read or written.
    Io(String),
}

impl CliError {
    /// An I/O error on `path`.
    pub fn io(what: &str, path: &Path, err: &std::io::Error) -> Self {
        CliError::Io(format!("cannot {what} '{}': {err}", path.display()))
    }
}

impl fmt::Display for CliError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CliError::Usage(m) | CliError::Io(m) => f.write_str(m),
        }
    }
}

/// Exit status: success, no errors found.
pub const EXIT_OK: i32 = 0;
/// Exit status: the document has errors (or warnings with `--strict`).
pub const EXIT_FOUND: i32 = 1;
/// Exit status: usage or I/O error.
pub const EXIT_USAGE: i32 = 2;
