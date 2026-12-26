//! Test-only helpers: a tiny short-form rule compiler (enough of Track A to drive the body
//! parser), test plugins, a node-tree dump, and a minimal HTML renderer following the
//! renderer conventions in docs/tracks/phase1-engine.md, so fixtures can run end to end.

use std::collections::HashMap;
use std::fmt::Write as _;

use crate::ast::{Document, MadeBy, Node, NodeKind, Settings, TargetKind};
use crate::diag::{DiagSource, Diagnostic, Severity};
use crate::options::{Level, ParseOptions};
use crate::plugin::{Plugin, PluginCtx, PluginOutput, Registry};
use crate::rules::{
    kernel, AttrValue, Compiled, EditorHints, InputKind, Modifiers, Origin, PatElem, Pattern, QPart, Rule,
    RuleTable, ScopeTable, Where,
};
use crate::safety;
use crate::span::Span;

// ---------------------------------------------------------------------------------------
// Mini rule compiler
// ---------------------------------------------------------------------------------------

fn collapse(p: &str) -> String {
    let mut out = String::new();
    let mut chars = p.trim().chars().peekable();
    let mut ws = false;
    while let Some(c) = chars.next() {
        if c == '\\' {
            if ws {
                out.push(' ');
                ws = false;
            }
            out.push('\\');
            if let Some(n) = chars.next() {
                out.push(n);
            }
        } else if c.is_whitespace() {
            ws = true;
        } else {
            if ws {
                out.push(' ');
                ws = false;
            }
            out.push(c);
        }
    }
    out
}

fn segment(text: &str, slot: char, block: bool, next: &mut u8, len: &mut usize) -> Vec<PatElem> {
    let mut elems = Vec::new();
    let mut lit = String::new();
    let flush = |lit: &mut String, elems: &mut Vec<PatElem>| {
        if !lit.is_empty() {
            elems.push(PatElem::Lit(std::mem::take(lit)));
        }
    };
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(n) = chars.next() {
                lit.push(n);
                *len += 1;
            }
        } else if c == slot {
            match chars.peek().copied() {
                Some(d @ '1'..='9') => {
                    chars.next();
                    flush(&mut lit, &mut elems);
                    let n = d as u8 - b'0';
                    *next = (*next).max(n + 1);
                    elems.push(PatElem::Slot(n));
                }
                Some('#') => {
                    chars.next();
                    flush(&mut lit, &mut elems);
                    elems.push(PatElem::Digits);
                    *len += 1;
                }
                _ => {
                    flush(&mut lit, &mut elems);
                    elems.push(PatElem::Slot(*next));
                    *next += 1;
                }
            }
        } else if c == ' ' && block {
            flush(&mut lit, &mut elems);
            elems.push(PatElem::OptWs);
        } else {
            lit.push(c);
            *len += 1;
        }
    }
    flush(&mut lit, &mut elems);
    elems
}

/// Compiles a pattern as the rules phase would (D11, D24, D25, D27, D33).
pub(crate) fn pattern(where_: Where, text: &str, slot: char) -> Pattern {
    let source = collapse(text);
    let mut next = 1u8;
    let mut len = 0usize;
    let (open, close) = if where_ == Where::Block {
        let (o, c) = source.split_once(" ... ").unwrap_or((source.as_str(), ""));
        (segment(o, slot, true, &mut next, &mut len), segment(c, slot, true, &mut next, &mut len))
    } else {
        (segment(&source, slot, false, &mut next, &mut len), Vec::new())
    };
    Pattern { open, close, source, len, slot_char: slot }
}

