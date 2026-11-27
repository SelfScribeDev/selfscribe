//! Body parser tests: node trees and spans for every behaviour, fixtures run end to end
//! through the test kit, robustness and performance.
#![allow(clippy::too_many_lines, clippy::needless_raw_string_hashes)]

use super::testkit::{
    body_offset, compile, diag_lines, doc, dump, fold_lines, html, normalise, parse_files, TEST_PLUGINS,
};
use crate::ast::{DecoKind, Document, FoldKind, MadeBy, Node, NodeKind, TargetKind};
use crate::options::ParseOptions;
use crate::span::Span;
use std::fmt::Write as _;

fn tree(rules: &str, body: &str) -> String {
    dump(&doc(rules, body).nodes)
}

/// Rules with the D35 examples.
const MD: &str = "inline **_** -> strong\ninline *_* -> em\ninline [_](_) -> a href=_2\ninline ![_](_) -> img alt=_1 src=_2\ninline `_` -> code verbatim";

// ---------------------------------------------------------------------------------------
// Fixtures, end to end through the test kit's mini compiler and renderer
// ---------------------------------------------------------------------------------------

fn fixture_dir() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../spec/conformance")
}

fn run_fixture(stem: &str) -> Result<(), String> {
    let dir = fixture_dir();
    let bytes = std::fs::read(dir.join(format!("{stem}.self"))).map_err(|e| e.to_string())?;
    let src = String::from_utf8_lossy(&bytes).into_owned();
    let base = dir.clone();
    let resolver = move |key: &str| -> Option<String> {
        if key.contains("://") || key.split('/').any(|s| s == "..") {
            return None;
        }
        std::fs::read_to_string(base.join(key)).ok()
    };
    let reg = super::testkit::registry();
    let path = format!("{stem}.self");
    let options = ParseOptions {
        path: path.clone(),
        resolver: Some(&resolver),
        plugins: Some(&reg),
        ..ParseOptions::default()
    };
    let (compiled, _) = compile(&src, &path, &TEST_PLUGINS);
    let d = super::parse_body(&src, compiled, &options);
    let mut errs = Vec::new();
    let expected = std::fs::read_to_string(dir.join(format!("{stem}.html"))).unwrap_or_default();
    if normalise(&expected) != normalise(&html(&d)) {
        errs.push(format!(
            "html\n  expected: {:?}\n  actual:   {:?}",
            normalise(&expected),
            normalise(&html(&d))
        ));
    }
    let lines = |name: &str| -> Option<Vec<String>> {
        let t = std::fs::read_to_string(dir.join(name)).ok()?;
        Some(
            t.replace("\r\n", "\n")
                .lines()
                .filter(|l| !l.trim().is_empty())
                .map(|l| l.trim_end().to_string())
                .collect(),
        )
    };
    let want = lines(&format!("{stem}.diag.txt")).unwrap_or_default();
    let got = diag_lines(&d);
    if want != got {
        errs.push(format!("diagnostics\n  expected: {want:?}\n  actual:   {got:?}"));
    }
    if let Some(want) = lines(&format!("{stem}.folds.txt")) {
        let got = fold_lines(&src, &d);
        if want != got {
            errs.push(format!("folds\n  expected: {want:?}\n  actual:   {got:?}"));
        }
    }
    if errs.is_empty() {
        Ok(())
    } else {
        Err(errs.join("\n"))
    }
}

/// Fixtures whose rules the test kit's compiler understands (no `use`, `off`, full form or
/// trailing comments). Rules-phase-only fixtures are Track A's.
const FIXTURES: &[&str] = &[
    "001-no-rules-is-markdown",
    "002-inline-longest-wins",
    "003-colour-comments",
    "004-group-nest",
    "005-table-split",
    "006-block-verbatim",
    "007-escape",
    "009-scope",
    "010-link-attr-slot",
    "011-fold-and-hidden",
    "012-unclosed-block-degrades",
    "013-unknown-target",
    "016-empty-document",
    "017-rules-only",
    "018-crlf",
    "019-tabs-vs-spaces",
    "020-indent-setting",
    "021-bom",
    "022-fence-case-leading-blank",
    "023-fence-needs-space",
    "024-unclosed-rules-block",
    "025-escapes",
    "026-escape-inside-slot",
    "027-at-lines",
    "029-set-and-var",
    "030-blanklines-keep",
    "031-longest-tie-last-wins",
    "038-numbered-slots",
    "040-quoted-attr-interpolation",
    "041-empty-slot-attr-omitted",
    "042-classes-order",
    "044-unsafe-url",
    "045-html-escaping",
    "046-disallowed-target",
    "047-reserved-text-hidden",
    "048-keep",
    "049-word-rules",
    "050-bound",
    "051-digit-slot",
    "055-double-space-pattern",
    "056-literal-arrow",
    "057-verbatim-inline",
    "058-group-shared-input",
    "059-group-breaks",
    "060-nest-children",
    "061-split-edges",
    "062-fold-levels",
    "063-fold-bare",
    "064-block-nonverbatim-nested",
    "065-block-single-line",
    "066-block-in-list-indent",
    "067-block-longest-opener",
    "068-paragraph-merge",
    "069-line-exact-anchored",
    "070-nested-inlines",
    "071-overlapping-delimiters",
    "072-inline-edge-cases",
    "073-limit-inline-32",
    "074-limit-nesting-64",
    "080-scope-inherits-default",
    "081-scope-flat-nesting",
    "085-emoji",
    "086-mermaid-math",
    "088-include",
    "093-markdown-table-separator",
    "094-markdown-tour",
    "099-scope-in-blocks",
    "100-include-inline-and-scope",
    "101-block-opener-fallback",
    "102-unclosed-nested-block",
    "103-lone-cr-mixed-indent",
    "106-unknown-target-once",
    "107-url-more",
];

/// Marks recorded for `n`'s rule inside its span (marks live on the document).
fn marks_of(d: &crate::ast::Document, n: &Node) -> Vec<Span> {
    d.marks.iter().filter(|(s, r)| Some(*r) == n.rule && n.span.contains(*s)).map(|(s, _)| *s).collect()
}

#[test]
fn fixtures_through_the_test_kit() {
    let mut failed = Vec::new();
    for stem in FIXTURES {
        if let Err(e) = run_fixture(stem) {
            failed.push(format!("FAIL {stem}\n{e}"));
        }
    }
    assert!(
        failed.is_empty(),
        "{} of {} fixtures failed:\n{}",
        failed.len(),
        FIXTURES.len(),
        failed.join("\n")
    );
}

// ---------------------------------------------------------------------------------------
// Paragraphs and the line model
// ---------------------------------------------------------------------------------------

