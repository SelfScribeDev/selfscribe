//! Short form <-> full form formatter (02 §5, 06 §4). Track A.
//!
//! Both forms compile to the same [`Rule`], so an editor can toggle between them. The
//! formatter writes from the compiled rule; [`convert_block`] rewrites a document's rules
//! block in place and leaves every other byte untouched.

use super::compile::{compile_rule_text, default_content};
use super::kernel;
use super::lex::{self, Track};
use super::{AttrValue, EditorHints, QPart, Rule, Where};
use crate::span::Span;

fn slot_token(slot: char, n: u8) -> String {
    if n == 0 {
        format!("{slot}#")
    } else {
        format!("{slot}{n}")
    }
}

fn attr_text(name: &str, v: &AttrValue, slot: char) -> String {
    match v {
        AttrValue::Slot(n) => format!("{name}={}", slot_token(slot, *n)),
        AttrValue::Bare(s) => format!("{name}={s}"),
        AttrValue::Quoted(parts) => {
            let mut raw = String::new();
            for p in parts {
                match p {
                    QPart::Lit(s) => raw.push_str(s),
                    QPart::Slot(n) => raw.push_str(&slot_token(slot, *n)),
                }
            }
            format!("{name}={}", lex::quote(&raw))
        }
    }
}

/// Target, attributes and (when needed) bare slot tokens: the `out` value (D20, D22).
fn out_text(rule: &Rule) -> String {
    let slot = rule.pattern.slot_char;
    let mut parts = vec![std::iter::once(rule.target.as_str())
        .chain(rule.classes.iter().map(String::as_str))
        .collect::<Vec<_>>()
        .join(".")];
    parts.extend(rule.attrs.iter().map(|(n, v)| attr_text(n, v, slot)));
    if rule.content != default_content(rule) {
        parts.extend(rule.content.iter().map(|n| slot_token(slot, *n)));
    }
    parts.join(" ")
}

/// Modifier words; `full` writes `input KIND` instead of `input=KIND`.
fn modifier_words(rule: &Rule, full: bool) -> Vec<String> {
    let m = &rule.modifiers;
    let mut out = Vec::new();
    if m.verbatim {
        out.push("verbatim".to_string());
    }
    if m.keep {
        out.push("keep".to_string());
    }
    if m.bound {
        out.push("bound".to_string());
    }
    if m.url {
        out.push("url".to_string());
    }
    if let Some(g) = &m.group {
        out.push(format!("group {g}"));
    }
    if m.nest {
        out.push("nest".to_string());
    }
    if let Some((sep, piece)) = &m.split {
        out.push(format!("split {} {piece}", lex::quote(sep)));
    }
    match m.fold {
        Some(Some(n)) => out.push(format!("fold {n}")),
        Some(None) => out.push("fold".to_string()),
        None => {}
    }
    if let Some((kind, checked)) = m.input {
        let sep = if full { ' ' } else { '=' };
        let mut s = format!("input{sep}{}", kind.as_str());
        if checked {
            s.push_str(" checked");
        }
        out.push(s);
    }
    if let Some(k) = &rule.editor.key {
        out.push(format!("key {k}"));
    }
    out
}

fn editor_text(e: &EditorHints) -> Option<String> {
    let mut parts = Vec::new();
    if let Some(c) = &e.colour {
        parts.push(format!("colour {c}"));
    }
    if let Some(i) = &e.icon {
        parts.push(format!("icon {}", lex::quote(i)));
    }
    if e.bold {
        parts.push("bold".to_string());
    }
    if e.italic {
        parts.push("italic".to_string());
    }
    if e.hide {
        parts.push("hide".to_string());
    }
    (!parts.is_empty()).then(|| parts.join(", "))
}

fn is_re(rule: &Rule) -> bool {
    rule.pattern.open.is_empty() && rule.pattern.close.is_empty()
}

fn key_line(key: &str, value: &str) -> String {
    if value.is_empty() {
        format!("  {key}")
    } else {
        format!("  {key:<8}{value}")
    }
}