fn tokens(rest: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut chars = rest.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '{' && cur.is_empty() {
            cur.push(c);
            for d in chars.by_ref() {
                cur.push(d);
                if d == '}' {
                    break;
                }
            }
            out.push(std::mem::take(&mut cur));
        } else if c == '"' {
            cur.push(c);
            while let Some(d) = chars.next() {
                cur.push(d);
                if d == '\\' {
                    if let Some(e) = chars.next() {
                        cur.push(e);
                    }
                } else if d == '"' {
                    break;
                }
            }
        } else if c.is_whitespace() {
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
        } else {
            cur.push(c);
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn unquote(s: &str) -> String {
    let inner = s.strip_prefix('"').and_then(|x| x.strip_suffix('"')).unwrap_or(s);
    let mut out = String::new();
    let mut chars = inner.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(n) = chars.next() {
                out.push(n);
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn slot_token(s: &str, slot: char) -> Option<u8> {
    let mut chars = s.chars();
    (chars.next()? == slot).then_some(())?;
    let d = chars.next()?;
    chars.next().is_none().then_some(())?;
    if d == '#' {
        return Some(0);
    }
    ('1'..='9').contains(&d).then(|| d as u8 - b'0')
}

fn quoted_parts(s: &str, slot: char) -> Vec<QPart> {
    let text = unquote(s);
    let mut parts = Vec::new();
    let mut lit = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == slot {
            if let Some(d @ ('1'..='9' | '#')) = chars.peek().copied() {
                chars.next();
                if !lit.is_empty() {
                    parts.push(QPart::Lit(std::mem::take(&mut lit)));
                }
                parts.push(QPart::Slot(if d == '#' { 0 } else { d as u8 - b'0' }));
                continue;
            }
        }
        lit.push(c);
    }
    if !lit.is_empty() {
        parts.push(QPart::Lit(lit));
    }
    parts
}

struct Builder<'p> {
    rules: Vec<Rule>,
    scope_names: Vec<Option<String>>,
    declared: Vec<bool>,
    plugins: &'p [&'p str],
}

impl Builder<'_> {
    fn scope_id(&mut self, name: Option<&str>) -> u32 {
        if let Some(i) = self.scope_names.iter().position(|s| s.as_deref() == name) {
            return i as u32;
        }
        self.scope_names.push(name.map(str::to_string));
        self.declared.push(false);
        (self.scope_names.len() - 1) as u32
    }

    fn tkind(&self, target: &str) -> TargetKind {
        match target {
            "hidden" => TargetKind::Hidden,
            "text" => TargetKind::Text,
            t if self.plugins.contains(&t) => TargetKind::Plugin,
            t => match safety::check_element(t, false) {
                safety::ElementCheck::Allowed => TargetKind::Element,
                _ => TargetKind::Unknown,
            },
        }
    }

    /// Adds `WHERE PATTERN -> ...`; returns false if the line is not a rule.
    fn rule_line(&mut self, line: &str, slot: char, scope: u32, origin: Origin) -> bool {
        let mut parts = line.splitn(2, char::is_whitespace);
        let Some(where_) = parts.next().and_then(Where::parse) else { return false };
        let rest = parts.next().unwrap_or("").trim_start();
        // separator: first whitespace-delimited `->` not preceded by `\`
        let bytes = rest.as_bytes();
        let mut sep = None;
        for (i, _) in rest.char_indices() {
            if rest[i..].starts_with("->")
                && (i == 0 || bytes[i - 1].is_ascii_whitespace())
                && bytes.get(i + 2).is_none_or(u8::is_ascii_whitespace)
            {
                sep = Some(i);
                break;
            }
        }
        let Some(sep) = sep else { return false };
        let pat = pattern(where_, &rest[..sep], slot);
        let toks = tokens(&rest[sep + 2..]);
        let Some(target_tok) = toks.first() else { return false };
        let mut tparts = target_tok.split('.');
        let target = tparts.next().unwrap_or("").to_string();
        let classes: Vec<String> = tparts.map(str::to_string).collect();
        let mut m = Modifiers::default();
        let mut attrs = Vec::new();
        let mut bare = Vec::new();
        let mut style = Vec::new();
        let mut has_style = false;
        let mut name = None;
        let mut k = 1;
        while let Some(t) = toks.get(k) {
            k += 1;
            if t.starts_with('{') {
                has_style = true;
                let inner = t.trim_start_matches('{').trim_end_matches('}');
                style =
                    safety::split_css_decls(inner).into_iter().filter(|d| safety::css_decl_safe(d)).collect();
                continue;
            }
            match t.as_str() {
                "verbatim" => m.verbatim = true,
                "keep" => m.keep = true,
                "bound" => m.bound = true,
                "url" => m.url = true,
                "nest" => m.nest = true,
                "checked" => {
                    if let Some((_, c)) = &mut m.input {
                        *c = true;
                    }
                }
                "as" => {
                    name = toks.get(k).cloned();
                    k += 1;
                }
                "group" => {
                    m.group = toks.get(k).cloned();
                    k += 1;
                }
                "split" => {
                    let s = toks.get(k).map(|s| unquote(s)).unwrap_or_default();
                    let t = toks.get(k + 1).cloned().unwrap_or_default();
                    m.split = Some((s, t));
                    k += 2;
                }
                "fold" => {
                    if let Some(n) = toks.get(k).and_then(|n| n.parse::<u8>().ok()) {
                        m.fold = Some(Some(n));
                        k += 1;
                    } else {
                        m.fold = Some(None);
                    }
                }
                _ => {
                    if let Some(kind) = t.strip_prefix("input=") {
                        let kind = match kind {
                            "radio" => InputKind::Radio,
                            "text" => InputKind::Text,
                            _ => InputKind::Checkbox,
                        };
                        m.input = Some((kind, false));
                    } else if let Some((an, av)) = t.split_once('=') {
                        let v = if av.starts_with('"') {
                            AttrValue::Quoted(quoted_parts(av, slot))
                        } else if let Some(n) = slot_token(av, slot) {
                            AttrValue::Slot(n)
                        } else {
                            AttrValue::Bare(av.to_string())
                        };
                        if safety::attr_name_allowed(an) {
                            attrs.push((an.to_string(), v));
                        }
                    } else if let Some(n) = slot_token(t, slot) {
                        bare.push(n);
                    }
                }
            }
        }
        let mut slots = pat.slots();
        if pat.has_digits() {
            slots.push(0);
        }
        attrs.retain(|(_, v)| match v {
            AttrValue::Slot(n) => slots.contains(n),
            _ => true,
        });
        bare.retain(|n| slots.contains(n));
        let content = if bare.is_empty() {
            let used: Vec<u8> = attrs
                .iter()
                .flat_map(|(_, v)| match v {
                    AttrValue::Slot(n) => vec![*n],
                    AttrValue::Quoted(p) => p
                        .iter()
                        .filter_map(|q| if let QPart::Slot(n) = q { Some(*n) } else { None })
                        .collect(),
                    AttrValue::Bare(_) => vec![],
                })
                .collect();
            let mut c: Vec<u8> = slots.iter().copied().filter(|n| *n != 0 && !used.contains(n)).collect();
            c.sort_unstable();
            c
        } else {
            bare
        };
        let id = self.rules.len() as u32 + 1;
        for r in &mut self.rules {
            if r.scope == scope && r.where_ == where_ && r.is_active() && r.pattern.same_shape(&pat) {
                r.overridden_by = Some(id);
            }
        }
        let style_class = has_style.then(|| name.clone().unwrap_or_else(|| format!("self-r{id}")));
        if let Some(d) = self.declared.get_mut(scope as usize) {
            *d = true;
        }
        self.rules.push(Rule {
            id,
            where_,
            text: line.to_string(),
            pattern: pat,
            tkind: self.tkind(&target),
            target,
            classes,
            attrs,
            content,
            modifiers: m,
            style: crate::rules::style_words::expand(&style, &|_| false).css,
            style_src: style,
            style_class,
            name,
            scope,
            origin,
            overridden_by: None,
            disabled_at: None,
            editor: EditorHints::default(),
            doc: None,
            full_form: false,
            rewrite: None,
            #[cfg(feature = "re")]
            regex: None,
        });
        true
    }

    fn table(self) -> RuleTable {
        let rules = self.rules;
        let sort = |ids: &mut Vec<u32>| {
            ids.sort_by(|a, b| {
                let la = rules[*a as usize - 1].pattern.len;
                let lb = rules[*b as usize - 1].pattern.len;
                lb.cmp(&la).then(b.cmp(a))
            });
        };
        let default: Vec<&Rule> = rules.iter().filter(|r| r.scope == 0 && r.is_active()).collect();
        let mut scopes = Vec::new();
        for (sid, name) in self.scope_names.iter().enumerate() {
            let own: Vec<&Rule> = rules.iter().filter(|r| r.scope == sid as u32 && r.is_active()).collect();
            let mut members: Vec<&Rule> = Vec::new();
            if sid != 0 {
                for d in &default {
                    if !own.iter().any(|o| o.where_ == d.where_ && o.pattern.same_shape(&d.pattern)) {
                        members.push(d);
                    }
                }
            }
            members.extend(own);
            let mut st = ScopeTable {
                name: name.clone(),
                declared: self.declared.get(sid).copied().unwrap_or(false),
                ..ScopeTable::default()
            };
            for r in members {
                match r.where_ {
                    Where::Block => st.block.push(r.id),
                    Where::Line => st.line.push(r.id),
                    Where::Inline | Where::Word => st.inline.push(r.id),
                }
            }
            sort(&mut st.block);
            sort(&mut st.line);
            sort(&mut st.inline);
            scopes.push(st);
        }
        RuleTable { rules, scopes, ..RuleTable::default() }
    }
}

