//! `self render [FILE|-] [-o OUT] [--css inline|separate|none] [--standalone] [--plugins[=DIR]] [--ast] [--text] [--tree]`.

use std::path::{Path, PathBuf};

use selfscribe_core::{Diagnostic, Document, Registry};

use crate::args::{self, Opt, Parsed};
use crate::embed::{self, Embed};
use crate::error::{CliError, EXIT_OK};
use crate::output::{self, CssMode};
use crate::project::{self, DiskResolver, Host, Located};
use crate::styles;

/// Options shared by `render` and `watch`.
pub const OPTS: &[Opt] = &[
    Opt::value("output").short('o'),
    Opt::value("css"),
    Opt::flag("standalone"),
    Opt::folder("plugins"),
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
    /// `--plugins`: the page draws its plugin blocks in the browser, with the embed's script.
    pub plugins: Option<PluginPage>,
    /// The address the page's relative addresses start from (`self pdf`: the document's folder).
    pub base_href: Option<String>,
    /// More for the page's head, after its styles (`self pdf`: the print rules).
    pub head_extra: String,
    /// The page is a still copy: data views and diagrams without buttons (`self pdf`).
    pub still: bool,
}

/// A page whose plugin blocks the embed's script draws.
#[derive(Clone, Debug)]
pub struct PluginPage {
    pub embed: Embed,
    /// Where the page loads the script from. `None` copies it beside OUT (`render`); `self pdf`
    /// names the embed folder's own copy.
    pub script_href: Option<String>,
    /// How long the script waits for slow blocks, in milliseconds (its own 20 s when `None`).
    pub wait_ms: Option<u64>,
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
        // A page that draws its plugins is a whole page: --plugins means --standalone.
        let with_plugins = p.has("plugins");
        let standalone = p.has("standalone") || with_plugins;
        if standalone && kind != Kind::Html {
            let what = if with_plugins { "--plugins" } else { "--standalone" };
            return Err(CliError::Usage(format!("{what} only applies to HTML output")));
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
        if with_plugins && out.is_none() {
            return Err(CliError::Usage(
                "--plugins needs -o OUT: the script that draws them goes beside it".into(),
            ));
        }
        crate::project::set_library(p.value("library"));
        let plugins = if with_plugins {
            Some(PluginPage { embed: embed::find(p.value("plugins"))?, script_href: None, wait_ms: None })
        } else {
            None
        };
        Ok(RenderArgs {
            input,
            kind,
            css,
            standalone,
            out,
            root: p.value("root").map(str::to_string),
            allow_re: p.has("allow-re"),
            plugins,
            base_href: None,
            head_extra: String::new(),
            still: false,
        })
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

/// Parses `loc`, printing its diagnostics to stderr. Returns the document and the keys the
/// resolver was asked for.
pub fn parse_doc(
    ra: &RenderArgs,
    loc: &Located,
    registry: &Registry,
) -> Result<(Document, Vec<String>), CliError> {
    let bytes = project::read_source(loc)?;
    let resolver = DiskResolver::new(&loc.root);
    // With the browser's plugins, their blocks are marked for it to draw (D48).
    let external_plugins = ra.plugins.as_ref().map(|p| p.embed.targets.clone()).unwrap_or_default();
    let host = Host { allow_re: ra.allow_re, external_plugins, ..Host::default() };
    let options = project::options(&loc.root, &loc.key, &resolver, registry, &host);
    let doc = selfscribe_core::parse_bytes(&bytes, &options);
    for d in &doc.diagnostics {
        output::eprint_line(&output::human_line(d, loc));
    }
    Ok((doc, resolver.asked()))
}

/// The HTML of a parsed document: a fragment, or a whole page with `--standalone`. Writes the
/// CSS file of `--css separate` and, with `--plugins`, the script beside OUT.
pub fn html_of(ra: &RenderArgs, loc: &Located, doc: &Document) -> Result<String, CliError> {
    let out = selfscribe_core::render_html(doc);
    // A document style (D79) applies to a standalone page: its stylesheet goes first,
    // so the document's own rule CSS follows it.
    let words = if ra.standalone { styles::of_document(doc) } else { Vec::new() };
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
    // A page whose plugins are drawn, and a printed one, is the app's exported page: always on
    // the base look, whose print rules say where pages break.
    let styled = !words.is_empty() || views || ra.plugins.is_some() || ra.still;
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
    if !ra.standalone {
        return Ok(head_css + &out.html);
    }
    // `<base>` first, so every address after it starts there.
    let mut head = match &ra.base_href {
        Some(b) => format!("<base href=\"{}\">\n", output::escape_html(b)),
        None => String::new(),
    };
    head.push_str(&head_css);
    if let Some(page) = &ra.plugins {
        head.push_str(&embed::settings_script(doc, page.wait_ms));
        head.push_str(&ra.head_extra);
        let src = match (&page.script_href, &ra.out) {
            (Some(href), _) => href.clone(),
            (None, Some(o)) => embed::place(&page.embed, o)?,
            (None, None) => return Err(CliError::Usage("--plugins needs -o OUT".into())),
        };
        // `self pdf` prints a page in a folder of its own, with the script where it is; so are the fonts.
        let beside = if page.script_href.is_some() { None } else { ra.out.as_deref() };
        if let Some(sheet) = embed::drawing_fonts(&page.embed, &out.css, beside)? {
            let href = match beside {
                Some(_) => sheet.to_string_lossy().into_owned(),
                None => crate::pdf::file_url(&std::path::absolute(&sheet).unwrap_or(sheet)),
            };
            head.push_str(&embed::drawings_tag(&href));
        }
        head.push_str(&embed::script_tag(&src));
    } else {
        head.push_str(&ra.head_extra);
    }
    let class = styled.then(|| styles::body_class(&words));
    // A palette and class styles (D129, D130) apply inside `.self-doc` only.
    let in_doc = out.css.contains(":where(.self-doc, .self-palette)");
    let body_attrs = if ra.still { " data-self-static" } else { "" };
    Ok(output::standalone_page(
        &output::title_of(doc, loc),
        &head,
        &out.html,
        class.as_deref(),
        in_doc,
        body_attrs,
    ))
}

/// Parses and renders `loc` once, writing the outputs. Diagnostics go to stderr.
pub fn render_once(ra: &RenderArgs, loc: &Located, registry: &Registry) -> Result<Rendered, CliError> {
    let (doc, asked) = parse_doc(ra, loc, registry)?;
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
        Kind::Html => html_of(ra, loc, &doc)?,
    };
    output::write_to(ra.out.as_deref(), &text)?;
    Ok(Rendered { asked, diagnostics: doc.diagnostics })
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
