//! `self render [FILE|-] [-o OUT] [--css inline|separate|none] [--standalone] [--ast] [--text] [--tree]`.

use std::path::{Path, PathBuf};

use selfscribe_core::{Diagnostic, Registry};

use crate::args::{self, Opt, Parsed};
use crate::error::{CliError, EXIT_OK};
use crate::output::{self, CssMode};
use crate::project::{self, DiskResolver, Host, Located};
use crate::styles;

/// Options shared by `render` and `watch`.
pub const OPTS: &[Opt] = &[
    Opt::value("output").short('o'),
    Opt::value("css"),
    Opt::flag("standalone"),
    Opt::flag("ast"),
    Opt::flag("text"),
    Opt::flag("tree"),
    Opt::value("root"),
    Opt::value("library"),
    Opt::flag("allow-re"),
];

/// What to produce.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Html,
    Ast,
    Text,
    /// The element tree (D114).
    Tree,
}

/// A validated `render` (or `watch`) command line.
#[derive(Clone, Debug)]
pub struct RenderArgs {
    pub input: String,
    pub kind: Kind,
    pub css: CssMode,
    pub standalone: bool,
    /// Output file; `None` is stdout.
    pub out: Option<PathBuf>,
    pub root: Option<String>,
    /// `--allow-re`: `re` rules run (D63).
    pub allow_re: bool,
}

impl RenderArgs {
    /// Validates the parsed options. `input_required` is true for `watch`.
    pub fn from_parsed(p: &Parsed, input_required: bool) -> Result<Self, CliError> {
        let input = match p.positionals.as_slice() {
            [] if input_required => return Err(CliError::Usage("missing FILE".into())),
            [] => "-".to_string(),
            [one] => one.clone(),
            [_, extra, ..] => return Err(CliError::Usage(format!("unexpected argument '{extra}'"))),
        };
        let kinds = [("ast", Kind::Ast), ("text", Kind::Text), ("tree", Kind::Tree)];
        let chosen: Vec<&(&str, Kind)> = kinds.iter().filter(|(f, _)| p.has(f)).collect();
        let kind = match chosen.as_slice() {
            [] => Kind::Html,
            [(_, k)] => *k,
            _ => return Err(CliError::Usage("--ast, --text and --tree cannot be combined".into())),
        };
        let standalone = p.has("standalone");
        if standalone && kind != Kind::Html {
            return Err(CliError::Usage("--standalone only applies to HTML output".into()));
        }
        let css = p.value("css").map_or(Ok(CssMode::Inline), CssMode::parse)?;
        let out = p.value("output").filter(|o| *o != "-").map(PathBuf::from);
        if css == CssMode::Separate && kind == Kind::Html {
            match &out {
                None => return Err(CliError::Usage("--css separate needs -o OUT".into())),
                Some(o) if o.extension().is_some_and(|e| e == "css") => {
                    return Err(CliError::Usage("with --css separate, OUT must not end in .css".into()))
                }
                Some(_) => {}
            }
        }
        crate::project::set_library(p.value("library"));
        Ok(RenderArgs { input, kind, css, standalone, out, root: p.value("root").map(str::to_string), allow_re: p.has("allow-re") })
    }

    /// Where `--css separate` writes the CSS: OUT with its extension replaced by `.css`.
    pub fn css_path(&self) -> Option<PathBuf> {
        match (self.kind, self.css, &self.out) {
            (Kind::Html, CssMode::Separate, Some(o)) => Some(o.with_extension("css")),
            _ => None,
        }
    }
}

/// Result of one render.
pub struct Rendered {
    /// Keys the resolver was asked for (imports, includes, the project default).
    pub asked: Vec<String>,
    pub diagnostics: Vec<Diagnostic>,
}

/// Parses and renders `loc` once, writing the outputs. Diagnostics go to stderr.
pub fn render_once(ra: &RenderArgs, loc: &Located, registry: &Registry) -> Result<Rendered, CliError> {
    let bytes = project::read_source(loc)?;
    let resolver = DiskResolver::new(&loc.root);
    let host = Host { allow_re: ra.allow_re, ..Host::default() };
    let options = project::options(&loc.root, &loc.key, &resolver, registry, &host);
    let doc = selfscribe_core::parse_bytes(&bytes, &options);
    for d in &doc.diagnostics {
        output::eprint_line(&output::human_line(d, loc));
    }
    let text = match ra.kind {
        Kind::Ast => {
            let mut s = selfscribe_core::render_ast(&doc);
            s.push('\n');
            s
        }
        Kind::Text => selfscribe_core::render_text(&doc),
        Kind::Tree => {
            let mut s = selfscribe_core::render_tree(&doc, false);
            s.push('\n');
            s
        }
        Kind::Html => {
            let out = selfscribe_core::render_html(&doc);
            // A document style (D79) applies to a standalone page: its stylesheet goes first,
            // so the document's own rule CSS follows it.
            let words = if ra.standalone { styles::of_document(&doc) } else { Vec::new() };
            // Data views (D82) and the cross-reference plugins (D87-D91) read well with the
            // stylesheet's base for them too.
            const BASED: [&str; 7] = [
                "data-self-plugin=\"view\"",
                "class=\"self-fnref",
                "class=\"self-footnote",
                "class=\"self-cite",
                "class=\"self-equation",
                "class=\"self-progress",
                "class=\"self-term",
            ];
            let views = ra.standalone && BASED.iter().any(|m| out.html.contains(m));
            let styled = !words.is_empty() || views;
            let css = if styled { format!("{}{}", styles::STYLES_CSS, out.css) } else { out.css.clone() };
            let css_path = ra.css_path();
            if let Some(p) = &css_path {
                output::write_to(Some(p), &css)?;
            }
            let head_css = match (ra.css, &css_path) {
                (CssMode::Inline, _) if !css.is_empty() => output::style_block(&css),
                (CssMode::Separate, Some(p)) if ra.standalone => link_to(p),
                _ => String::new(),
            };
            if ra.standalone {
                let class = styled.then(|| styles::body_class(&words));
                // A palette and class styles (D129, D130) apply inside `.self-doc` only.
                let in_doc = out.css.contains(":where(.self-doc, .self-palette)");
                output::standalone(&output::title_of(&doc, loc), &head_css, &out.html, class.as_deref(), in_doc)
            } else {
                head_css + &out.html
            }
        }
    };
    output::write_to(ra.out.as_deref(), &text)?;
    Ok(Rendered { asked: resolver.asked(), diagnostics: doc.diagnostics })
}

fn link_to(css: &Path) -> String {
    let name = css.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    format!("<link rel=\"stylesheet\" href=\"{}\">\n", output::escape_html(&name))
}

/// `self render`.
pub fn run(argv: &[String]) -> Result<i32, CliError> {
    let p = args::parse(argv, OPTS)?;
    if p.has("help") {
        output::write_stdout(crate::help::RENDER)?;
        return Ok(EXIT_OK);
    }
    let ra = RenderArgs::from_parsed(&p, false)?;
    let loc = project::locate(&ra.input, ra.root.as_deref())?;
    let registry = selfscribe_plugins::builtins();
    render_once(&ra, &loc, &registry)?;
    Ok(EXIT_OK)
}
