//! Directives, imports, overrides, scope tables (02 §6, 05 §1, D13-D18, D28, D37). Track A.
//!
//! The rules phase walks the effective rule sources in order (host defaults or the built-in
//! `markdown`, then the document's own block, D18/D40), expanding every `use` in place
//! (D14). Rule lines are built in [`build`]; per-scope bookkeeping lives in [`scopes`].

use super::kernel::{self, KernelSplit};
use super::lex::{self, Lexed, Tok, Track};
use super::{pattern, style_words, ClassStyle, Compiled, Origin, PaletteEntry, Rule, RuleTable, Where};
use crate::ast::{DecoKind, Decoration, ImportRecord, RuleId, ScopeId, Settings};
use crate::diag::{Diagnostic, Severity};
use crate::limits;
use crate::options::{DefaultRules, Level, ParseOptions};
use crate::paths::{self, ImportTarget};
use crate::safety;
use crate::span::Span;
use crate::templates;

mod build;
#[cfg(test)]
mod fixture_tests;
mod palette;
mod rewrite;
mod scopes;
#[cfg(test)]
mod tests;

pub(crate) use build::default_content;
use scopes::{Decl, OffTarget, ScopeState};

/// See [`super::compile_document`].
pub fn compile_document(source: &str, options: &ParseOptions<'_>) -> Compiled {
    let mut c = Compiler::new(options);
    let split = c.run(source);
    c.finish(split)
}

/// Compiles one rule written alone (a short-form line or a full-form block) with slot
/// character `slot`. `None` if it produces any diagnostic or is not exactly one rule.
/// Target resolution uses default options, so tkind is not meaningful. Used by `fmt`.
pub(crate) fn compile_rule_text(text: &str, slot: char) -> Option<Rule> {
    let opts = ParseOptions::default();
    let mut c = Compiler::new(&opts);
    let mut fr = Frame {
        src: text,
        key: opts.path.clone(),
        file: None,
        level: Level::Document,
        main: false,
        slot,
        scope: 0,
        base_scope: 0,
        depth: 0,
    };
    c.run_block(&mut fr, Span::new(0, text.len()));
    c.expand_styles_with(true);
    if !c.diags.is_empty() || c.rules.len() != 1 {
        return None;
    }
    c.rules.pop()
}

/// Where a diagnostic points: a span in its file plus 1-based line and column (D9).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Pos {
    span: Span,
    line: u32,
    col: u32,
}

impl Pos {
    /// Line 1, column 1 of a file.
    const START: Pos = Pos { span: Span { start: 0, end: 0 }, line: 1, col: 1 };
}

/// One line of a rules block.
#[derive(Clone, Copy, Debug)]
struct LineCtx<'s> {
    /// Content without the terminator.
    text: &'s str,
    /// Byte offset of the line in its file.
    abs: usize,
    /// 1-based line number in its file.
    no: u32,
}

impl LineCtx<'_> {
    fn pos(&self, t: Tok) -> Pos {
        let col = self.text.get(..t.start).map_or(0, |s| s.chars().count()) + 1;
        Pos { span: self.span(t.start, t.end), line: self.no, col: col as u32 }
    }

    fn span(&self, start: usize, end: usize) -> Span {
        Span::new(self.abs + start, self.abs + end)
    }
}

/// A full-form rule being collected: the `rule` line and its key lines (D20); or a
/// `rewrite block` line and its template lines (D255).
struct FullForm<'s> {
    head: LineCtx<'s>,
    keys: Vec<LineCtx<'s>>,
    rewrite: bool,
}

/// The file being processed.
struct Frame<'s> {
    src: &'s str,
    /// Canonical key (template name for built-ins); origin file and base for relative paths.
    key: String,
    /// Diagnostic file: `None` for the main document.
    file: Option<String>,
    level: Level,
    /// The main document: decorations are recorded and `title`/`slot` are document settings.
    main: bool,
    slot: char,
    scope: ScopeId,
    /// The importer's scope at the `use` line: this file's default scope (D15).
    base_scope: ScopeId,
    depth: usize,
}

/// Per-rule data that is not part of the shared `Rule` type.
struct RuleInfo {
    pos: Pos,
    file: Option<String>,
    target_warning: Option<String>,
    /// Where the rule's `{ }` or `style` key is, for problems with its style words (D275).
    style_pos: Pos,
}