/// Compiles the text between the fences (rule lines, `set`, `scope`, `#` comments).
fn compile_block(
    b: &mut Builder<'_>,
    src: &str,
    block: Span,
    file: &str,
    level: Level,
    settings: &mut Settings,
    import: bool,
) {
    let mut slot = '_';
    let mut scope = 0u32;
    let index = crate::span::LineIndex::new(src);
    for (span, _) in kernel::lines(&src[block.start..block.end]) {
        let start = block.start + span.start;
        let line = src[start..block.start + span.end].trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (ln, col) = index.line_col(src, start);
        let origin = Origin { file: file.to_string(), line: ln, col, level };
        if let Some(rest) = line.strip_prefix("set ") {
            let rest = rest.trim();
            let (k, v) = rest.split_once(char::is_whitespace).unwrap_or((rest, ""));
            let v = v.trim();
            match k {
                "slot" => slot = v.chars().next().unwrap_or('_'),
                "indent" => settings.indent = v.parse().unwrap_or(2),
                "blanklines" => settings.blanklines_keep = v == "keep",
                "title" if !import => settings.title = Some(v.to_string()),
                "title" => {}
                _ => settings.set_value(k, v),
            }
            continue;
        }
        if line == "scope" {
            scope = 0;
            continue;
        }
        if let Some(name) = line.strip_prefix("scope ") {
            scope = b.scope_id(Some(name.trim()));
            continue;
        }
        b.rule_line(line, slot, scope, origin);
    }
}