/// Writes `rule` in full form (02 §5): a `rule [NAME]` line and indented key lines.
pub fn to_full(rule: &Rule) -> String {
    let mut lines = vec![match &rule.name {
        Some(n) => format!("rule {n}"),
        None => "rule".to_string(),
    }];
    lines.push(key_line("where", rule.where_.as_str()));
    lines.push(key_line(if is_re(rule) { "re" } else { "match" }, &rule.pattern.source));
    lines.push(key_line("out", &out_text(rule)));
    if rule.style_class.is_some() {
        lines.push(key_line("style", &rule.style_src.join("; ")));
    }
    if let Some(e) = editor_text(&rule.editor) {
        lines.push(key_line("editor", &e));
    }
    if let Some(d) = &rule.doc {
        lines.push(key_line("doc", d));
    }
    for m in modifier_words(rule, true) {
        match m.split_once(' ') {
            Some((k, v)) => lines.push(key_line(k, v)),
            None => lines.push(key_line(&m, "")),
        }
    }
    lines.join("\n")
}

/// Writes `rule` as one short-form line (02 §1), or `None` when the rule uses something
/// only the full form can say (`editor`, `doc`, `re`).
pub fn to_short(rule: &Rule) -> Option<String> {
    // A shortcut alone is a modifier (D122): the rule keeps its short form.
    let hints = EditorHints { key: None, ..rule.editor.clone() };
    if rule.doc.is_some() || hints != EditorHints::default() || is_re(rule) {
        return None;
    }
    let src = rule.pattern.source.as_str();
    let pattern = lex::words(src)
        .iter()
        .map(|t| if t.text(src) == "->" { r"\->" } else { t.text(src) })
        .collect::<Vec<_>>()
        .join(" ");
    let mut line = format!("{:<6}  {pattern}  -> {}", rule.where_.as_str(), out_text(rule));
    let mods = modifier_words(rule, false);
    if !mods.is_empty() {
        line.push_str("  ");
        line.push_str(&mods.join("  "));
    }
    if rule.style_class.is_some() {
        // What was written, words and all (D275).
        if rule.style_src.is_empty() {
            line.push_str("  { }");
        } else {
            line.push_str("  { ");
            line.push_str(&rule.style_src.join("; "));
            line.push_str(" }");
        }
    }
    if let Some(n) = &rule.name {
        line.push_str("  as ");
        line.push_str(n);
    }
    Some(line)
}

