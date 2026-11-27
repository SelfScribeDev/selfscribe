//! Parser state shared by every stage of the body parse.

use super::index::Index;
use super::text::{build_lines, LineCtx, LineRec};
use crate::ast::{Fold, ImportRecord, Settings};
use crate::diag::{DiagSource, Diagnostic, Severity};
use crate::limits::{MAX_DEPTH, MAX_INLINE_DEPTH};
use crate::options::ParseOptions;
use crate::rules::RuleTable;
use crate::span::Span;

/// One file being parsed: the main document or an included file.
pub(crate) struct FileCtx<'s> {
    pub src: &'s str,
    /// The file as written, where diagnostics count lines and columns: `src` itself, unless
    /// conditional text was chosen out of it (same length, but removed lines moved their
    /// line breaks).
    written: &'s str,
    /// Canonical key (`options.path` for the main document).
    pub key: String,
    pub main: bool,
    /// Built on the first diagnostic (it indexes every line of the file).
    diag: std::cell::OnceCell<DiagSource<'s>>,
    pub lines: Vec<LineRec>,
}

impl<'s> FileCtx<'s> {
    /// Measures the body lines of `src` starting at byte `start`.
    pub fn new(src: &'s str, key: String, main: bool, start: usize, indent: u32) -> Self {
        FileCtx {
            src,
            written: src,
            key,
            main,
            diag: std::cell::OnceCell::new(),
            lines: build_lines(src, start, indent),
        }
    }

    /// The same file, whose `src` had its conditional text chosen out of `written`.
    pub fn written(mut self, written: &'s str) -> Self {
        self.written = written;
        self
    }

    /// A diagnostic at `span` in this file.
    pub fn make(&self, severity: Severity, span: Span, message: impl Into<String>) -> Diagnostic {
        let ds =
            self.diag.get_or_init(|| DiagSource::new(self.written, (!self.main).then(|| self.key.clone())));
        ds.make(severity, span, message)
    }
}

/// Occurrences of one literal on the current line (D35 complexity note).
#[derive(Debug, Default)]
pub(crate) struct OccCache {
    pub gen: u32,
    pub list: Vec<usize>,
    /// Index of the last answer.
    pub hint: usize,
}

/// Cached next regex match for one inline `re` rule.
#[cfg(feature = "re")]
#[derive(Debug, Default)]
pub(crate) struct ReCache {
    pub gen: u32,
    pub limit: usize,
    pub from: usize,
    /// `(start, end, groups)` of the first match at or after `from`.
    pub found: Option<(usize, usize, Vec<Option<Span>>)>,
}

/// The body parser.
pub(crate) struct Engine<'a> {
    pub table: &'a RuleTable,
    pub settings: &'a Settings,
    pub options: &'a ParseOptions<'a>,
    pub idx: &'a Index<'a>,
    pub diags: Vec<Diagnostic>,
    /// Escaping backslashes of the main document (`self-escape`).
    pub escapes: Vec<Span>,
    /// Directive lines of the main document (`self-directive`).
    pub directives: Vec<Span>,
    /// Children and block folds of the main document.
    pub folds: Vec<Fold>,
    /// `fold N` headers of the main document: (body line index, N).
    pub sections: Vec<(usize, u8)>,
    /// Keys the include host asked the resolver for.
    pub imports: Vec<ImportRecord>,
    /// Keys of the files being parsed, outermost first (include cycles).
    pub stack: Vec<String>,
    depth_warned: bool,
    inline_warned: bool,
    gen: u32,
    pub occ: Vec<OccCache>,
    pub run_gen: u32,
    pub run: Vec<u32>,
    /// Literal ranges of the inline match being tried.
    pub scratch: Vec<Span>,
    /// Dropped delimiter ranges of main-document matches (D50), with their rule.
    pub marks: Vec<(Span, crate::ast::RuleId)>,
    /// Links being built around the text being scanned: no rule makes a link inside one (D141).
    pub in_link: u32,
    /// Plugin nodes of the file whose plugins are running (D80).
    pub peers: Vec<crate::plugin::Peer>,
    /// Keys plugins asked `first_time` about during this parse.
    pub seen: Vec<String>,
    /// Task controls `(start, checked)` of the file whose plugins are running (D91).
    pub tasks: Vec<(usize, bool)>,
    /// `fold N` section headers `(start, N)` of that file (D91).
    pub heads: Vec<(usize, u8)>,
    /// Glossary terms and their definitions, first definition first (D90).
    pub terms: Vec<(String, String)>,
    /// What plugins keep for the rest of this parse (a data block's table).
    pub plugin_scratch: crate::plugin::Scratch,
    /// Rules, scopes and styles that included files brought with them (D267).
    pub added: super::parts::Added,
    /// For a parser of an included file: the included files' rules it reads with, its own and
    /// its includers' (D263). Empty for the document itself.
    pub view: Vec<crate::ast::RuleId>,
    #[cfg(feature = "re")]
    pub re_cache: std::collections::HashMap<crate::ast::RuleId, ReCache>,
}

