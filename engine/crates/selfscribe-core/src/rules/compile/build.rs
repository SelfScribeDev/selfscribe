//! Building rules from short-form lines and full-form blocks (02 §1-§5, D19-D23, D25,
//! D28, D41-D44, D63).

use super::{Compiler, Frame, FullForm, LineCtx, Pos, RuleInfo};
use crate::ast::{RuleId, TargetKind};
use crate::diag::Severity;
use crate::rules::lex::{self, Lexed, Track};
use crate::rules::{
    pattern, AttrValue, EditorHints, InputKind, Modifiers, Origin, Pattern, QPart, Rewrite, Rule, Where,
};
use crate::safety::{self, ElementCheck};
use crate::span::Span;

/// A diagnostic gathered while building one rule.
struct LDiag {
    pos: Pos,
    severity: Severity,
    msg: String,
}

fn warn(ld: &mut Vec<LDiag>, pos: Pos, msg: impl Into<String>) {
    ld.push(LDiag { pos, severity: Severity::Warning, msg: msg.into() });
}

fn error(ld: &mut Vec<LDiag>, pos: Pos, msg: impl Into<String>) {
    ld.push(LDiag { pos, severity: Severity::Error, msg: msg.into() });
}

/// Rules-block decorations of one rule, attached once the rule has an id.
type Decos = Vec<(Span, &'static str)>;

/// A token of an `out` part (or a full-form key line) with its span in the file.
#[derive(Clone, Copy, Debug)]
struct Ot<'a> {
    text: &'a str,
    span: Span,
}

/// A rule under construction.
struct Draft {
    where_: Where,
    pattern: Pattern,
    target: String,
    classes: Vec<String>,
    attrs: Vec<(String, AttrValue)>,
    bare: Vec<u8>,
    modifiers: Modifiers,
    /// The `{ }` block's parts as written (D41, D275).
    style: Option<Vec<String>>,
    /// Where the first `{ }` or `style` key is.
    style_pos: Option<Pos>,
    name: Option<String>,
    editor: EditorHints,
    doc: Option<String>,
    full_form: bool,
    text: String,
    /// Group count of a `re` rule (its slots are 1..=groups).
    re_groups: Option<u8>,
    rewrite: Option<Box<Rewrite>>,
    #[cfg(feature = "re")]
    regex: Option<regex_lite::Regex>,
}

impl Draft {
    fn new(where_: Where, pattern: Pattern, target: (String, Vec<String>), full_form: bool) -> Self {
        Draft {
            where_,
            pattern,
            target: target.0,
            classes: target.1,
            attrs: Vec::new(),
            bare: Vec::new(),
            modifiers: Modifiers::default(),
            style: None,
            style_pos: None,
            name: None,
            editor: EditorHints::default(),
            doc: None,
            full_form,
            text: String::new(),
            re_groups: None,
            rewrite: None,
            #[cfg(feature = "re")]
            regex: None,
        }
    }

    /// Slot numbers the rule's attributes and content may refer to.
    fn available(&self) -> Vec<u8> {
        if let Some(g) = self.re_groups {
            return (1..=g).collect();
        }
        let mut v = self.pattern.slots();
        if self.pattern.has_digits() {
            v.push(0);
        }
        v
    }
}

/// `p.a.b` to `("p", ["a", "b"])`.
fn split_target(t: &str) -> (String, Vec<String>) {
    let mut parts = t.split('.');
    let name = parts.next().unwrap_or("").to_string();
    (name, parts.filter(|c| !c.is_empty()).map(str::to_string).collect())
}

/// `_N` (slot character plus a digit 1..9) as a slot number.
fn slot_ref(s: &str, slot: char) -> Option<u8> {
    let mut chars = s.chars();
    match (chars.next(), chars.next(), chars.next()) {
        (Some(c), Some(d @ '1'..='9'), None) if c == slot => Some(d as u8 - b'0'),
        // The digit slot's digits (D141).
        (Some(c), Some('#'), None) if c == slot => Some(0),
        _ => None,
    }
}

/// `[A-Za-z][A-Za-z0-9_-]*` (D28).
pub(crate) fn valid_name(s: &str) -> bool {
    let mut chars = s.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic())
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// Byte ranges of slot tokens inside one pattern word, for decorations.
pub(super) fn slot_spans(text: &str, slot: char) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut it = text.char_indices().peekable();
    while let Some((i, c)) = it.next() {
        if c == '\\' {
            it.next();
        } else if c == slot {
            match it.peek().copied() {
                Some((_, '0')) => {}
                Some((j, d)) if matches!(d, '1'..='9' | '#') => {
                    it.next();
                    out.push((i, j + d.len_utf8()));
                }
                _ => out.push((i, i + c.len_utf8())),
            }
        }
    }
    out
}