/// Rewrites the rules block of `source`, converting every short-form rule to full form
/// (`to_full`) or every full-form rule to short form. A rule that produces a diagnostic on
/// its own, or cannot be written in the other form, is left as written; comments on a
/// converted rule move to their own lines above it. Everything else is byte-identical.
pub fn convert_block(source: &str, to_full: bool) -> String {
    let split = kernel::split(source);
    let Some(block) = split.rules else { return source.to_string() };
    let lines: Vec<Span> = kernel::lines(source.get(block.start..block.end).unwrap_or(""))
        .map(|(s, _)| Span::new(block.start + s.start, block.start + s.end))
        .collect();
    let text = |s: Span| source.get(s.start..s.end).unwrap_or("");
    let mut edits: Vec<(Span, String)> = Vec::new();
    let mut slot = '_';
    let mut i = 0;
    while let Some(&ls) = lines.get(i) {
        let line = text(ls);
        i += 1;
        if lex::is_blank(line) || lex::is_comment_line(line) {
            continue;
        }
        let lx = lex::lex(line, Track::AfterArrow);
        let first = lx.text(line, 0);
        let nl = if source.get(ls.end..).is_some_and(|r| r.starts_with("\r\n")) { "\r\n" } else { "\n" };
        if first == "set" && lx.text(line, 1) == "slot" {
            let mut v = lx.rest(line, 2).chars();
            if let (Some(c), None) = (v.next(), v.next()) {
                if !c.is_whitespace() && !matches!(c, '\\' | '.' | '#') {
                    slot = c;
                }
            }
        } else if first == "rewrite" {
            // A rewrite's template lines are not rules, though they start with `line` (D255);
            // a rewrite has no full form, so it stays as written.
            while lines.get(i).is_some_and(|s| lex::is_indented(text(*s)) && !lex::is_blank(text(*s))) {
                i += 1;
            }
        } else if first == "palette" && lx.toks.len() == 1 {
            // A palette block's entries are not rules, even one named `line` (D129).
            while lines.get(i).is_some_and(|s| lex::is_indented(text(*s)) && !lex::is_blank(text(*s))) {
                i += 1;
            }
        } else if Where::parse(first).is_some() && to_full {
            if let Some(rule) = compile_rule_text(line, slot) {
                let mut out = comments_of(line, &lx, nl);
                out.push_str(&self::to_full(&rule).replace('\n', nl));
                edits.push((ls, out));
            }
        } else if first == "rule" {
            let start = i - 1;
            while lines.get(i).is_some_and(|s| lex::is_indented(text(*s)) && !lex::is_blank(text(*s))) {
                i += 1;
            }
            if to_full {
                continue;
            }
            let block_lines: Vec<&str> =
                lines.get(start..i).unwrap_or(&[]).iter().map(|s| text(*s)).collect();
            let Some(rule) = compile_rule_text(&block_lines.join("\n"), slot) else { continue };
            let Some(short) = to_short(&rule) else { continue };
            let mut out = String::new();
            for (k, l) in block_lines.iter().enumerate() {
                if k > 0 && lex::is_comment_line(l) {
                    out.push_str(l.trim_start_matches(lex::is_ws));
                    out.push_str(nl);
                } else {
                    let track = if k == 0 { Track::Never } else { Track::Always };
                    out.push_str(&comments_of(l, &lex::lex(l, track), nl));
                }
            }
            out.push_str(&short);
            let first_span = lines.get(start).copied().unwrap_or(ls);
            let last_span = lines.get(i - 1).copied().unwrap_or(ls);
            edits.push((Span::new(first_span.start, last_span.end), out));
        }
    }
    let mut out = String::with_capacity(source.len() + 64);
    let mut pos = 0;
    for (span, rep) in edits {
        out.push_str(source.get(pos..span.start).unwrap_or(""));
        out.push_str(&rep);
        pos = span.end;
    }
    out.push_str(source.get(pos..).unwrap_or(""));
    out
}