impl<'a> Engine<'a> {
    /// A parser over the prepared rule index.
    pub fn new(
        table: &'a RuleTable,
        settings: &'a Settings,
        options: &'a ParseOptions<'a>,
        idx: &'a Index<'a>,
    ) -> Self {
        let mut occ = Vec::new();
        occ.resize_with(idx.lit_count, OccCache::default);
        Engine {
            table,
            settings,
            options,
            idx,
            diags: Vec::new(),
            escapes: Vec::new(),
            directives: Vec::new(),
            folds: Vec::new(),
            sections: Vec::new(),
            imports: Vec::new(),
            stack: Vec::new(),
            depth_warned: false,
            inline_warned: false,
            gen: 0,
            occ,
            run_gen: 0,
            run: Vec::new(),
            scratch: Vec::new(),
            marks: Vec::new(),
            in_link: 0,
            peers: Vec::new(),
            tasks: Vec::new(),
            heads: Vec::new(),
            terms: Vec::new(),
            plugin_scratch: crate::plugin::Scratch::default(),
            seen: Vec::new(),
            added: super::parts::Added::new(table),
            view: Vec::new(),
            #[cfg(feature = "re")]
            re_cache: std::collections::HashMap::new(),
        }
    }

    /// A fresh line context (new cache generation).
    pub fn line_ctx<'s>(&mut self, fx: &FileCtx<'s>, line: &LineRec) -> LineCtx<'s> {
        self.gen = self.gen.wrapping_add(1).max(1);
        LineCtx::new(fx.src, line.span, line.backslash, self.gen, fx.main)
    }

    /// Records dropped-delimiter ranges of a main-document match (D50).
    pub fn mark(
        &mut self,
        fx: &FileCtx<'_>,
        rule: crate::ast::RuleId,
        spans: impl IntoIterator<Item = Span>,
    ) {
        if fx.main {
            self.marks.extend(spans.into_iter().map(|s| (s, rule)));
        }
    }

    /// Records a diagnostic in `fx`'s file.
    pub fn diag(&mut self, fx: &FileCtx<'_>, severity: Severity, span: Span, message: impl Into<String>) {
        self.diags.push(fx.make(severity, span, message));
    }

    /// One warning per document for the nesting limit (D55).
    pub fn warn_depth(&mut self, fx: &FileCtx<'_>, span: Span) {
        if !self.depth_warned {
            self.depth_warned = true;
            let msg = format!("nesting deeper than {MAX_DEPTH} levels");
            self.diag(fx, Severity::Warning, span, msg);
        }
    }

    /// Swaps what lasts for the whole parse with `other`, a parser for one included file with
    /// rules of its own (D263): before it reads the file, and again after.
    pub fn swap_parse_state(&mut self, other: &mut Engine<'_>) {
        std::mem::swap(&mut self.diags, &mut other.diags);
        std::mem::swap(&mut self.imports, &mut other.imports);
        std::mem::swap(&mut self.stack, &mut other.stack);
        std::mem::swap(&mut self.depth_warned, &mut other.depth_warned);
        std::mem::swap(&mut self.inline_warned, &mut other.inline_warned);
        std::mem::swap(&mut self.seen, &mut other.seen);
        std::mem::swap(&mut self.terms, &mut other.terms);
        std::mem::swap(&mut self.plugin_scratch, &mut other.plugin_scratch);
        std::mem::swap(&mut self.added, &mut other.added);
    }

    /// A rule of the document's table or one an included file added (D263).
    pub fn rule_by_id(&self, id: crate::ast::RuleId) -> Option<&crate::rules::Rule> {
        self.table.get(id).filter(|r| r.id == id).or_else(|| self.added.rule(id))
    }

    /// One warning per document for the inline recursion limit (D55).
    pub fn warn_inline_depth(&mut self, fx: &FileCtx<'_>, span: Span) {
        if !self.inline_warned {
            self.inline_warned = true;
            let msg = format!("inline nesting deeper than {MAX_INLINE_DEPTH} levels");
            self.diag(fx, Severity::Warning, span, msg);
        }
    }
}
