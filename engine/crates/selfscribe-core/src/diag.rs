//! Diagnostics (03 §5, D56).

use crate::span::{LineIndex, Span};

/// How serious a diagnostic is. `error` sets the CLI exit code (D56).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Severity {
    Error,
    Warning,
    Info,
}

impl Severity {
    /// The lowercase name used in fixtures, JSON and the CLI.
    pub const fn as_str(self) -> &'static str {
        match self {
            Severity::Error => "error",
            Severity::Warning => "warning",
            Severity::Info => "info",
        }
    }
}

/// One problem found while parsing. Never fatal.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Diagnostic {
    pub severity: Severity,
    pub message: String,
    /// Byte span in the file named by `file`.
    pub span: Span,
    /// Canonical key of the imported or included file; `None` for the main document.
    pub file: Option<String>,
    /// 1-based line in that file.
    pub line: u32,
    /// 1-based column in Unicode scalar values.
    pub col: u32,
}

impl Diagnostic {
    /// The fixture line format: `SEVERITY [FILE:]LINE:COL MESSAGE`.
    pub fn to_fixture_line(&self) -> String {
        match &self.file {
            Some(f) => {
                format!("{} {}:{}:{} {}", self.severity.as_str(), f, self.line, self.col, self.message)
            }
            None => format!("{} {}:{} {}", self.severity.as_str(), self.line, self.col, self.message),
        }
    }
}

/// Builds diagnostics for one source file, computing line and column once per call.
#[derive(Clone, Debug)]
pub struct DiagSource<'s> {
    pub src: &'s str,
    /// `None` for the main document, else the file's canonical key.
    pub file: Option<String>,
    index: LineIndex,
}

impl<'s> DiagSource<'s> {
    /// A builder for diagnostics in `src`.
    pub fn new(src: &'s str, file: Option<String>) -> Self {
        DiagSource { src, file, index: LineIndex::new(src) }
    }

    /// A diagnostic at `span`.
    pub fn make(&self, severity: Severity, span: Span, message: impl Into<String>) -> Diagnostic {
        let (line, col) = self.index.line_col(self.src, span.start);
        Diagnostic { severity, message: message.into(), span, file: self.file.clone(), line, col }
    }

    /// The line index of this source.
    pub fn index(&self) -> &LineIndex {
        &self.index
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixture_line_format() {
        let ds = DiagSource::new("a\nbc", None);
        let d = ds.make(Severity::Warning, Span::new(3, 4), "oops");
        assert_eq!(d.to_fixture_line(), "warning 2:2 oops");
        let ds = DiagSource::new("x", Some("b.self".into()));
        let d = ds.make(Severity::Error, Span::new(0, 1), "bad");
        assert_eq!(d.to_fixture_line(), "error b.self:1:1 bad");
    }
}
