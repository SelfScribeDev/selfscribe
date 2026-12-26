//! Unit tests for the rules phase.

use std::collections::HashMap;

use super::fixture_tests::registry;
use crate::ast::{DecoKind, TargetKind};
use crate::options::{DefaultRules, Level, ParseOptions, Resolver};
use crate::plugin::Registry;
use crate::rules::{
    compile_document, AttrValue, Compiled, EditorHints, InputKind, PatElem, QPart, Rule, Where,
};
use crate::span::Span;

fn opts<'a>(reg: &'a Registry, resolver: Option<&'a dyn Resolver>) -> ParseOptions<'a> {
    ParseOptions { plugins: Some(reg), resolver, ..ParseOptions::default() }
}

/// Compiles `~~~ selfscribe\n{rules}\n~~~\nbody\n` (rule lines start at line 2).
fn compile(rules: &str) -> Compiled {
    let reg = registry();
    compile_document(&format!("~~~ selfscribe\n{rules}\n~~~\nbody\n"), &opts(&reg, None))
}

fn diags(c: &Compiled) -> Vec<String> {
    c.diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect()
}

fn d(rules: &str) -> Vec<String> {
    diags(&compile(rules))
}

fn rule(c: &Compiled, id: u32) -> &Rule {
    c.table.get(id).unwrap()
}

fn only(rules: &str) -> Rule {
    let c = compile(rules);
    assert_eq!(diags(&c), Vec::<String>::new(), "{rules}");
    assert_eq!(c.table.rules.len(), 1, "{rules}");
    c.table.rules.into_iter().next().unwrap()
}

fn lit(s: &str) -> PatElem {
    PatElem::Lit(s.to_string())
}

/// A resolver over an in-memory map of keys to file texts.
fn files(map: &[(&str, &str)]) -> HashMap<String, String> {
    map.iter().map(|(k, v)| ((*k).to_string(), (*v).to_string())).collect()
}

fn compile_with(main: &str, map: &HashMap<String, String>) -> Compiled {
    let reg = registry();
    let resolver = |k: &str| map.get(k).cloned();
    compile_document(main, &opts(&reg, Some(&resolver)))
}

// ----- short-form shapes (02 §1) -----

#[test]
fn inline_rule_basic() {
    let r = only("inline  **_**  -> strong");
    assert_eq!(r.where_, Where::Inline);
    assert_eq!(r.pattern.open, vec![lit("**"), PatElem::Slot(1), lit("**")]);
    assert_eq!(r.target, "strong");
    assert_eq!(r.tkind, TargetKind::Element);
    assert_eq!(r.content, vec![1]);
    assert_eq!(r.pattern.source, "**_**");
    assert_eq!(r.origin.line, 2);
    assert_eq!(r.origin.col, 1);
    assert_eq!(r.origin.level, Level::Document);
    assert_eq!(r.origin.file, "document.self");
    assert!(!r.full_form);
    assert_eq!(r.text, "inline  **_**  -> strong");
}

#[test]
fn link_and_image_attrs() {
    let r = only("inline  [_](_)  -> a href=_2");
    assert_eq!(r.attrs, vec![("href".to_string(), AttrValue::Slot(2))]);
    assert_eq!(r.content, vec![1]);
    let r = only("inline  ![_](_)  -> img alt=_1 src=_2");
    assert_eq!(r.content, Vec::<u8>::new());
}

#[test]
fn line_rule_modifiers() {
    let r = only("line  - [x] _  -> li.task.done  group ul  nest  input=checkbox checked");
    assert_eq!(r.classes, vec!["task", "done"]);
    assert_eq!(r.modifiers.group.as_deref(), Some("ul"));
    assert!(r.modifiers.nest);
    assert_eq!(r.modifiers.input, Some((InputKind::Checkbox, true)));
    let r = only("line  - _  -> li  checked  input=radio");
    assert_eq!(r.modifiers.input, Some((InputKind::Radio, true)));
    let r = only("line  # _  -> h1  fold 1");
    assert_eq!(r.modifiers.fold, Some(Some(1)));
    let r = only("line  # _  -> h1  fold");
    assert_eq!(r.modifiers.fold, Some(None));
    let r = only("line  | _ |  -> tr  group table  split \"|\" td");
    assert_eq!(r.modifiers.split, Some(("|".to_string(), "td".to_string())));
    let r = only("inline  `_`  -> code  verbatim keep bound");
    assert!(r.modifiers.verbatim && r.modifiers.keep && r.modifiers.bound);
    let r = only("line  ---  -> hr");
    assert_eq!(r.pattern.open, vec![lit("---")]);
    assert_eq!(r.content, Vec::<u8>::new());
    let r = only("line  _#. _  -> li  group ol  nest");
    assert_eq!(r.pattern.open, vec![PatElem::Digits, lit(". "), PatElem::Slot(1)]);
}

#[test]
fn block_and_word_rules() {
    let r = only("block  ``` _ ... ```  -> code lang=_1  verbatim");
    assert_eq!(r.pattern.open, vec![lit("```"), PatElem::OptWs, PatElem::Slot(1)]);
    assert_eq!(r.pattern.close, vec![lit("```")]);
    assert_eq!(r.content, Vec::<u8>::new());
    let r = only("block  ::: spoiler _ ... :::  -> details summary=_1");
    assert_eq!(r.attrs, vec![("summary".to_string(), AttrValue::Slot(1))]);
    let r = only("block  <!-- ... -->  -> hidden  verbatim");
    assert_eq!(r.tkind, TargetKind::Hidden);
    let r = only("word  TODO:  -> span.todo  { color: orange; font-weight: 600 }");
    assert_eq!(r.where_, Where::Word);
    assert_eq!(r.style, vec!["color: orange", "font-weight: 600"]);
    assert_eq!(r.style_class.as_deref(), Some("self-r1"));
}

#[test]
fn style_class_and_name_in_any_order() {
    let r = only("line  // ! _  -> p.critical  { color: crimson }  as critical");
    assert_eq!(r.name.as_deref(), Some("critical"));
    assert_eq!(r.style_class.as_deref(), Some("critical"));
    let r = only("line  // ! _  -> p  as crit  { color: red }  group x");
    assert_eq!(r.style_class.as_deref(), Some("crit"));
    assert_eq!(r.modifiers.group.as_deref(), Some("x"));
    let r = only("line  x _  -> p  {}");
    assert_eq!(r.style_class.as_deref(), Some("self-r1"));
    assert!(r.style.is_empty());
    let r = only("line  x _  -> p");
    assert_eq!(r.style_class, None);
}

