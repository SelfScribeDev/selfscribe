//! Conformance fixtures reproduced from hand-built ASTs (the body parser is another track).
//!
//! Each AST mirrors what the parser produces per the node table in
//! `docs/tracks/phase1-engine.md`; the output is compared with the fixture's `.html` and
//! `.css` after D57 normalisation. Plugin fixtures live in `selfscribe-conformance/tests`.

use super::html::render;
use super::test_util::{
    doc, doc_with_rules, el, elk, fixture, input, normalise, p, rule, sp, styled, t, with_attrs,
};
use crate::ast::{MadeBy, Node, TargetKind};
use crate::rules::Rule;

use MadeBy::{Block, Cell, Group, Inline, Line, Word};

fn check_html(stem: &str, nodes: Vec<Node>) {
    let out = render(&doc(nodes));
    assert_eq!(normalise(&out.html), normalise(&fixture(stem, "html")), "{stem}.html");
}

fn check_css(stem: &str, rules: Vec<Rule>) {
    let out = render(&doc_with_rules(rules));
    assert_eq!(normalise(&out.css), normalise(&fixture(stem, "css")), "{stem}.css");
}

fn unknown(target: &str, made_by: MadeBy, rule: u32, classes: &[&str], children: Vec<Node>) -> Node {
    elk(target, TargetKind::Unknown, made_by, Some(rule), classes, children)
}

#[test]
fn f003_colour_comments() {
    check_html(
        "003-colour-comments",
        vec![
            el("p", Line, Some(1), &["critical", "self-r1"], vec![t("Ship it")]),
            el(
                "p",
                Line,
                Some(2),
                &["note", "self-r2"],
                vec![el("span", Word, Some(3), &["todo", "self-r3"], vec![t("TODO:")]), t(" docs")],
            ),
            p(vec![t("plain line")]),
        ],
    );
    let f = "003-colour-comments.self";
    check_css(
        "003-colour-comments",
        vec![
            styled(1, f, 2, None, &["color: crimson"]),
            styled(2, f, 3, None, &["color: steelblue"]),
            styled(3, f, 4, None, &["color: orange"]),
        ],
    );
}

#[test]
fn f006_block_verbatim() {
    check_html(
        "006-block-verbatim",
        vec![
            with_attrs(el("code", Block, Some(2), &[], vec![t("let **x** = 1;\n")]), &[("lang", "js")]),
            p(vec![el("strong", Inline, Some(1), &[], vec![t("after")])]),
        ],
    );
}

#[test]
fn f013_unknown_target() {
    check_html("013-unknown-target", vec![unknown("shout", Line, 1, &[], vec![t("hey")])]);
}

#[test]
fn f028_rules_comments() {
    check_html(
        "028-rules-comments",
        vec![
            el("h1", Line, Some(1), &[], vec![t("Title")]),
            el(
                "p",
                Line,
                Some(2),
                &["c", "self-r2"],
                vec![t("note "), el("em", Inline, Some(3), &[], vec![t("x")])],
            ),
        ],
    );
    let f = "028-rules-comments.self";
    check_css(
        "028-rules-comments",
        vec![
            rule(1, "line", "h1", f, 4),
            styled(2, f, 5, None, &["color: #fee"]),
            rule(3, "inline", "em", f, 6),
        ],
    );
}

#[test]
fn f037_full_form() {
    check_html(
        "037-full-form",
        vec![
            el(
                "p",
                Line,
                Some(1),
                &["critical"],
                vec![t("Ship "), el("strong", Inline, Some(3), &[], vec![t("now")])],
            ),
            p(vec![el("em", Inline, Some(2), &[], vec![t("x")])]),
        ],
    );
    let f = "037-full-form.self";
    check_css(
        "037-full-form",
        vec![
            styled(1, f, 2, Some("critical"), &["color: crimson", "font-weight: 600"]),
            rule(2, "inline", "em", f, 10),
            rule(3, "inline", "strong", f, 14),
        ],
    );
}

#[test]
fn f041_empty_slot_attr_omitted() {
    check_html(
        "041-empty-slot-attr-omitted",
        vec![
            el("code", Block, Some(1), &[], vec![t("a < b\n")]),
            p(vec![with_attrs(el("img", Inline, Some(2), &[], Vec::new()), &[("src", "x.png")])]),
        ],
    );
}

#[test]
fn f042_classes_order() {
    check_html(
        "042-classes-order",
        vec![
            el("p", Line, Some(1), &["a", "b", "c", "self-r1"], vec![t("one")]),
            el("p", Line, Some(2), &["x"], vec![t("two")]),
        ],
    );
    let f = "042-classes-order.self";
    check_css(
        "042-classes-order",
        vec![styled(1, f, 2, None, &["color: red"]), styled(2, f, 3, Some("x"), &["color: blue"])],
    );
}

