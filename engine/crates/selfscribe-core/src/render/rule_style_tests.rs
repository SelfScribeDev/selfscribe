//! A rule's style and its elements (roadmap: paper records, gap 6), through the whole
//! pipeline: the real rules compiler, the body parser and the renderers.

use crate::options::ParseOptions;
use crate::HtmlOutput;

fn render(src: &str) -> (HtmlOutput, Vec<String>) {
    let d = crate::parse(src, &ParseOptions::default());
    let diags = d.diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect();
    (crate::render_html(&d), diags)
}

/// The classes of the CSS rule set that follows `/* FILE:LINE */` for line `line`.
fn selector_classes(css: &str, line: u32) -> Vec<String> {
    let head = format!(":{line} */\n");
    let at = css.find(&head).map(|i| i + head.len()).expect("the rule's CSS");
    let sel = css[at..].split(" {").next().unwrap_or("");
    sel.split('.').skip(1).map(|c| c.trim().to_string()).collect()
}

/// The class lists of the elements whose class attribute holds `class`.
fn elements_with(html: &str, class: &str) -> Vec<Vec<String>> {
    html.split("class=\"")
        .skip(1)
        .map(|rest| rest.split('"').next().unwrap_or("").split(' ').map(str::to_string).collect::<Vec<_>>())
        .filter(|cs| cs.iter().any(|c| c == class))
        .collect()
}

#[test]
fn a_line_rule_with_no_slot_makes_its_element() {
    // `line === -> hr.thick {…}` was reported to print nothing; the engine makes the element in
    // the HTML, the element tree and the blocks of hybrid mode, between paragraphs, after a
    // heading, a list or a table, in a scope and with CRLF line ends.
    for src in [
        "~~~ selfscribe\nline === -> hr.thick { border-top: 3px double }\n~~~\nabove\n===\nbelow\n",
        "~~~ selfscribe\r\nuse markdown\r\nline === -> hr.thick { border-top: 3px double }\r\n~~~\r\n# T\r\n===\r\n- a\r\n===\r\n| a | b |\r\n===\r\n",
        "~~~ selfscribe\nscope s\nline === -> hr.thick { border-top: 3px double }\n~~~\n@scope s\nx\n===\n@end\n",
        "~~~ selfscribe\nline [sig] -> div.sig { border-bottom: 1px solid; height: 3em }\n~~~\n[sig]\n",
    ] {
        let d = crate::parse(src, &ParseOptions::default());
        let out = crate::render_html(&d);
        let tag = if src.contains("[sig]") { "<div class=\"sig self-r" } else { "<hr class=\"thick self-r" };
        assert!(out.html.contains(tag), "{src:?}\n{}", out.html);
        assert!(out.blocks.iter().any(|(_, h)| h.contains(tag)), "{src:?}");
        let tree = crate::render_tree(&d, false);
        assert!(tree.contains(if src.contains("[sig]") { "[\"div\"," } else { "[\"hr\"," }), "{tree}");
        assert!(out.css.contains("{ border-"), "{}", out.css);
    }
}

#[test]
fn a_second_rule_of_the_same_name_takes_the_name_and_its_style_class() {
    // Two rules named `box`: the later one takes the name (D28), the earlier one's style moves
    // to its own `self-rN`, so neither styles the other's elements.
    let src = "~~~ selfscribe\nline !! _ -> div { color: red } as box\nblock ::: box _ ... ::: -> div.panel { border: 1px solid } as box\n~~~\n!! one\n\n::: box T\nin\n:::\n";
    let (out, diags) = render(src);
    assert_eq!(diags, vec!["warning 3:1 duplicate rule name 'box'".to_string()]);
    assert_eq!(selector_classes(&out.css, 2), vec!["self-r1"]);
    assert_eq!(selector_classes(&out.css, 3), vec!["box"]);
    assert_eq!(elements_with(&out.html, "box"), vec![vec!["panel".to_string(), "box".to_string()]]);
}

/// The elements of `html` that the CSS rule set at line `line` styles.
fn styled_by(out: &HtmlOutput, line: u32) -> Vec<Vec<String>> {
    let sel = selector_classes(&out.css, line);
    elements_with(&out.html, sel.first().map_or("", String::as_str))
        .into_iter()
        .filter(|cs| sel.iter().all(|s| cs.contains(s)))
        .collect()
}

fn strings(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_string()).collect()
}