struct Compiler<'o, 'a> {
    opts: &'o ParseOptions<'a>,
    rules: Vec<Rule>,
    info: Vec<RuleInfo>,
    /// Active rules of the default scope, maintained as declarations arrive.
    default_active: Vec<RuleId>,
    /// Index 0 is the default scope (its `decls` stay empty).
    scopes: Vec<ScopeState>,
    settings: Settings,
    diags: Vec<Diagnostic>,
    imports: Vec<ImportRecord>,
    /// Keys being imported, outermost first (D16).
    stack: Vec<String>,
    depth_warned: bool,
    decos: Vec<Decoration>,
    re_enabled: bool,
    /// `palette` entries and `class` styles, in first-definition order (D129, D130).
    palette: Vec<PaletteEntry>,
    classes: Vec<ClassStyle>,
    /// Where each class's `{ }` is (same index as `classes`), for problems with its words.
    class_pos: Vec<(Option<String>, Pos)>,
    /// Where the main document wrote each palette entry, to point at it when a rulebook's
    /// later entry of the same name replaces it.
    palette_main: Vec<(String, Pos)>,
    /// Each `class` line: name, file key, diagnostic file and position, to say in `finish`
    /// when a rule from another file (a rulebook) already puts that class on its elements.
    class_at: Vec<(String, String, Option<String>, Pos)>,
}

fn line_number(src: &str, offset: usize) -> u32 {
    let before = src.get(..offset).unwrap_or(src);
    before.bytes().filter(|b| *b == b'\n').count() as u32 + 1
}

fn pos_at(src: &str, span: Span) -> Pos {
    let before = src.get(..span.start).unwrap_or(src);
    // A BOM is skipped for matching (D2); it does not count as a column either.
    let line_start = before.rfind('\n').map_or(kernel::bom_len(src).min(before.len()), |i| i + 1);
    let col = before.get(line_start..).map_or(0, |s| s.chars().count()) + 1;
    Pos { span, line: line_number(src, span.start), col: col as u32 }
}