/// The trailing comment of a line as its own line (with terminator), or empty.
fn comments_of(line: &str, lx: &lex::Lexed, nl: &str) -> String {
    match lx.comment.and_then(|c| line.get(c..)) {
        Some(c) => format!("{}{nl}", c.trim_end()),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every rule shape from spec/02 and the templates (with their slot character).
    const SHORT: &[(&str, char)] = &[
        ("inline  **_**             -> strong", '_'),
        ("inline  *_*               -> em", '_'),
        ("inline  `_`               -> code            verbatim", '_'),
        ("inline  [_](_)            -> a href=_2", '_'),
        ("inline  ![_](_)           -> img alt=_1 src=_2", '_'),
        ("inline  :_:               -> emoji", '_'),
        ("inline  ~~_~~             -> del", '_'),
        ("line    # _               -> h1              fold 1", '_'),
        ("line    - _               -> li              group ul   nest", '_'),
        ("line    _#. _             -> li              group ol   nest", '_'),
        ("line    > _               -> p               group blockquote", '_'),
        ("line    | _ |             -> tr              group table  split \"|\" td", '_'),
        ("line    ---               -> hr", '_'),
        ("line    - [ ] _           -> li.task         group ul   input=checkbox", '_'),
        ("line    - [x] _           -> li.task.done    group ul   input=checkbox checked", '_'),
        ("line    // ! _            -> p.critical      { color: crimson; font-weight: 600 }", '_'),
        ("block   ``` _ ... ```     -> code lang=_1    verbatim", '_'),
        ("block   ``` mermaid ... ``` -> mermaid       verbatim", '_'),
        ("block   ::: spoiler _ ... ::: -> details summary=_1", '_'),
        ("block   <!-- ... -->      -> hidden          verbatim", '_'),
        ("block   $$ ... $$         -> math            verbatim", '_'),
        ("word    TODO:             -> span.todo       { color: orange; font-weight: 600 }", '_'),
        ("inline  [url]_[/url]      -> a href=_1 _1", '_'),
        ("inline  [color=_]_[/color] -> span style=\"color: _1\"      as colour", '_'),
        ("block   [quote=_] ... [/quote]   -> blockquote cite=_1", '_'),
        ("line    // ! _   -> p.critical   { color: crimson;    font-weight: 600 }  as critical", '_'),
        ("line    |--$|             -> hidden", '$'),
        ("inline  __$__             -> strong          bound", '$'),
        ("block   ~~~ $ ... ~~~     -> code lang=$1    verbatim", '$'),
        ("line    ? _        -> label  input=text", '_'),
        ("inline  {{_}}      -> var", '_'),
        ("inline  (_2:_1)  -> abbr title=_2", '_'),
        ("inline  \\->      -> span.arrow  keep", '_'),
        ("inline  <\\-_\\->  -> em", '_'),
        ("line    a\\ \\ b _    -> p.two", '_'),
        ("line  - _   -> doc      nest", '_'),
        ("line  ! _  -> p.a.b  class=\"c a\"  { color: red }", '_'),
        ("line  x _  -> p  { }", '_'),
        ("inline  <_>  -> span _1 _1", '_'),
        ("line  > _ | _  -> blockquote  cite=_2  _1", '_'),
        ("block  ::: _ ... :::  -> div  fold", '_'),
        ("inline  [_]    -> span  title=\"a  # \\\"q\\\" \\\\ _1\"", '_'),
        ("line  ! _ -> p rel=noopener data-x=\"\"", '_'),
    ];

    fn must(text: &str, slot: char) -> Rule {
        let r = compile_rule_text(text, slot);
        assert!(r.is_some(), "does not compile cleanly: {text}");
        r.unwrap()
    }

    fn assert_same(a: &Rule, b: &Rule, what: &str) {
        assert_eq!(a.where_, b.where_, "{what}");
        assert_eq!(a.pattern.open, b.pattern.open, "{what}");
        assert_eq!(a.pattern.close, b.pattern.close, "{what}");
        assert_eq!(a.pattern.len, b.pattern.len, "{what}");
        assert_eq!(a.pattern.slot_char, b.pattern.slot_char, "{what}");
        assert_eq!(a.target, b.target, "{what}");
        assert_eq!(a.classes, b.classes, "{what}");
        assert_eq!(a.attrs, b.attrs, "{what}");
        assert_eq!(a.content, b.content, "{what}");
        assert_eq!(a.modifiers, b.modifiers, "{what}");
        assert_eq!(a.style, b.style, "{what}");
        assert_eq!(a.style_class.is_some(), b.style_class.is_some(), "{what}");
        assert_eq!(a.name, b.name, "{what}");
        assert_eq!(a.editor, b.editor, "{what}");
        assert_eq!(a.doc, b.doc, "{what}");
    }

    #[test]
    fn short_full_short_round_trip() {
        for (line, slot) in SHORT {
            let a = must(line, *slot);
            let full = to_full(&a);
            let b = must(&full, *slot);
            assert!(b.full_form);
            assert_same(&a, &b, &full);
            let short = to_short(&b).unwrap();
            let c = must(&short, *slot);
            assert_same(&a, &c, &short);
        }
    }

    #[test]
    fn full_forms_round_trip() {
        let full = [
            "rule critical\n  where   line\n  match   // ! _\n  out     p.critical\n  style   color: crimson\n  style   font-weight: 600",
            "rule\n  where  inline\n  match  =_=\n  out    mark\n  keep\n  bound",
            "rule item\n  where  line\n  match  - _\n  out    li\n  group  ul\n  nest\n  input  checkbox checked",
            "rule\n  where  line\n  match  | _ |\n  out    tr\n  group  table\n  split  \"|\" td",
            "rule\n  where inline\n  match a -> b\n  out span",
            "rule\n  where  inline\n  match  **_**\n  out    strong\n  key    Mod+B",
        ];
        for f in full {
            let a = must(f, '_');
            let short = to_short(&a).unwrap();
            let b = must(&short, '_');
            assert_same(&a, &b, &short);
            let back = compile_rule_text(&to_full(&b), '_').unwrap();
            assert_same(&a, &back, f);
        }
    }

    #[test]
    fn exact_output() {
        let r =
            compile_rule_text("line  // ! _  -> p.critical  { color: crimson }  as critical", '_').unwrap();
        assert_eq!(
            to_full(&r),
            "rule critical\n  where   line\n  match   // ! _\n  out     p.critical\n  style   color: crimson"
        );
        assert_eq!(to_short(&r).unwrap(), "line    // ! _  -> p.critical  { color: crimson }  as critical");
        let r = compile_rule_text("inline [url]_[/url] -> a href=_1 _1", '_').unwrap();
        assert_eq!(to_short(&r).unwrap(), "inline  [url]_[/url]  -> a href=_1 _1");
        // A shortcut is a modifier: the rule stays short (D122).
        let r = compile_rule_text("line # _ -> h1 key ctrl+1", '_').unwrap();
        assert_eq!(to_short(&r).unwrap(), "line    # _  -> h1  key Mod+1");
        let r = compile_rule_text("inline [_](_) -> a href=_2 _1", '_').unwrap();
        assert_eq!(to_short(&r).unwrap(), "inline  [_](_)  -> a href=_2");
    }

    #[test]
    fn not_expressible_in_short_form() {
        let r =
            compile_rule_text("rule x\n  where line\n  match ! _\n  out p\n  doc Something", '_').unwrap();
        assert_eq!(to_short(&r), None);
        let r =
            compile_rule_text("rule\n  where line\n  match ! _\n  out p\n  editor  colour red, bold", '_')
                .unwrap();
        assert_eq!(to_short(&r), None);
        assert!(to_full(&r).contains("  editor  colour red, bold"));
        let back = compile_rule_text(&to_full(&r), '_').unwrap();
        assert_eq!(back.editor, r.editor);
    }

    #[test]
    fn convert_block_round_trip_keeps_everything_else() {
        let src = "~~~ selfscribe\r\n# heading\r\nuse markdown\r\nset slot $\r\nline  # $  -> h1  fold 1   # big\r\n\r\ninline  **$**  -> strong\r\nline  ! _  -> p  { url(x) }\r\nset title T\r\n~~~\r\n# Body\r\nline x -> y\r\n";
        let full = convert_block(src, true);
        assert!(full.contains("# big\r\nrule\r\n  where   line\r\n  match   # $\r\n"), "{full}");
        assert!(full.contains("line  ! _  -> p  { url(x) }"), "unsafe rule left as written");
        assert!(full.ends_with("set title T\r\n~~~\r\n# Body\r\nline x -> y\r\n"));
        assert!(full.starts_with("~~~ selfscribe\r\n# heading\r\nuse markdown\r\nset slot $\r\n"));
        let short = convert_block(&full, false);
        assert!(short.contains("# big\r\nline    # $  -> h1  fold 1\r\n"), "{short}");
        assert!(short.contains("inline  **$**  -> strong\r\n"));
        // Converting again is stable.
        assert_eq!(convert_block(&short, false), short);
        assert_eq!(convert_block(&convert_block(&short, true), false), short);
        // No rules block: unchanged.
        assert_eq!(convert_block("plain *text*", true), "plain *text*");
    }

    #[test]
    fn convert_full_form_with_comments() {
        let src = "~~~ selfscribe\nrule x  # named\n  where line\n  # inner\n  match ! _\n  out p\n~~~\n";
        let out = convert_block(src, false);
        assert_eq!(out, "~~~ selfscribe\n# named\n# inner\nline    ! _  -> p  as x\n~~~\n");
    }

    #[test]
    fn templates_convert_and_back() {
        for name in crate::templates::BUILTIN_NAMES {
            let src = crate::templates::builtin(name).unwrap();
            let opts = crate::ParseOptions::default();
            let a = super::super::compile_document(src, &opts);
            let full = convert_block(src, true);
            let b = super::super::compile_document(&full, &opts);
            let c = super::super::compile_document(&convert_block(&full, false), &opts);
            assert_eq!(a.table.rules.len(), b.table.rules.len(), "{name}");
            for ((x, y), z) in a.table.rules.iter().zip(&b.table.rules).zip(&c.table.rules) {
                assert_same(x, y, name);
                assert_same(x, z, name);
            }
        }
    }
}