/// Compiles the rules block of `src` (or the built-in Markdown when there is none) the way
/// Track A will, for the subset of the rule language the tests use.
pub(crate) fn compile(src: &str, key: &str, plugins: &[&str]) -> (Compiled, Vec<Diagnostic>) {
    let mut b = Builder { rules: Vec::new(), scope_names: vec![None], declared: vec![true], plugins };
    let mut settings = Settings::default();
    let split = kernel::split(src);
    let ds = DiagSource::new(src, None);
    let mut diags = Vec::new();
    if split.unclosed {
        diags.push(ds.make(Severity::Warning, Span::empty(0), "unclosed rules block"));
    }
    if let Some(rules) = split.rules {
        compile_block(&mut b, src, rules, key, Level::Document, &mut settings, false);
    } else {
        let md = crate::templates::builtin("markdown").unwrap();
        let ms = kernel::split(md);
        let mut mset = Settings::default();
        compile_block(&mut b, md, ms.rules.unwrap(), "markdown", Level::Builtin, &mut mset, true);
    }
    let table = b.table();
    for r in &table.rules {
        if r.is_active() && r.tkind == TargetKind::Unknown && r.origin.file == key {
            let msg = if safety::REFUSED_ELEMENTS.contains(&r.target.as_str()) {
                format!("target '{}' is not allowed", r.target)
            } else {
                format!("unknown target '{}'", r.target)
            };
            let at = crate::span::LineIndex::new(src).line_start(r.origin.line).unwrap_or(0);
            diags.push(ds.make(Severity::Warning, Span::empty(at), msg));
        }
    }
    let compiled = Compiled {
        table,
        settings,
        diagnostics: diags.clone(),
        imports: Vec::new(),
        body_start: split.body_start,
        rules_span: split.block_span(),
        rules_decorations: Vec::new(),
    };
    (compiled, diags)
}

// ---------------------------------------------------------------------------------------
// Test plugins
// ---------------------------------------------------------------------------------------

pub(crate) const TEST_PLUGINS: [&str; 7] = ["include", "var", "math", "mermaid", "emoji", "raw", "nothing"];

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn esc_attr(s: &str) -> String {
    esc(s).replace('"', "&quot;")
}

struct Include;
impl Plugin for Include {
    fn name(&self) -> &'static str {
        "include"
    }
    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if ctx.made_by == MadeBy::Inline {
            ctx.diagnostic(Severity::Warning, node.span, "include needs a line or block rule");
            return PluginOutput::Text(ctx.source_text(node.span).to_string());
        }
        let path = node.text_content();
        PluginOutput::Nodes(ctx.include(path.trim(), node.span))
    }
}

struct Var;
impl Plugin for Var {
    fn name(&self) -> &'static str {
        "var"
    }
    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let name = node.text_content();
        PluginOutput::Text(ctx.var(name.trim()).unwrap_or("").to_string())
    }
}