#[test]
fn f043_css_unsafe() {
    check_html(
        "043-css-unsafe",
        vec![
            el("p", Line, Some(1), &["self-r1"], vec![t("a")]),
            el("p", Line, Some(2), &["self-r2"], vec![t("b")]),
        ],
    );
    let f = "043-css-unsafe.self";
    check_css(
        "043-css-unsafe",
        vec![styled(1, f, 2, None, &["color: red", "font-weight: 600"]), styled(2, f, 3, None, &[])],
    );
}

#[test]
fn f045_html_escaping() {
    let link = with_attrs(
        el("a", Inline, Some(1), &[], vec![t("l")]),
        &[("href", "/p?a=\"1\"&b=<2>"), ("title", "say \"hi\" & <go>")],
    );
    check_html("045-html-escaping", vec![p(vec![t("<b>Tom & \"Jerry\"</b> 'x' > y"), t("\n"), link])]);
}

#[test]
fn f046_disallowed_target() {
    check_html(
        "046-disallowed-target",
        vec![
            unknown("script", Line, 1, &[], vec![t("alert(1)")]),
            unknown("iframe", Line, 2, &["x"], Vec::new()),
            p(vec![t("a "), unknown("blink", Inline, 3, &[], vec![t("b")]), t(" c")]),
        ],
    );
}

#[test]
fn f047_reserved_text_hidden() {
    check_html(
        "047-reserved-text-hidden",
        vec![
            p(vec![
                t("a "),
                elk(
                    "text",
                    TargetKind::Text,
                    Inline,
                    Some(1),
                    &[],
                    vec![t("b "), el("strong", Inline, Some(2), &[], vec![t("c")])],
                ),
                t(" d "),
                elk("hidden", TargetKind::Hidden, Inline, Some(3), &[], vec![t("note")]),
                t("e"),
            ]),
            elk("hidden", TargetKind::Hidden, Line, Some(4), &[], vec![t("secret")]),
            p(vec![t("f")]),
        ],
    );
}

#[test]
fn f058_group_shared_input() {
    check_html(
        "058-group-shared-input",
        vec![
            el(
                "ul",
                Group,
                None,
                &[],
                vec![
                    el("li", Line, Some(1), &["task"], vec![input("checkbox", false), t("a")]),
                    el("li", Line, Some(2), &["task"], vec![input("checkbox", true), t("b")]),
                    el("li", Line, Some(3), &[], vec![t("c")]),
                ],
            ),
            el(
                "ul",
                Group,
                None,
                &["star"],
                vec![el("li", Line, Some(4), &[], vec![t("d")]), el("li", Line, Some(4), &[], vec![t("e")])],
            ),
            el("ul", Group, None, &[], vec![el("li", Line, Some(3), &[], vec![t("f")])]),
        ],
    );
}

#[test]
fn f061_split_edges() {
    let td = |children: Vec<Node>| el("td", Cell, Some(1), &[], children);
    check_html(
        "061-split-edges",
        vec![el(
            "table",
            Group,
            None,
            &[],
            vec![
                el(
                    "tr",
                    Line,
                    Some(1),
                    &[],
                    vec![
                        td(vec![t("a")]),
                        td(vec![t("b|c")]),
                        td(vec![t("")]),
                        td(vec![el("em", Inline, Some(2), &[], vec![t("d")])]),
                    ],
                ),
                el("tr", Line, Some(1), &[], vec![td(vec![t("x")])]),
                el("tr", Line, Some(1), &[], vec![td(Vec::new())]),
            ],
        )],
    );
}

#[test]
fn f083_use_form_with_var_output() {
    // `{{name}}` after the var plugin ran: a bare text node (no classes, no style, D46).
    check_html(
        "083-use-form",
        vec![
            el("h1", Line, Some(3), &[], vec![t("Sign up")]),
            el("label", Line, Some(30), &[], vec![input("text", false), t("Your name")]),
            el("label", Line, Some(31), &[], vec![input("checkbox", false), t("Subscribe")]),
            el("label", Line, Some(32), &[], vec![input("radio", false), t("Maybe")]),
            p(vec![t("Hello "), t("Ada"), t(", "), el("em", Inline, Some(20), &[], vec![t("welcome")])]),
            p(vec![t("[ ] outside scope")]),
        ],
    );
}