fn valid_scope_name(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// True if the document's own block contains `set project off` (D18).
fn prescan_project_off(src: &str, span: Span) -> bool {
    let block = src.get(span.start..span.end).unwrap_or("");
    kernel::lines(block).any(|(ls, _)| {
        let text = block.get(ls.start..ls.end).unwrap_or("");
        let lx = lex::lex(text, Track::Never);
        lx.text(text, 0) == "set" && lx.text(text, 1) == "project" && lx.rest(text, 2) == "off"
    })
}

impl<'o, 'a> Compiler<'o, 'a> {
    fn new(opts: &'o ParseOptions<'a>) -> Self {
        Compiler {
            opts,
            rules: Vec::new(),
            info: Vec::new(),
            default_active: Vec::new(),
            scopes: vec![ScopeState::new(None)],
            settings: Settings::default(),
            diags: Vec::new(),
            imports: Vec::new(),
            stack: Vec::new(),
            depth_warned: false,
            decos: Vec::new(),
            re_enabled: cfg!(feature = "re") && opts.allow_re,
            palette: Vec::new(),
            classes: Vec::new(),
            class_pos: Vec::new(),
            palette_main: Vec::new(),
            class_at: Vec::new(),
        }
    }

    /// Expands the style words of every rule and class (D275), now that the palette is
    /// complete, and checks what they give (D42). Problems point at the `{ }`.
    fn expand_styles(&mut self) {
        self.expand_styles_with(false);
    }

    /// `any_name`: a rule read alone (the formatter) has no palette, so any name that is not
    /// a CSS colour counts as one of the palette's.
    fn expand_styles_with(&mut self, any_name: bool) {
        let names: Vec<String> = self.palette.iter().map(|e| e.name.clone()).collect();
        let has = |n: &str| names.iter().any(|x| x == n) || (any_name && !style_words::is_named_colour(n));
        let mut problems: Vec<(Option<String>, Pos, String)> = Vec::new();
        let finish =
            |src: &[String], at: (Option<String>, Pos), problems: &mut Vec<(Option<String>, Pos, String)>| {
                let e = style_words::expand(src, &has);
                let mut css = Vec::with_capacity(e.css.len());
                for decl in e.css {
                    if safety::css_decl_safe(&decl) {
                        css.push(decl);
                    } else {
                        problems.push((at.0.clone(), at.1, format!("unsafe css dropped: '{decl}'")));
                    }
                }
                for p in e.problems {
                    problems.push((at.0.clone(), at.1, p));
                }
                css
            };
        for (r, info) in self.rules.iter_mut().zip(&self.info) {
            r.style = finish(&r.style_src, (info.file.clone(), info.style_pos), &mut problems);
        }
        for (i, c) in self.classes.iter_mut().enumerate() {
            let at = self.class_pos.get(i).cloned().unwrap_or((None, Pos::START));
            c.style = finish(&c.style_src, at, &mut problems);
        }
        for (file, pos, msg) in problems {
            self.diag(file.as_ref(), Severity::Warning, pos, msg);
        }
    }

    fn diag(&mut self, file: Option<&String>, severity: Severity, pos: Pos, message: impl Into<String>) {
        self.diags.push(Diagnostic {
            severity,
            message: message.into(),
            span: pos.span,
            file: file.cloned(),
            line: pos.line,
            col: pos.col,
        });
    }

    fn deco(&mut self, fr: &Frame<'_>, span: Span, class: &str, rule: Option<RuleId>) {
        if fr.main && !span.is_empty() {
            self.decos.push(Decoration { span, class: class.to_string(), rule, kind: DecoKind::Rules });
        }
    }

    /// Stage 1 and the rules phase for the main document.
    fn run(&mut self, source: &str) -> KernelSplit {
        let split = kernel::split(source);
        let key = self.opts.path.clone();
        self.stack.push(key.clone());
        let mut main = Frame {
            src: source,
            key,
            file: None,
            level: Level::Document,
            main: true,
            slot: '_',
            scope: 0,
            base_scope: 0,
            depth: 0,
        };
        if let Some(f) = split.unclosed_fence.filter(|_| split.unclosed) {
            self.diag(None, Severity::Warning, pos_at(source, f), "unclosed rules block");
        }
        let own_off = split.rules.is_some_and(|sp| prescan_project_off(source, sp));
        let opts = self.opts;
        if !opts.defaults.is_empty() && !own_off {
            for d in &opts.defaults {
                self.apply_default(&main, d);
            }
        } else if !split.has_block() {
            self.use_builtin(&main, "markdown", Pos::START, false);
        }
        if let Some(sp) = split.rules {
            for f in [split.open_fence, split.close_fence].into_iter().flatten() {
                self.deco(&main, f, "self-rb-fence", None);
            }
            self.run_block(&mut main, sp);
        }
        split
    }

    /// Processes the lines of a rules block (`span` = the bytes between the fences).
    fn run_block<'s>(&mut self, fr: &mut Frame<'s>, span: Span) {
        let src: &'s str = fr.src;
        let block: &'s str = src.get(span.start..span.end).unwrap_or("");
        let mut pending: Option<FullForm<'s>> = None;
        // Inside a `palette` block: its indented entry lines (D129).
        let mut in_palette = false;
        for (no, (ls, _)) in (line_number(src, span.start)..).zip(kernel::lines(block)) {
            let lc =
                LineCtx { text: block.get(ls.start..ls.end).unwrap_or(""), abs: span.start + ls.start, no };
            if in_palette {
                if lex::is_indented(lc.text) && !lex::is_blank(lc.text) {
                    if lex::is_comment_line(lc.text) {
                        let start = lc.text.len() - lc.text.trim_start_matches(lex::is_ws).len();
                        self.deco(fr, lc.span(start, lc.text.len()), "self-rb-comment", None);
                    } else {
                        let lx = lex::lex(lc.text, Track::Never);
                        if let Some(c) = lx.comment {
                            self.deco(fr, lc.span(c, lc.text.len()), "self-rb-comment", None);
                        }
                        self.palette_entry(fr, lc, &lx, 0);
                    }
                    continue;
                }
                in_palette = false;
            }
            if let Some(ff) = pending.as_mut() {
                if lex::is_indented(lc.text) && !lex::is_blank(lc.text) {
                    ff.keys.push(lc);
                    continue;
                }
            }
            if let Some(ff) = pending.take() {
                self.pending_rule(fr, &ff);
            }
            self.line(fr, lc, &mut pending, &mut in_palette);
        }
        if let Some(ff) = pending.take() {
            self.pending_rule(fr, &ff);
        }
    }

    fn pending_rule(&mut self, fr: &Frame<'_>, ff: &FullForm<'_>) {
        if ff.rewrite {
            self.rewrite_rule(fr, ff);
        } else {
            self.full_rule(fr, ff);
        }
    }

    fn line<'s>(
        &mut self,
        fr: &mut Frame<'s>,
        lc: LineCtx<'s>,
        pending: &mut Option<FullForm<'s>>,
        in_palette: &mut bool,
    ) {
        if lex::is_blank(lc.text) {
            return;
        }
        if lex::is_comment_line(lc.text) {
            let start = lc.text.len() - lc.text.trim_start_matches(lex::is_ws).len();
            self.deco(fr, lc.span(start, lc.text.len()), "self-rb-comment", None);
            return;
        }
        let lx = lex::lex(lc.text, Track::AfterArrow);
        let Some(&kw) = lx.toks.first() else { return };
        if let Some(c) = lx.comment {
            self.deco(fr, lc.span(c, lc.text.len()), "self-rb-comment", None);
        }
        let pos = lc.pos(kw);
        let word = kw.text(lc.text);
        if let Some(w) = Where::parse(word) {
            self.short_rule(fr, lc, &lx, w);
            return;
        }
        match word {
            "use" | "scope" | "set" | "off" | "palette" | "class" => {
                self.deco(fr, pos.span, "self-rb-keyword", None);
            }
            _ => {}
        }
        match word {
            "rule" => *pending = Some(FullForm { head: lc, keys: Vec::new(), rewrite: false }),
            "rewrite" => *pending = Some(FullForm { head: lc, keys: Vec::new(), rewrite: true }),
            "use" => {
                let arg = lx.rest(lc.text, 1);
                if arg.is_empty() {
                    self.diag(fr.file.as_ref(), Severity::Error, pos, "missing import path");
                } else {
                    if let (Some(a), Some(b)) = (lx.toks.get(1), lx.toks.last()) {
                        self.deco(fr, lc.span(a.start, b.end), "self-rb-target", None);
                    }
                    self.do_use(fr, arg, pos);
                }
            }
            "scope" => {
                let name = lx.rest(lc.text, 1);
                if name.is_empty() {
                    fr.scope = fr.base_scope;
                } else if valid_scope_name(name) {
                    fr.scope = self.scope_id(name);
                    if let Some(t) = lx.toks.get(1) {
                        self.deco(fr, lc.span(t.start, t.end), "self-rb-target", None);
                    }
                } else {
                    self.diag(
                        fr.file.as_ref(),
                        Severity::Warning,
                        pos,
                        format!("invalid scope name '{name}'"),
                    );
                }
            }
            "set" => {
                let Some(k) = lx.toks.get(1) else {
                    self.diag(fr.file.as_ref(), Severity::Error, pos, "missing setting name");
                    return;
                };
                self.deco(fr, lc.span(k.start, k.end), "self-rb-attr", None);
                let key = k.text(lc.text);
                let value = lx.rest(lc.text, 2);
                self.set(fr, key, value, pos);
            }
            "off" => self.off(fr, lc, &lx, pos),
            "palette" => {
                if lx.toks.len() == 1 {
                    *in_palette = true;
                } else {
                    self.palette_entry(fr, lc, &lx, 1);
                }
            }
            "class" => self.class_line(fr, lc, pos),
            _ => {
                self.diag(fr.file.as_ref(), Severity::Error, pos, format!("unknown directive '{word}'"));
            }
        }
    }

    // ----- settings (01 §2, D15, D19, D21) -----

    fn set(&mut self, fr: &mut Frame<'_>, key: &str, value: &str, pos: Pos) {
        let valid = match key {
            "slot" => {
                let mut chars = value.chars();
                match (chars.next(), chars.next()) {
                    (Some(c), None) if !c.is_whitespace() && !matches!(c, '\\' | '.' | '#') => {
                        fr.slot = c;
                        if fr.main {
                            self.settings.set_value(key, value);
                        }
                        true
                    }
                    _ => false,
                }
            }
            "indent" => match value.parse::<u32>() {
                Ok(n) if limits::INDENT_RANGE.contains(&n) && value.bytes().all(|b| b.is_ascii_digit()) => {
                    self.settings.indent = n;
                    self.settings.set_value(key, value);
                    true
                }
                _ => false,
            },
            "blanklines" | "linebreaks" | "rules" | "project" => {
                let flag = match (key, value) {
                    ("blanklines" | "linebreaks", "keep") | ("rules", "hide") | ("project", "off") => {
                        Some(true)
                    }
                    ("blanklines" | "linebreaks", "collapse") | ("rules", "show") | ("project", "on") => {
                        Some(false)
                    }
                    _ => None,
                };
                if let Some(on) = flag {
                    match key {
                        "blanklines" => self.settings.blanklines_keep = on,
                        "rules" => self.settings.rules_hide = on,
                        // Read from the values when paragraphs are built (D123).
                        "linebreaks" => {}
                        _ => self.settings.project_off = on,
                    }
                    self.settings.set_value(key, value);
                }
                flag.is_some()
            }
            "title" => {
                if fr.main {
                    self.settings.title = Some(value.to_string());
                    self.settings.set_value(key, value);
                }
                true
            }
            _ => {
                self.settings.set_value(key, value);
                true
            }
        };
        if !valid {
            let msg = format!("invalid value for '{key}': '{value}'");
            self.diag(fr.file.as_ref(), Severity::Warning, pos, msg);
        }
    }

    // ----- imports (05 §1, D14-D18, D55) -----

    fn record_import(&mut self, key: &str, level: Level, resolved: bool) {
        if !self.imports.iter().any(|r| r.key == key) {
            self.imports.push(ImportRecord { key: key.to_string(), level, resolved });
        }
    }

    /// Cycle and depth checks before entering `key` from `fr` (D16, D55).
    fn can_enter(&mut self, fr: &Frame<'_>, key: &str, pos: Pos) -> bool {
        if let Some(i) = self.stack.iter().position(|k| k == key) {
            let mut chain = self.stack.get(i..).unwrap_or(&[]).join(" -> ");
            chain.push_str(" -> ");
            chain.push_str(key);
            self.diag(fr.file.as_ref(), Severity::Warning, pos, format!("import cycle: {chain}"));
            return false;
        }
        if fr.depth + 1 > limits::MAX_DEPTH {
            if !self.depth_warned {
                self.depth_warned = true;
                let msg = format!("nesting deeper than {} levels", limits::MAX_DEPTH);
                self.diag(fr.file.as_ref(), Severity::Warning, pos, msg);
            }
            return false;
        }
        true
    }

    fn do_use(&mut self, fr: &Frame<'_>, arg: &str, pos: Pos) {
        match paths::classify(arg, &fr.key) {
            ImportTarget::Builtin(name) => self.use_builtin(fr, &name, pos, true),
            ImportTarget::UnknownBuiltin(name) => {
                self.diag(fr.file.as_ref(), Severity::Error, pos, format!("unknown template '{name}'"));
            }
            ImportTarget::Library(name) => {
                let key = paths::library_key(&name);
                let missing = format!("unknown template '{name}'");
                self.resolve_with(fr, &key, Level::Library, pos, &missing);
            }
            ImportTarget::Unresolvable(path) => {
                let msg = format!("cannot resolve import '{path}'");
                self.diag(fr.file.as_ref(), Severity::Error, pos, msg);
            }
            ImportTarget::Remote(url) => {
                if self.opts.allow_remote {
                    let level = child_level(fr.level);
                    self.resolve_and_enter(fr, &url, &url, level, pos);
                } else {
                    let msg = format!("remote imports are disabled: '{url}'");
                    self.diag(fr.file.as_ref(), Severity::Error, pos, msg);
                }
            }
            ImportTarget::Path(key) => {
                let level = child_level(fr.level);
                self.resolve_and_enter(fr, &key, arg, level, pos);
            }
        }
    }

    fn use_builtin(&mut self, fr: &Frame<'_>, name: &str, pos: Pos, record: bool) {
        let Some(text) = templates::builtin(name) else {
            self.diag(fr.file.as_ref(), Severity::Error, pos, format!("unknown template '{name}'"));
            return;
        };
        if !self.can_enter(fr, name, pos) {
            return;
        }
        if record {
            self.record_import(name, Level::Builtin, true);
        }
        self.enter(fr, name, text, Level::Builtin);
    }

    fn resolve_and_enter(&mut self, fr: &Frame<'_>, key: &str, written: &str, level: Level, pos: Pos) {
        let missing = format!("cannot resolve import '{written}'");
        self.resolve_with(fr, key, level, pos, &missing);
    }

    /// Asks the resolver for `key` and enters it; `missing` is the error when it has none.
    fn resolve_with(&mut self, fr: &Frame<'_>, key: &str, level: Level, pos: Pos, missing: &str) {
        if !self.can_enter(fr, key, pos) {
            return;
        }
        let text = self.opts.resolver.and_then(|r| r.resolve(key));
        self.record_import(key, level, text.is_some());
        if let Some(t) = text {
            self.enter(fr, key, &t, level);
        } else {
            self.diag(fr.file.as_ref(), Severity::Error, pos, missing.to_string());
        }
    }

    fn apply_default(&mut self, main: &Frame<'_>, d: &DefaultRules) {
        if templates::builtin(&d.key).is_some() {
            self.use_builtin(main, &d.key, Pos::START, true);
        } else {
            self.resolve_and_enter(main, &d.key, &d.key, d.level, Pos::START);
        }
    }

    /// Reads the rules block of an imported file in place (D14, D15).
    fn enter(&mut self, parent: &Frame<'_>, key: &str, text: &str, level: Level) {
        self.stack.push(key.to_string());
        let split = kernel::split(text);
        let mut child = Frame {
            src: text,
            key: key.to_string(),
            file: Some(key.to_string()),
            level,
            main: false,
            slot: '_',
            scope: parent.scope,
            base_scope: parent.scope,
            depth: parent.depth + 1,
        };
        if let Some(f) = split.unclosed_fence.filter(|_| split.unclosed) {
            self.diag(child.file.as_ref(), Severity::Warning, pos_at(text, f), "unclosed rules block");
        }
        if let Some(sp) = split.rules {
            self.run_block(&mut child, sp);
        }
        self.stack.pop();
    }

    // ----- scopes and off (D13, D37) -----

    fn scope_id(&mut self, name: &str) -> ScopeId {
        if let Some(i) = self.scopes.iter().position(|s| s.name.as_deref() == Some(name)) {
            return i as ScopeId;
        }
        self.scopes.push(ScopeState::new(Some(name.to_string())));
        (self.scopes.len() - 1) as ScopeId
    }

    fn rule(&self, id: RuleId) -> Option<&Rule> {
        self.rules.get((id as usize).checked_sub(1)?)
    }

    fn rule_mut(&mut self, id: RuleId) -> Option<&mut Rule> {
        self.rules.get_mut((id as usize).checked_sub(1)?)
    }

    /// The active rules of `scope` right now.
    fn current(&self, scope: ScopeId) -> Vec<RuleId> {
        match self.scopes.get(scope as usize) {
            Some(s) if scope != 0 => scopes::replay(&self.default_active, &s.decls, &self.rules).0,
            _ => self.default_active.clone(),
        }
    }

    /// Registers a new rule in its scope, handling overrides (02 §6).
    fn declare(&mut self, scope: ScopeId, id: RuleId) {
        if let Some(s) = self.scopes.get_mut(scope as usize) {
            s.declared = true;
        }
        let decl = Decl::Rule(id);
        if scope == 0 {
            self.apply_default_decl(&decl);
        } else if let Some(s) = self.scopes.get_mut(scope as usize) {
            s.decls.push(decl);
        }
    }

    fn apply_default_decl(&mut self, decl: &Decl) {
        let mut marks = Vec::new();
        scopes::apply(&mut self.default_active, decl, &self.rules, &mut marks);
        self.apply_marks(0, marks);
    }

    fn apply_marks(&mut self, scope: ScopeId, marks: Vec<(RuleId, scopes::Mark)>) {
        for (id, mark) in marks {
            let Some(r) = self.rule_mut(id) else { continue };
            if r.scope != scope {
                continue;
            }
            match mark {
                scopes::Mark::Overridden(by) => {
                    r.overridden_by.get_or_insert(by);
                }
                scopes::Mark::Disabled(o) => {
                    r.disabled_at.get_or_insert(o);
                }
            }
        }
    }

    fn off(&mut self, fr: &Frame<'_>, lc: LineCtx<'_>, lx: &Lexed, pos: Pos) {
        let args = lx.toks.get(1..).unwrap_or(&[]);
        let arg = lex::join(lc.text, args);
        if let (Some(a), Some(b)) = (args.first(), args.last()) {
            self.deco(fr, lc.span(a.start, b.end), "self-rb-pattern", None);
        }
        let current = self.current(fr.scope);
        let by_name = if args.len() == 1 {
            current.iter().copied().find(|id| self.rule(*id).is_some_and(|r| r.name.as_deref() == Some(&arg)))
        } else {
            None
        };
        let target = if let Some(id) = by_name {
            OffTarget::Id(id)
        } else {
            let (where_, text) = match args {
                [w, rest @ ..] if !rest.is_empty() && Where::parse(w.text(lc.text)).is_some() => {
                    (Where::parse(w.text(lc.text)), lex::join(lc.text, rest))
                }
                _ => (None, arg.clone()),
            };
            let flat = match where_ {
                Some(Where::Block) => None,
                _ => pattern::compile_loose(&text, false, fr.slot),
            };
            let block = match where_ {
                None | Some(Where::Block) => pattern::compile_loose(&text, true, fr.slot),
                _ => None,
            };
            OffTarget::Pattern { where_, flat, block }
        };
        let hit = current.iter().any(|id| self.rule(*id).is_some_and(|r| target.matches(r)));
        if !hit {
            let msg = format!("off: no rule matches '{arg}'");
            self.diag(fr.file.as_ref(), Severity::Warning, pos, msg);
            return;
        }
        let origin = Origin { file: fr.key.clone(), line: pos.line, col: pos.col, level: fr.level };
        let decl = Decl::Off { target: Box::new(target), watermark: self.rules.len() as RuleId, origin };
        if fr.scope == 0 {
            self.apply_default_decl(&decl);
        } else if let Some(s) = self.scopes.get_mut(fr.scope as usize) {
            s.decls.push(decl);
        }
    }

    // ----- finish -----

    fn finish(mut self, split: KernelSplit) -> Compiled {
        self.expand_styles();
        let mut tables = Vec::with_capacity(self.scopes.len());
        let default_declared = self.scopes.first().is_some_and(|s| s.declared);
        tables.push(scopes::table(None, default_declared, &self.default_active, &self.rules));
        let named: Vec<(usize, Option<String>, bool, Vec<Decl>)> = self
            .scopes
            .iter_mut()
            .enumerate()
            .skip(1)
            .map(|(i, s)| (i, s.name.take(), s.declared, std::mem::take(&mut s.decls)))
            .collect();
        for (i, name, declared, decls) in named {
            let (set, marks) = scopes::replay(&self.default_active, &decls, &self.rules);
            self.apply_marks(i as ScopeId, marks);
            tables.push(scopes::table(name, declared, &set, &self.rules));
        }
        let mut warnings = Vec::new();
        for (r, info) in self.rules.iter().zip(&self.info) {
            if let (true, Some(msg)) = (r.is_active(), &info.target_warning) {
                warnings.push((info.file.clone(), info.pos, msg.clone()));
            }
        }
        for (file, pos, msg) in warnings {
            self.diag(file.as_ref(), Severity::Warning, pos, msg);
        }
        // A class a rulebook's rule already uses (markdown's `li.task`) styles that rule's
        // elements too. Info, not a warning: restyling a rulebook's class can be the point.
        let mut clashes = Vec::new();
        for (name, key, file, pos) in &self.class_at {
            let hit = self
                .rules
                .iter()
                .find(|r| r.is_active() && r.origin.file != *key && r.classes.iter().any(|c| c == name));
            if let Some(r) = hit {
                let on = std::iter::once(r.target.as_str())
                    .chain(r.classes.iter().map(String::as_str))
                    .collect::<Vec<_>>()
                    .join(".");
                let msg = format!("class '{name}' is also on '{on}' from {} (line {}), so this CSS styles those too; pick another name if that is not meant", r.origin.file, r.origin.line);
                clashes.push((file.clone(), *pos, msg));
            }
        }
        for (file, pos, msg) in clashes {
            self.diag(file.as_ref(), Severity::Info, pos, msg);
        }
        self.decos.sort_by(|a, b| a.span.start.cmp(&b.span.start).then(b.span.end.cmp(&a.span.end)));
        Compiled {
            table: RuleTable {
                rules: self.rules,
                scopes: tables,
                palette: self.palette,
                classes: self.classes,
            },
            settings: self.settings,
            diagnostics: self.diags,
            imports: self.imports,
            body_start: if split.has_block() { split.body_start } else { 0 },
            rules_span: split.block_span(),
            rules_decorations: self.decos,
        }
    }
}

/// Level of a resolver file imported from a file of level `parent` (D52).
fn child_level(parent: Level) -> Level {
    match parent {
        Level::Project | Level::Workbook => parent,
        _ => Level::Import,
    }
}