struct Math;
impl Plugin for Math {
    fn name(&self) -> &'static str {
        "math"
    }
    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let t = node.text_content();
        if ctx.made_by == MadeBy::Inline {
            PluginOutput::Raw(format!(
                "<span class=\"self-math\" data-self-plugin=\"math\">{}</span>",
                esc(&t)
            ))
        } else {
            PluginOutput::Raw(format!(
                "<div class=\"self-math self-math-display\" data-self-plugin=\"math\">{}</div>",
                esc(t.trim())
            ))
        }
    }
    fn reads_node_text(&self) -> bool {
        true
    }
}

struct Mermaid;
impl Plugin for Mermaid {
    fn name(&self) -> &'static str {
        "mermaid"
    }
    fn render(&self, node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        PluginOutput::Raw(format!(
            "<pre class=\"mermaid\" data-self-plugin=\"mermaid\">{}</pre>",
            esc(&node.text_content())
        ))
    }
}

struct Emoji;
impl Plugin for Emoji {
    fn name(&self) -> &'static str {
        "emoji"
    }
    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let e = match node.text_content().trim() {
            "smile" => "\u{1F604}",
            "heart" => "\u{2764}\u{FE0F}",
            "+1" => "\u{1F44D}",
            "rocket" => "\u{1F680}",
            _ => return PluginOutput::Text(ctx.source_text(node.span).to_string()),
        };
        PluginOutput::Text(e.to_string())
    }
}

struct RawP;
impl Plugin for RawP {
    fn name(&self) -> &'static str {
        "raw"
    }
    fn render(&self, node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        PluginOutput::Raw(format!("<x>{}</x>", node.text_content()))
    }
}

struct NothingP;
impl Plugin for NothingP {
    fn name(&self) -> &'static str {
        "nothing"
    }
    fn render(&self, _node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        PluginOutput::Nothing
    }
}

/// A plugin that only has a name (the built-in Markdown template's `footref` and `footnote`).
struct Named(&'static str);
impl Plugin for Named {
    fn name(&self) -> &'static str {
        self.0
    }
    fn render(&self, node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        PluginOutput::Text(node.text_content())
    }
}

/// A registry with every test plugin.
pub(crate) fn registry() -> Registry {
    let mut r = Registry::new();
    r.register(Box::new(Named("footref")));
    r.register(Box::new(Named("footnote")));
    r.register(Box::new(Include));
    r.register(Box::new(Var));
    r.register(Box::new(Math));
    r.register(Box::new(Mermaid));
    r.register(Box::new(Emoji));
    r.register(Box::new(RawP));
    r.register(Box::new(NothingP));
    r
}

// ---------------------------------------------------------------------------------------
// Parsing entry points for tests
// ---------------------------------------------------------------------------------------

/// Parses a full source with the mini compiler, test plugins and an in-memory resolver.
pub(crate) fn parse_files(src: &str, files: &[(&str, &str)], forms: bool) -> Document {
    let map: HashMap<String, String> = files.iter().map(|&(k, v)| (k.to_string(), v.to_string())).collect();
    let resolver = move |key: &str| -> Option<String> { map.get(key).cloned() };
    let reg = registry();
    let options = ParseOptions {
        path: "t.self".into(),
        resolver: Some(&resolver),
        plugins: Some(&reg),
        forms,
        ..ParseOptions::default()
    };
    let (compiled, _) = compile(src, "t.self", &TEST_PLUGINS);
    super::parse_body(src, compiled, &options)
}

/// Parses `~~~ selfscribe / rules / ~~~ / body`.
pub(crate) fn doc(rules: &str, body: &str) -> Document {
    parse_files(&format!("~~~ selfscribe\n{rules}\n~~~\n{body}"), &[], false)
}

/// Offset of the body in a `doc(rules, body)` source.
pub(crate) fn body_offset(rules: &str) -> usize {
    "~~~ selfscribe\n".len() + rules.len() + "\n~~~\n".len()
}

// ---------------------------------------------------------------------------------------
// Dumps and a minimal renderer
// ---------------------------------------------------------------------------------------

fn dump_node(n: &Node, out: &mut String) {
    match n.kind {
        NodeKind::Text => {
            let _ = write!(out, "{:?}", n.text);
        }
        NodeKind::Raw => {
            let _ = write!(out, "raw({:?})", n.text);
        }
        NodeKind::Element => {
            out.push_str(&n.target);
            for c in &n.classes {
                out.push('.');
                out.push_str(c);
            }
            if !n.attrs.is_empty() {
                out.push('{');
                for (i, (k, v)) in n.attrs.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    let _ = write!(out, "{k}={v}");
                }
                out.push('}');
            }
            if !n.children.is_empty() {
                out.push('[');
                dump_list(&n.children, out);
                out.push(']');
            }
        }
    }
}