/// Slots referenced by attributes (plain or inside quoted values).
fn referenced(attrs: &[(String, AttrValue)]) -> Vec<u8> {
    let mut out = Vec::new();
    for (_, v) in attrs {
        match v {
            AttrValue::Slot(n) => out.push(*n),
            AttrValue::Quoted(parts) => {
                out.extend(parts.iter().filter_map(|p| if let QPart::Slot(n) = p { Some(*n) } else { None }));
            }
            AttrValue::Bare(_) => {}
        }
    }
    out
}

/// Content without bare slot tokens (D22): every slot not used by an attribute, in number
/// order. Block rules have none (their body is the content, D33).
fn content_default(where_: Where, available: &[u8], attrs: &[(String, AttrValue)]) -> Vec<u8> {
    if where_ == Where::Block {
        return Vec::new();
    }
    let used = referenced(attrs);
    // The digit slot (0) is never content: `1.` is not part of a list item's text.
    let mut v: Vec<u8> = available.iter().copied().filter(|n| *n != 0 && !used.contains(n)).collect();
    v.sort_unstable();
    v.dedup();
    v
}

#[cfg(feature = "re")]
fn regex_groups(rule: &Rule) -> Option<u8> {
    rule.regex.as_ref().map(|re| re.captures_len().saturating_sub(1).min(9) as u8)
}

#[cfg(not(feature = "re"))]
fn regex_groups(_rule: &Rule) -> Option<u8> {
    None
}

/// The slot numbers a compiled rule may refer to.
pub(crate) fn rule_slots(rule: &Rule) -> Vec<u8> {
    match regex_groups(rule) {
        Some(g) => (1..=g).collect(),
        None => rule.pattern.slots(),
    }
}

/// The content a rule gets when it lists no bare slot tokens (D22); `fmt` writes bare
/// slot tokens only when the rule's content differs from this.
pub(crate) fn default_content(rule: &Rule) -> Vec<u8> {
    content_default(rule.where_, &rule_slots(rule), &rule.attrs)
}

#[cfg(feature = "re")]
fn attach_regex(d: &mut Draft, src: &str) -> Result<(), String> {
    let re = regex_lite::Regex::new(src).map_err(|e| {
        format!("invalid regex: {}", e.to_string().split_whitespace().collect::<Vec<_>>().join(" "))
    })?;
    d.re_groups = Some(re.captures_len().saturating_sub(1).min(9) as u8);
    d.regex = Some(re);
    Ok(())
}

#[cfg(not(feature = "re"))]
fn attach_regex(_d: &mut Draft, _src: &str) -> Result<(), String> {
    Err("regex rules are disabled".to_string())
}

