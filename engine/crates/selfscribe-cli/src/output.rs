//! Output formats shared by the commands: diagnostics (human, fixture, JSON), the
//! standalone HTML page, and writing to stdout or a file.

use std::io::Write as _;
use std::path::Path;

use selfscribe_core::json::{push_opt_str, push_str};
use selfscribe_core::{Diagnostic, Document, HtmlOutput, Severity, Span};

use crate::error::CliError;
use crate::project::Located;

/// How `render` emits the CSS (D41).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CssMode {
    /// A `<style>` block (in the page head with `--standalone`, else before the body).
    Inline,
    /// `OUT.css` next to the output, linked from a standalone page.
    Separate,
    /// No CSS.
    None,
}

impl CssMode {
    /// Parses `inline|separate|none`.
    pub fn parse(s: &str) -> Result<Self, CliError> {
        match s {
            "inline" => Ok(CssMode::Inline),
            "separate" => Ok(CssMode::Separate),
            "none" => Ok(CssMode::None),
            _ => Err(CliError::Usage(format!("--css must be inline, separate or none, not '{s}'"))),
        }
    }
}

/// Counts of errors and warnings.
pub fn counts(diags: &[Diagnostic]) -> (usize, usize) {
    let errors = diags.iter().filter(|d| d.severity == Severity::Error).count();
    let warnings = diags.iter().filter(|d| d.severity == Severity::Warning).count();
    (errors, warnings)
}

/// `N errors, M warnings` with singular forms.
pub fn summary(diags: &[Diagnostic]) -> String {
    let (e, w) = counts(diags);
    let plural = |n: usize, word: &str| format!("{n} {word}{}", if n == 1 { "" } else { "s" });
    format!("{}, {}", plural(e, "error"), plural(w, "warning"))
}

/// The file a diagnostic belongs to, for people: the argument as written for the main
/// document, else the import's path under the root (relative to the current directory
/// when possible). Built-in templates keep their bare name (D67).
pub fn diag_file(d: &Diagnostic, loc: &Located) -> String {
    let Some(key) = &d.file else { return loc.shown.clone() };
    if !key.contains('/') && selfscribe_core::templates::builtin(key).is_some() {
        return key.clone();
    }
    let Some(path) = crate::project::key_path(&loc.root, key) else { return key.clone() };
    let rel = std::env::current_dir().ok().and_then(|cwd| path.strip_prefix(cwd).ok().map(Path::to_path_buf));
    rel.unwrap_or(path).display().to_string()
}

/// `FILE:LINE:COL: SEVERITY: MESSAGE`.
pub fn human_line(d: &Diagnostic, loc: &Located) -> String {
    format!("{}:{}:{}: {}: {}", diag_file(d, loc), d.line, d.col, d.severity.as_str(), d.message)
}

/// A span as `[start,end]`.
pub fn push_span(out: &mut String, span: Span) {
    out.push('[');
    out.push_str(&span.start.to_string());
    out.push(',');
    out.push_str(&span.end.to_string());
    out.push(']');
}

/// One diagnostic in the D52 shape: `{"severity","message","span","file","line","col"}`.
pub fn push_diagnostic(out: &mut String, d: &Diagnostic) {
    out.push_str("{\"severity\":");
    push_str(out, d.severity.as_str());
    out.push_str(",\"message\":");
    push_str(out, &d.message);
    out.push_str(",\"span\":");
    push_span(out, d.span);
    out.push_str(",\"file\":");
    push_opt_str(out, d.file.as_deref());
    out.push_str(",\"line\":");
    out.push_str(&d.line.to_string());
    out.push_str(",\"col\":");
    out.push_str(&d.col.to_string());
    out.push('}');
}

/// A JSON array of diagnostics.
pub fn push_diagnostics(out: &mut String, diags: &[Diagnostic]) {
    out.push('[');
    for (i, d) in diags.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        push_diagnostic(out, d);
    }
    out.push(']');
}

/// `{"html","css","blocks":[{"span","html"}],"diagnostics"}` (the `serve` render result).
pub fn render_result_json(out: &HtmlOutput, doc: &Document) -> String {
    let mut s = String::with_capacity(out.html.len() * 2 + out.css.len() + 64);
    s.push_str("{\"html\":");
    push_str(&mut s, &out.html);
    s.push_str(",\"css\":");
    push_str(&mut s, &out.css);
    s.push_str(",\"blocks\":[");
    for (i, (span, html)) in out.blocks.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str("{\"span\":");
        push_span(&mut s, *span);
        s.push_str(",\"html\":");
        push_str(&mut s, html);
        s.push('}');
    }
    s.push_str("],\"diagnostics\":");
    push_diagnostics(&mut s, &doc.diagnostics);
    s.push('}');
    s
}

/// Escapes text for HTML content and double-quoted attributes.
pub fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            c => out.push(c),
        }
    }
    out
}

/// CSS made safe to sit inside a `<style>` element: no `</` can close it early.
pub fn style_block(css: &str) -> String {
    format!("<style>\n{}</style>\n", css.replace("</", "<\\/"))
}

/// A full HTML page (`--standalone`). `head_css` is a `<style>` block or `<link>`, or empty,
/// and whatever else the head holds. With `page_class` (a document style, D79) the body is the
/// styled page and the document sits in `<main class="self-doc">`; so does one whose CSS needs
/// it (`in_doc`: a palette or class styles). `body_attrs` is written into the body tag as it is
/// (`" data-self-static"`), and is empty for every page but a printed one.
pub fn standalone_page(
    title: &str,
    head_css: &str,
    body: &str,
    page_class: Option<&str>,
    in_doc: bool,
    body_attrs: &str,
) -> String {
    let body = match page_class {
        Some(class) => format!(
            "<body class=\"{}\"{body_attrs}>\n<main class=\"self-doc\">\n{body}</main>\n",
            escape_html(class)
        ),
        None if in_doc => format!("<body{body_attrs}>\n<main class=\"self-doc\">\n{body}</main>\n"),
        None => format!("<body{body_attrs}>\n{body}"),
    };
    format!(
        "<!doctype html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n\
         <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n\
         <title>{}</title>\n{head_css}</head>\n{body}</body>\n</html>\n",
        escape_html(title)
    )
}

/// The page title: `set title`, else the document's file stem.
pub fn title_of(doc: &Document, loc: &Located) -> String {
    if let Some(t) = doc.settings.title.as_deref().filter(|t| !t.trim().is_empty()) {
        return t.to_string();
    }
    let name = loc.key.rsplit('/').next().unwrap_or(&loc.key);
    name.strip_suffix(".self").unwrap_or(name).to_string()
}

/// Writes to stdout. A closed pipe (`self render x | head`) is not an error.
pub fn write_stdout(text: &str) -> Result<(), CliError> {
    let mut out = std::io::stdout().lock();
    match out.write_all(text.as_bytes()).and_then(|()| out.flush()) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::BrokenPipe => Ok(()),
        Err(e) => Err(CliError::Io(format!("cannot write to stdout: {e}"))),
    }
}

/// Writes `text` to `path`, or to stdout when `path` is `None`.
pub fn write_to(path: Option<&Path>, text: &str) -> Result<(), CliError> {
    match path {
        None => write_stdout(text),
        Some(p) => std::fs::write(p, text).map_err(|e| CliError::io("write", p, &e)),
    }
}

/// Prints one line to stderr, ignoring failures (there is nowhere else to report them).
pub fn eprint_line(line: &str) {
    let mut err = std::io::stderr().lock();
    let _ = writeln!(err, "{line}");
}