#[test]
fn quoted_attributes_and_bare_slots() {
    let r = only(r#"inline  [c=_]_[/c]  -> span style="color: _1" data-c="_1!" title="a \"q\" \\ _0""#);
    assert_eq!(
        r.attrs,
        vec![
            ("style".to_string(), AttrValue::Quoted(vec![QPart::Lit("color: ".into()), QPart::Slot(1)])),
            ("data-c".to_string(), AttrValue::Quoted(vec![QPart::Slot(1), QPart::Lit("!".into())])),
            ("title".to_string(), AttrValue::Quoted(vec![QPart::Lit(r#"a "q" \ _0"#.into())])),
        ]
    );
    assert_eq!(r.content, vec![2]);
    let r = only("inline  [url]_[/url]  -> a href=_1 _1");
    assert_eq!(r.content, vec![1]);
    let r = only("inline  <_>  -> span rel=noopener alt=\"\" x=");
    assert_eq!(
        r.attrs,
        vec![
            ("rel".to_string(), AttrValue::Bare("noopener".into())),
            ("alt".to_string(), AttrValue::Quoted(vec![])),
            ("x".to_string(), AttrValue::Bare(String::new())),
        ]
    );
    let r = only("line  > _ | _  -> blockquote  cite=_2  _1");
    assert_eq!(r.content, vec![1]);
    let r = only("inline  (_2:_1)  -> abbr title=_2");
    assert_eq!(r.content, vec![1]);
}

#[test]
fn whitespace_collapse_and_escapes() {
    let r = only(r"line    a\ \ b   _    -> p.two");
    assert_eq!(r.pattern.source, r"a\ \ b _");
    assert_eq!(r.pattern.open, vec![lit("a  b "), PatElem::Slot(1)]);
    let r = only(r"inline  <\-_\->  -> em");
    assert_eq!(r.pattern.open, vec![lit("<-"), PatElem::Slot(1), lit("->")]);
    let r = only("inline\t*_*\t->\tem");
    assert_eq!(r.target, "em");
}

#[test]
fn set_slot_changes_following_rules() {
    let c = compile("set slot $\ninline  __$__  -> strong\ninline  [$]($)  -> a href=$2");
    assert!(c.diagnostics.is_empty());
    assert_eq!(rule(&c, 1).pattern.open, vec![lit("__"), PatElem::Slot(1), lit("__")]);
    assert_eq!(rule(&c, 2).attrs, vec![("href".to_string(), AttrValue::Slot(2))]);
    assert_eq!(rule(&c, 2).pattern.slot_char, '$');
}

#[test]
fn comments_in_rules_block() {
    let c = compile(
        "# full\n   # indented\nline  # _  -> h1   # heading\nline  // _  -> p.c  { color: #fee }   # c",
    );
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    assert_eq!(rule(&c, 1).pattern.open, vec![lit("# "), PatElem::Slot(1)]);
    assert_eq!(rule(&c, 2).style, vec!["color: #fee"]);
    assert_eq!(rule(&c, 1).origin.line, 4);
}

// ----- short-form diagnostics (D19, D25, D26, D43) -----

#[test]
fn malformed_lines() {
    assert_eq!(d("line  ? _"), ["error 2:1 missing '->' in rule"]);
    assert_eq!(d("line  -> p"), ["error 2:1 empty pattern"]);
    assert_eq!(d("line  ; _  ->"), ["error 2:1 missing target"]);
    assert_eq!(d("line  ; _  -> { color: red }"), ["error 2:1 missing target"]);
    assert_eq!(d("line  ; _  -> .x"), ["error 2:1 missing target"]);
    assert_eq!(d("frobnicate x"), ["error 2:1 unknown directive 'frobnicate'"]);
    assert_eq!(d("  frobnicate x"), ["error 2:3 unknown directive 'frobnicate'"]);
    assert_eq!(d("Inline *_* -> em"), ["error 2:1 unknown directive 'Inline'"]);
}

#[test]
fn pattern_errors_are_reported_at_the_rule() {
    assert_eq!(d("inline  _x_  -> em"), ["error 2:1 inline pattern must start and end with a literal"]);
    assert_eq!(d("inline  *__*  -> em"), ["error 2:1 adjacent slots in pattern"]);
    assert!(d("word  A_  -> b").is_empty());
    assert_eq!(d("word  _  -> b"), ["error 2:1 word pattern needs a literal"]);
    assert_eq!(d("word  #_/_/_  -> b"), ["error 2:1 word pattern has at most two slots"]);
    assert_eq!(d("block  <<< >>>  -> div"), ["error 2:1 block pattern needs '...'"]);
    assert_eq!(
        d("block  ... >>>  -> div"),
        ["error 2:1 block pattern needs an opening and a closing literal"]
    );
    assert_eq!(d("inline  (_1:_1)  -> i"), ["error 2:1 duplicate slot 1"]);
    assert_eq!(d("line  _9 _  -> i"), ["error 2:1 more than 9 slots in pattern"]);
    let long = format!("word  {}  -> b", "x".repeat(257));
    assert_eq!(d(&long), ["error 2:1 pattern longer than 256 characters"]);
    assert!(d(&format!("word  {}  -> b", "x".repeat(256))).is_empty());
    // A skipped rule gets no id.
    let c = compile("inline  _x_  -> em\ninline  *_*  -> em");
    assert_eq!(c.table.rules.len(), 1);
    assert_eq!(rule(&c, 1).origin.line, 3);
}

#[test]
fn out_part_warnings_in_written_order() {
    assert_eq!(d("line  ! _  -> p  shiny"), ["warning 2:1 unknown modifier 'shiny'"]);
    assert_eq!(
        d(r#"inline  [_](_)  -> a href=_2 onclick="x()" data-k=v Title=t"#),
        ["warning 2:1 attribute 'onclick' is not allowed", "warning 2:1 attribute 'Title' is not allowed"]
    );
    assert_eq!(
        d("inline  <_>  -> span title=_3 _2"),
        ["warning 2:1 slot 3 not in pattern", "warning 2:1 slot 2 not in pattern"]
    );
    let c = compile("inline  <_>  -> span title=_3 _2");
    assert_eq!(rule(&c, 1).content, vec![1]);
    assert!(rule(&c, 1).attrs.is_empty());
    assert_eq!(d(r#"inline  <_>  -> span title="a _4""#), ["warning 2:1 slot 4 not in pattern"]);
    assert_eq!(
        d("line  ! _  -> p  { color: red; background: url(x); ; @import \"y\" }"),
        [
            "warning 2:1 unsafe css dropped: 'background: url(x)'",
            "warning 2:1 unsafe css dropped: '@import \"y\"'"
        ]
    );
    assert_eq!(d("line  ! _  -> p  checked"), ["warning 2:1 unknown modifier 'checked'"]);
    assert_eq!(d("line  ! _  -> p  input=slider"), ["warning 2:1 invalid value for 'input': 'slider'"]);
    assert_eq!(d("line  ! _  -> p  group"), ["warning 2:1 invalid value for 'group': ''"]);
    assert_eq!(d("line  ! _  -> p  split \"|\""), ["warning 2:1 invalid value for 'split': '\"|\"'"]);
    assert_eq!(d("line  ! _  -> p  as 9x"), ["warning 2:1 invalid rule name '9x'"]);
    assert_eq!(d("line  ! _  -> p  as"), ["warning 2:1 invalid rule name ''"]);
}

#[test]
fn unsafe_css_still_gets_a_style_class() {
    let c = compile("line  ! _  -> p  { background: url(x) }");
    assert_eq!(rule(&c, 1).style_class.as_deref(), Some("self-r1"));
    assert!(rule(&c, 1).style.is_empty());
}

#[test]
fn css_with_hash_quotes_and_backslash() {
    let c = compile(r"line  ! _  -> p  { a: expression(1); b: x\9; c: 1<2; e: ok }");
    assert_eq!(rule(&c, 1).style, vec!["e: ok"]);
    assert_eq!(diags(&c).len(), 3);
}

// ----- targets (D43, D44, D48, D56, D66.3) -----

#[test]
fn target_kinds() {
    let reg = registry();
    let o = ParseOptions {
        plugins: Some(&reg),
        external_plugins: vec!["chart".to_string()],
        ..ParseOptions::default()
    };
    let c = compile_document(
        "~~~ selfscribe\ninline :_: -> emoji\nline ! _ -> chart\nline ? _ -> text\nline ; _ -> hidden\nline = _ -> p\n~~~\n",
        &o,
    );
    let kinds: Vec<TargetKind> = c.table.rules.iter().map(|r| r.tkind).collect();
    assert_eq!(
        kinds,
        vec![
            TargetKind::Plugin,
            TargetKind::External,
            TargetKind::Text,
            TargetKind::Hidden,
            TargetKind::Element
        ]
    );
    assert!(c.diagnostics.is_empty());
}

#[test]
fn target_warnings_after_all_rules_in_id_order() {
    assert_eq!(
        d("line  ! _  -> script\nline  ? _  -> iframe.x src=_1\ninline  %_%  -> blink\nline  x _  -> p  shiny"),
        [
            "warning 5:1 unknown modifier 'shiny'",
            "warning 2:1 target 'script' is not allowed",
            "warning 3:1 target 'iframe' is not allowed",
            "warning 4:1 unknown target 'blink'",
        ]
    );
    let c = compile("line  ! _  -> script");
    assert_eq!(rule(&c, 1).tkind, TargetKind::Unknown);
    let reg = registry();
    let o = ParseOptions { plugins: Some(&reg), unsafe_html: true, ..ParseOptions::default() };
    let c = compile_document("~~~ selfscribe\nline  ! _  -> script\n~~~\n", &o);
    assert!(c.diagnostics.is_empty());
    assert_eq!(rule(&c, 1).tkind, TargetKind::Element);
}

#[test]
fn overridden_or_disabled_unknown_targets_are_silent() {
    assert!(d("line  ~ _  -> shout\nline  ~ _  -> p").is_empty());
    assert!(d("line  ~ _  -> shout  as s\noff s").is_empty());
    // Replaced only inside a scope: still active in its own scope, so it warns.
    assert_eq!(d("line  ~ _  -> shout\nscope s\nline  ~ _  -> p"), ["warning 2:1 unknown target 'shout'"]);
}

// ----- full form (02 §5, D20, D66.13) -----

#[test]
fn full_form_rule() {
    let c = compile(
        "rule critical\n  where   line\n  match   // ! _\n  out     p.critical\n  style   color: crimson\n  style   font-weight: 600\n  editor  colour crimson, icon \"!\", bold, italic, hide\n  doc     Critical item,\n  doc     shows red\nrule\n  where inline\n  match *_*\n  out   em\ninline  **_**  -> strong",
    );
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let r = rule(&c, 1);
    assert!(r.full_form);
    assert_eq!(r.name.as_deref(), Some("critical"));
    assert_eq!(r.style, vec!["color: crimson", "font-weight: 600"]);
    assert_eq!(r.style_class.as_deref(), Some("critical"));
    assert_eq!(
        r.editor,
        EditorHints {
            colour: Some("crimson".into()),
            icon: Some("!".into()),
            bold: true,
            italic: true,
            hide: true,
            key: None
        }
    );
    assert_eq!(r.doc.as_deref(), Some("Critical item, shows red"));
    assert_eq!((r.origin.line, r.origin.col), (2, 1));
    assert!(r.text.starts_with("rule critical\n  where   line\n"));
    assert_eq!(rule(&c, 2).name, None);
    assert_eq!(rule(&c, 2).target, "em");
    assert_eq!(rule(&c, 3).target, "strong");
}

#[test]
fn full_form_modifiers() {
    let c = compile(
        "rule item\n  where  line\n  match  - _\n  out    li\n  group  ul\n  nest\n  input  checkbox checked\n  fold 2\n  verbatim\n  keep\n  bound\n  split  \",\" td",
    );
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let m = &rule(&c, 1).modifiers;
    assert_eq!(m.group.as_deref(), Some("ul"));
    assert!(m.nest && m.verbatim && m.keep && m.bound);
    assert_eq!(m.input, Some((InputKind::Checkbox, true)));
    assert_eq!(m.fold, Some(Some(2)));
    assert_eq!(m.split, Some((",".to_string(), "td".to_string())));
}

#[test]
fn keyboard_shortcuts() {
    use crate::rules::shortcut;
    assert_eq!(shortcut("Ctrl+B").as_deref(), Some("Mod+B"));
    assert_eq!(shortcut("cmd+shift+1").as_deref(), Some("Mod+Shift+1"));
    assert_eq!(shortcut("Shift+Alt+h").as_deref(), Some("Alt+Shift+H"));
    assert_eq!(shortcut("Option+pageup").as_deref(), Some("Alt+PageUp"));
    assert_eq!(shortcut("F5").as_deref(), Some("F5"));
    assert_eq!(shortcut("Mod+.").as_deref(), Some("Mod+."));
    for bad in ["B", "Shift+B", "Ctrl+", "Ctrl+Ctrl+B", "Hyper+B", "Ctrl+BB", "F25", "Ctrl++"] {
        assert_eq!(shortcut(bad), None, "{bad}");
    }
    // Short form, full form and the editor hint all give the same shortcut.
    let c = compile("inline  **_**  -> strong  key Ctrl+B\nrule\n  where  line\n  match  # _\n  out    h1\n  key    Ctrl+1\nrule\n  where  inline\n  match  ==_==\n  out    mark\n  editor bold, key alt+shift+h");
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let keys: Vec<Option<String>> =
        c.table.rules.iter().rev().take(3).map(|r| r.editor.key.clone()).collect();
    assert_eq!(
        keys,
        vec![Some("Alt+Shift+H".to_string()), Some("Mod+1".to_string()), Some("Mod+B".to_string())]
    );
    let c = compile("inline  **_**  -> strong  key Nonsense\ninline  ==_== -> mark key");
    assert_eq!(
        diags(&c),
        ["warning 2:1 invalid value for 'key': 'Nonsense'", "warning 3:1 invalid value for 'key': ''"]
    );
}

#[test]
fn full_form_diagnostics() {
    assert_eq!(d("rule\n  where  inline\n  match  =_="), ["error 2:1 incomplete rule"]);
    assert_eq!(d("rule\n  match  =_=\n  out em"), ["error 2:1 incomplete rule"]);
    assert_eq!(d("rule\n  where inline\n  out em"), ["error 2:1 incomplete rule"]);
    assert_eq!(d("rule\n  where inline\n  match *_*\n  re x\n  out em"), ["error 2:1 incomplete rule"]);
    assert_eq!(
        d("rule\n  where  inlin\n  match  =_=\n  out em"),
        ["error 2:1 incomplete rule", "warning 3:3 invalid value for 'where': 'inlin'"]
    );
    assert_eq!(
        d("rule\n  where  inline\n  match  ~_~\n  out    s\n  colour red\n  keep"),
        ["warning 6:3 unknown key 'colour' in rule"]
    );
    assert_eq!(
        d("rule\n  where inline\n  match _x_\n  out em"),
        ["error 4:3 inline pattern must start and end with a literal"]
    );
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p\n  input slider"),
        ["warning 6:3 invalid value for 'input': 'slider'"]
    );
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p verbatim"),
        ["warning 5:3 unknown modifier 'verbatim'"]
    );
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p\n  nest deep"),
        ["warning 6:3 unknown modifier 'deep'"]
    );
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p\n  style color: red; background: url(x)"),
        ["warning 6:3 unsafe css dropped: 'background: url(x)'"]
    );
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p onclick=x"),
        ["warning 2:1 attribute 'onclick' is not allowed"]
    );
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p\n  editor sparkle"),
        ["warning 6:3 unknown editor hint 'sparkle'"]
    );
    assert_eq!(d("rule 9\n  where line\n  match ! _\n  out p"), ["warning 2:1 invalid rule name '9'"]);
}

#[test]
fn full_form_ends_at_blank_or_unindented_line() {
    let c = compile("rule a\n  where line\n  match ! _\n  out p\n\n  where inline");
    assert_eq!(diags(&c), ["error 7:3 unknown directive 'where'"]);
    assert_eq!(c.table.rules.len(), 1);
    let c = compile("rule a\n  where line\n  # a comment\n  match ! _   # trailing\n  out p\nline ? _ -> p");
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    assert_eq!(c.table.rules.len(), 2);
    assert_eq!(rule(&c, 1).pattern.source, "! _");
}

#[test]
fn regex_rules_are_disabled_by_default() {
    assert_eq!(
        d("rule nums\n  where inline\n  re [0-9]+\n  out b\ninline *_* -> em"),
        ["warning 2:1 regex rules are disabled"]
    );
    let reg = registry();
    let o = ParseOptions { plugins: Some(&reg), allow_re: true, ..ParseOptions::default() };
    let c = compile_document("~~~ selfscribe\nrule\n  where inline\n  re [0-9]+\n  out b\n~~~\n", &o);
    if cfg!(feature = "re") {
        assert!(c.diagnostics.is_empty());
    } else {
        assert_eq!(diags(&c), ["warning 2:1 regex rules are disabled"]);
    }
}

#[cfg(feature = "re")]
#[test]
fn regex_rules_with_the_feature() {
    let reg = registry();
    let o = ParseOptions { plugins: Some(&reg), allow_re: true, ..ParseOptions::default() };
    let c = compile_document(
        "~~~ selfscribe\nrule\n  where inline\n  re ([a-z]+)@([a-z]+)\n  out a href=_2\nrule\n  where line\n  re (\n  out b\nrule\n  where block\n  re x\n  out b\n~~~\n",
        &o,
    );
    assert_eq!(diags(&c)[1], "error 12:3 regex rules need inline or line");
    assert!(diags(&c)[0].starts_with("error 8:3 invalid regex: "), "{:?}", diags(&c));
    let r = rule(&c, 1);
    assert!(r.regex.is_some());
    assert_eq!(r.content, vec![1]);
    assert!(r.pattern.open.is_empty() && r.pattern.len == 0);
    assert_eq!(r.pattern.source, "([a-z]+)@([a-z]+)");
}

// ----- settings (01 §2, D15, D19, D21) -----

#[test]
fn settings_values_and_validation() {
    let c = compile("set title  My  Doc\nset who World\nset indent 4\nset blanklines keep\nset rules hide\nset project off\nset slot $");
    assert!(c.diagnostics.is_empty());
    let s = &c.settings;
    assert_eq!(s.title.as_deref(), Some("My  Doc"));
    assert_eq!(s.indent, 4);
    assert!(s.blanklines_keep && s.rules_hide && s.project_off);
    assert_eq!(s.get("who"), Some("World"));
    assert_eq!(s.get("title"), Some("My  Doc"));
    assert_eq!(s.get("slot"), Some("$"));
    assert_eq!(
        d("set slot .\nset slot ab\nset slot \\\nset slot #\nset indent 0\nset indent 17\nset indent x\nset blanklines maybe\nset rules maybe\nset project nah"),
        [
            "warning 2:1 invalid value for 'slot': '.'",
            "warning 3:1 invalid value for 'slot': 'ab'",
            "warning 4:1 invalid value for 'slot': '\\'",
            "warning 5:1 invalid value for 'slot': '#'",
            "warning 6:1 invalid value for 'indent': '0'",
            "warning 7:1 invalid value for 'indent': '17'",
            "warning 8:1 invalid value for 'indent': 'x'",
            "warning 9:1 invalid value for 'blanklines': 'maybe'",
            "warning 10:1 invalid value for 'rules': 'maybe'",
            "warning 11:1 invalid value for 'project': 'nah'",
        ]
    );
    assert_eq!(d("set"), ["error 2:1 missing setting name"]);
    let c = compile("set x 1\nset y 2\nset x 3");
    assert_eq!(
        c.settings.values,
        vec![("x".to_string(), "3".to_string()), ("y".to_string(), "2".to_string())]
    );
}

#[test]
fn import_settings_leak_except_slot_and_title() {
    let map = files(&[(
        "base.self",
        "~~~ selfscribe\nset title Base\nset blanklines keep\nset colour red\nset slot $\nset size small\nset indent 3\n~~~\n",
    )]);
    let c = compile_with("~~~ selfscribe\nuse ./base.self\ninline  {{_}}  -> var\nset size big\n~~~\n", &map);
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    assert_eq!(c.settings.title, None);
    assert!(c.settings.blanklines_keep);
    assert_eq!(c.settings.indent, 3);
    assert_eq!(c.settings.get("colour"), Some("red"));
    assert_eq!(c.settings.get("size"), Some("big"));
    assert_eq!(c.settings.get("slot"), None);
    assert_eq!(rule(&c, 1).pattern.slot_char, '_');
}

// ----- imports (05 §1, D14-D18, D55, D67) -----

#[test]
fn imports_expand_in_place_and_override() {
    let map = files(&[(
        "base.self",
        "~~~ selfscribe\nline  // ! _  -> p.base\nline  // ~ _  -> p.base2\n~~~\nbody ignored\n",
    )]);
    let c = compile_with(
        "~~~ selfscribe\nline  // ! _  -> p.mine\nuse ./base.self\nline  // ~ _  -> p.mine2\n~~~\n",
        &map,
    );
    assert!(c.diagnostics.is_empty());
    assert_eq!(c.table.rules.len(), 4);
    assert_eq!(rule(&c, 1).overridden_by, Some(2));
    assert_eq!(rule(&c, 3).overridden_by, Some(4));
    assert_eq!(rule(&c, 2).origin.file, "base.self");
    assert_eq!(rule(&c, 2).origin.level, Level::Import);
    assert_eq!(rule(&c, 2).origin.line, 2);
    assert_eq!(c.table.scopes[0].line, vec![4, 2]);
    assert_eq!(c.imports.len(), 1);
    assert_eq!((c.imports[0].key.as_str(), c.imports[0].resolved), ("base.self", true));
}

#[test]
fn relative_keys_and_nested_imports() {
    let map = files(&[
        (
            "sub/a.self",
            "~~~ selfscribe\nuse ./b.self\nuse ../top.self\nuse /sub/c.self\ninline  =_=  -> mark\n~~~\n",
        ),
        ("sub/b.self", "~~~ selfscribe\ninline  +_+  -> ins\n~~~\n"),
        ("sub/c.self", "~~~ selfscribe\ninline  -_-  -> s\n~~~\n"),
        ("top.self", "~~~ selfscribe\ninline  ^_^  -> sup\n~~~\n"),
    ]);
    let c = compile_with("~~~ selfscribe\nuse ./sub/a.self\n~~~\n", &map);
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let files: Vec<&str> = c.table.rules.iter().map(|r| r.origin.file.as_str()).collect();
    assert_eq!(files, vec!["sub/b.self", "top.self", "sub/c.self", "sub/a.self"]);
    let keys: Vec<&str> = c.imports.iter().map(|r| r.key.as_str()).collect();
    assert_eq!(keys, vec!["sub/a.self", "sub/b.self", "top.self", "sub/c.self"]);
}

#[test]
fn import_errors() {
    let map = files(&[]);
    let c = compile_with(
        "~~~ selfscribe\nuse ./does-not-exist.self\nuse nosuchtemplate\nuse https://example.com/team.self\nuse\ninline  *_*  -> em\n~~~\n",
        &map,
    );
    assert_eq!(
        diags(&c),
        [
            "error 2:1 cannot resolve import './does-not-exist.self'",
            "error 3:1 unknown template 'nosuchtemplate'",
            "error 4:1 remote imports are disabled: 'https://example.com/team.self'",
            "error 5:1 missing import path",
        ]
    );
    // The relative path and the library name `lib:nosuchtemplate` (D72) were asked for.
    assert_eq!(c.imports.len(), 2);
    assert!(c.imports.iter().all(|i| !i.resolved));
    // Without a resolver every path is unresolved.
    let reg = registry();
    let c = compile_document("~~~ selfscribe\nuse x.self\n~~~\n", &opts(&reg, None));
    assert_eq!(diags(&c), ["error 2:1 cannot resolve import 'x.self'"]);
}

#[test]
fn remote_imports_when_allowed() {
    let map = files(&[("https://e.com/t.self", "~~~ selfscribe\ninline  =_=  -> mark\n~~~\n")]);
    let reg = registry();
    let resolver = |k: &str| map.get(k).cloned();
    let o = ParseOptions {
        plugins: Some(&reg),
        resolver: Some(&resolver),
        allow_remote: true,
        ..ParseOptions::default()
    };
    let c = compile_document("~~~ selfscribe\nuse https://e.com/t.self\n~~~\n", &o);
    assert!(c.diagnostics.is_empty());
    assert_eq!(rule(&c, 1).origin.file, "https://e.com/t.self");
}

#[test]
fn import_cycles_report_the_chain_in_the_offending_file() {
    let map = files(&[
        ("a.self", "~~~ selfscribe\nuse ./b.self\ninline  =_=  -> mark\n~~~\n"),
        ("b.self", "~~~ selfscribe\nuse ./a.self\ninline  +_+  -> ins\n~~~\n"),
        ("self.self", "~~~ selfscribe\nuse ./self.self\n~~~\n"),
    ]);
    let c = compile_with("~~~ selfscribe\nuse ./a.self\ninline  *_*  -> em\nuse ./self.self\n~~~\n", &map);
    assert_eq!(
        diags(&c),
        [
            "warning b.self:2:1 import cycle: a.self -> b.self -> a.self",
            "warning self.self:2:1 import cycle: self.self -> self.self"
        ]
    );
    assert_eq!(c.table.rules.len(), 3);
    // Importing the main document itself is a cycle too.
    let map = files(&[("x.self", "~~~ selfscribe\nuse ./document.self\n~~~\n")]);
    let c = compile_with("~~~ selfscribe\nuse ./x.self\n~~~\n", &map);
    assert_eq!(diags(&c), ["warning x.self:2:1 import cycle: document.self -> x.self -> document.self"]);
}

#[test]
fn diamonds_are_applied_twice() {
    let map = files(&[
        ("a.self", "~~~ selfscribe\nuse ./shared.self\n~~~\n"),
        ("b.self", "~~~ selfscribe\nuse ./shared.self\n~~~\n"),
        ("shared.self", "~~~ selfscribe\ninline  =_=  -> mark\n~~~\n"),
    ]);
    let c = compile_with("~~~ selfscribe\nuse ./a.self\nuse ./b.self\n~~~\n", &map);
    assert!(c.diagnostics.is_empty());
    assert_eq!(c.table.rules.len(), 2);
    assert_eq!(rule(&c, 1).overridden_by, Some(2));
    assert_eq!(c.imports.len(), 3);
}

#[test]
fn import_depth_limit() {
    let mut map = HashMap::new();
    for i in 0..70 {
        map.insert(
            format!("f{i}.self"),
            format!("~~~ selfscribe\nuse ./f{}.self\ninline  <{i}_{i}>  -> b\n~~~\n", i + 1),
        );
    }
    let c = compile_with("~~~ selfscribe\nuse ./f0.self\n~~~\n", &map);
    assert_eq!(diags(&c), ["warning f63.self:2:1 nesting deeper than 64 levels"]);
    assert_eq!(c.table.rules.len(), 64);
}

#[test]
fn builtin_templates_and_levels() {
    let c = compile("use plain\nuse workbook");
    assert_eq!(diags(&c), ["warning workbook:4:1 unknown target 'doc'"]);
    assert_eq!(rule(&c, 1).origin.file, "workbook");
    assert_eq!(rule(&c, 1).origin.level, Level::Builtin);
    let keys: Vec<(&str, Level, bool)> =
        c.imports.iter().map(|r| (r.key.as_str(), r.level, r.resolved)).collect();
    assert_eq!(keys, vec![("plain", Level::Builtin, true), ("workbook", Level::Builtin, true)]);
    // `form` pulls in `markdown`; its `scope form` does not leak into the importer.
    let c = compile("use form\ninline  %_%  -> b");
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let last = c.table.rules.last().unwrap();
    assert_eq!(last.scope, 0);
    let form = c.table.scope_by_name("form").unwrap();
    assert_eq!(c.table.scope(form).unwrap().line.len(), 3 + c.table.scopes[0].line.len());
}

#[test]
fn no_rules_block_means_markdown() {
    let reg = registry();
    let c = compile_document("# Title\n*x*\n", &opts(&reg, None));
    assert!(c.diagnostics.is_empty());
    assert_eq!(c.table.rules.len(), 40);
    assert!(c.table.rules.iter().all(|r| r.origin.file == "markdown" && r.origin.level == Level::Builtin));
    assert_eq!(c.body_start, 0);
    assert_eq!(c.rules_span, None);
    assert!(c.imports.is_empty());
    assert!(c.rules_decorations.is_empty());
    assert_eq!(c.settings.title, None);
}

#[test]
fn unclosed_rules_block() {
    let reg = registry();
    let c = compile_document("~~~ selfscribe\ninline  *_*  -> strong\n*a*\n", &opts(&reg, None));
    assert_eq!(diags(&c), ["warning 1:1 unclosed rules block"]);
    assert_eq!(c.table.rules.len(), 40);
    assert_eq!(c.body_start, 0);
    let c = compile_document("\u{feff}~~~ selfscribe\nx\n", &opts(&reg, None));
    assert_eq!(diags(&c), ["warning 1:1 unclosed rules block"]);
    assert_eq!(c.diagnostics[0].span, Span::new(3, 17));
    let map = files(&[("u.self", "\n~~~ selfscribe\ninline  *_*  -> strong\n")]);
    let c = compile_with("~~~ selfscribe\nuse ./u.self\n~~~\n", &map);
    assert_eq!(diags(&c), ["warning u.self:2:1 unclosed rules block"]);
    assert!(c.table.rules.is_empty());
}

#[test]
fn host_defaults_replace_markdown() {
    let map = files(&[("selfscribe.self", "~~~ selfscribe\nuse markdown\nline  ! _  -> p.alert\n~~~\n")]);
    let reg = registry();
    let resolver = |k: &str| map.get(k).cloned();
    let o = ParseOptions {
        plugins: Some(&reg),
        resolver: Some(&resolver),
        defaults: vec![
            DefaultRules { key: "selfscribe.self".into(), level: Level::Project },
            DefaultRules { key: "comments".into(), level: Level::Workbook },
            DefaultRules { key: "missing.self".into(), level: Level::Workbook },
        ],
        ..ParseOptions::default()
    };
    let c = compile_document("no rules block\n", &o);
    assert_eq!(diags(&c), ["error 1:1 cannot resolve import 'missing.self'"]);
    assert_eq!(c.table.rules.len(), 40 + 1 + 9);
    let alert = c.table.rules.iter().find(|r| r.target == "p" && r.classes == ["alert"]).unwrap();
    assert_eq!(alert.origin.level, Level::Project);
    assert_eq!(rule(&c, 1).origin.level, Level::Builtin);
    // `set project off` in the document's own block ignores the defaults.
    let c = compile_document("~~~ selfscribe\nset project off\ninline  =_=  -> mark\n~~~\n", &o);
    assert!(c.diagnostics.is_empty());
    assert_eq!(c.table.rules.len(), 1);
    assert!(c.settings.project_off);
    // A block without `set project off` gets the defaults first.
    let c = compile_document("~~~ selfscribe\ninline  =_=  -> mark\n~~~\n", &o);
    assert_eq!(c.table.rules.len(), 40 + 1 + 9 + 1);
    assert_eq!(c.table.rules.last().unwrap().origin.level, Level::Document);
}

// ----- overrides, off, names (02 §6, D13, D28) -----

#[test]
fn overrides_compare_compiled_shape() {
    let map = files(&[("base.self", "~~~ selfscribe\ninline  **_**  -> strong\n~~~\n")]);
    let c = compile_with(
        "~~~ selfscribe\nuse ./base.self\nset slot $\ninline  **$**  -> b\ninline  **$** -> i\n~~~\n",
        &map,
    );
    assert_eq!(rule(&c, 1).overridden_by, Some(2));
    assert_eq!(rule(&c, 2).overridden_by, Some(3));
    assert_eq!(c.table.scopes[0].inline, vec![3]);
    // Different WHERE: no override. Numbered slots in other order: same shape.
    let c = compile("line  =_=  -> p\ninline  =_=  -> mark\ninline  (_2:_1)  -> abbr\ninline  (_:_)  -> i");
    assert!(rule(&c, 1).is_active() && rule(&c, 2).is_active());
    assert_eq!(rule(&c, 3).overridden_by, Some(4));
}

#[test]
fn priority_order() {
    let c = compile("inline  *_*  -> em\ninline  **_**  -> strong\ninline  *_!  -> b\nword  TODO:  -> span\nline  - _  -> li\nblock  ``` _ ... ```  -> code");
    let t = &c.table.scopes[0];
    assert_eq!(t.inline, vec![4, 2, 3, 1]);
    assert_eq!(t.line, vec![5]);
    assert_eq!(t.block, vec![6]);
    assert!(t.declared);
    assert_eq!(t.name, None);
}

#[test]
fn off_by_name_pattern_and_where() {
    let c = compile("inline  *_*  -> em  as emph\ninline  **_**  -> strong\noff emph");
    assert!(c.diagnostics.is_empty());
    let r = rule(&c, 1);
    assert_eq!(r.disabled_at.as_ref().map(|o| o.line), Some(4));
    assert_eq!(c.table.scopes[0].inline, vec![2]);
    let c = compile("line  =_=  -> p.eq\ninline  =_=  -> mark\noff line =_=");
    assert!(rule(&c, 1).disabled_at.is_some() && rule(&c, 2).is_active());
    let c = compile("line  =_=  -> p.eq\ninline  =_=  -> mark\noff =_=\noff ~~_~~");
    assert_eq!(diags(&c), ["warning 5:1 off: no rule matches '~~_~~'"]);
    assert!(rule(&c, 1).disabled_at.is_some() && rule(&c, 2).disabled_at.is_some());
    let c = compile("block  ::: _ ... :::  -> div\noff ::: $ ... :::\nset slot $\noff ::: $ ... :::");
    assert_eq!(diags(&c), ["warning 3:1 off: no rule matches '::: $ ... :::'"]);
    assert!(rule(&c, 1).disabled_at.is_some());
    assert_eq!(d("off"), ["warning 2:1 off: no rule matches ''"]);
    assert_eq!(d("off  // ! _    # comment"), ["warning 2:1 off: no rule matches '// ! _'"]);
}

#[test]
fn off_only_reaches_earlier_rules() {
    let c = compile("inline  *_*  -> em\noff *_*\ninline  *_*  -> strong");
    assert!(c.diagnostics.is_empty());
    assert!(rule(&c, 1).disabled_at.is_some());
    assert!(rule(&c, 2).is_active());
    assert_eq!(c.table.scopes[0].inline, vec![2]);
}

#[test]
fn duplicate_names() {
    let c = compile("inline  *_*  -> em  as x  { color: red }\ninline  +_+  -> ins  as x\noff x");
    assert_eq!(diags(&c), ["warning 3:1 duplicate rule name 'x'"]);
    assert_eq!(rule(&c, 1).name, None);
    assert_eq!(rule(&c, 1).style_class.as_deref(), Some("self-r1"));
    assert!(rule(&c, 1).is_active());
    assert!(rule(&c, 2).disabled_at.is_some());
}

// ----- scopes (D7, D15, D37) -----

#[test]
fn named_scope_is_default_plus_own() {
    let c = compile("inline  *_*  -> em\ninline  **_**  -> strong\nscope loud\ninline  *_*  -> b\nline  ! _  -> p.alert\nscope\ninline  ~~_~~  -> del");
    assert!(c.diagnostics.is_empty());
    let loud = c.table.scope_by_name("loud").unwrap();
    assert_eq!(loud, 1);
    let t = c.table.scope(loud).unwrap();
    assert!(t.declared);
    assert_eq!(t.inline, vec![5, 2, 3]);
    assert_eq!(t.line, vec![4]);
    assert_eq!(c.table.scopes[0].inline, vec![5, 2, 1]);
    // The default rule replaced inside the scope stays active in the default scope.
    assert!(rule(&c, 1).is_active());
    assert_eq!(rule(&c, 3).scope, 1);
    assert_eq!(rule(&c, 5).scope, 0);
}

#[test]
fn scope_rule_beats_later_default_rule_with_same_pattern() {
    let c = compile("scope s\ninline  *_*  -> b\nscope\ninline  *_*  -> em");
    let s = c.table.scope(c.table.scope_by_name("s").unwrap()).unwrap();
    assert_eq!(s.inline, vec![1]);
    assert_eq!(c.table.scopes[0].inline, vec![2]);
}

#[test]
fn scope_without_rules_is_known_but_undeclared() {
    let c = compile("scope empty\nscope\ninline  *_*  -> em");
    let id = c.table.scope_by_name("empty").unwrap();
    assert!(!c.table.scope(id).unwrap().declared);
    assert_eq!(c.table.scope(id).unwrap().inline, vec![1]);
    assert_eq!(d("scope a b"), ["warning 2:1 invalid scope name 'a b'"]);
    assert_eq!(d("scope a.b"), ["warning 2:1 invalid scope name 'a.b'"]);
}

#[test]
fn off_per_scope_and_imports_into_scope() {
    let map = files(&[
        ("base.self", "~~~ selfscribe\ninline  **_**  -> strong\nscope extra\ninline  *_*  -> em\n~~~\n"),
        ("more.self", "~~~ selfscribe\ninline  ~~_~~  -> del\nscope\ninline  ==_==  -> mark\n~~~\n"),
    ]);
    let c = compile_with(
        "~~~ selfscribe\nuse ./base.self\nscope quiet\nuse ./more.self\noff  **_**\ninline  ++_++  -> ins\n~~~\n",
        &map,
    );
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let quiet = c.table.scope(c.table.scope_by_name("quiet").unwrap()).unwrap();
    let extra = c.table.scope(c.table.scope_by_name("extra").unwrap()).unwrap();
    // Rules from more.self's default scope (and after its bare `scope`) land in `quiet`.
    assert_eq!(rule(&c, 3).scope, c.table.scope_by_name("quiet").unwrap());
    assert_eq!(rule(&c, 4).scope, c.table.scope_by_name("quiet").unwrap());
    // After the `use`, the importer is still in `quiet`.
    assert_eq!(rule(&c, 5).scope, c.table.scope_by_name("quiet").unwrap());
    assert_eq!(quiet.inline, vec![5, 4, 3]);
    assert_eq!(extra.inline, vec![1, 2]);
    assert_eq!(c.table.scopes[0].inline, vec![1]);
    // `off` in a scope does not mark a default-scope rule as disabled.
    assert!(rule(&c, 1).is_active());
}

#[test]
fn off_and_override_inside_a_scope_mark_own_rules() {
    let c = compile(
        "scope s\ninline  *_*  -> em\ninline  *_*  -> b\ninline  +_+  -> ins  as plus\noff plus\noff x",
    );
    assert_eq!(diags(&c), ["warning 7:1 off: no rule matches 'x'"]);
    assert_eq!(rule(&c, 1).overridden_by, Some(2));
    assert!(rule(&c, 3).disabled_at.is_some());
    let s = c.table.scope(1).unwrap();
    assert_eq!(s.inline, vec![2]);
}

// ----- decorations, spans (D50) -----

#[test]
fn rules_block_decorations_and_spans() {
    let src = "~~~ selfscribe\n# c\nline  // ! _  -> p.x  href=_1  _1  nest  { color: red }  as n   # t\nset a b\n~~~\nbody\n";
    let reg = registry();
    let c = compile_document(src, &opts(&reg, None));
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    assert_eq!(c.rules_span, Some(Span::new(0, src.find("\nbody").unwrap())));
    assert_eq!(&src[c.body_start..], "body\n");
    let got: Vec<(&str, &str, Option<u32>)> = c
        .rules_decorations
        .iter()
        .map(|d| {
            assert_eq!(d.kind, DecoKind::Rules);
            (&src[d.span.start..d.span.end], d.class.as_str(), d.rule)
        })
        .collect();
    assert_eq!(
        got,
        vec![
            ("~~~ selfscribe", "self-rb-fence", None),
            ("# c", "self-rb-comment", None),
            ("line", "self-rb-keyword", Some(1)),
            ("// ! _", "self-rb-pattern", Some(1)),
            ("_", "self-rb-slot", Some(1)),
            ("->", "self-rb-arrow", Some(1)),
            ("p.x", "self-rb-target", Some(1)),
            ("href=_1", "self-rb-attr", Some(1)),
            ("_1", "self-rb-slot", Some(1)),
            ("nest", "self-rb-modifier", Some(1)),
            ("{ color: red }", "self-rb-style", Some(1)),
            ("as", "self-rb-modifier", Some(1)),
            ("n", "self-rb-modifier", Some(1)),
            ("# t", "self-rb-comment", None),
            ("set", "self-rb-keyword", None),
            ("a", "self-rb-attr", None),
            ("~~~", "self-rb-fence", None),
        ]
    );
    let sorted = c.rules_decorations.windows(2).all(|w| {
        w[0].span.start < w[1].span.start
            || (w[0].span.start == w[1].span.start && w[0].span.end >= w[1].span.end)
    });
    assert!(sorted);
}

#[test]
fn class_selectors_are_coloured_part_by_part() {
    let src = "~~~ selfscribe\nclass card:hover > p::after { content: \"x\" }\nclass tag { color: red }\n~~~\nbody\n";
    let reg = registry();
    let c = compile_document(src, &opts(&reg, None));
    assert!(c.diagnostics.is_empty(), "{:?}", diags(&c));
    let got: Vec<(&str, &str)> = c
        .rules_decorations
        .iter()
        .filter(|d| !d.class.ends_with("fence"))
        .map(|d| (&src[d.span.start..d.span.end], d.class.as_str()))
        .collect();
    assert_eq!(
        got,
        vec![
            ("class", "self-rb-keyword"),
            ("card", "self-rb-target"),
            (":hover", "self-rb-modifier"),
            (">", "self-rb-modifier"),
            ("p", "self-rb-target"),
            ("::after", "self-rb-modifier"),
            ("{ content: \"x\" }", "self-rb-style"),
            ("class", "self-rb-keyword"),
            ("tag", "self-rb-target"),
            ("{ color: red }", "self-rb-style"),
        ]
    );
}

#[test]
fn diagnostic_spans_point_at_the_first_token() {
    let src = "\n~~~ selfscribe\n   frob x\n~~~\n";
    let reg = registry();
    let c = compile_document(src, &opts(&reg, None));
    let dg = &c.diagnostics[0];
    assert_eq!((dg.line, dg.col), (3, 4));
    assert_eq!(&src[dg.span.start..dg.span.end], "frob");
    assert_eq!(dg.file, None);
}

#[test]
fn crlf_and_bom_rules_block() {
    let src = "\u{feff}~~~ selfscribe\r\ninline  *_*  -> em  { color: red }\r\nfrob\r\n~~~\r\nbody";
    let reg = registry();
    let c = compile_document(src, &opts(&reg, None));
    assert_eq!(diags(&c), ["error 3:1 unknown directive 'frob'"]);
    assert_eq!(rule(&c, 1).style, vec!["color: red"]);
    assert_eq!(rule(&c, 1).text, "inline  *_*  -> em  { color: red }");
    assert_eq!(&src[c.body_start..], "body");
}

// ----- robustness -----

#[test]
fn never_panics_on_generated_rule_lines() {
    const WORDS: &[&str] = &[
        "inline",
        "line",
        "block",
        "word",
        "rule",
        "use",
        "scope",
        "set",
        "off",
        "->",
        "\\->",
        "_",
        "_1",
        "_9",
        "_#",
        "_0",
        "$",
        "...",
        "{",
        "}",
        "{ a: b }",
        "\"",
        "\"x y\"",
        "#",
        "  #",
        "as",
        "x",
        "=",
        "a=",
        "=b",
        "href=_2",
        "input=",
        "input=text",
        "checked",
        "fold",
        "fold 300",
        "group",
        "split",
        "\\",
        "draw",
        "bar",
        "show",
        "drop",
        "drop 2",
        "\"x\"",
        "é",
        "\t",
        "  where",
        "  match",
        "  out",
        "  re",
        "  style",
        "  input",
        "  split \"",
        "slot",
        "indent",
        "~~~",
        "~~~ selfscribe",
        "\r",
        "*",
        "**",
    ];
    let mut seed: u64 = 0x2545_F491_4F6C_DD1D;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed
    };
    let reg = registry();
    let map = files(&[("a.self", "~~~ selfscribe\nuse ./a.self\n~~~\n")]);
    let resolver = |k: &str| map.get(k).cloned();
    let o = ParseOptions { plugins: Some(&reg), resolver: Some(&resolver), ..ParseOptions::default() };
    for _ in 0..3000 {
        let mut src = String::from("~~~ selfscribe\n");
        let lines = next() % 6 + 1;
        for _ in 0..lines {
            let n = next() % 8 + 1;
            for k in 0..n {
                if k > 0 {
                    src.push(if next() % 3 == 0 { '\t' } else { ' ' });
                    if next() % 4 == 0 {
                        src.push(' ');
                    }
                }
                src.push_str(WORDS[(next() % WORDS.len() as u64) as usize]);
            }
            src.push('\n');
        }
        src.push_str("~~~\nbody\n");
        let c = compile_document(&src, &o);
        for dg in &c.diagnostics {
            assert!(dg.span.end <= src.len() && dg.line >= 1 && dg.col >= 1, "{src:?}");
        }
        for r in &c.table.rules {
            assert!(r.content.iter().all(|n| (1..=9).contains(n)));
        }
        let _ = crate::rules::fmt::convert_block(&src, true);
        let _ = crate::rules::fmt::convert_block(&src, false);
    }
}

#[test]
fn compiling_markdown_is_fast() {
    let reg = registry();
    let o = opts(&reg, None);
    let start = std::time::Instant::now();
    for _ in 0..200 {
        let c = compile_document("plain text\n", &o);
        assert_eq!(c.table.rules.len(), 40);
    }
    eprintln!("markdown compile x200: {:?}", start.elapsed());
    // Generous even for unoptimised test builds: well under 10 ms per compile.
    assert!(start.elapsed().as_millis() < 2000, "{:?}", start.elapsed());
}

#[test]
fn a_palette_entry_says_when_it_loses_or_drops_a_shade() {
    // A rulebook used after the document's own entry replaces it: said at the document's line.
    let map = files(&[("colours.self", "~~~ selfscribe\npalette brand #c92a2a\n~~~\n")]);
    let c = compile_with("~~~ selfscribe\npalette brand #0b6e8a\nuse colours.self\n~~~\nbody\n", &map);
    let ds = diags(&c);
    assert!(
        ds.iter().any(|d| d.contains("2:") && d.contains("palette 'brand' is replaced by colours.self")),
        "{ds:?}"
    );
    // After the use line, the document's entry wins and nothing is said.
    let c = compile_with("~~~ selfscribe\nuse colours.self\npalette brand #0b6e8a\n~~~\nbody\n", &map);
    assert!(diags(&c).is_empty(), "{:?}", diags(&c));
    // Replacing an entry that had a dark shade without one: a hint.
    let ds = d("palette brand #0b6e8a dark #6cc8e0\npalette brand #c92a2a");
    assert!(ds.iter().any(|d| d.contains("replaces an entry with a dark shade")), "{ds:?}");
    assert!(d("palette brand #0b6e8a dark #6cc8e0\npalette brand #c92a2a dark #ff8787").is_empty());
}

#[test]
fn a_class_a_rulebook_already_uses_is_pointed_out() {
    let ds = d("use markdown\nclass task { color: red }");
    assert!(ds.iter().any(|d| d.contains("class 'task' is also on 'li.task' from markdown")), "{ds:?}");
    assert!(d("use markdown\nclass todo-line { color: red }").is_empty());
}

#[test]
fn class_selectors_take_pseudos_and_one_element() {
    let sel = |src: &str| -> Vec<String> {
        compile(src).table.classes.iter().map(|c| format!("{}{}", c.name, c.selector)).collect()
    };
    assert_eq!(
        sel("class crumb::after { content: \"x\" }\nclass crumb { color: red }\nclass card > p:nth-child(odd) { color: red }"),
        ["crumb::after", "crumb", "card > p:nth-child(odd)"]
    );
    assert_eq!(
        sel("class a:hover:first-child::marker { color: red }\nclass b li::before { color: red }"),
        ["a:hover:first-child::marker", "b li::before"]
    );
    // The same name and ending replaces; a different ending does not.
    assert_eq!(
        sel("class a h3 { color: red }\nclass a h4 { color: red }\nclass a h3 { color: blue }").len(),
        2
    );
    for bad in [
        "class a::after:hover { color: red }",
        "class a::before h3 { color: red }",
        "class a:focus { color: red }",
        "class a:nth-child(1;x) { color: red }",
        "class a:hover(1) { color: red }",
        "class a H3 { color: red }",
        "class a > { color: red }",
        "class a h3 p { color: red }",
        "class a .b { color: red }",
    ] {
        assert!(sel(bad).is_empty(), "{bad}");
        assert!(d(bad).iter().any(|m| m.contains("after the name only")), "{bad}: {:?}", d(bad));
    }
}

// ----- style words (D275) -----

#[test]
fn style_words_expand_with_the_whole_palette() {
    // The palette comes after the rule and still counts; `gold` is the palette's.
    let c = compile("line ! _ -> p { bold gold pill; letter-spacing: 1px }\nclass tag { chip warm }\npalette gold #b08d00\npalette warm #c2410c");
    assert_eq!(diags(&c), Vec::<String>::new());
    let r = rule(&c, 1);
    assert_eq!(
        r.style,
        ["font-weight: 700", "color: var(--gold)", "border-radius: 999px", "letter-spacing: 1px"]
    );
    // What was written stays, for the formatter.
    assert_eq!(r.style_src, ["bold gold pill", "letter-spacing: 1px"]);
    let class = c.table.classes.first().unwrap();
    assert!(class.style.iter().any(|d| d == "color: var(--warm)"), "{:?}", class.style);
    // Without the palette entry, gold is CSS's gold.
    assert_eq!(only("line ! _ -> p { gold }").style, ["color: gold"]);
    // The full form's style key takes words too.
    assert_eq!(
        only("rule\n  where line\n  match ! _\n  out p\n  style bold italic").style,
        ["font-weight: 700", "font-style: italic"]
    );
}

#[test]
fn style_word_problems_point_at_the_braces() {
    assert_eq!(d("line ! _ -> p  { blod }"), ["warning 2:1 unknown style word 'blod'; did you mean 'bold'?"]);
    assert_eq!(d("class x { size }"), ["warning 2:9 'size' needs a size, as in 'size 1.2em'"]);
    assert_eq!(
        d("rule\n  where line\n  match ! _\n  out p\n  style bold sunset"),
        ["warning 6:3 unknown style word 'sunset', and no colour of that name in the palette"]
    );
}