/// Quoted attribute value with slot interpolation (D23).
fn quoted_parts(s: &str, slot: char, available: &[u8], pos: Pos, ld: &mut Vec<LDiag>) -> Vec<QPart> {
    let mut parts = Vec::new();
    let mut lit = String::new();
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == slot {
            if let Some(d @ ('1'..='9' | '#')) = chars.peek().copied() {
                chars.next();
                let n = if d == '#' { 0 } else { d as u8 - b'0' };
                if !lit.is_empty() {
                    parts.push(QPart::Lit(std::mem::take(&mut lit)));
                }
                if available.contains(&n) {
                    parts.push(QPart::Slot(n));
                } else if n == 0 {
                    warn(ld, pos, "no digit slot in pattern");
                } else {
                    warn(ld, pos, format!("slot {n} not in pattern"));
                }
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

/// One `name=value` attribute (D22, D23, D25, D43).
fn attr(d: &mut Draft, name: &str, value: &str, slot: char, available: &[u8], pos: Pos, ld: &mut Vec<LDiag>) {
    if !safety::attr_name_allowed(name) {
        warn(ld, pos, format!("attribute '{name}' is not allowed"));
        return;
    }
    let v = if value.starts_with('"') {
        AttrValue::Quoted(quoted_parts(&lex::unquote(value), slot, available, pos, ld))
    } else if let Some(n) = slot_ref(value, slot) {
        if !available.contains(&n) {
            warn(
                ld,
                pos,
                if n == 0 {
                    "no digit slot in pattern".to_string()
                } else {
                    format!("slot {n} not in pattern")
                },
            );
            return;
        }
        AttrValue::Slot(n)
    } else {
        AttrValue::Bare(value.to_string())
    };
    d.attrs.push((name.to_string(), v));
}

/// CSS declarations and style words from a `{ }` block or a `style` key (D41, D42, D275),
/// kept as written; `finish` expands the words.
fn css(d: &mut Draft, text: &str, pos: Pos, ld: &mut Vec<LDiag>) {
    d.style_pos.get_or_insert(pos);
    let style = d.style.get_or_insert_with(Vec::new);
    for decl in safety::split_css_decls(text) {
        if safety::css_decl_safe(&decl) {
            style.push(decl);
        } else {
            warn(ld, pos, format!("unsafe css dropped: '{decl}'"));
        }
    }
}

fn input_kind(d: &mut Draft, kind: &str, pos: Pos, ld: &mut Vec<LDiag>) {
    let k = match kind {
        "checkbox" => InputKind::Checkbox,
        "radio" => InputKind::Radio,
        "text" => InputKind::Text,
        _ => {
            warn(ld, pos, format!("invalid value for 'input': '{kind}'"));
            return;
        }
    };
    d.modifiers.input = Some((k, false));
}

fn joined(toks: &[Ot<'_>]) -> String {
    toks.iter().map(|t| t.text).collect::<Vec<_>>().join(" ")
}

/// Applies the modifier at `toks[i]`; returns the number of tokens used (0: not a modifier).
fn modifier(
    d: &mut Draft,
    toks: &[Ot<'_>],
    i: usize,
    full: bool,
    pos: Pos,
    ld: &mut Vec<LDiag>,
    decos: &mut Decos,
) -> usize {
    let Some(t) = toks.get(i) else { return 0 };
    let next = toks.get(i + 1);
    let used = match t.text {
        "verbatim" => {
            d.modifiers.verbatim = true;
            1
        }
        "keep" => {
            d.modifiers.keep = true;
            1
        }
        "bound" => {
            d.modifiers.bound = true;
            1
        }
        "url" => {
            d.modifiers.url = true;
            1
        }
        "nest" => {
            d.modifiers.nest = true;
            1
        }
        "group" => {
            if let Some(v) = next {
                d.modifiers.group = Some(v.text.to_string());
                2
            } else {
                warn(ld, pos, "invalid value for 'group': ''");
                1
            }
        }
        "split" => {
            let sep = next.map(|t| lex::unquote(t.text));
            match (sep, toks.get(i + 2)) {
                (Some(sep), Some(piece)) if !sep.is_empty() => {
                    d.modifiers.split = Some((sep, piece.text.to_string()));
                    3
                }
                _ => {
                    let n = toks.len().saturating_sub(i + 1).min(2);
                    let shown = joined(toks.get(i + 1..i + 1 + n).unwrap_or(&[]));
                    warn(ld, pos, format!("invalid value for 'split': '{shown}'"));
                    1 + n
                }
            }
        }
        "key" => {
            // A keyboard shortcut for the editor (D122).
            match next.map(|n| (n.text, super::super::shortcut(n.text))) {
                Some((_, Some(k))) => {
                    d.editor.key = Some(k);
                    2
                }
                Some((text, None)) => {
                    warn(ld, pos, format!("invalid value for 'key': '{text}'"));
                    2
                }
                None => {
                    warn(ld, pos, "invalid value for 'key': ''");
                    1
                }
            }
        }
        "fold" => {
            let level = next
                .filter(|n| !n.text.is_empty() && n.text.bytes().all(|b| b.is_ascii_digit()))
                .and_then(|n| n.text.parse::<u8>().ok());
            d.modifiers.fold = Some(level);
            if level.is_some() {
                2
            } else {
                1
            }
        }
        "input" if full => {
            if let Some(k) = next {
                input_kind(d, k.text, pos, ld);
                let checked = toks.get(i + 2).is_some_and(|c| c.text == "checked");
                if checked {
                    if let Some((_, c)) = d.modifiers.input.as_mut() {
                        *c = true;
                    }
                    3
                } else {
                    2
                }
            } else {
                warn(ld, pos, "invalid value for 'input': ''");
                1
            }
        }
        _ => 0,
    };
    for t in toks.get(i..i + used).unwrap_or(&[]) {
        decos.push((t.span, "self-rb-modifier"));
    }
    used
}

/// Everything after the target: attributes, bare slot tokens and, in short form,
/// modifiers, the `{ css }` block and `as NAME` (D11, D22).
#[allow(clippy::too_many_arguments)]
fn out_tokens(
    d: &mut Draft,
    toks: &[Ot<'_>],
    slot: char,
    short: bool,
    rule_pos: Pos,
    line_pos: Pos,
    ld: &mut Vec<LDiag>,
    decos: &mut Decos,
) {
    let available = d.available();
    let mut checked = false;
    let mut i = 0;
    while let Some(t) = toks.get(i) {
        let s = t.text;
        i += 1;
        if let Some(n) = slot_ref(s, slot) {
            if available.contains(&n) {
                d.bare.push(n);
                decos.push((t.span, "self-rb-slot"));
            } else {
                warn(ld, rule_pos, format!("slot {n} not in pattern"));
            }
            continue;
        }
        if short {
            if s.starts_with('{') {
                let inner = s.strip_prefix('{').unwrap_or(s);
                let inner = inner.strip_suffix('}').unwrap_or(inner);
                css(d, inner, line_pos, ld);
                decos.push((t.span, "self-rb-style"));
                continue;
            }
            if s == "as" {
                decos.push((t.span, "self-rb-modifier"));
                match toks.get(i) {
                    Some(n) => {
                        i += 1;
                        decos.push((n.span, "self-rb-modifier"));
                        if valid_name(n.text) {
                            d.name = Some(n.text.to_string());
                        } else {
                            warn(ld, line_pos, format!("invalid rule name '{}'", n.text));
                        }
                    }
                    None => warn(ld, line_pos, "invalid rule name ''"),
                }
                continue;
            }
            if s == "checked" {
                checked = true;
                decos.push((t.span, "self-rb-modifier"));
                continue;
            }
            if let Some(kind) = s.strip_prefix("input=") {
                input_kind(d, kind, line_pos, ld);
                decos.push((t.span, "self-rb-modifier"));
                continue;
            }
            let used = modifier(d, toks, i - 1, false, line_pos, ld, decos);
            if used > 0 {
                i = i - 1 + used;
                continue;
            }
        }
        if let Some((name, value)) = s.split_once('=').filter(|(n, _)| !n.is_empty() && !n.starts_with('"')) {
            attr(d, name, value, slot, &available, rule_pos, ld);
            decos.push((t.span, "self-rb-attr"));
            continue;
        }
        warn(ld, line_pos, format!("unknown modifier '{s}'"));
    }
    if checked {
        match d.modifiers.input.as_mut() {
            Some((_, c)) => *c = true,
            None => warn(ld, line_pos, "unknown modifier 'checked'"),
        }
    }
}

/// Splits on commas outside double quotes.
fn split_commas(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut start = 0;
    let mut in_quote = false;
    for (i, c) in s.char_indices() {
        match c {
            '"' => in_quote = !in_quote,
            ',' if !in_quote => {
                out.push(s.get(start..i).unwrap_or(""));
                start = i + 1;
            }
            _ => {}
        }
    }
    out.push(s.get(start..).unwrap_or(""));
    out
}

/// Full-form `editor` hints (D20).
fn editor(d: &mut Draft, value: &str, pos: Pos, ld: &mut Vec<LDiag>) {
    for part in split_commas(value) {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        let (k, v) = match part.find(lex::is_ws) {
            Some(i) => (part.get(..i).unwrap_or(""), part.get(i..).unwrap_or("").trim()),
            None => (part, ""),
        };
        match (k, v.is_empty()) {
            ("colour" | "color", false) => d.editor.colour = Some(v.to_string()),
            ("icon", false) => d.editor.icon = Some(lex::unquote(v)),
            ("bold", true) => d.editor.bold = true,
            ("italic", true) => d.editor.italic = true,
            ("hide", true) => d.editor.hide = true,
            ("key", false) => match super::super::shortcut(v) {
                Some(k) => d.editor.key = Some(k),
                None => warn(ld, pos, format!("invalid value for 'key': '{v}'")),
            },
            _ => warn(ld, pos, format!("unknown editor hint '{part}'")),
        }
    }
}

fn ots<'a>(lc: &LineCtx<'a>, lx: &Lexed) -> Vec<Ot<'a>> {
    lx.toks.iter().map(|t| Ot { text: t.text(lc.text), span: lc.span(t.start, t.end) }).collect()
}

fn pattern_decos(lc: &LineCtx<'_>, toks: &[lex::Tok], slot: char, decos: &mut Decos) {
    if let (Some(a), Some(b)) = (toks.first(), toks.last()) {
        decos.push((lc.span(a.start, b.end), "self-rb-pattern"));
    }
    for t in toks {
        for (s, e) in slot_spans(t.text(lc.text), slot) {
            decos.push((lc.span(t.start + s, t.start + e), "self-rb-slot"));
        }
    }
}

impl Compiler<'_, '_> {
    fn emit(&mut self, fr: &Frame<'_>, ld: Vec<LDiag>) {
        for l in ld {
            self.diag(fr.file.as_ref(), l.severity, l.pos, l.msg);
        }
    }

    fn emit_sorted(&mut self, fr: &Frame<'_>, mut ld: Vec<LDiag>) {
        ld.sort_by_key(|l| (l.pos.line, l.pos.col));
        self.emit(fr, ld);
    }

    /// Target resolution (D44, D48, D66.3). The warning is emitted later, for active rules.
    fn resolve_target(&self, name: &str) -> (TargetKind, Option<String>) {
        match name {
            "hidden" => return (TargetKind::Hidden, None),
            "text" => return (TargetKind::Text, None),
            _ => {}
        }
        if self.opts.plugins.is_some_and(|r| r.get(name).is_some()) {
            return (TargetKind::Plugin, None);
        }
        if self.opts.external_plugins.iter().any(|n| n == name) {
            return (TargetKind::External, None);
        }
        match safety::check_element(name, self.opts.unsafe_html) {
            ElementCheck::Allowed => (TargetKind::Element, None),
            ElementCheck::Refused => (TargetKind::Unknown, Some(format!("target '{name}' is not allowed"))),
            ElementCheck::Unknown => (TargetKind::Unknown, Some(format!("unknown target '{name}'"))),
        }
    }

    /// Gives the draft an id and adds it to the table and its scope (D28, D41).
    fn add_rule(&mut self, fr: &Frame<'_>, mut d: Draft, pos: Pos) -> RuleId {
        let id = self.rules.len() as RuleId + 1;
        // `url` widens one-word slots (D141): it means nothing elsewhere.
        if d.modifiers.url && (d.where_ != Where::Word || d.pattern.slots().is_empty()) {
            d.modifiers.url = false;
            self.diag(fr.file.as_ref(), Severity::Warning, pos, "url needs a word rule with a slot");
        }
        let content =
            if d.bare.is_empty() { content_default(d.where_, &d.available(), &d.attrs) } else { d.bare };
        let style_class = d.style.as_ref().map(|_| d.name.clone().unwrap_or_else(|| format!("self-r{id}")));
        let style_pos = d.style_pos;
        let (tkind, target_warning) = self.resolve_target(&d.target);
        if let Some(n) = &d.name {
            let mut dup = false;
            for r in &mut self.rules {
                if r.name.as_deref() == Some(n.as_str()) {
                    dup = true;
                    r.name = None;
                    if r.style_class.as_deref() == Some(n.as_str()) {
                        r.style_class = Some(format!("self-r{}", r.id));
                    }
                }
            }
            if dup {
                self.diag(fr.file.as_ref(), Severity::Warning, pos, format!("duplicate rule name '{n}'"));
            }
        }
        self.rules.push(Rule {
            id,
            where_: d.where_,
            pattern: d.pattern,
            target: d.target,
            classes: d.classes,
            tkind,
            attrs: d.attrs,
            content,
            modifiers: d.modifiers,
            // Expanded once the palette is complete (`finish`, D275).
            style: Vec::new(),
            style_src: d.style.unwrap_or_default(),
            style_class,
            name: d.name,
            scope: fr.scope,
            origin: Origin { file: fr.key.clone(), line: pos.line, col: pos.col, level: fr.level },
            overridden_by: None,
            disabled_at: None,
            editor: d.editor,
            doc: d.doc,
            full_form: d.full_form,
            text: d.text,
            rewrite: d.rewrite,
            #[cfg(feature = "re")]
            regex: d.regex,
        });
        self.info.push(RuleInfo {
            pos,
            file: fr.file.clone(),
            target_warning,
            style_pos: style_pos.unwrap_or(pos),
        });
        self.declare(fr.scope, id);
        id
    }

    fn attach(&mut self, fr: &Frame<'_>, decos: Decos, id: RuleId) {
        for (s, c) in decos {
            self.deco(fr, s, c, Some(id));
        }
    }

    /// A short-form rule line (02 §1, D11, D19).
    pub(super) fn short_rule(&mut self, fr: &Frame<'_>, lc: LineCtx<'_>, lx: &Lexed, where_: Where) {
        if let Some((d, decos, pos)) = self.short_draft(fr, lc, lx, where_, 1) {
            let id = self.add_rule(fr, d, pos);
            self.attach(fr, decos, id);
        }
    }

    /// A `rewrite block` rule and its template lines (D255): a short-form block rule that is
    /// always `verbatim`, whose body the templates turn into its target's language.
    pub(super) fn rewrite_rule(&mut self, fr: &Frame<'_>, ff: &FullForm<'_>) {
        let head = ff.head;
        let lx = lex::lex(head.text, Track::AfterArrow);
        let Some(&kw) = lx.toks.first() else { return };
        let pos = head.pos(kw);
        if lx.text(head.text, 1) != "block" {
            let msg = "rewrite works on block rules: write rewrite block PATTERN -> TARGET";
            self.diag(fr.file.as_ref(), Severity::Error, pos, msg);
            return;
        }
        let Some((mut d, mut decos, pos)) = self.short_draft(fr, head, &lx, Where::Block, 2) else { return };
        let mut ld = Vec::new();
        if d.modifiers.keep {
            warn(&mut ld, pos, "keep has no effect on a rewrite");
            d.modifiers.keep = false;
        }
        d.modifiers.verbatim = true;
        // An engine plugin that reads its block from the source by span would never see the
        // rewritten text; only those that read the node's text say they take a rewrite.
        if self.resolve_target(&d.target).0 == TargetKind::Plugin
            && !self
                .opts
                .plugins
                .and_then(|r| r.get(&d.target))
                .is_some_and(crate::plugin::Plugin::reads_node_text)
        {
            let msg = format!("'{}' reads its block as written, so a rewrite cannot feed it", d.target);
            self.diag(fr.file.as_ref(), Severity::Error, pos, msg);
            return;
        }
        let parsed = super::rewrite::templates(&ff.keys, fr.slot);
        for (p, sev, msg) in parsed.diags {
            ld.push(LDiag { pos: p, severity: sev, msg });
        }
        decos.extend(parsed.decos);
        self.emit(fr, ld);
        let mut text = head.text.to_string();
        for k in &ff.keys {
            text.push('\n');
            text.push_str(k.text);
        }
        d.text = text;
        d.rewrite = Some(Box::new(parsed.rewrite));
        let id = self.add_rule(fr, d, pos);
        self.attach(fr, decos, id);
    }

    /// Builds the draft of a short-form rule whose pattern starts at token `pat_from`; the
    /// tokens before it are keywords. Diagnostics that stop the rule are emitted here.
    fn short_draft(
        &mut self,
        fr: &Frame<'_>,
        lc: LineCtx<'_>,
        lx: &Lexed,
        where_: Where,
        pat_from: usize,
    ) -> Option<(Draft, Decos, Pos)> {
        let &kw = lx.toks.first()?;
        let pos = lc.pos(kw);
        let Some(arrow) = lx.arrow else {
            self.diag(fr.file.as_ref(), Severity::Error, pos, "missing '->' in rule");
            return None;
        };
        let pat = lx.toks.get(pat_from..arrow).unwrap_or(&[]);
        if pat.is_empty() {
            self.diag(fr.file.as_ref(), Severity::Error, pos, "empty pattern");
            return None;
        }
        let out = ots(&lc, lx);
        let out = out.get(arrow + 1..).unwrap_or(&[]);
        let target_tok = out.first().filter(|t| !t.text.starts_with('{'));
        let target = target_tok.map(|t| split_target(t.text)).unwrap_or_default();
        if target.0.is_empty() {
            self.diag(fr.file.as_ref(), Severity::Error, pos, "missing target");
            return None;
        }
        let text = lex::join(lc.text, pat);
        let pattern = match pattern::compile(&text, where_, fr.slot) {
            Ok(p) => p,
            Err(msg) => {
                self.diag(fr.file.as_ref(), Severity::Error, pos, msg);
                return None;
            }
        };
        let mut d = Draft::new(where_, pattern, target, false);
        d.text = lc.text.to_string();
        let keywords = lx.toks.get(..pat_from.min(arrow)).unwrap_or(&[]);
        let mut decos: Decos =
            keywords.iter().map(|t| (lc.span(t.start, t.end), "self-rb-keyword")).collect();
        pattern_decos(&lc, pat, fr.slot, &mut decos);
        if let Some(a) = lx.toks.get(arrow) {
            decos.push((lc.span(a.start, a.end), "self-rb-arrow"));
        }
        if let Some(t) = target_tok {
            decos.push((t.span, "self-rb-target"));
        }
        let mut ld = Vec::new();
        out_tokens(&mut d, out.get(1..).unwrap_or(&[]), fr.slot, true, pos, pos, &mut ld, &mut decos);
        self.emit(fr, ld);
        Some((d, decos, pos))
    }

    /// A full-form rule: the `rule` line and its indented key lines (02 §5, D20, D66.13).
    pub(super) fn full_rule(&mut self, fr: &Frame<'_>, ff: &FullForm<'_>) {
        let head = ff.head;
        let hx = lex::lex(head.text, Track::Never);
        let Some(&kw) = hx.toks.first() else { return };
        let rule_pos = head.pos(kw);
        let mut ld = Vec::new();
        let mut decos: Decos = vec![(rule_pos.span, "self-rb-keyword")];
        if let Some(c) = hx.comment {
            decos.push((head.span(c, head.text.len()), "self-rb-comment"));
        }
        let rest = hx.toks.get(1..).unwrap_or(&[]);
        let name = if let (Some(a), Some(b)) = (rest.first(), rest.last()) {
            decos.push((head.span(a.start, b.end), "self-rb-modifier"));
            let n = lex::join(head.text, rest);
            if valid_name(&n) {
                Some(n)
            } else {
                warn(&mut ld, rule_pos, format!("invalid rule name '{n}'"));
                None
            }
        } else {
            None
        };

        let mut text = head.text.to_string();
        let mut where_v: Option<(String, Pos)> = None;
        let mut match_v: Option<(String, Pos)> = None;
        let mut re_v: Option<(String, Pos)> = None;
        let mut out_v: Option<(Vec<Ot<'_>>, Pos)> = None;
        let mut style_v: Vec<(String, Pos)> = Vec::new();
        let mut editor_v: Vec<(String, Pos)> = Vec::new();
        let mut doc_v: Vec<String> = Vec::new();
        let mut mods: Vec<(Vec<Ot<'_>>, Pos)> = Vec::new();
        for lc in &ff.keys {
            text.push('\n');
            text.push_str(lc.text);
            if lex::is_comment_line(lc.text) {
                let start = lc.text.len() - lc.text.trim_start_matches(lex::is_ws).len();
                decos.push((lc.span(start, lc.text.len()), "self-rb-comment"));
                continue;
            }
            let key = lc.text.trim_start_matches(lex::is_ws).split(lex::is_ws).next().unwrap_or("");
            let track = if matches!(key, "match" | "re") { Track::Never } else { Track::Always };
            let lx = lex::lex(lc.text, track);
            let Some(&kt) = lx.toks.first() else { continue };
            let kpos = lc.pos(kt);
            if let Some(c) = lx.comment {
                decos.push((lc.span(c, lc.text.len()), "self-rb-comment"));
            }
            let value = lx.rest(lc.text, 1).to_string();
            let value_toks = lx.toks.get(1..).unwrap_or(&[]);
            let value_span = match (value_toks.first(), value_toks.last()) {
                (Some(a), Some(b)) => Some(lc.span(a.start, b.end)),
                _ => None,
            };
            let known = matches!(
                key,
                "where"
                    | "match"
                    | "re"
                    | "out"
                    | "style"
                    | "editor"
                    | "doc"
                    | "verbatim"
                    | "keep"
                    | "bound"
                    | "url"
                    | "nest"
                    | "group"
                    | "split"
                    | "fold"
                    | "input"
                    | "key"
            );
            if !known {
                warn(&mut ld, kpos, format!("unknown key '{key}' in rule"));
                continue;
            }
            if !matches!(
                key,
                "verbatim" | "keep" | "bound" | "url" | "nest" | "group" | "split" | "fold" | "input" | "key"
            ) {
                decos.push((kpos.span, "self-rb-keyword"));
            }
            match key {
                "where" => {
                    if let Some(s) = value_span {
                        decos.push((s, "self-rb-keyword"));
                    }
                    where_v = Some((value, kpos));
                }
                "match" => {
                    pattern_decos(lc, value_toks, fr.slot, &mut decos);
                    match_v = Some((lex::join(lc.text, value_toks), kpos));
                }
                "re" => {
                    if let Some(s) = value_span {
                        decos.push((s, "self-rb-pattern"));
                    }
                    re_v = Some((value, kpos));
                }
                "out" => out_v = Some((ots(lc, &lx).get(1..).unwrap_or(&[]).to_vec(), kpos)),
                "style" => {
                    if let Some(s) = value_span {
                        decos.push((s, "self-rb-style"));
                    }
                    style_v.push((value, kpos));
                }
                "editor" => editor_v.push((value, kpos)),
                "doc" => doc_v.push(value),
                _ => mods.push((ots(lc, &lx), kpos)),
            }
        }

        let where_ = match &where_v {
            Some((w, p)) => {
                let parsed = Where::parse(w);
                if parsed.is_none() && !w.is_empty() {
                    warn(&mut ld, *p, format!("invalid value for 'where': '{w}'"));
                }
                parsed
            }
            None => None,
        };
        let target_tok =
            out_v.as_ref().and_then(|(o, _)| o.first().copied()).filter(|t| !t.text.starts_with('{'));
        let target = target_tok.map(|t| split_target(t.text)).filter(|t| !t.0.is_empty());
        let source = match (&match_v, &re_v) {
            (Some(m), None) if !m.0.is_empty() => Some((m, false)),
            (None, Some(r)) if !r.0.is_empty() => Some((r, true)),
            _ => None,
        };
        let (Some(where_), Some(target), Some(((src, src_pos), is_re))) = (where_, target, source) else {
            error(&mut ld, rule_pos, "incomplete rule");
            self.emit_sorted(fr, ld);
            return;
        };

        let mut d = if is_re {
            if !self.re_enabled {
                warn(&mut ld, rule_pos, "regex rules are disabled");
                self.emit_sorted(fr, ld);
                return;
            }
            if !matches!(where_, Where::Inline | Where::Line) {
                error(&mut ld, *src_pos, "regex rules need inline or line");
                self.emit_sorted(fr, ld);
                return;
            }
            let pat = Pattern {
                open: Vec::new(),
                close: Vec::new(),
                source: src.clone(),
                len: 0,
                slot_char: fr.slot,
            };
            let mut d = Draft::new(where_, pat, target, true);
            if let Err(msg) = attach_regex(&mut d, src) {
                error(&mut ld, *src_pos, msg);
                self.emit_sorted(fr, ld);
                return;
            }
            d
        } else {
            match pattern::compile(src, where_, fr.slot) {
                Ok(p) => Draft::new(where_, p, target, true),
                Err(msg) => {
                    error(&mut ld, *src_pos, msg);
                    self.emit_sorted(fr, ld);
                    return;
                }
            }
        };
        d.full_form = true;
        d.name = name;
        if let Some(t) = target_tok {
            decos.push((t.span, "self-rb-target"));
        }
        if let Some((o, p)) = &out_v {
            out_tokens(&mut d, o.get(1..).unwrap_or(&[]), fr.slot, false, rule_pos, *p, &mut ld, &mut decos);
        }
        for (toks, p) in &mods {
            let used = modifier(&mut d, toks, 0, true, *p, &mut ld, &mut decos).max(1);
            for t in toks.get(used..).unwrap_or(&[]) {
                warn(&mut ld, *p, format!("unknown modifier '{}'", t.text));
            }
        }
        if !style_v.is_empty() {
            d.style.get_or_insert_with(Vec::new);
            for (s, p) in &style_v {
                css(&mut d, s, *p, &mut ld);
            }
        }
        for (s, p) in &editor_v {
            editor(&mut d, s, *p, &mut ld);
        }
        if !doc_v.is_empty() {
            d.doc = Some(doc_v.join(" "));
        }
        d.text = text;
        self.emit_sorted(fr, ld);
        let id = self.add_rule(fr, d, rule_pos);
        self.attach(fr, decos, id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn helpers() {
        assert_eq!(
            split_target("li.task.done"),
            ("li".to_string(), vec!["task".to_string(), "done".to_string()])
        );
        assert_eq!(split_target(".x").0, "");
        assert_eq!(slot_ref("_2", '_'), Some(2));
        assert_eq!(slot_ref("$9", '$'), Some(9));
        assert_eq!(slot_ref("_0", '_'), None);
        assert_eq!(slot_ref("_12", '_'), None);
        assert!(valid_name("a-b_c1"));
        assert!(!valid_name("1a"));
        assert!(!valid_name(""));
        assert_eq!(slot_spans(r"\_a_1b_#_0_", '_'), vec![(3, 5), (6, 8), (10, 11)]);
        assert_eq!(
            split_commas(r#"colour red, icon ",", bold"#),
            vec!["colour red", r#" icon ",""#, " bold"]
        );
    }

    #[test]
    fn content_rules() {
        let attrs = vec![("href".to_string(), AttrValue::Slot(2))];
        assert_eq!(content_default(Where::Inline, &[1, 2], &attrs), vec![1]);
        assert_eq!(content_default(Where::Inline, &[2, 1], &[]), vec![1, 2]);
        assert_eq!(content_default(Where::Block, &[1], &[]), Vec::<u8>::new());
        let q =
            vec![("style".to_string(), AttrValue::Quoted(vec![QPart::Lit("c: ".into()), QPart::Slot(1)]))];
        assert_eq!(content_default(Where::Inline, &[1, 2], &q), vec![2]);
    }
}