#[test]
fn paragraph_lines_merge_with_newline_nodes() {
    let rules = "inline *_* -> em";
    let d = doc(rules, "first  *x*   \n   second\n\nthird\n");
    assert_eq!(dump(&d.nodes), r#"p["first  " em["x"] "\n" "second"] p["third"]"#);
    let b = body_offset(rules);
    let p = &d.nodes[0];
    assert_eq!(p.made_by, MadeBy::Paragraph);
    assert_eq!(p.rule, None);
    assert_eq!(p.span, Span::new(b, b + 23));
    assert_eq!(p.children[1].span, Span::new(b + 7, b + 10));
    assert_eq!(marks_of(&d, &p.children[1]), vec![Span::new(b + 7, b + 8), Span::new(b + 9, b + 10)]);
    // the join node covers trailing whitespace, the newline and the indentation
    assert_eq!(p.children[2].span, Span::new(b + 10, b + 17));
}

#[test]
fn crlf_and_lone_cr() {
    let d = doc("line - _ -> li", "- a\rb\r\nplain\r\n");
    assert_eq!(dump(&d.nodes), "li[\"a\\rb\"] p[\"plain\"]");
}

#[test]
fn bom_without_rules_block_is_skipped() {
    let src = "\u{feff}# T";
    let d = parse_files(src, &[], false);
    assert_eq!(dump(&d.nodes), r#"h1["T"]"#);
    assert_eq!(d.nodes[0].span, Span::new(3, 6));
}

#[test]
fn empty_and_rules_only() {
    assert_eq!(tree("inline *_* -> em", ""), "");
    let d = parse_files("~~~ selfscribe\ninline *_* -> em\n~~~\n", &[], false);
    assert!(d.nodes.is_empty());
    assert_eq!(d.folds.len(), 1);
    assert_eq!(d.folds[0].kind, FoldKind::Rules);
}

#[test]
fn empty_compiled_gives_paragraphs() {
    // The implicit Markdown rules name the built-in footnote plugins (D87).
    let reg = super::testkit::registry();
    let d = crate::parse("a\nb\n\n@end\n", &ParseOptions { plugins: Some(&reg), ..ParseOptions::default() });
    assert_eq!(dump(&d.nodes), r#"p["a" "\n" "b"]"#);
    assert_eq!(diag_lines(&d), vec!["warning 4:1 @end without @scope"]);
}

// ---------------------------------------------------------------------------------------
// Escapes (D5)
// ---------------------------------------------------------------------------------------

#[test]
fn escapes_block_matches_and_are_removed() {
    let rules = "inline *_* -> em\nline # _ -> h1";
    assert_eq!(tree(rules, r"\# x"), r##"p["# x"]"##);
    assert_eq!(tree(rules, r"\*a\* *b*"), r#"p["*a* " em["b"]]"#);
    assert_eq!(tree(rules, r"a \\*c*"), r#"p["a \\" em["c"]]"#);
    assert_eq!(tree(rules, r"C:\Users and \"), r#"p["C:\\Users and \\"]"#);
    assert_eq!(tree(rules, r"*a\*b*"), r#"p[em["a*b"]]"#);
}

#[test]
fn escape_decorations_are_recorded_once() {
    let rules = "inline [_](_) -> a href=_2 _2";
    let d = doc(rules, r"[x](p\(1\))");
    assert_eq!(dump(&d.nodes), r#"p[a{href=p(1)}["p(1)"]]"#);
    let b = body_offset(rules);
    let esc: Vec<Span> =
        d.extra_decorations.iter().filter(|x| x.class == "self-escape").map(|x| x.span).collect();
    assert_eq!(esc, vec![Span::new(b + 5, b + 6), Span::new(b + 8, b + 9)]);
    assert!(d.extra_decorations.iter().all(|x| x.kind == DecoKind::Mark));
}

#[test]
fn verbatim_keeps_backslashes_and_escaped_closer_does_not_close() {
    let rules = "inline `_` -> code verbatim\ninline **_** -> strong";
    assert_eq!(tree(rules, r"`a **b** \*c\*` and `e\`"), r#"p[code["a **b** \\*c\\*"] " and `e`"]"#);
}

// ---------------------------------------------------------------------------------------
// Inline pass (D35, D36, D38)
// ---------------------------------------------------------------------------------------

#[test]
fn longest_wins_and_run_alignment() {
    let rules = "inline *_* -> em\ninline **_** -> strong";
    assert_eq!(tree(rules, "**a** *b* ***c***"), r#"p[strong["a"] " " em["b"] " " strong[em["c"]]]"#);
    assert_eq!(tree("inline <<_>> -> b", "<<<<n>>>>"), r#"p[b[b["n"]]]"#);
}

#[test]
fn leftmost_start_wins() {
    let rules = "inline **_** -> strong\ninline *_* -> em";
    assert_eq!(
        tree(rules, "*a **b* c** and **x *y** z*"),
        r#"p[em["a "] em["b"] " c" strong[" and "] "x " em["y"] em[" z"]]"#
    );
}

#[test]
fn tie_goes_to_last_defined() {
    assert_eq!(
        tree("inline *_* -> em\ninline *_! -> strong", "*a*! and *b*"),
        r#"p[strong["a*"] " and " em["b"]]"#
    );
}

#[test]
fn empty_content_slot_fails_but_attribute_slot_may_be_empty() {
    assert_eq!(
        tree(MD, "[](empty) ![](i.png) (see [a](b))"),
        r#"p["[](empty) " img{src=i.png} " (see " a{href=b}["a"] ")"]"#
    );
    assert_eq!(tree(MD, "**a\nb**"), r#"p["**a" "\n" "b**"]"#);
}

#[test]
fn nested_recursion_into_content() {
    let rules = format!("{MD}\ninline ~~_~~ -> del");
    assert_eq!(
        tree(&rules, "**a *b* c** [**x** ~~y~~](/u)"),
        r#"p[strong["a " em["b"] " c"] " " a{href=/u}[strong["x"] " " del["y"]]]"#
    );
}

#[test]
fn numbered_slots_and_content_tokens() {
    assert_eq!(tree("inline (_2:_1) -> abbr title=_2", "(HTML:Hyper)"), r#"p[abbr{title=HTML}["Hyper"]]"#);
    assert_eq!(
        tree("inline [u]_[/u] -> a href=_1 _1", "[u]http://x/[/u]"),
        r#"p[a{href=http://x/}["http://x/"]]"#
    );
}

#[test]
fn bound_modifier() {
    let rules = "set slot $\ninline _$_ -> em bound\ninline *$* -> strong";
    assert_eq!(
        tree(rules, "snake_case_name and _real_ em, _no_pe x*y*z"),
        r#"p["snake_case_name and " em["real"] " em, _no_pe x" strong["y"] "z"]"#
    );
}

#[test]
fn word_rules_respect_boundaries_and_verbatim() {
    let rules = "word TODO: -> span.todo\nword v2 -> b\ninline `_` -> code verbatim\ninline *_* -> em";
    let d = doc(rules, "TODO: xTODO: *TODO: c* `TODO:` TODO:d v22 av2 (v2)");
    assert_eq!(
        dump(&d.nodes),
        r#"p[span.todo["TODO:"] " xTODO: " em[span.todo["TODO:"] " c"] " " code["TODO:"] " " span.todo["TODO:"] "d v22 av2 (" b["v2"] ")"]"#
    );
    let word = &d.nodes[0].children[0];
    assert_eq!(word.made_by, MadeBy::Word);
    assert!(marks_of(&d, word).is_empty());
}

#[test]
fn word_slots_take_one_word() {
    let rules = "word @_ -> span.m\nword #_ -> b\nword _% -> i\nword v_ -> span.v";
    assert_eq!(
        tree(rules, "@9:30, #tag. 50% v1.2! (@ana) email@host a#b @-x"),
        r#"p[span.m["9:30"] ", " b["tag"] ". " i["50"] " " span.v["1.2"] "! (" span.m["ana"] ") email@host a#b @-x"]"#
    );
    // Unicode letters count; escapes end the word; the dropped mark is recorded.
    let d = doc(rules, r"@Zoë #a\.b");
    assert_eq!(dump(&d.nodes), r#"p[span.m["Zoë"] " " b["a"] ".b"]"#);
    assert_eq!(marks_of(&d, &d.nodes[0].children[0]).len(), 1);
    // The word is not scanned again: `v_` does not match inside `@veg`.
    assert_eq!(tree(rules, "@veg"), r#"p[span.m["veg"]]"#);
}

#[test]
fn word_slot_attributes_keep_and_two_slots() {
    let rules = "word #_ -> a.tag href=\"#_1\" keep\nword #_/_ -> span.pair\nword $_ -> span.money keep";
    assert_eq!(
        tree(rules, "#food #a/b/c $12.50."),
        r##"p[a.tag{href=#food}["#food"] " " span.pair["a" "b/c"] " " span.money["$12.50"] "."]"##
    );
}

#[test]
fn word_slot_precedence() {
    // Longer literal wins at one start; a slot counts nothing.
    let rules = "word @ana -> b\nword @_ -> i\nword TODO -> u\nword _O -> s";
    assert_eq!(tree(rules, "@ana @bob TODO GO"), r#"p[b["@ana"] " " i["bob"] " " u["TODO"] " " s["G"]]"#);
    // Equal lengths at one start: the rule defined last wins.
    assert_eq!(tree("word a_ -> i\nword _z -> b", "abz"), r#"p[b["ab"]]"#);
    assert_eq!(tree("word _z -> b\nword a_ -> i", "abz"), r#"p[i["bz"]]"#);
}

#[test]
fn keep_and_no_slot_inline() {
    let rules = "inline ==_== -> mark keep\ninline *_* -> em\nline # _ -> h1 keep\ninline \\-> -> span.arrow keep\ninline <!> -> hr";
    assert_eq!(tree(rules, "# Title *x*"), r##"h1["# " "Title " em["x"]]"##);
    let d = doc(rules, "a ==b *c*== -> <!>");
    assert_eq!(dump(&d.nodes), r#"p["a " mark["==" "b " em["c"] "=="] " " span.arrow["->"] " " hr]"#);
    assert!(marks_of(&d, &d.nodes[0].children[1]).is_empty());
    assert_eq!(marks_of(&d, &d.nodes[0].children[5]).len(), 1);
}

#[test]
fn digit_slot_inline() {
    assert_eq!(tree("inline #_#: -> b", "see #12: and #: x"), r#"p["see " b " and #: x"]"#);
}

#[test]
fn inline_depth_limit() {
    let open = "<<".repeat(33);
    let close = ">>".repeat(33);
    let d = doc("inline <<_>> -> b", &format!("{open}x{close}"));
    let mut depth = 0;
    let mut n = &d.nodes[0].children[0];
    while n.kind == NodeKind::Element {
        depth += 1;
        n = &n.children[0];
    }
    assert_eq!(depth, 32);
    assert_eq!(n.text, "<<x>>");
    assert_eq!(diag_lines(&d), vec!["warning 4:65 inline nesting deeper than 32 levels"]);
}

#[test]
fn unknown_inline_target_has_no_attributes() {
    let d = doc("inline %_% -> blink title=_1", "%b%");
    let n = &d.nodes[0].children[0];
    assert_eq!(n.tkind, TargetKind::Unknown);
    assert!(n.attrs.is_empty());
    assert_eq!(dump(&d.nodes), r#"p[blink]"#);
}

#[test]
fn multibyte_text_and_literals() {
    assert_eq!(
        tree("inline «_» -> q\ninline ««_»» -> b", "é «à» ««ü»»» ü"),
        r#"p["é " q["à"] " " b["ü»"] " ü"]"#
    );
}

// ---------------------------------------------------------------------------------------
// Attributes and classes (D22, D23, D39, D43)
// ---------------------------------------------------------------------------------------

#[test]
fn classes_order_and_dedupe() {
    let d = doc(
        "line ! _ -> p.a.b class=\"c a\" { color: red }\nline ? _ -> p.x as x { color: blue }",
        "! one\n? two",
    );
    assert_eq!(dump(&d.nodes), r#"p.a.b.c.self-r1["one"] p.x["two"]"#);
}

#[test]
fn class_from_slot_and_empty_slot_omitted() {
    let rules = "block ::: _ ... ::: -> section class=_1\nblock ``` _ ... ``` -> code lang=_1 verbatim";
    assert_eq!(tree(rules, "::: a b\nx\n:::\n```\ny\n```"), r#"section.a.b[p["x"]] code["y\n"]"#);
}

#[test]
fn unsafe_urls_and_styles_are_dropped_with_warnings_at_the_match() {
    let rules = "inline [_](_) -> a href=_2\ninline [c=_]_[/c] -> span style=\"color: _1\" data-c=\"_1!\"";
    let d = doc(rules, "x [a](javascript:x) [b](/ok)\n[c=x;background:url(e)]b[/c]");
    assert_eq!(
        dump(&d.nodes),
        r#"p["x " a["a"] " " a{href=/ok}["b"] "\n" span{data-c=x;background:url(e)!}["b"]]"#
    );
    assert_eq!(
        diag_lines(&d),
        vec!["warning 5:3 unsafe url dropped", "warning 6:1 unsafe style attribute dropped"]
    );
}

#[test]
fn line_slots_are_trimmed_for_attributes_and_content() {
    assert_eq!(
        tree("line > _ | _ -> blockquote cite=_2 _1", ">  q  |  http://c  "),
        r#"blockquote{cite=http://c}["q"]"#
    );
}

// ---------------------------------------------------------------------------------------
// Line rules, input, split (D32, D45, D66.1)
// ---------------------------------------------------------------------------------------

#[test]
fn line_rules_are_anchored() {
    let rules = "line --- -> hr\nline | _ | -> tr group table split \"|\" td\nline [ _ ] -> p.box";
    assert_eq!(
        tree(rules, "---\n--- x\n| a | trailing\n[ boxed ]  \n[ not ] boxed"),
        r#"hr p["--- x" "\n" "| a | trailing"] p.box["boxed"] p["[ not ] boxed"]"#
    );
}

#[test]
fn line_node_spans_and_marks() {
    let rules = "line # _ -> h1";
    let d = doc(rules, "  #   T x  \n");
    let b = body_offset(rules);
    let h = &d.nodes[0];
    assert_eq!(h.made_by, MadeBy::Line);
    assert_eq!(h.span, Span::new(b + 2, b + 9));
    assert_eq!(marks_of(&d, h), vec![Span::new(b + 2, b + 4)]);
    assert_eq!(h.children[0].span, Span::new(b + 6, b + 9));
    assert_eq!(dump(&d.nodes), r#"h1["T x"]"#);
}

#[test]
fn empty_line_slot_is_allowed() {
    assert_eq!(tree("line ! _ -> p.x", "!"), r#"p["!"]"#);
    assert_eq!(tree("line !_ -> p.x", "!"), r#"p.x"#);
}

#[test]
fn split_edges() {
    let rules = "line | _ | -> tr group table split \"|\" td.c\ninline *_* -> em";
    let d = doc(rules, "| a | b\\|c |  | *d* |\n| x |\n|  |");
    assert_eq!(
        dump(&d.nodes),
        r#"table[tr[td.c["a"] td.c["b|c"] td.c td.c[em["d"]]] tr[td.c["x"]] tr[td.c]]"#
    );
    let row = &d.nodes[0].children[0];
    assert_eq!(row.children[0].made_by, MadeBy::Cell);
    assert_eq!(row.children[0].rule, Some(1));
    let b = body_offset(rules);
    assert_eq!(row.children[0].span, Span::new(b + 2, b + 3));
    assert!(row.children[2].span.is_empty());
}

#[test]
fn input_controls() {
    let rules = "line - [ ] _ -> li.task group ul input=checkbox\nline - [x] _ -> li.task group ul input=checkbox checked\nline ? _ -> label input=text";
    let d = doc(rules, "- [ ] a\n- [x] b\n? n");
    assert_eq!(
        dump(&d.nodes),
        r#"ul[li.task[input{type=checkbox,disabled=} "a"] li.task[input{type=checkbox,checked=,disabled=} "b"]] label[input{type=text,disabled=} "n"]"#
    );
    assert_eq!(d.nodes[1].children[0].made_by, MadeBy::Input);
    let src = format!("~~~ selfscribe\n{rules}\n~~~\n- [x] b");
    let d = parse_files(&src, &[], true);
    assert_eq!(dump(&d.nodes), r#"ul[li.task[input{type=checkbox,checked=} "b"]]"#);
}

#[test]
fn verbatim_line_rule() {
    assert_eq!(tree("line $ _ -> pre verbatim\ninline *_* -> em", "$ a *b* \\*"), r#"pre["a *b* \\*"]"#);
}

// ---------------------------------------------------------------------------------------
// Nesting and grouping (D29, D30, D55)
// ---------------------------------------------------------------------------------------

#[test]
fn nest_and_group() {
    let rules = "line - _ -> li group ul nest\nline _#. _ -> li group ol nest\ninline *_* -> em";
    assert_eq!(
        tree(rules, "- a\n- b\n  - b1\n  - b2\n- c\n\n1. x\n2. y"),
        r#"ul[li["a"] li["b" ul[li["b1"] li["b2"]]] li["c"]] ol[li["x"] li["y"]]"#
    );
    assert_eq!(
        tree(rules, "- a\n  more *text*\n  and more\n\n  - a1\n      - deep\n- b\n    - b1\npara"),
        r#"ul[li["a" p["more " em["text"] "\n" "and more"] ul[li["a1" ul[li["deep"]]]]] li["b" ul[li["b1"]]]] p["para"]"#
    );
}

#[test]
fn tabs_count_one_level_and_indent_setting() {
    let rules = "line - _ -> li group ul nest";
    assert_eq!(tree(rules, "- a\n\t- b\n\t\t- c\n  - d"), r#"ul[li["a" ul[li["b" ul[li["c"]]] li["d"]]]]"#);
    let r4 = "set indent 4\nline - _ -> li group ul nest";
    assert_eq!(tree(r4, "- a\n  - b\n    - c"), r#"ul[li["a"] li["b" ul[li["c"]]]]"#);
    assert_eq!(tree(rules, " \t- c\n\t  - d"), r#"ul[li["c" ul[li["d"]]]]"#);
}

#[test]
fn nest_span_covers_children() {
    let rules = "line - _ -> li group ul nest";
    let d = doc(rules, "- a\n  - bb\n\nx");
    let b = body_offset(rules);
    let ul = &d.nodes[0];
    assert_eq!(ul.made_by, MadeBy::Group);
    assert_eq!(ul.rule, None);
    assert_eq!(ul.span, Span::new(b, b + 10));
    assert_eq!(ul.children[0].span, Span::new(b, b + 10));
}

#[test]
fn group_transparency() {
    let rules = "line - _ -> li group ul\nline * _ -> li group ul.star\nline ;; _ -> hidden";
    assert_eq!(tree(rules, "- a\n\n- b\ntext\n- c"), r#"ul[li["a"] li["b"]] p["text"] ul[li["c"]]"#);
    assert_eq!(
        tree(rules, "- a\n;; h\n- b\n;; trailing"),
        r#"ul[li["a"] hidden["h"] li["b"]] hidden["trailing"]"#
    );
    assert_eq!(tree(rules, "- a\n* b\n* c\n- d"), r#"ul[li["a"]] ul.star[li["b"] li["c"]] ul[li["d"]]"#);
    let d = doc(rules, "- c\n@scope none\n- d\n@end");
    assert_eq!(dump(&d.nodes), r#"ul[li["c"] li["d"]]"#);
    assert_eq!(diag_lines(&d), vec!["warning 7:1 unknown scope 'none'"]);
}

#[test]
fn group_with_unknown_wrapper_target() {
    let d = doc("line - _ -> li group frob", "- a");
    assert_eq!(d.nodes[0].tkind, TargetKind::Unknown);
    assert_eq!(d.nodes[0].target, "frob");
}

#[test]
fn nesting_limit_through_nest() {
    let mut body = String::new();
    for i in 0..66 {
        body.push_str(&" ".repeat(2 * i));
        let _ = writeln!(body, "- a{i}");
    }
    let d = doc("line - _ -> li group ul nest", &body);
    assert_eq!(diag_lines(&d), vec!["warning 68:129 nesting deeper than 64 levels"]);
    let mut n = &d.nodes[0];
    let mut lis = 0;
    loop {
        let li = &n.children[0];
        lis += 1;
        match li.children.get(1) {
            Some(c) if c.target == "ul" => n = c,
            Some(c) => {
                assert_eq!(dump(std::slice::from_ref(c)), r#"p["- a64" "\n" "- a65"]"#);
                break;
            }
            None => unreachable!("no child"),
        }
    }
    assert_eq!(lis, 64);
}

#[test]
fn nesting_limit_through_blocks() {
    let body = format!("{}x\n{}", "<<<\n".repeat(70), ">>>\n".repeat(70));
    let d = doc("block <<< ... >>> -> div", &body);
    let mut depth = 0;
    let mut n = &d.nodes[0];
    while n.target == "div" {
        depth += 1;
        match n.children.first() {
            Some(c) => n = c,
            None => break,
        }
    }
    assert_eq!(depth, 64);
    assert_eq!(diag_lines(&d), vec!["warning 68:1 nesting deeper than 64 levels"]);
}

// ---------------------------------------------------------------------------------------
// Blocks (D33, D34)
// ---------------------------------------------------------------------------------------

#[test]
fn verbatim_block_body_and_spans() {
    let rules = "inline **_** -> strong\nblock ``` _ ... ``` -> code lang=_1 verbatim";
    let d = doc(rules, "```js\nlet **x** = 1;\n\n```\n**after**");
    assert_eq!(dump(&d.nodes), r#"code{lang=js}["let **x** = 1;\n\n"] p[strong["after"]]"#);
    let b = body_offset(rules);
    let code = &d.nodes[0];
    assert_eq!(code.made_by, MadeBy::Block);
    assert_eq!(code.span, Span::new(b, b + 25));
    assert_eq!(marks_of(&d, code), vec![Span::new(b, b + 5), Span::new(b + 22, b + 25)]);
    assert_eq!(code.children[0].span, Span::new(b + 6, b + 21));
    let d = doc(rules, "```\n```");
    assert_eq!(dump(&d.nodes), r#"code[""]"#);
}

#[test]
fn verbatim_body_strips_opener_indentation() {
    let rules = "line - _ -> li group ul nest\nblock ``` _ ... ``` -> code lang=_1 verbatim";
    assert_eq!(
        tree(rules, "- item\n  ```sh\n  echo   hi  \n    two\n   odd\n  ```\n- next"),
        r#"ul[li["item" code{lang=sh}["echo   hi  \n  two\n odd\n"]] li["next"]]"#
    );
}

#[test]
fn nonverbatim_blocks_nest_and_closer_wins() {
    let rules = "block ::: _ ... ::: -> section class=_1\nline - _ -> li group ul";
    assert_eq!(
        tree(rules, "::: outer\nintro\n::: inner\n- x\n:::\n- y\n:::"),
        r#"section.outer[p["intro"] section.inner[ul[li["x"]]] ul[li["y"]]]"#
    );
    assert_eq!(tree("block ::: ... ::: -> div", ":::\n:::\n:::\nx\n:::"), r#"div div[p["x"]]"#);
}

#[test]
fn block_counting_ignores_lines_consumed_elsewhere() {
    let rules = "block ::: _ ... ::: -> div\nblock ``` ... ``` -> pre verbatim";
    assert_eq!(tree(rules, "```\n::: a\n```\n:::\nx\n:::"), r#"pre["::: a\n"] div[p["x"]]"#);
}

#[test]
fn single_line_blocks() {
    let rules =
        "block <!-- ... --> -> hidden verbatim\nblock $$ ... $$ -> div.m verbatim\nblock :: ... :: -> aside";
    let d = doc(rules, "a <!-- no --> b\n<!-- note -->\n$$ x^2 < y $$\n$$\n\\frac\n$$\n:: *hi* ::\n$$$$");
    assert_eq!(
        dump(&d.nodes),
        r#"p["a <!-- no --> b"] hidden["note"] div.m["x^2 < y"] div.m["\\frac\n"] aside[p["*hi*"]] p["$$$$"]"#
    );
    let b = body_offset(rules);
    assert_eq!(marks_of(&d, &d.nodes[1]), vec![Span::new(b + 16, b + 20), Span::new(b + 26, b + 29)]);
}

#[test]
fn longest_opener_and_fallback() {
    let rules = "block ``` _ ... ``` -> code lang=_1 verbatim\nblock ``` mermaid ... ``` -> pre.m verbatim\nblock ```js ... ~~~ -> div verbatim";
    assert_eq!(
        tree(rules, "```mermaid\ng\n```\n``` js\nx\n```\n```js\ny\n```"),
        r#"pre.m["g\n"] code{lang=js}["x\n"] code{lang=js}["y\n"]"#
    );
}

#[test]
fn unclosed_block_degrades_without_line_retry() {
    let rules = "block ``` _ ... ``` -> code verbatim\nline ``` _ -> h1";
    let d = doc(rules, "```\nnever closed\nmore");
    assert_eq!(dump(&d.nodes), r#"p["```"] p["never closed" "\n" "more"]"#);
    assert_eq!(diag_lines(&d), vec!["warning 5:1 unclosed block: expected closing ``` for rule 1"]);
}

#[test]
fn unclosed_outer_with_closed_inner() {
    let d = doc("block ::: _ ... ::: -> div class=_1", "::: a\nx\n::: b\ny\n:::");
    assert_eq!(dump(&d.nodes), r#"p["::: a"] p["x"] div.b[p["y"]]"#);
    assert_eq!(diag_lines(&d), vec!["warning 4:1 unclosed block: expected closing ::: for rule 1"]);
}

#[test]
fn unclosed_warning_uses_first_opener() {
    let rules = "block ~~~ _ ... ~~~ -> pre verbatim\nblock ~~~ x ... !! -> div";
    let d = doc(rules, "~~~ x\nbody");
    assert_eq!(diag_lines(&d), vec!["warning 5:1 unclosed block: expected closing !! for rule 2"]);
}

#[test]
fn keep_on_blocks() {
    let rules = "block ``` ... ``` -> pre verbatim keep\nblock ::: ... ::: -> div keep";
    assert_eq!(tree(rules, "```\nx\n```\n:::\ny\n:::"), r#"pre["```\nx\n```"] div[":::" p["y"] ":::"]"#);
}

// ---------------------------------------------------------------------------------------
// Scopes (D6, D7, D37)
// ---------------------------------------------------------------------------------------

#[test]
fn scopes_switch_tables() {
    let rules = "inline *_* -> em\ninline **_** -> strong\nscope loud\ninline *_* -> b\nline ! _ -> p.alert";
    assert_eq!(
        tree(rules, "*a* **b** ! no\n@scope loud\n*c* **d**\n! yes\n@end\n! no"),
        r#"p[em["a"] " " strong["b"] " ! no"] p[b["c"] " " strong["d"]] p.alert["yes"] p["! no"]"#
    );
}

#[test]
fn scopes_are_flat() {
    let rules = "scope a\ninline *_* -> em\nscope b\ninline +_+ -> ins\nscope\ninline =_= -> mark";
    assert_eq!(
        tree(rules, "@scope a\n*1* +2+\n@scope b\n*3* +4+\n@end\n*5* +6+\n@end\n*7* =8="),
        r#"p[em["1"] " +2+"] p["*3* " ins["4"]] p[em["5"] " +6+"] p["*7* " mark["8"]]"#
    );
}

#[test]
fn scope_directives_in_block_bodies() {
    let rules = "inline *_* -> em\nblock ::: ... ::: -> div\nblock ``` ... ``` -> pre verbatim\nscope s\ninline *_* -> b";
    let d = doc(rules, ":::\n@scope s\n*a*\n:::\n*b*\n```\n@scope s\n```\n  @scope s\n*c*");
    assert_eq!(dump(&d.nodes), r#"div[p[b["a"]]] p[em["b"]] pre["@scope s\n"] p[b["c"]]"#);
    assert!(diag_lines(&d).is_empty());
    let dirs: Vec<Span> =
        d.extra_decorations.iter().filter(|x| x.class == "self-directive").map(|x| x.span).collect();
    let b = body_offset(rules);
    assert_eq!(dirs, vec![Span::new(b + 4, b + 12), Span::new(b + 44, b + 52)]);
}

#[test]
fn stray_end_and_at_lines() {
    let d = doc("inline *_* -> em", "@mention *me*\n@scope\n@scopes x\n@end");
    assert_eq!(dump(&d.nodes), r#"p["@mention " em["me"] "\n" "@scope" "\n" "@scopes x"]"#);
    assert_eq!(diag_lines(&d), vec!["warning 7:1 @end without @scope"]);
}

#[test]
fn node_scope_ids() {
    let d = doc("inline *_* -> em\nscope s\ninline +_+ -> b", "*a*\n@scope s\n+b+");
    assert_eq!(d.nodes[0].scope, 0);
    assert_eq!(d.nodes[1].scope, 1);
    assert_eq!(d.nodes[1].children[0].scope, 1);
}

// ---------------------------------------------------------------------------------------
// Folds (D51) and blank lines (D54)
// ---------------------------------------------------------------------------------------

#[test]
fn folds_all_kinds() {
    let rules =
        "line # _ -> h1 fold 1\nline ## _ -> h2 fold 2\nline + _ -> p fold\nblock ::: ... ::: -> div fold";
    let src = format!("~~~ selfscribe\n{rules}\n~~~\n# A\ntext\n## A.1\nmore\n\n## A.2\n+ head\n  child\n\n+ empty\n:::\nin\n:::\n# B\n\n");
    let d = parse_files(&src, &[], false);
    assert_eq!(
        fold_lines(&src, &d),
        vec![
            "rules 0 1-6",
            "section 1 7-19",
            "section 2 9-10",
            "section 2 12-19",
            "children 0 13-14",
            "block 0 17-19"
        ]
    );
}

#[test]
fn blanklines_keep_between_top_level_nodes() {
    let rules = "set blanklines keep\nline - _ -> li group ul";
    let d = doc(rules, "\na\n\n- x\n\n- y\nb\n\n\nc\n\n");
    assert_eq!(dump(&d.nodes), r#"p["a"] br ul[li["x"] li["y"]] p["b"] br br p["c"]"#);
    assert_eq!(d.nodes[1].made_by, MadeBy::Break);
}

// ---------------------------------------------------------------------------------------
// Plugins and include (D46, D47, D49)
// ---------------------------------------------------------------------------------------

const INC: &str = "line !include _ -> include\nline - _ -> li group ul\ninline *_* -> em\ninline {{_}} -> var\ninline ;_; -> var.big\ninline [raw _] -> raw\ninline [none] -> nothing";

#[test]
fn include_parses_body_under_current_scope_with_include_span() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\nbefore\n!include ./p.self\nafter");
    // The part's own `*_*` wins inside it (D263); its other lines use the includer's rules.
    let d = parse_files(
        &src,
        &[("p.self", "~~~ selfscribe\ninline *_* -> strong\n~~~\n- *one*\n- two\n")],
        false,
    );
    assert_eq!(dump(&d.nodes), r#"p["before"] ul[li[strong["one"]] li["two"]] p["after"]"#);
    let at = src
        .find(
            "
!include ./p.self",
        )
        .unwrap()
        + 1;
    let span = Span::new(at, at + "!include ./p.self".len());
    fn all(n: &Node, span: Span) {
        assert_eq!(n.span, span);
        n.children.iter().for_each(|c| all(c, span));
    }
    all(&d.nodes[1], span);
    // only the include line's own delimiter is marked; included nodes record none
    assert_eq!(d.marks.iter().filter(|(s, _)| span.contains(*s)).count(), 1);
    assert_eq!(d.imports.len(), 1);
    assert_eq!(d.imports[0].key, "p.self");
    assert!(d.imports[0].resolved);
}

#[test]
fn include_reads_links_and_pictures_from_where_the_included_file_is() {
    // `parts/b.self` writes its addresses from its own folder; shown in `t.self`, they must
    // still find the same files (roadmap: paper records, gap 7).
    let rules = format!("{INC}\ninline [_](_) -> a href=_2\ninline ![_](_) -> img alt=_1 src=_2");
    let src = format!("~~~ selfscribe\n{rules}\n~~~\n!include parts/b.self\n!include ./same.self\n");
    let part = "[next](c.self#top) ![logo](img/logo.png) [up](../a.self) [web](https://x.y/z) [here](#sec) [root](/r.self) [mail](mailto:a@b.c) [dir](./notes/)\n!include sub/c.self\n";
    let files = [
        ("parts/b.self", part),
        ("parts/sub/c.self", "![map](map.png?v=2) [back](../b.self)\n"),
        ("same.self", "[x](./x.self)\n"),
    ];
    let d = parse_files(&src, &files, false);
    assert_eq!(
        dump(&d.nodes),
        concat!(
            r#"p[a{href=parts/c.self#top}["next"] " " img{alt=logo,src=parts/img/logo.png} " " a{href=a.self}["up"] " " "#,
            r#"a{href=https://x.y/z}["web"] " " a{href=#sec}["here"] " " a{href=/r.self}["root"] " " "#,
            r#"a{href=mailto:a@b.c}["mail"] " " a{href=parts/notes/}["dir"]] "#,
            r#"p[img{alt=map,src=parts/sub/map.png?v=2} " " a{href=parts/b.self}["back"]] "#,
            r#"p[a{href=./x.self}["x"]]"#
        )
    );
}

/// Every node's rule is in the document's table, with that node's target or wrapper.
fn rules_resolve(d: &Document, nodes: &[Node]) {
    for n in nodes {
        if let Some(id) = n.rule {
            let r = d.table.get(id).expect("every node's rule is in the document's table");
            assert_eq!(r.id, id);
        }
        rules_resolve(d, &n.children);
    }
}

#[test]
fn an_included_file_reads_its_body_with_its_own_rules() {
    // D263: its own inline rule applies to its body only; the includer's other rules too.
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include part.self\n~after~ *y*\n");
    let part = "~~~ selfscribe\ninline ~_~ -> mark\nline ?? _ -> shout\n~~~\n~hi~ *x*\n- item\n";
    let d = parse_files(&src, &[("part.self", part)], false);
    assert_eq!(dump(&d.nodes), r#"p[mark["hi"] " " em["x"]] ul[li["item"]] p["~after~ " em["y"]]"#);
    // Its rules block's problems carry its key and its own line.
    assert_eq!(diag_lines(&d), vec!["warning part.self:3:1 unknown target 'shout'"]);
    // Its rules come after the document's in the table, so every node finds its rule.
    let own = INC.lines().count();
    assert_eq!(d.table.rules.len(), own + 2);
    assert_eq!(d.table.rules[own].target, "mark");
    assert_eq!(d.table.rules[own].origin.file, "part.self");
    rules_resolve(&d, &d.nodes);
}

#[test]
fn a_rule_both_define_is_the_included_file_s_inside_it_only() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n*a*\n!include part.self\n*c*\n- d\n");
    let part = "~~~ selfscribe\ninline *_* -> strong\nline - _ -> li.mine group ol\n~~~\n*b*\n- e\n";
    let d = parse_files(&src, &[("part.self", part)], false);
    assert_eq!(dump(&d.nodes), r#"p[em["a"]] p[strong["b"]] ol[li.mine["e"]] p[em["c"]] ul[li["d"]]"#);
    // The document's own rules stay as they were: neither is overridden in its table.
    assert!(d.table.rules.iter().filter(|r| r.origin.file == "t.self").all(crate::rules::Rule::is_active));
    rules_resolve(&d, &d.nodes);
}

#[test]
fn an_included_rule_named_like_the_includer_s_gives_up_the_name_and_its_style_reaches_the_css() {
    let src = format!(
        "~~~ selfscribe\n{INC}\nline !! _ -> div {{ color: red }} as box\n~~~\n!! main\n!include part.self\n"
    );
    let part = "~~~ selfscribe\nline ?? _ -> div.panel { border: 1px solid } as box\nline ++ _ -> p { color: blue } as plus\nclass tag { color: green }\n~~~\n?? in part\n++ more\n";
    let d = parse_files(&src, &[("part.self", part)], false);
    assert_eq!(diag_lines(&d), vec!["warning part.self:2:1 duplicate rule name 'box'"]);
    let n = d.table.rules.len();
    let panel = &d.table.rules[n - 2];
    assert_eq!(panel.name, None);
    assert_eq!(panel.style_class.as_deref(), Some(format!("self-r{}", n - 1).as_str()));
    assert_eq!(d.table.rules[n - 1].style_class.as_deref(), Some("plus"));
    assert_eq!(
        dump(&d.nodes),
        format!(r#"div.box["main"] div.panel.self-r{}["in part"] p.plus["more"]"#, n - 1)
    );
    let css = crate::render_html(&d).css;
    assert!(css.contains("/* t.self:"), "{css}");
    assert!(css.contains(".box { color: red }"), "{css}");
    assert!(css.contains(&format!("/* part.self:2 */\n.self-r{} {{ border: 1px solid }}", n - 1)), "{css}");
    assert!(css.contains("/* part.self:3 */\n.plus { color: blue }"), "{css}");
    assert!(css.contains(":where(.self-doc, .self-palette) .tag { color: green }"), "{css}");
}

#[test]
fn nested_included_files_each_read_with_their_own_rules() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include a.self\n~m~ ^m^\n");
    let a = "~~~ selfscribe\ninline ~_~ -> mark\n~~~\n!include sub/b.self\n~in a~ ^no^ *a*\n";
    let b = "~~~ selfscribe\ninline ~_~ -> s\ninline ^_^ -> sup\n~~~\n~in b~ ^up^ *b*\n";
    let d = parse_files(&src, &[("a.self", a), ("sub/b.self", b)], false);
    assert_eq!(
        dump(&d.nodes),
        r#"p[s["in b"] " " sup["up"] " " em["b"]] p[mark["in a"] " ^no^ " em["a"]] p["~m~ ^m^"]"#
    );
    assert_eq!(d.table.rules.len(), INC.lines().count() + 3);
    rules_resolve(&d, &d.nodes);
    // A second include of the same file shares the rules it brought the first time.
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include sub/b.self\n!include a.self\n");
    let d = parse_files(&src, &[("a.self", a), ("sub/b.self", b)], false);
    assert_eq!(d.table.rules.len(), INC.lines().count() + 3);
    assert_eq!(
        dump(&d.nodes),
        r#"p[s["in b"] " " sup["up"] " " em["b"]] p[s["in b"] " " sup["up"] " " em["b"]] p[mark["in a"] " ^no^ " em["a"]]"#
    );
    rules_resolve(&d, &d.nodes);
}

#[test]
fn an_included_file_without_a_rules_block_reads_as_before() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include part.self\n");
    let d = parse_files(&src, &[("part.self", "- *one*\n~two~\n")], false);
    assert_eq!(dump(&d.nodes), r#"ul[li[em["one"]]] p["~two~"]"#);
    assert_eq!(d.table.rules.len(), INC.lines().count());
    assert_eq!(diag_lines(&d), Vec::<String>::new());
}

/// A house rulebook several files use (D263: a rulebook both use is one rulebook).
const HOUSE: &str = "~~~ selfscribe\nline !include _ -> include\nline - _ -> li group ul\ninline *_* -> em { color: red } as stress\ninline ~_~ -> mark as hl\nline ?? _ -> shout\npalette ink #123456\nclass tag { color: green }\n~~~\n";
const HOUSE_RULES: usize = 5;
const SHOUT: &str = "warning house.self:6:1 unknown target 'shout'";

/// Parses with the real rules compiler (so `use` works), the test plugins and `files`.
fn parse_real(src: &str, files: &[(&str, &str)]) -> Document {
    let mut all: std::collections::HashMap<String, String> =
        files.iter().map(|&(k, v)| (k.to_string(), v.to_string())).collect();
    all.entry("house.self".into()).or_insert_with(|| HOUSE.to_string());
    let resolver = move |key: &str| -> Option<String> { all.get(key).cloned() };
    let reg = super::testkit::registry();
    let options = ParseOptions {
        path: "t.self".into(),
        resolver: Some(&resolver),
        plugins: Some(&reg),
        ..ParseOptions::default()
    };
    crate::parse(src, &options)
}

const USES_HOUSE: &str = "~~~ selfscribe\nuse ./house.self\ninline *_* -> strong\n~~~\n";

#[test]
fn a_part_that_only_uses_the_includer_s_rulebook_reads_exactly_as_with_no_rules_block() {
    let src = format!("{USES_HOUSE}*a* ~b~\n!include part.self\n*c*\n");
    let body = "*x* ~y~\n- z\n?? w\n";
    let with = parse_real(&src, &[("part.self", &format!("~~~ selfscribe\nuse ./house.self\n~~~\n{body}"))]);
    let without = parse_real(&src, &[("part.self", body)]);
    assert_eq!(dump(&with.nodes), dump(&without.nodes));
    // The includer's own later `*_*` still wins over the rulebook's inside the part.
    assert_eq!(
        dump(&with.nodes),
        r#"p[strong["a"] " " mark["b"]] p[strong["x"] " " mark["y"]] ul[li["z"]] shout["w"] p[strong["c"]]"#
    );
    assert_eq!(diag_lines(&with), diag_lines(&without));
    assert_eq!(diag_lines(&with), vec![SHOUT.to_string()]);
    assert_eq!(with.table.rules.len(), without.table.rules.len());
    let (a, b) = (crate::render_html(&with), crate::render_html(&without));
    assert_eq!((a.html, a.css), (b.html, b.css));
}

#[test]
fn a_part_that_uses_the_rulebook_and_adds_a_rule_adds_only_that_rule() {
    let src = format!("{USES_HOUSE}!include part.self\n!include clash.self\n");
    let part = "~~~ selfscribe\nuse ./house.self\ninline ^_^ -> sup { color: blue }\n~~~\n*x* ~y~ ^z^\n";
    // A rule the part writes itself under a name the includer has still gives it up.
    let clash = "~~~ selfscribe\nuse ./house.self\ninline %_% -> small as hl\n~~~\n%q% ~r~\n";
    let d = parse_real(&src, &[("part.self", part), ("clash.self", clash)]);
    assert_eq!(
        dump(&d.nodes),
        r#"p[strong["x"] " " mark["y"] " " sup.self-r7["z"]] p[small["q"] " " mark["r"]]"#
    );
    assert_eq!(
        diag_lines(&d),
        vec![SHOUT.to_string(), "warning clash.self:3:1 duplicate rule name 'hl'".to_string()]
    );
    // The rulebook's rules once, the main document's own, and one rule from each part.
    assert_eq!(d.table.rules.len(), HOUSE_RULES + 1 + 2);
    let css = crate::render_html(&d).css;
    assert_eq!(css.matches("color: red").count(), 0, "{css}");
    assert_eq!(css.matches("color: green").count(), 1, "{css}");
    assert!(css.contains("/* part.self:3 */\n.self-r7 { color: blue }"), "{css}");
}

#[test]
fn a_rulebook_reaching_a_nested_part_is_one_rulebook() {
    let a = "~~~ selfscribe\nuse ./house.self\ninline ^_^ -> sup\n~~~\n!include sub/b.self\n^a^ *e*\n";
    let b = "~~~ selfscribe\nuse ../house.self\n~~~\n*b* ~c~ ^d^\n";
    // The main document uses the rulebook too: everything shared is the main document's.
    let src = format!("{USES_HOUSE}!include a.self\n");
    let d = parse_real(&src, &[("a.self", a), ("sub/b.self", b)]);
    assert_eq!(dump(&d.nodes), r#"p[strong["b"] " " mark["c"] " " sup["d"]] p[sup["a"] " " strong["e"]]"#);
    assert_eq!(diag_lines(&d), vec![SHOUT.to_string()]);
    assert_eq!(d.table.rules.len(), HOUSE_RULES + 1 + 1);
    rules_resolve(&d, &d.nodes);
    // It does not: the first part brings the rulebook, the nested one shares it.
    let src = "~~~ selfscribe\nline !include _ -> include\ninline *_* -> strong\n~~~\n!include a.self\n*m*\n";
    let d = parse_real(src, &[("a.self", a), ("sub/b.self", b)]);
    assert_eq!(
        dump(&d.nodes),
        r#"p[em.stress["b"] " " mark["c"] " " sup["d"]] p[sup["a"] " " em.stress["e"]] p[strong["m"]]"#
    );
    assert_eq!(diag_lines(&d), vec![SHOUT.to_string()]);
    assert_eq!(d.table.rules.len(), 2 + HOUSE_RULES + 1);
    rules_resolve(&d, &d.nodes);
}

#[test]
fn a_part_included_twice_adds_its_rules_once() {
    let part = "~~~ selfscribe\nuse ./house.self\ninline ^_^ -> sup { color: blue }\n~~~\n^z^ *y*\n";
    let src = format!("{USES_HOUSE}!include part.self\n!include part.self\n");
    let d = parse_real(&src, &[("part.self", part)]);
    assert_eq!(dump(&d.nodes), r#"p[sup.self-r7["z"] " " strong["y"]] p[sup.self-r7["z"] " " strong["y"]]"#);
    assert_eq!(diag_lines(&d), vec![SHOUT.to_string()]);
    assert_eq!(d.table.rules.len(), HOUSE_RULES + 1 + 1);
    assert_eq!(crate::render_html(&d).css.matches("color: blue").count(), 1);
    // A main document without the rulebook: the first copy brings it, the second shares it.
    let src = "~~~ selfscribe\nline !include _ -> include\n~~~\n!include part.self\n!include part.self\n";
    let d = parse_real(src, &[("part.self", part)]);
    assert_eq!(
        dump(&d.nodes),
        r#"p[sup.self-r7["z"] " " em.stress["y"]] p[sup.self-r7["z"] " " em.stress["y"]]"#
    );
    assert_eq!(diag_lines(&d), vec![SHOUT.to_string()]);
    assert_eq!(d.table.rules.len(), 1 + HOUSE_RULES + 1);
    let css = crate::render_html(&d).css;
    assert_eq!((css.matches("color: red").count(), css.matches("color: blue").count()), (1, 1), "{css}");
    rules_resolve(&d, &d.nodes);
}

#[test]
fn a_rule_of_an_included_file_that_writes_the_name_counts() {
    // D264 across an include: the part's `div.box` keeps the main document's `as box` style off.
    let src = format!(
        "~~~ selfscribe\n{INC}\nline !! _ -> div {{ color: red }} as box\n~~~\n!! own\n!include part.self\n"
    );
    let d =
        parse_files(&src, &[("part.self", "~~~ selfscribe\nline ?? _ -> div.box\n~~~\n?? theirs\n")], false);
    let id = INC.lines().count() + 1;
    assert_eq!(dump(&d.nodes), format!(r#"div.box.self-r{id}["own"] div.box["theirs"]"#));
    assert_eq!(
        diag_lines(&d),
        vec![format!("info {}:1 the style of rule 'box' is for its own elements only; 'div.box' from the rule at line 2 of part.self no longer takes it. To style every .box, write: class box {{ color: red }}", id + 1)]
    );
    assert!(crate::render_html(&d).css.contains(&format!(".self-r{id} {{ color: red }}")));
}

#[test]
fn two_rulebooks_that_collide_raise_no_note_but_keep_their_styles_apart() {
    // D264: comments' `as done` against markdown's `li.task.done`. The writer wrote neither.
    let src = "~~~ selfscribe\nuse markdown\nuse comments\n~~~\n- [x] shipped\n\n// - dropped\n";
    let d = parse_real(src, &[]);
    assert_eq!(diag_lines(&d), Vec::<String>::new());
    let done = d.table.rules.iter().find(|r| r.name.as_deref() == Some("done")).unwrap();
    let own = format!("self-r{}", done.id);
    assert_eq!(done.style_class.as_deref(), Some(own.as_str()));
    let task = &d.nodes[0].children[0];
    assert_eq!(task.classes, ["task".to_string(), "done".to_string()]);
    assert_eq!(d.nodes[1].classes, ["done".to_string(), own.clone()]);
    let css = crate::render_html(&d).css;
    assert!(
        css.contains(&format!(".{own} {{ color: var(--done); text-decoration: line-through }}")),
        "{css}"
    );
    assert!(!css.contains(".done {"), "{css}");
}

#[test]
fn a_rulebook_style_against_the_document_s_own_rule_is_noted_at_the_document_s_rule() {
    // The styled rule is the rulebook's, so the note is put on the line the writer can change.
    let src = "~~~ selfscribe\nuse comments\nline ++ _ -> p.done\n~~~\n++ mine\n// - theirs\n";
    let d = parse_real(src, &[]);
    assert_eq!(
        diag_lines(&d),
        vec!["info 3:1 the style of rule 'done' (line 17 of comments) is for its own elements only; 'p.done' here no longer takes it. To style every .done, write: class done { color: var(--done); text-decoration: line-through }"]
    );
    assert_eq!(&src[d.diagnostics[0].span.start..d.diagnostics[0].span.start + 7], "line ++");
    assert_eq!(d.nodes[0].classes, ["done".to_string()]);
}

#[test]
fn include_cycles_and_missing_files() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include ./self.self\n!include ./missing.self\n!include nosuch\n!include https://x/y.self");
    let d = parse_files(&src, &[("self.self", "!include ./self.self\nx\n")], false);
    assert_eq!(dump(&d.nodes), r#"p["x"]"#);
    assert_eq!(
        diag_lines(&d),
        vec![
            "warning self.self:1:1 include cycle: self.self -> self.self",
            "error 11:1 cannot resolve include './missing.self'",
            "error 12:1 cannot resolve include 'nosuch'",
            "error 13:1 cannot resolve include 'https://x/y.self'",
        ]
    );
    assert!(d.imports.iter().any(|r| r.key == "missing.self" && !r.resolved));
}

#[test]
fn include_cycle_chain_starts_at_first_occurrence() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include sub/a.self");
    let files = [("sub/a.self", "!include ./b.self"), ("sub/b.self", "\n!include ../sub/a.self")];
    let d = parse_files(&src, &files, false);
    assert_eq!(
        diag_lines(&d),
        vec!["warning sub/b.self:2:1 include cycle: sub/a.self -> sub/b.self -> sub/a.self"]
    );
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include a.self");
    let d = parse_files(&src, &[("a.self", "!include t.self")], false);
    assert_eq!(diag_lines(&d), vec!["warning a.self:1:1 include cycle: t.self -> a.self -> t.self"]);
}

#[test]
fn diagnostics_inside_included_body_carry_its_key() {
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include p.self\n@end");
    let d = parse_files(&src, &[("p.self", "a\n  @end\n")], false);
    assert_eq!(
        diag_lines(&d),
        vec!["warning 11:1 @end without @scope", "warning p.self:2:3 @end without @scope"]
    );
}

#[test]
fn include_depth_is_limited() {
    let mut files = Vec::new();
    for i in 0..70 {
        files.push((format!("f{i}.self"), format!("!include f{}.self\n", i + 1)));
    }
    files.push(("f70.self".to_string(), "end".to_string()));
    let refs: Vec<(&str, &str)> = files.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
    let src = format!("~~~ selfscribe\n{INC}\n~~~\n!include f0.self");
    let d = parse_files(&src, &refs, false);
    assert_eq!(diag_lines(&d), vec!["warning f62.self:1:1 nesting deeper than 64 levels"]);
    assert!(d.nodes.is_empty());
}

#[test]
fn plugin_outputs() {
    let src = format!(
        "~~~ selfscribe\n{INC}\nset who World\n~~~\nHi {{{{who}}}} ;who; {{{{nope}}}}[raw a<b] [none]!"
    );
    let d = parse_files(&src, &[], false);
    assert_eq!(dump(&d.nodes), r#"p["Hi " "World" " " span.big["World"] " " "" raw("<x>a<b</x>") " " "!"]"#);
    let raw = &d.nodes[0].children[6];
    assert_eq!(raw.kind, NodeKind::Raw);
    assert_eq!(raw.rule, Some(6));
}

#[test]
fn unregistered_plugin_nodes_stay() {
    let src = "~~~ selfscribe\ninline :_: -> emoji\n~~~\n:smile:";
    let (compiled, _) = compile(src, "t.self", &TEST_PLUGINS);
    let d = super::parse_body(src, compiled, &ParseOptions::default());
    assert_eq!(d.nodes[0].children[0].tkind, TargetKind::Plugin);
    assert_eq!(dump(&d.nodes), r#"p[emoji["smile"]]"#);
}

#[test]
fn include_from_inline_rule_is_text() {
    let src = "~~~ selfscribe\ninline {{inc _}} -> include\n~~~\nx {{inc a.self}} y";
    let d = parse_files(src, &[("a.self", "z")], false);
    assert_eq!(dump(&d.nodes), r#"p["x " "{{inc a.self}}" " y"]"#);
    assert_eq!(diag_lines(&d), vec!["warning 4:3 include needs a line or block rule"]);
}

// ---------------------------------------------------------------------------------------
// Document assembly
// ---------------------------------------------------------------------------------------

#[test]
fn diagnostics_order_compiled_then_body_then_plugins() {
    let src =
        "~~~ selfscribe\nline ! _ -> shout\nline !include _ -> include\n~~~\n!include nope.self\n@end\n! x";
    let d = parse_files(src, &[], false);
    assert_eq!(
        diag_lines(&d),
        vec![
            "warning 2:1 unknown target 'shout'",
            "warning 6:1 @end without @scope",
            "error 5:1 cannot resolve include 'nope.self'"
        ]
    );
    assert_eq!(d.source_len, src.len());
    assert!(d.rules_span.is_some());
}

// ---------------------------------------------------------------------------------------
// Robustness and performance
// ---------------------------------------------------------------------------------------

const SOUP_RULES: &str = "set slot $\nline # $ -> h1 fold 1\nline ## $ -> h2 fold 2\nline - [ ] $ -> li.task group ul nest input=checkbox\nline - $ -> li group ul nest\nline * $ -> li group ul nest\nline $#. $ -> li group ol nest\nline > $ -> p group blockquote\nline | $ | -> tr group table split \"|\" td\nline |--$| -> hidden\nline --- -> hr\nblock ``` $ ... ``` -> code lang=$1 verbatim\nblock ::: $ ... ::: -> div class=$1 fold\nblock <!-- ... --> -> hidden verbatim\nblock $$ ... $$ -> div.m\ninline ![$]($) -> img alt=$1 src=$2\ninline [$]($) -> a href=$2\ninline **$** -> strong\ninline __$__ -> strong bound\ninline *$* -> em\ninline _$_ -> em bound\ninline ~~$~~ -> del\ninline `$` -> code verbatim\ninline <<$>> -> b keep\ninline {{$}} -> var\nword TODO: -> span.todo\nline !include $ -> include\nscope s\ninline *$* -> b";

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn pick<'a>(&mut self, xs: &[&'a str]) -> &'a str {
        xs[(self.next() % xs.len() as u64) as usize]
    }
}

#[test]
fn random_soup_never_panics_and_terminates() {
    let pieces = [
        "*",
        "**",
        "_",
        "__",
        "[",
        "]",
        "(",
        ")",
        "!",
        "`",
        "~",
        "~~",
        "<",
        ">",
        "<<",
        ">>",
        "\\",
        "|",
        "-",
        "#",
        ":::",
        "```",
        "$$",
        "<!--",
        "-->",
        "{{",
        "}}",
        " ",
        "  ",
        "\t",
        "\n",
        "\n",
        "\r\n",
        "\r",
        "a",
        "b",
        "1.",
        "é",
        "TODO:",
        "@scope s",
        "@end",
        "@scope x",
        "!include self.self",
        "- ",
        "> ",
        "| ",
        "\u{feff}",
        "\u{1F680}",
        "\0",
    ];
    let src_head = format!("~~~ selfscribe\n{SOUP_RULES}\n~~~\n");
    let (compiled, _) = compile(&src_head, "t.self", &TEST_PLUGINS);
    let reg = super::testkit::registry();
    let resolver =
        |key: &str| -> Option<String> { (key == "self.self").then(|| "!include self.self\n*x*".to_string()) };
    let options = ParseOptions {
        path: "t.self".into(),
        resolver: Some(&resolver),
        plugins: Some(&reg),
        ..ParseOptions::default()
    };
    let mut rng = Rng(0x9E37_79B9_7F4A_7C15);
    let start = std::time::Instant::now();
    for _ in 0..10_000 {
        let n = (rng.next() % 40) as usize;
        let mut body = String::new();
        for _ in 0..n {
            body.push_str(rng.pick(&pieces));
        }
        let src = format!("{src_head}{body}");
        let d = super::parse_body(&src, compiled.clone(), &options);
        check_spans(&d, src.len());
    }
    // random bytes, decoded lossily, under the default Markdown rules
    for _ in 0..2_000 {
        let n = (rng.next() % 64) as usize;
        let bytes: Vec<u8> = (0..n).map(|_| (rng.next() % 256) as u8).collect();
        let src = String::from_utf8_lossy(&bytes).into_owned();
        let (c, _) = compile(&src, "t.self", &TEST_PLUGINS);
        let d = super::parse_body(&src, c, &options);
        check_spans(&d, src.len());
    }
    assert!(start.elapsed().as_secs() < 60, "soup took {:?}", start.elapsed());
}

fn check_spans(d: &Document, len: usize) {
    fn walk(n: &Node, len: usize) {
        assert!(n.span.start <= n.span.end && n.span.end <= len, "{n:?}");
        for c in &n.children {
            walk(c, len);
        }
    }
    for n in &d.nodes {
        walk(n, len);
    }
    for f in &d.folds {
        assert!(f.span.start < f.span.end && f.span.end <= len);
    }
    for w in d.folds.windows(2) {
        assert!(w[0].span.start <= w[1].span.start);
    }
}

fn timed(rules: &str, body: &str) -> std::time::Duration {
    let src = format!("~~~ selfscribe\n{rules}\n~~~\n{body}");
    let (compiled, _) = compile(&src, "t.self", &TEST_PLUGINS);
    let options = ParseOptions::default();
    let t = std::time::Instant::now();
    let d = super::parse_body(&src, compiled, &options);
    let e = t.elapsed();
    assert!(!d.nodes.is_empty());
    e
}

#[test]
fn pathological_lines_are_fast() {
    for pat in ["*", "[", "_", "`", "<", "<<", "*a", "[a](", "**x", "~", "\\*", "![", "{{"] {
        let body = pat.repeat(100_000 / pat.len());
        let e = timed(SOUP_RULES, &body);
        assert!(e.as_millis() < 1000, "{pat:?} x 100KB took {e:?}");
    }
}

#[test]
fn many_unclosed_openers_are_fast() {
    let e = timed(SOUP_RULES, &"::: a\n".repeat(20_000));
    assert!(e.as_millis() < 2000, "unclosed ::: took {e:?}");
    let e = timed(SOUP_RULES, &"``` x\n".repeat(20_000));
    assert!(e.as_millis() < 2000, "unclosed ``` took {e:?}");
}

fn markdown_doc(lines: usize) -> String {
    let chunk = [
        "# Heading *one*",
        "",
        "Some **bold** text with a [link](https://example.com/x) and `code` here.",
        "More text that wraps onto a second line with _emphasis_ and ~~del~~.",
        "",
        "- item one",
        "- item **two**",
        "  - nested item",
        "1. first",
        "2. second",
        "",
        "> quote line",
        "| a | b |",
        "|---|---|",
        "| c | d |",
        "```rust",
        "fn main() {}",
        "```",
        "TODO: finish this paragraph ![img](i.png)",
        "",
    ];
    let mut out = String::new();
    for i in 0..lines {
        out.push_str(chunk[i % chunk.len()]);
        out.push('\n');
    }
    out
}

#[test]
fn ten_thousand_lines_parse() {
    let e = timed(SOUP_RULES, &markdown_doc(10_000));
    assert!(e.as_secs() < 5, "10k lines took {e:?}");
}

/// `cargo test -p selfscribe-core --release -- --ignored --nocapture perf_` prints the timing.
#[test]
#[ignore = "timing, run in release"]
fn perf_ten_thousand_lines() {
    let body = markdown_doc(10_000);
    let mut best = std::time::Duration::MAX;
    for _ in 0..20 {
        best = best.min(timed(SOUP_RULES, &body));
    }
    println!("10k-line markdown-like body: best of 20 = {best:?} ({} bytes)", body.len());
    let mut worst = std::time::Duration::ZERO;
    for pat in ["*", "[", "<<", "_"] {
        let e = timed(SOUP_RULES, &pat.repeat(100_000 / pat.len()));
        println!("100 KB line of {pat:?}: {e:?}");
        worst = worst.max(e);
    }
    assert!(best.as_millis() < 5, "10k lines took {best:?}");
    assert!(worst.as_millis() < 100);
}

#[cfg(feature = "re")]
#[test]
fn regex_rules() {
    use crate::rules::AttrValue;
    let src = "~~~ selfscribe
inline %n% -> b
line %v% -> h2
inline *_* -> em
inline %w% -> i
~~~
x 123 *a* *bc* 45
v1.2
v1.2 no";
    let (mut c, _) = compile(src, "t.self", &TEST_PLUGINS);
    let set = |r: &mut crate::rules::Rule, re: &str| {
        r.regex = Some(regex_lite::Regex::new(re).unwrap());
        r.pattern.open.clear();
        r.content = vec![1];
    };
    set(&mut c.table.rules[0], r"([0-9]+)");
    set(&mut c.table.rules[1], r"v([0-9]+)\.([0-9]+)");
    c.table.rules[1].attrs = vec![("title".into(), AttrValue::Slot(2))];
    set(&mut c.table.rules[3], r"\*([b-z]+)\*");
    let d = super::parse_body(src, c, &ParseOptions::default());
    assert_eq!(
        dump(&d.nodes),
        r#"p["x " b["123"] " " em["a"] " " i["bc"] " " b["45"]] h2{title=2}[b["1"]] p["v" b["1"] "." b["2"] " no"]"#
    );
}

#[test]
fn deepest_nesting_fits_a_small_stack() {
    let handle = std::thread::Builder::new()
        .stack_size(1024 * 1024)
        .spawn(|| {
            let mut body = String::new();
            for i in 0..70 {
                body.push_str(&" ".repeat(2 * i));
                body.push_str("- ");
                if i == 63 {
                    body.push_str(&"<<".repeat(40));
                    body.push('x');
                    body.push_str(&">>".repeat(40));
                }
                body.push('\n');
            }
            let blocks = format!("{}x\n{}", "<<<\n".repeat(70), ">>>\n".repeat(70));
            let rules = "line - _ -> li group ul nest\ninline <<_>> -> b\nblock <<< ... >>> -> div\nline !include _ -> include";
            let d = doc(rules, &format!("{body}{blocks}!include a.self"));
            d.nodes.len()
        })
        .unwrap();
    assert!(handle.join().unwrap() > 0);
}

#[test]
fn include_chain_fits_a_small_stack() {
    let handle = std::thread::Builder::new()
        .stack_size(1024 * 1024)
        .spawn(|| {
            let mut files = Vec::new();
            for i in 0..70 {
                files.push((format!("f{i}.self"), format!("- x\n  - y\n    !include f{}.self\n", i + 1)));
            }
            let refs: Vec<(&str, &str)> = files.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
            let src = format!("~~~ selfscribe\n{INC}\nline - _ -> li group ul nest\n~~~\n!include f0.self");
            let d = parse_files(&src, &refs, false);
            diag_lines(&d)
        })
        .unwrap();
    let diags = handle.join().unwrap();
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].ends_with("nesting deeper than 64 levels"));
}

#[test]
fn scopes_inside_nested_children_are_local() {
    let rules = "line - _ -> li group ul nest\ninline *_* -> em\nscope s\ninline *_* -> b";
    let d = doc(rules, "- a\n  @scope s\n  *x*\n*y*\n@scope s\n- c\n  @end\n  *z*\n*w*");
    assert_eq!(dump(&d.nodes), r#"ul[li["a" p[b["x"]]]] p[em["y"]] ul[li["c" p[b["z"]]]] p[b["w"]]"#);
    assert_eq!(diag_lines(&d), vec!["warning 13:3 @end without @scope"]);
}