#[test]
fn f084_use_comments() {
    check_html(
        "084-use-comments",
        vec![
            el("p", Line, Some(1), &["critical"], vec![t("Ship it")]),
            el("p", Line, Some(2), &["question"], vec![t("Why")]),
            el(
                "p",
                Line,
                Some(5),
                &["done"],
                vec![
                    t("done "),
                    el("span", Word, Some(7), &["todo", "self-r7"], vec![t("TODO:")]),
                    t(" "),
                    el("span", Word, Some(8), &["fixme", "self-r8"], vec![t("FIXME:")]),
                    t(" "),
                    el("span", Word, Some(9), &["note", "self-r9"], vec![t("NOTE:")]),
                ],
            ),
            el("p", Line, Some(6), &["comment"], vec![t("plain comment")]),
            p(vec![t("not a comment")]),
        ],
    );
    let f = "comments";
    let rules = vec![
        styled(1, f, 13, Some("critical"), &["color: var(--critical)", "font-weight: 600"]),
        styled(2, f, 14, Some("question"), &["color: var(--question)"]),
        styled(3, f, 15, Some("info"), &["color: var(--info)"]),
        styled(4, f, 16, Some("highlight"), &["color: var(--highlight)"]),
        styled(5, f, 17, Some("done"), &["color: var(--done)", "text-decoration: line-through"]),
        styled(6, f, 18, Some("comment"), &["color: var(--comment)"]),
        styled(7, f, 19, None, &["color: var(--todo)", "font-weight: 600"]),
        styled(8, f, 20, None, &["color: var(--critical)", "font-weight: 600"]),
        styled(9, f, 21, None, &["color: var(--info)", "font-weight: 600"]),
    ];
    // The rulebook's palette comes first in the fixture; hand-built rules have none, so the
    // rules are compared with what follows it.
    let out = render(&doc_with_rules(rules));
    let expected = fixture("084-use-comments", "css");
    let rules_part = expected.find("/* comments:").and_then(|i| expected.get(i..)).unwrap_or(&expected);
    assert_eq!(normalise(&out.css), normalise(rules_part), "084-use-comments.css");
}

#[test]
fn f098_plain_workbook_templates() {
    check_html(
        "098-plain-workbook-templates",
        vec![
            el("section", Line, Some(1), &[], vec![t("Part")]),
            unknown("doc", Line, 2, &[], vec![t("a.self"), unknown("doc", Line, 2, &[], vec![t("b.self")])]),
            p(vec![t("*not em*")]),
        ],
    );
}

#[test]
fn f105_css_overridden_omitted() {
    check_html("105-css-overridden-omitted", vec![el("p", Line, Some(2), &["x", "self-r2"], vec![t("a")])]);
    let f = "105-css-overridden-omitted.self";
    let mut r1 = styled(1, f, 2, None, &["color: red"]);
    r1.overridden_by = Some(2);
    let mut r3 = styled(3, f, 4, Some("q"), &["color: green"]);
    r3.disabled_at = Some(r3.origin.clone());
    let mut r4 = rule(4, "line", "shout", f, 6);
    r4.tkind = TargetKind::Unknown;
    r4.overridden_by = Some(5);
    check_css(
        "105-css-overridden-omitted",
        vec![r1, styled(2, f, 3, None, &["color: blue"]), r3, r4, rule(5, "line", "p", f, 7)],
    );
}

#[test]
fn f106_unknown_target_once() {
    check_html(
        "106-unknown-target-once",
        vec![
            unknown(
                "shout",
                Line,
                1,
                &[],
                vec![
                    t("a "),
                    unknown("blink", Inline, 2, &[], vec![t("b")]),
                    t(" "),
                    unknown("blink", Inline, 2, &[], vec![t("c")]),
                ],
            ),
            unknown("shout", Line, 1, &[], vec![t("d")]),
        ],
    );
}

#[test]
fn f108_css_triggers_hash_quote() {
    check_html(
        "108-css-triggers-hash-quote",
        vec![el(
            "p",
            Line,
            Some(1),
            &["self-r1"],
            vec![
                t("t "),
                with_attrs(
                    el("span", Inline, Some(2), &[], vec![t("x")]),
                    &[("title", "a  # not a comment")],
                ),
                t(" "),
                el("i", Inline, Some(3), &[], vec![t("z")]),
            ],
        )],
    );
    check_css(
        "108-css-triggers-hash-quote",
        vec![styled(1, "108-css-triggers-hash-quote.self", 2, None, &["e: ok"])],
    );
}

#[test]
fn blocks_match_html_and_skip_empty_top_level() {
    let mut a = p(vec![t("a")]);
    a.span = sp(0, 1);
    let mut h = elk("hidden", TargetKind::Hidden, Line, Some(1), &[], vec![t("x")]);
    h.span = sp(2, 5);
    let mut b = el("h1", Line, Some(2), &[], vec![t("b")]);
    b.span = sp(6, 9);
    let out = render(&doc(vec![a, h, b]));
    assert_eq!(out.html, "<p>a</p>\n<h1>b</h1>\n");
    assert_eq!(out.blocks, vec![(sp(0, 1), "<p>a</p>".to_string()), (sp(6, 9), "<h1>b</h1>".to_string())]);
    let joined: String = out.blocks.iter().flat_map(|(_, h)| [h.as_str(), "\n"]).collect();
    assert_eq!(joined, out.html);
    assert_eq!(out.css, "");
}