fn dump_list(nodes: &[Node], out: &mut String) {
    for (i, c) in nodes.iter().enumerate() {
        if i > 0 {
            out.push(' ');
        }
        dump_node(c, out);
    }
}

/// A compact tree: `p["a " strong["b"]]`, `a{href=x}["l"]`, classes as `.c`.
pub(crate) fn dump(nodes: &[Node]) -> String {
    let mut out = String::new();
    dump_list(nodes, &mut out);
    out
}

fn render_node(n: &Node, out: &mut String) {
    match n.kind {
        NodeKind::Text => out.push_str(&esc(&n.text)),
        NodeKind::Raw => out.push_str(&n.text),
        NodeKind::Element => {
            let inline = matches!(n.made_by, MadeBy::Inline | MadeBy::Word);
            let mut classes = n.classes.clone();
            let (tag, extra): (String, Option<(&str, &str)>) = match n.tkind {
                TargetKind::Hidden => return,
                TargetKind::Text => {
                    for c in &n.children {
                        render_node(c, out);
                    }
                    return;
                }
                TargetKind::Unknown => {
                    classes.insert(0, "self-unknown".into());
                    ((if inline { "span" } else { "div" }).into(), Some(("data-target", n.target.as_str())))
                }
                TargetKind::External | TargetKind::Plugin => (
                    (if inline { "span" } else { "div" }).into(),
                    Some(("data-self-plugin", n.target.as_str())),
                ),
                TargetKind::Element => (n.target.to_string(), None),
            };
            let pre = n.target == "code" && n.made_by == MadeBy::Block && n.tkind == TargetKind::Element;
            if pre {
                out.push_str("<pre>");
            }
            let _ = write!(out, "<{tag}");
            if !classes.is_empty() {
                let _ = write!(out, " class=\"{}\"", esc_attr(&classes.join(" ")));
            }
            let attrs = if n.tkind == TargetKind::Unknown { &[][..] } else { &n.attrs[..] };
            for (k, v) in attrs {
                if v.is_empty() && n.made_by == MadeBy::Input {
                    let _ = write!(out, " {k}");
                } else {
                    let _ = write!(out, " {k}=\"{}\"", esc_attr(v));
                }
            }
            if let Some((k, v)) = extra {
                let _ = write!(out, " {k}=\"{}\"", esc_attr(v));
            }
            out.push('>');
            if safety::is_void(&tag) {
                return;
            }
            for c in &n.children {
                render_node(c, out);
            }
            let _ = write!(out, "</{tag}>");
            if pre {
                out.push_str("</pre>");
            }
        }
    }
}

/// The body HTML per D39 and the Track C conventions.
pub(crate) fn html(doc: &Document) -> String {
    let mut out = String::new();
    for n in &doc.nodes {
        let mut s = String::new();
        render_node(n, &mut s);
        if !s.is_empty() {
            out.push_str(&s);
            out.push('\n');
        }
    }
    out
}

/// D57 normalisation.
pub(crate) fn normalise(s: &str) -> String {
    let s = s.replace("\r\n", "\n");
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        out.push(c);
        i += 1;
        if c != '>' {
            continue;
        }
        let mut j = i;
        while j < chars.len() && (chars[j] == ' ' || chars[j] == '\t') {
            j += 1;
        }
        if j >= chars.len() || chars[j] != '\n' {
            continue;
        }
        let mut k = j;
        while k < chars.len() && chars[k].is_whitespace() {
            k += 1;
        }
        if k < chars.len() && chars[k] == '<' {
            i = k;
        }
    }
    out.trim().to_string()
}

/// Fixture-format diagnostics.
pub(crate) fn diag_lines(doc: &Document) -> Vec<String> {
    doc.diagnostics.iter().map(Diagnostic::to_fixture_line).collect()
}

/// Fixture-format folds.
pub(crate) fn fold_lines(src: &str, doc: &Document) -> Vec<String> {
    let index = crate::span::LineIndex::new(src);
    doc.folds
        .iter()
        .map(|f| {
            let (a, _) = index.line_col(src, f.span.start);
            let (b, _) = index.line_col(src, f.span.end);
            format!("{} {} {a}-{b}", f.kind.as_str(), f.level)
        })
        .collect()
}