#[test]
fn a_named_rule_style_reaches_only_its_own_elements() {
    // D264: `as box` would make `.box { … }` style the `div.box` another rule makes too. The
    // styled rule's class becomes `self-r1`; its elements keep `box` beside it.
    let src = "~~~ selfscribe\nblock ::: box _ ... ::: -> div.panel { border: 1px solid } as box\nline !! _ -> div.box\n~~~\n::: box T\nin\n:::\n!! other\n";
    let (out, diags) = render(src);
    assert_eq!(styled_by(&out, 2), vec![strings(&["panel", "box", "self-r1"])], "{}\n{}", out.css, out.html);
    assert_eq!(out.css, "/* document.self:2 */\n.self-r1 { border: 1px solid }\n");
    assert!(out.html.contains("<div class=\"box\">other</div>"), "{}", out.html);
    // One note, at the rule, saying what changed and what to write instead.
    assert_eq!(
        diags,
        vec!["info 2:1 the style of rule 'box' is for its own elements only; 'div.box' from the rule at line 3 no longer takes it. To style every .box, write: class box { border: 1px solid }".to_string()]
    );
    let d = crate::parse(src, &ParseOptions::default());
    let note = &d.diagnostics[0];
    assert_eq!(note.severity, crate::Severity::Info);
    assert_eq!(&src[note.span.start..note.span.start + 6], "block ");
}

#[test]
fn the_name_is_written_by_a_group_a_split_or_a_class_attribute() {
    for (other, on, body) in [
        ("line - _ -> li group ul.box", "ul.box", "- a\n"),
        ("line | _ | -> tr split \"|\" td.box group table", "td.box", "| a | b |\n"),
        ("inline ~_~ -> span class=\"x box\"", "span.box", "~a~\n"),
        ("inline ~_~ -> span class=box", "span.box", "~a~\n"),
    ] {
        let src = format!(
            "~~~ selfscribe\nline !! _ -> div {{ color: red }} as box\n{other}\n~~~\n!! own\n\n{body}"
        );
        let (out, diags) = render(&src);
        assert_eq!(
            styled_by(&out, 2),
            vec![strings(&["box", "self-r1"])],
            "{other}\n{}\n{}",
            out.css,
            out.html
        );
        assert_eq!(diags.len(), 1, "{diags:?}");
        assert!(diags[0].starts_with(&format!("info 2:1 the style of rule 'box' is for its own elements only; '{on}' from the rule at line 3 ")), "{diags:?}");
    }
    // A slot in `class=` is not a name the rule writes.
    let src =
        "~~~ selfscribe\nline !! _ -> div { color: red } as box\ninline ~_~ -> span class=_1\n~~~\n!! own\n";
    let (out, diags) = render(src);
    assert_eq!(out.css, "/* document.self:2 */\n.box { color: red }\n");
    assert!(diags.is_empty(), "{diags:?}");
}

#[test]
fn a_rule_of_an_imported_rulebook_counts() {
    let resolver =
        |key: &str| (key == "house.self").then(|| "~~~ selfscribe\nline ?? _ -> div.box\n~~~\n".to_string());
    let options = ParseOptions { resolver: Some(&resolver), ..ParseOptions::default() };
    let src =
        "~~~ selfscribe\nuse ./house.self\nline !! _ -> div { color: red } as box\n~~~\n!! own\n?? theirs\n";
    let d = crate::parse(src, &options);
    let out = crate::render_html(&d);
    assert_eq!(out.html, "<div class=\"box self-r2\">own</div>\n<div class=\"box\">theirs</div>\n");
    assert_eq!(out.css, "/* document.self:3 */\n.self-r2 { color: red }\n");
    let diags: Vec<String> = d.diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect();
    assert_eq!(
        diags,
        vec!["info 3:1 the style of rule 'box' is for its own elements only; 'div.box' from the rule at line 2 of house.self no longer takes it. To style every .box, write: class box { color: red }".to_string()]
    );
}

#[test]
fn a_name_nothing_else_writes_is_styled_as_before() {
    let src = "~~~ selfscribe\nline !! _ -> div.card { color: red; padding: 1em } as box\nline ?? _ -> div.other\n~~~\n!! own\n?? theirs\n";
    let (out, diags) = render(src);
    assert_eq!(out.css, "/* document.self:2 */\n.box { color: red; padding: 1em }\n");
    assert_eq!(out.html, "<div class=\"card box\">own</div>\n<div class=\"other\">theirs</div>\n");
    assert!(diags.is_empty(), "{diags:?}");
}

#[test]
fn a_class_line_still_styles_every_element_with_the_class() {
    let src = "~~~ selfscribe\nclass box { padding: 1em }\nline !! _ -> div { color: red } as box\nline ?? _ -> div.box\n~~~\n!! own\n?? theirs\n";
    let (out, diags) = render(src);
    assert!(out.css.contains(":where(.self-doc, .self-palette) .box { padding: 1em }"), "{}", out.css);
    assert!(out.css.contains(".self-r1 { color: red }"), "{}", out.css);
    // Both carry `box`, so the class line styles both; only the rule's own takes its colour.
    assert_eq!(out.html, "<div class=\"box self-r1\">own</div>\n<div class=\"box\">theirs</div>\n");
    assert_eq!(diags.len(), 1, "{diags:?}");
}
