#![allow(clippy::panic, clippy::string_slice, clippy::indexing_slicing, clippy::format_push_string)]
//! The shared vectors of `spec/conformance/data/vectors.json` (D82): the JS client runs the
//! same file, so typing, ordering, totals and filters agree.

use super::filter::{self, eval};
use super::json::{self, JNode, JVal};
use super::spec::tokenize;
use super::table::{self, Format};
use super::types::{list_items, parse_bool, text_cmp, url_ok, DateVal, Dec};
use std::cmp::Ordering;

const VECTORS: &str = include_str!("../../../../../spec/conformance/data/vectors.json");

fn root() -> JNode {
    json::parse(VECTORS, 0).expect("vectors.json parses")
}

fn get<'a>(n: &'a JNode, key: &str) -> &'a JNode {
    match &n.v {
        JVal::Obj(m) => &m.iter().find(|(k, _)| k == key).expect(key).1,
        _ => panic!("not an object"),
    }
}

fn arr(n: &JNode) -> &[JNode] {
    match &n.v {
        JVal::Arr(a) => a,
        _ => panic!("not an array"),
    }
}

fn s(n: &JNode) -> String {
    match &n.v {
        JVal::Str(s) => s.clone(),
        JVal::Num => VECTORS[n.start..n.end].to_string(),
        _ => panic!("not a string"),
    }
}

fn pairs(key: &str) -> Vec<(JNode, JNode)> {
    let r = root();
    arr(get(&r, key)).iter().map(|p| (arr(p)[0].clone(), arr(p)[1].clone())).collect()
}

#[test]
fn numbers() {
    for (v, ok) in pairs("numbers") {
        assert_eq!(Dec::parse(&s(&v)).is_some(), ok.v == JVal::Bool(true), "{}", s(&v));
    }
    for (a, b) in pairs("numberOrder") {
        assert_eq!(
            Dec::parse(&s(&a)).unwrap().cmp(&Dec::parse(&s(&b)).unwrap()),
            Ordering::Less,
            "{} < {}",
            s(&a),
            s(&b)
        );
    }
    for (a, b) in pairs("numberEqual") {
        assert_eq!(Dec::parse(&s(&a)).unwrap().cmp(&Dec::parse(&s(&b)).unwrap()), Ordering::Equal);
    }
    for (vals, want) in pairs("sums") {
        let ds: Vec<Dec> = arr(&vals).iter().map(|v| Dec::parse(&s(v)).unwrap()).collect();
        assert_eq!(Dec::sum(&ds).to_text(), s(&want));
    }
    for (vals, want) in pairs("avgs") {
        let ds: Vec<Dec> = arr(&vals).iter().map(|v| Dec::parse(&s(v)).unwrap()).collect();
        assert_eq!(Dec::avg(&ds).unwrap().to_text(), s(&want), "{ds:?}");
    }
}

fn opt(n: &JNode) -> Option<String> {
    match &n.v {
        JVal::Null => None,
        _ => Some(s(n)),
    }
}

fn strings(n: &JNode) -> Vec<String> {
    arr(n).iter().map(s).collect()
}

#[test]
fn figures() {
    use super::figures::{
        currency_of, money_columns, number_look, parse_currency, parse_dates, say_date, say_number,
        total_heading, DateStyle, MoneyCol,
    };
    use super::spec::Agg;
    let r = root();
    let f = get(&r, "figures");
    for case in arr(get(f, "currencyNames")) {
        let c = arr(case);
        let got = currency_of(&s(&c[0]));
        assert_eq!(got.clone().map(|x| x.sign), opt(&c[1]), "{}", s(&c[0]));
        assert_eq!(got.map(|x| x.words), opt(&c[2]), "{}", s(&c[0]));
    }
    for case in arr(get(f, "docCurrency")) {
        let c = arr(case);
        let got = parse_currency(&s(&c[0]));
        assert_eq!(got.as_ref().map(|x| x.sign.clone()), opt(&c[1]), "{}", s(&c[0]));
        if let Some(cur) = got {
            assert_eq!(cur.with, strings(&c[2]), "{}", s(&c[0]));
            assert_eq!(cur.without, strings(&c[3]), "{}", s(&c[0]));
        }
    }
    for case in arr(get(f, "money")) {
        let c = arr(case);
        let header = s(&c[1]);
        let cols: Vec<(String, Option<String>)> = header
            .split(", ")
            .map(|h| match h.split_once(" = ") {
                Some((n, calc)) => (n.to_string(), Some(calc.to_string())),
                None => (h.to_string(), None),
            })
            .collect();
        let mc: Vec<MoneyCol<'_>> =
            cols.iter().map(|(n, calc)| MoneyCol { name: n, number: true, calc: calc.as_deref() }).collect();
        let money = money_columns(&mc, &parse_currency(&s(&c[0])).unwrap());
        let names: Vec<String> =
            cols.iter().zip(money).filter(|(_, m)| *m).map(|((n, _), _)| n.clone()).collect();
        assert_eq!(names, strings(&c[2]), "{header}");
    }
    for case in arr(get(f, "says")) {
        let c = arr(case);
        let values = strings(&c[1]);
        let look = number_look(&s(&c[0]), values.iter().map(String::as_str), &s(&c[2]));
        let total = opt(&c[4]).map(|t| match t.as_str() {
            "sum" => Agg::Sum,
            "avg" => Agg::Avg,
            "min" => Agg::Min,
            _ => Agg::Max,
        });
        assert_eq!(say_number(&s(&c[3]), &look, total), s(&c[5]), "{case:?}");
    }
    for case in arr(get(f, "headings")) {
        let c = arr(case);
        let agg = match s(&c[0]).as_str() {
            "sum" => Agg::Sum,
            "avg" => Agg::Avg,
            "min" => Agg::Min,
            "max" => Agg::Max,
            _ => Agg::Count,
        };
        assert_eq!(total_heading(agg, &opt(&c[1]).unwrap_or_default()), s(&c[2]), "{case:?}");
    }
    for case in arr(get(f, "dates")) {
        let c = arr(case);
        let style = match s(&c[1]).as_str() {
            "weekday" => DateStyle::Weekday,
            "iso" => DateStyle::Iso,
            _ => DateStyle::Short,
        };
        assert_eq!(say_date(&s(&c[0]), style, false), s(&c[2]), "{}", s(&c[0]));
    }
    for case in arr(get(f, "dateSettings")) {
        let c = arr(case);
        let got = parse_dates(&s(&c[0]));
        let style = got.as_ref().map(|d| {
            match d.style {
                DateStyle::Short => "short",
                DateStyle::Weekday => "weekday",
                DateStyle::Iso => "iso",
            }
            .to_string()
        });
        assert_eq!(style, opt(&c[1]), "{}", s(&c[0]));
        if let Some(d) = got {
            assert_eq!(d.only, strings(&c[2]), "{}", s(&c[0]));
        }
    }
}

#[test]
fn calculated_columns() {
    let r = root();
    let f = get(&r, "calcs");
    let day = |v: &str| DateVal::parse(v).unwrap().key.div_euclid(86_400_000);
    let today = day(&s(get(f, "today")));
    let mut off: Vec<i64> = arr(get(f, "holidays")).iter().map(|h| day(&s(h))).collect();
    off.sort_unstable();
    for case in arr(get(f, "cases")) {
        let expr = s(&arr(case)[0]);
        let want: Vec<String> = arr(&arr(case)[1]).iter().map(s).collect();
        let mut csv = format!("{}, x = {expr}\n", s(get(f, "columns")));
        for rec in arr(get(f, "records")) {
            let cells: Vec<String> = arr(rec).iter().map(|c| format!("\"{}\"", s(c))).collect();
            csv.push_str(&cells.join(","));
            csv.push('\n');
        }
        let lines = table::lines_of(&csv, 0, csv.len(), "");
        let mut t = table::read(&csv, &lines, Format::Csv);
        table::finish(&mut t);
        let lookups: Vec<Option<super::calc::LookupTable>> = t.columns.iter().map(|_| None).collect();
        let found = super::calc::fill(&mut t, &lookups, None, Some(today), &off);
        assert!(found.is_empty() && t.found.is_empty(), "{expr}: {found:?} {:?}", t.found);
        let x = t.columns.len() - 1;
        let got: Vec<String> = t.records.iter().map(|rec| t.cell(rec, x).to_string()).collect();
        assert_eq!(got, want, "{expr}");
    }
}

#[test]
fn rules_after_calculations() {
    // D270: where the rules after a calculated column's expression start; the client agrees.
    let r = root();
    for case in arr(get(&r, "calcRules")) {
        let text = s(&arr(case)[0]);
        let (expr, rules) = match super::calc::rules_at(&text) {
            Some(at) => {
                (text.get(..at).unwrap().trim_end().to_string(), Some(text.get(at..).unwrap().to_string()))
            }
            None => (text.clone(), None),
        };
        let want = match &arr(case)[2].v {
            JVal::Null => None,
            _ => Some(s(&arr(case)[2])),
        };
        assert_eq!((expr, rules), (s(&arr(case)[1]), want), "{text}");
    }
}

#[test]
fn date_shifts() {
    use super::dates::{parse_amount, shift};
    use super::filter::civil_from_days;
    let day = |v: &str| DateVal::parse(v).unwrap().key.div_euclid(86_400_000);
    let r = root();
    for case in arr(get(&r, "dateShifts")) {
        let c = arr(case);
        let (start, change) = (s(&c[0]), s(&c[1]));
        let mut off: Vec<i64> = arr(&c[2]).iter().map(|h| day(&s(h))).collect();
        off.sort_unstable();
        let sign = if change.starts_with('-') { -1 } else { 1 };
        let amount = parse_amount(&change[1..]).unwrap();
        let got = shift(day(&start), sign, amount, &off).map(|d| {
            let (y, m, dd) = civil_from_days(d);
            format!("{y:04}-{m:02}-{dd:02}")
        });
        let want = match c[3].v {
            JVal::Null => None,
            _ => Some(s(&c[3])),
        };
        assert_eq!(got, want, "{start} {change}");
    }
}

#[test]
fn dates_bools_urls_lists_text() {
    for (v, key) in pairs("dates") {
        let want: i64 = s(&key).parse().unwrap();
        assert_eq!(DateVal::parse(&s(&v)).map(|d| d.key), Some(want), "{}", s(&v));
    }
    let r = root();
    for v in arr(get(&r, "badDates")) {
        assert!(DateVal::parse(&s(v)).is_none(), "{}", s(v));
    }
    for (v, want) in pairs("bools") {
        let want = match want.v {
            JVal::Bool(b) => Some(b),
            _ => None,
        };
        assert_eq!(parse_bool(&s(&v)), want, "{}", s(&v));
    }
    for (v, ok) in pairs("urls") {
        assert_eq!(url_ok(&s(&v)), ok.v == JVal::Bool(true), "{}", s(&v));
    }
    for (v, items) in pairs("lists") {
        let want: Vec<String> = arr(&items).iter().map(s).collect();
        assert_eq!(list_items(&s(&v)), want);
    }
    for (a, b) in pairs("textOrder") {
        assert_eq!(text_cmp(&s(&a), &s(&b)), Ordering::Less, "{} < {}", s(&a), s(&b));
    }
}

#[test]
fn filters() {
    let r = root();
    let f = get(&r, "filters");
    let mut csv = s(get(f, "columns"));
    csv.push('\n');
    for rec in arr(get(f, "records")) {
        let cells: Vec<String> = arr(rec).iter().map(|c| format!("\"{}\"", s(c))).collect();
        csv.push_str(&cells.join(","));
        csv.push('\n');
    }
    let lines = table::lines_of(&csv, 0, csv.len(), "");
    let mut t = table::read(&csv, &lines, Format::Csv);
    table::finish(&mut t);
    assert!(t.found.is_empty(), "{:?}", t.found);
    let today = DateVal::parse(&s(get(f, "today")));
    for case in arr(get(f, "cases")) {
        let text = s(&arr(case)[0]);
        let want: Vec<String> = arr(&arr(case)[1]).iter().map(s).collect();
        let toks = tokenize(&text);
        let parsed = filter::parse(&toks, &text, &t).unwrap_or_else(|e| panic!("{text}: {}", e.message));
        let got: Vec<String> = t
            .records
            .iter()
            .filter(|rec| parsed.terms.iter().all(|(_, e)| eval(e, rec, &t, today, &[])))
            .map(|rec| t.cell(rec, 0).to_string())
            .collect();
        assert_eq!(got, want, "{text}");
    }
    for case in arr(get(f, "errors")) {
        let text = s(&arr(case)[0]);
        let toks = tokenize(&text);
        let err = filter::parse(&toks, &text, &t).expect_err(&text);
        assert_eq!(err.message, s(&arr(case)[1]), "{text}");
    }
}

fn parse(src: &str, vars: &[(&str, &str)]) -> (String, Vec<String>) {
    let reg = crate::builtins();
    let opts = selfscribe_core::ParseOptions {
        plugins: Some(&reg),
        vars: vars.iter().map(|(k, v)| ((*k).to_string(), (*v).to_string())).collect(),
        ..selfscribe_core::ParseOptions::default()
    };
    let doc = selfscribe_core::parse(src, &opts);
    let html = selfscribe_core::render_html(&doc).html;
    (html, doc.diagnostics.iter().map(selfscribe_core::Diagnostic::to_fixture_line).collect())
}

#[test]
fn views_find_blocks_before_and_after_and_inside_lists() {
    let src =
        "~~~ selfscribe\nuse data\n~~~\nview: t as list\n- item\n  ```data t\n  a, b:number\n  x, 1\n  ```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert_eq!(html.matches("self-view-list").count(), 1);
    assert!(
        html.contains("<li><span class=\"self-card-title\">x</span> <span class=\"self-meta\">1</span></li>"),
        "{html}"
    );
    // Indented body lines lose the opener's indentation; spans still point at the cells.
    let at = src.find("x, 1").unwrap();
    assert!(html.contains(&format!("[{at},{}", at + 4)), "{html}");
}

#[test]
fn a_map_view_names_its_colour_column_and_prints_a_table_statically() {
    // D219: the app draws the map; a static page has the records as a table.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data places\nname, kind:choice(cafe|shop), lat:number, lng:number\nPier, cafe, 38.7075, -9.1364\nMarket, shop, 38.7069, -9.1459\n```\n\nview: places as map\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.contains("\"kind\":\"map\",\"by\":\"kind\""), "{html}");
    assert!(html.contains("<table class=\"self-table\">"), "{html}");
}

#[test]
fn a_flow_view_colours_by_the_first_choice_that_is_not_its_lanes() {
    // D222: lanes by `who`, colours by `status`; a static page has the table.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data tasks\ntask, who:choice(Ada|Bo), status:choice(todo|done), after\nDesign, Ada, done,\nBuild, Bo, todo, Design\n```\n\nview: tasks as flow group who\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.contains("\"kind\":\"flow\",\"by\":\"status\""), "{html}");
    assert!(html.contains("<table class=\"self-table\">"), "{html}");
}

#[test]
fn a_board_has_lanes_limits_and_a_tone() {
    // D249: `group` is the lanes, `limit` a number alone or after a column's value, `tone` a column.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data tasks\ntask, who, status:choice(todo|doing|done), size:choice(S|L)\nDesign, Ada, doing, S\n```\n\nview: tasks as board by status group who limit 5, doing 2, \"in review\" 1 tone size\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.contains("\"kind\":\"board\",\"by\":\"status\""), "{html}");
    assert!(html.contains("\"group\":\"who\""), "{html}");
    assert!(html.contains("\"limits\":[[null,5],[\"doing\",2],[\"in review\",1]]"), "{html}");
    assert!(html.contains("\"tone\":\"size\""), "{html}");
    let (_, diags) = parse(&src.replace("limit 5, doing 2, \"in review\" 1", "limit doing"), &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("'limit doing' needs a number after it"), "{diags:?}");
}

#[test]
fn a_flow_view_has_a_link_and_a_direction() {
    // D250: `link` names a column or another table, kept as written; `as flow down`.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data people\nname, manager, role\nAda, , Chief\nBo, Ada, Cook\n```\n\n```data reports as hidden\nto, from, label\nBo, Ada, trains\n```\n\nview: people as flow down link manager\n\nview: people as flow across link reports\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.contains("\"link\":\"manager\",\"direction\":\"down\""), "{html}");
    assert!(html.contains("\"link\":\"reports\",\"direction\":\"across\""), "{html}");
    // The table of links goes along with the view, its `from` column named.
    assert!(html.contains("\"related\":[{\"name\":\"reports\",\"via\":\"from\""), "{html}");
    assert_eq!(html.matches("\"related\":").count(), 1, "{html}");
    let (_, diags) = parse(&src.replace("link reports", "link nobody"), &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("'link nobody' is neither a column nor a data block"), "{diags:?}");
}

#[test]
fn a_view_carries_its_rules_as_written() {
    // D259: `when` may come many times; each rule goes along as written, up to the next option.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data jobs\ntitle, status:choice(todo|done), due:date, total:number\nPaint, todo, 2026-09-10, 1200\n```\n\nview: jobs as table when due < today and status is not done -> red mark when total > 1000 -> bold in total sort due\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.contains("\"when\":[\"due \\u003c today and status is not done -\\u003e red mark\",\"total \\u003e 1000 -\\u003e bold in total\"]"), "{html}");
    assert!(html.contains("\"sort\":[[\"due\""), "{html}");
    // A comma may come before each further rule, so a reader sees where one ends.
    let (html, diags) = parse(&src.replace("red mark when", "red mark, when"), &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(
        html.contains("\"when\":[\"due \\u003c today and status is not done -\\u003e red mark\",\"total"),
        "{html}"
    );
    let (_, diags) = parse(&src.replace("-> bold in total", "bold"), &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("needs a test, ->, and what it does"), "{diags:?}");
}

#[test]
fn a_view_carries_its_buttons() {
    // D267: `button LABEL runs ACTION`, many times; a label of several words or quoted; a static
    // table draws no button.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data plants\nname, room\nFern, Bathroom\n```\n\nview: plants as table button Watered runs watered, button Moved room runs move-it button \"Sort as new\" runs flow:fresh sort name\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.contains("\"buttons\":[[\"Watered\",\"watered\"],[\"Moved room\",\"move-it\"],[\"Sort as new\",\"flow:fresh\"]]"), "{html}");
    assert!(html.contains("\"sort\":[[\"name\""), "{html}");
    assert!(!html.contains("<button"), "{html}");
    // Without `runs`, or without an action after it, the line says what is missing.
    for bad in ["button Watered sort name", "button Watered runs sort name", "button runs watered"] {
        let (html, diags) = parse(&src.replace("button Watered runs watered, button Moved room runs move-it button \"Sort as new\" runs flow:fresh sort name", bad), &[]);
        assert!(
            diags.iter().any(|d| d.contains("'button' needs a label, 'runs' and an action")),
            "{bad}: {diags:?}"
        );
        assert!(!html.contains("\"buttons\""), "{bad}: {html}");
    }
}

#[test]
fn a_form_has_lines_groups_help_and_placeholders() {
    // D170: `layout` names the lines of a form; `help` and `placeholder` are a column's.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data quotes as form layout Client: name | email, \"Terms and dates\": due, notes\nname:text required placeholder 'Jane Doe', email:text help 'required for the receipt', due:date, notes, id:number\nA, a@x.org, 2026-01-01, n, 1\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(
        html.contains("<fieldset class=\"self-group\"><legend>Client</legend><div class=\"self-row\"><label class=\"self-field\"><span>name</span><input type=\"text\" placeholder=\"Jane Doe\" disabled></label><label class=\"self-field\"><span>email</span><input type=\"text\" disabled><small>required for the receipt</small></label></div></fieldset>"),
        "{html}"
    );
    assert!(html.contains("<legend>Terms and dates</legend><div class=\"self-row\"><label class=\"self-field\"><span>due</span>"), "{html}");
    // The layout's fields are the view's columns: `id` is not in the form.
    assert!(!html.contains("<span>id</span>"), "{html}");
    assert!(
        html.contains("\"layout\":[{\"group\":\"Client\",\"fields\":[\"name\",\"email\"]},{\"group\":\"Terms and dates\",\"fields\":[\"due\"]},{\"group\":\"Terms and dates\",\"fields\":[\"notes\"]}]")
            || html.contains("&quot;layout&quot;:[{&quot;group&quot;:&quot;Client&quot;,&quot;fields&quot;:[&quot;name&quot;,&quot;email&quot;]}"),
        "{html}"
    );
    // A field named twice, and a name that is no column, are said.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data t as form layout a | a, zz\na, b\n1, 2\n```\n";
    let (_, diags) = parse(src, &[]);
    assert_eq!(diags.len(), 2, "{diags:?}");
    assert!(
        diags[0].contains("'a' is in the layout twice") && diags[1].contains("unknown column 'zz'"),
        "{diags:?}"
    );
}

#[test]
fn a_form_carries_the_records_its_columns_pick_from() {
    // D171: a form shows the linked record and works lookups out as they are typed; other
    // views of the same table carry no records.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data clients as hidden\nname, rate:number\nHarbour Co, 80\n```\n```data jobs as hidden\njob, client:choice(from clients.name), hours:number, total = hours * client.rate\nSurvey, Harbour Co, 2\n```\nview: jobs as form\n\nview: jobs\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let peek = "peek&quot;:{&quot;columns&quot;:[&quot;name&quot;,&quot;rate&quot;],&quot;records&quot;:[[&quot;Harbour Co&quot;,&quot;80&quot;]]}";
    let plain = "\"peek\":{\"columns\":[\"name\",\"rate\"],\"records\":[[\"Harbour Co\",\"80\"]]}";
    assert_eq!(html.matches(peek).count() + html.matches(plain).count(), 1, "{html}");
}

#[test]
fn a_form_shows_another_tables_records_as_lines() {
    // D172: a name alone on a layout's line that is a table picking from this one.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data quotes as hidden\ntitle, client\nQuay, Harbour Co\n```\n```data items as hidden\nquote:choice(from quotes.title), what, qty:number\nQuay, Survey, 2\n```\nview: quotes as form layout title | client, Lines: items\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("{\"group\":\"Lines\",\"fields\":[],\"records\":\"items\"}"), "{flat}");
    assert!(flat.contains("\"related\":[{\"name\":\"items\",\"via\":\"quote\",\"key\":\"title\",\"payload\":{\"source\":{\"name\":\"items\""), "{flat}");
    assert!(flat.contains("\"title\":\"items (lines)\""), "{flat}");
    // On a page, the lines are an empty table with the table's own columns.
    assert!(html.contains("<legend>Lines</legend><table class=\"self-lines\"><thead><tr><th>what</th><th>qty</th></tr></thead><tbody><tr><td></td><td></td></tr>"), "{html}");
    // A table that does not pick from this one is said.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data quotes as hidden\ntitle\nQuay\n```\n```data other as hidden\na\n1\n```\nview: quotes as form layout title, other\n";
    let (_, diags) = parse(src, &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("no column of 'other' is a choice(from quotes.…)"), "{diags:?}");
}

#[test]
fn a_form_goes_in_steps_and_shows_a_field_on_a_test() {
    // D174: `as form steps`, and `if TEST` on a column.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data t as form steps layout One: kind, Two: vat\nkind:choice(firm|person), vat:text if kind = firm required\nfirm, GB1\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("\"flow\":\"steps\""), "{flat}");
    assert!(flat.contains("\"required\":true,\"if\":{\"text\":\"kind = firm\",\"test\":"), "{flat}");
    // A test that does not read is said.
    let src =
        "~~~ selfscribe\nuse data\n~~~\n```data t as form\nkind, vat:text if nothing = firm\na, b\n```\n";
    let (_, diags) = parse(src, &[]);
    assert!(diags.len() == 1 && diags[0].contains("if:"), "{diags:?}");
}

#[test]
fn a_column_follows_a_value_until_one_is_typed() {
    // D175: an empty `price` holds the item's price, and the sums read it; a typed one stays.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data stock as hidden\nitem, price:number\nPlank, 18.50\n```\n```data lines\nitem:choice(from stock.item), qty:number, price:number follows item.price required, total = qty * price\nPlank, 2,\nPlank, 2, 15\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("\"Plank\",\"2\",\"18.50\",\"37.00\"]"), "{flat}");
    assert!(flat.contains("\"Plank\",\"2\",\"15\",\"30\"]"), "{flat}");
    assert!(flat.contains("\"followed\":[[0,2]]"), "{flat}");
    assert!(flat.contains("\"follows\":\"item.price\""), "{flat}");
    // A sum that does not read is said.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data t\na, b:number follows nothing.here\n1,\n```\n";
    let (_, diags) = parse(src, &[]);
    assert!(diags.len() == 1 && diags[0].contains("follows:"), "{diags:?}");
}

#[test]
fn dates_follow_other_dates() {
    // D225: `+4wd` after the record's own start, `&` after what it waits for (the latest end),
    // `&+2wd` a gap in working days; every reader sees the days, the payload what was written.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data plan\ntask, start:date, end:date, after\nSurvey, 2026-06-01, +4wd,\nKiosks, &, +3d, Survey\nSigns, &+2wd, +1wd, Survey\nOpen, &, , Kiosks|Signs\nStagger, +1w, ,\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("\"Survey\",\"2026-06-01\",\"2026-06-05\""), "{flat}");
    assert!(flat.contains("\"Kiosks\",\"2026-06-06\",\"2026-06-09\""), "{flat}");
    assert!(flat.contains("\"Signs\",\"2026-06-10\",\"2026-06-11\""), "{flat}");
    assert!(flat.contains("\"Open\",\"2026-06-12\",\"\""), "{flat}");
    // `+1w` in the first date column: a week after the record above starts.
    assert!(flat.contains("\"Stagger\",\"2026-06-19\""), "{flat}");
    // (`&` is written `\u0026` inside the page's script.)
    assert!(flat.contains("\"linked\":[[0,2,\"+4wd\"],[1,1,\"\\u0026\"]"), "{flat}");
    // Columns not declared: a column of dates and links is still a date column.
    let src =
        "~~~ selfscribe\nuse data\n~~~\n```data p\ntask, start, end\nA, 2026-06-01, +2d\nB, &, +1d\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.replace("&quot;", "\"").contains("\"B\",\"2026-06-04\",\"2026-06-05\""), "{html}");
    // Start to start: `&s+2d` is two days after what it waits for starts.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data p\ntask, start:date, end:date, after\nA, 2026-06-01, +4d,\nB, &s+2d, +1d, A\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.replace("&quot;", "\"").contains("\"B\",\"2026-06-03\",\"2026-06-04\""), "{html}");
    // Across tables (D228): `after` names a phase of another table; `&` follows its end.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data phases\nname, from:date, to:date\nDesign, 2026-06-01, +2w\n```\n```data tasks\ntask, start:date, end:date, after:choice(from phases.name)\nBuild, &, +3d, Design\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.replace("&quot;", "\"").contains("\"Build\",\"2026-06-16\",\"2026-06-19\""), "{html}");
    // A loop and a link with nothing above are said, at the cell.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data p\ntask, start:date, end:date, after\nA, &, +1d, B\nB, &, +1d, A\n```\n";
    let (_, diags) = parse(src, &[]);
    assert!(diags.iter().any(|d| d.contains("cannot work out '&'")), "{diags:?}");
    let src = "~~~ selfscribe\nuse data\n~~~\n```data p\ntask, start:date\nA, +1d\n```\n";
    let (_, diags) = parse(src, &[]);
    assert!(diags.len() == 1 && diags[0].contains("no record above"), "{diags:?}");
}

#[test]
fn a_change_starts_a_record_in_another_table() {
    // D176: `on TEST add TABLE`; the table goes along without its records.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data tasks as hidden\nquote:choice(from quotes.title), task:text default 'Send the invoice', done:toggle\nDeck, Call, no\n```\n```data quotes\ntitle, status:choice(draft|won) on status = won add tasks\nDeck, draft\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("\"on\":{\"text\":\"status = won\",\"test\":"), "{flat}");
    assert!(flat.contains(",\"add\":\"tasks\"}"), "{flat}");
    assert!(flat.contains("\"starts\":[{\"name\":\"tasks\",\"via\":\"quote\",\"key\":\"title\",\"payload\":{\"source\":{\"name\":\"tasks\""), "{flat}");
    assert!(flat.contains("\"records\":[],\"view\":{\"kind\":\"table\""), "{flat}");
    // A table that does not pick from this one is said, once.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data other as hidden\na\n1\n```\n```data quotes\ntitle, status:text on status = won add other\nDeck, draft\n```\nview: quotes\n";
    let (_, diags) = parse(src, &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("on: no column of 'other' is a choice(from quotes.…)"), "{diags:?}");
}

#[test]
fn who_changes_records_is_named() {
    // D178: `editors` on a block holds for its views; a view may name its own; a column too.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data quotes editors ana, \"Tom Reid\"\ntitle, price:number editors ana|Tom Reid\nDeck, 5\n```\nview: quotes as cards\n\nview: quotes editors kit\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert_eq!(flat.matches("\"editors\":[\"ana\",\"Tom Reid\"]").count(), 5, "{flat}");
    assert_eq!(flat.matches(",\"editors\":[\"kit\"]").count(), 1, "{flat}");
}

#[test]
fn a_cell_keeps_within_its_least_most_and_shape() {
    // D179: `min`, `max` (numbers, dates, the length of text) and `pattern`.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data t\nqty:number min 1 max 10, code:text pattern AA-99, name:text max 5, due:date min 2026-01-01\n0, ab-12, Anna, 2026-02-01\n11, AB12, Annabel, 2025-12-31\n5, AB-12, Ann, 2026-01-01\n```\n";
    let (html, diags) = parse(src, &[]);
    let said: Vec<&str> = diags
        .iter()
        .map(|d| d.split_once(' ').map_or("", |x| x.1).split_once(' ').map_or("", |x| x.1))
        .collect();
    assert_eq!(
        said,
        vec![
            "'0' is less than 1 (column 'qty')",
            "'11' is more than 10 (column 'qty')",
            "'AB12' does not fit the pattern AA-99 (column 'code')",
            "'Annabel' is longer than 5 characters (column 'name')",
            "'2025-12-31' is less than 2026-01-01 (column 'due')",
        ],
        "{diags:?}"
    );
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("\"atLeast\":\"1\",\"atMost\":\"10\""), "{flat}");
    assert!(flat.contains("\"pattern\":\"AA-99\""), "{flat}");
}

#[test]
fn warn_tells_about_a_value_outside_its_limits_and_lets_it_stand() {
    // D209: with `warn` the value is told about and not drawn as wrong.
    let strict = "~~~ selfscribe\nuse data\n~~~\n```data t\nitem, qty:number max 10\nDeck, 11\n```\n";
    let (html, diags) = parse(strict, &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(html.contains("self-bad"), "{html}");
    let (html, diags) = parse(&strict.replace("max 10", "max 10 warn"), &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("'11' is more than 10 (column 'qty')"), "{diags:?}");
    assert!(!html.contains("self-bad"), "{html}");
    assert!(html.replace("&quot;", "\"").contains("\"warn\":true"), "{html}");
}

#[test]
fn inline_views_warn_and_today_comes_from_the_host() {
    let src = "~~~ selfscribe\nuse data\ninline {{_}} -> view\n~~~\n```data d as hidden\nwhen:date\n2026-01-01\n2026-03-01\n```\nsee {{d}}\nview: d filter when < today\n";
    let (html, diags) = parse(src, &[("today", "2026-02-01")]);
    assert_eq!(diags, vec!["warning 10:5 view needs a line or block rule".to_string()]);
    assert!(html.contains("see {{d}}"), "{html}");
    assert_eq!(html.matches("<time").count(), 1, "{html}");
    let (html, _) = parse(src, &[]);
    assert_eq!(html.matches("<time").count(), 2, "{html}");
}

#[test]
fn a_view_line_takes_the_documents_values() {
    // `{{slug}}` in a view's filter is the document's own value, or the merge row's before it.
    let src = "~~~ selfscribe\nuse data\nset slug bee\n~~~\n```data d as hidden\nname, model\nAnt hill, ant\nBee hive, bee\n```\nview: d as table filter model = {{slug}}\n";
    // The rows the table shows (the records under it are all there, for the page to filter).
    let shown = |html: &str| (html.contains("<td>Ant hill</td>"), html.contains("<td>Bee hive</td>"));
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert_eq!(shown(&html), (false, true), "{html}");
    assert!(html.replace("&quot;", "\"").contains("\"text\":\"model = bee\""), "{html}");
    let (html, diags) = parse(src, &[("slug", "ant")]);
    assert!(diags.is_empty(), "{diags:?}");
    assert_eq!(shown(&html), (true, false), "{html}");
    // With a rule that draws `{{name}}` in the text, the view line still reads the name.
    let ruled = src.replace("set slug bee\n", "set slug bee\ninline {{_}} -> var\n");
    let (html, diags) = parse(&ruled, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    assert_eq!(shown(&html), (false, true), "{html}");
    // A name nothing sets stays as written: it matches no row.
    let (html, _) = parse(&src.replace("{{slug}}", "{{nothing}}"), &[]);
    assert_eq!(shown(&html), (false, false), "{html}");
}

#[test]
fn totals_over_related_rows() {
    // Each client's total of its jobs, where a job's own total looks the client's rate up.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data clients\nname, rate:number, billed = sum(jobs.total), jobs = count(jobs), mean = avg(jobs.hours)\nHarbour Co, 80\nFerry Ltd, 100\nNobody, 50\n```\n\n```data jobs\njob, client:choice(from clients.name), hours:number, total = hours * client.rate\nSurvey, Harbour Co, 12\nRepair, Harbour Co, 3.5\nPaint, Ferry Ltd, 2\n```\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    // Harbour Co: 12 * 80 + 3.5 * 80 = 1240.0 over two jobs, 7.75 hours on average.
    assert!(html.contains("\"Harbour Co\",\"80\",\"1240.0\",\"2\",\"7.75\""), "{html}");
    assert!(html.contains("\"Ferry Ltd\",\"100\",\"200\",\"1\",\"2\""), "{html}");
    assert!(html.contains("\"Nobody\",\"50\",\"0\",\"0\",\"\""), "{html}");
    // Totals that cannot be read say why, at the header.
    let bad = "~~~ selfscribe\nuse data\n~~~\n```data clients\nname, n = count(jobs), m = sum(trips.cost)\nA\n```\n\n```data jobs\nwhat, client\nx, A\n```\n";
    let (_, diags) = parse(bad, &[]);
    assert_eq!(diags.len(), 2, "{diags:?}");
    assert!(diags[0].ends_with("no column of 'jobs' is a choice(from clients.…) (column 'n')"), "{diags:?}");
    assert!(diags[1].ends_with("unknown source 'trips' (column 'm')"), "{diags:?}");
}

/// `parse`, with the files a resolver gives (by key).
fn parse_with(src: &str, files: &[(&str, &str)]) -> (String, Vec<String>) {
    let reg = crate::builtins();
    let resolver = |key: &str| files.iter().find(|(k, _)| *k == key).map(|(_, v)| (*v).to_string());
    let opts = selfscribe_core::ParseOptions {
        plugins: Some(&reg),
        resolver: Some(&resolver),
        ..selfscribe_core::ParseOptions::default()
    };
    let doc = selfscribe_core::parse(src, &opts);
    let html = selfscribe_core::render_html(&doc).html;
    (html, doc.diagnostics.iter().map(selfscribe_core::Diagnostic::to_fixture_line).collect())
}

#[test]
fn totals_over_a_table_kept_in_a_file() {
    // D270: the rows are in a file whose `choice(from FILE)` column points at this one, which
    // is a file too (a view of it) or a block that reads it. The picks' own points come from a
    // lookup into a third file, so the file is read with its lookups and calculations.
    let players = "name,points = sum(\"data/picks.csv\".points),picks = count(\"data/picks.csv\"),mean = avg(\"data/picks.csv\".points)\nNan\nAna\nJo\n";
    let picks = "player:choice(from data/players.csv),match:choice(from data/matches.csv),guess:number,points = if(guess = match.goals; 3; 0)\nNan,M1,2\nAna,M1,1\nNan,M2,0\n";
    let matches = "id,goals:number\nM1,2\nM2,0\n";
    let files = [("data/players.csv", players), ("data/picks.csv", picks), ("data/matches.csv", matches)];
    let (html, diags) = parse_with("~~~ selfscribe\nuse data\n~~~\nview: data/players.csv\n", &files);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(flat.contains("\"Nan\",\"6\",\"2\",\"3\"]"), "{flat}");
    assert!(flat.contains("\"Ana\",\"0\",\"1\",\"0\"]"), "{flat}");
    assert!(flat.contains("\"Jo\",\"0\",\"0\",\"\"]"), "{flat}");
    // A block that reads the file is the same table: the link names its file. Its header can
    // total a block of the document that reads the other file.
    let doc = "~~~ selfscribe\nuse data\n~~~\n```data picks from data/picks.csv as hidden\n```\n\n```data players from data/players.csv\n% name, again = sum(picks.points)\n```\n";
    let (html, diags) = parse_with(doc, &files);
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.replace("&quot;", "\"").contains("\"Nan\",\"6\",\"2\",\"3\",\"6\"]"), "{html}");
    // A file whose rows do not point here, and one that cannot be read, say so at the header.
    let lone = "name,n = count(\"data/matches.csv\"),m = count(\"data/nothing.csv\")\nNan\n";
    let (_, diags) = parse_with(
        "~~~ selfscribe\nuse data\n~~~\nview: data/players.csv\n",
        &[("data/players.csv", lone), ("data/matches.csv", matches)],
    );
    assert_eq!(diags.len(), 2, "{diags:?}");
    assert!(
        diags[0].ends_with("no column of 'data/matches.csv' is a choice(from data/players.csv) (column 'n')"),
        "{diags:?}"
    );
    assert!(diags[1].ends_with("cannot resolve data file 'data/nothing.csv' (column 'm')"), "{diags:?}");
}

#[test]
fn rules_after_a_calculated_column() {
    // D270: `hidden` (and `readonly`, `help`, `if`) after the expression; the rules about what
    // is typed are taken off with a problem each.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data t\na:number, b:number, sum = a + b hidden, note = concat(a; 'x') help 'Worked out' if b = 2\n1, 2\n```\n\nview: t columns a, sum\n";
    let (html, diags) = parse(src, &[]);
    assert!(diags.is_empty(), "{diags:?}");
    let flat = html.replace("&quot;", "\"");
    assert!(
        flat.contains("{\"name\":\"sum\",\"type\":\"number\",\"calc\":\"a + b\",\"hidden\":true}"),
        "{flat}"
    );
    assert!(
        flat.contains("\"calc\":\"concat(a; 'x')\",\"help\":\"Worked out\",\"if\":{\"text\":\"b = 2\""),
        "{flat}"
    );
    // The block's own table leaves the hidden column out; the view that names it shows it.
    assert_eq!((html.matches(">sum</th>").count(), html.matches(">note</th>").count()), (1, 1), "{html}");
    let (html, diags) = parse(&src.replace("a + b hidden", "a + b required default 3"), &[]);
    assert_eq!(diags.len(), 2, "{diags:?}");
    assert!(
        diags[0].ends_with(
            "'required' does not apply to a calculated column, which nothing is typed in (column 'sum')"
        ),
        "{diags:?}"
    );
    assert!(diags[1].contains("'default' does not apply"), "{diags:?}");
    assert!(html.replace("&quot;", "\"").contains("\"calc\":\"a + b\"}"), "{html}");
    // In a `from` block's header too.
    let (html, diags) = parse_with(
        "~~~ selfscribe\nuse data\n~~~\n```data t from t.csv\n% a:number, twice = a * 2 hidden\n```\n",
        &[("t.csv", "a\n4\n")],
    );
    assert!(diags.is_empty(), "{diags:?}");
    assert!(html.replace("&quot;", "\"").contains("\"calc\":\"a * 2\",\"hidden\":true"), "{html}");
}

#[test]
fn large_sources_are_capped_statically() {
    let mut src = String::from("~~~ selfscribe\nuse data\n~~~\n```data big\nn:number, s\n");
    for i in 0..5000 {
        src.push_str(&format!("{i}, row {i}\n"));
    }
    src.push_str("```\nview: big sort n desc sum n\n");
    let (html, diags) = parse(&src, &[]);
    assert_eq!(diags, [] as [std::string::String; 0]);
    assert_eq!(html.matches("<p class=\"self-view-note\">Showing 1000 of 5000 records</p>").count(), 2);
    // A sum is a bare figure under its column, grouped in thousands.
    assert!(
        html.contains("<tfoot><tr><td class=\"self-num\">12,497,500</td><td></td></tr></tfoot>"),
        "{html}"
    );
    // Every record is in the payload.
    assert!(html.contains("\"row 4999\"") && html.contains("\"row 0\""));
}

/// A budget as `examples/budget.self` keeps it: `set currency £`, money columns worked out
/// from another table's, tiles, a plain table with a highlight and a list.
const BUDGET: &str = "~~~ selfscribe\nuse data\nset currency £\nset dates weekday for due\n~~~\n\
view: plan as stats sum spent, left plain\n\n\
```data bills as table columns item, amount, due, paid group category sum amount\n\
item, category:choice(from plan.category), amount:number, due:date, paid:bool, cleared = if(paid; amount; 0.00)\n\
Rent, Home, 1095.00, 2026-09-01, yes\nEnergy, Home, 96.40, 2026-09-12, no\nConcert, Fun, 2058.50, 2026-09-27, no\n```\n\n\
view: bills as list columns item, amount, due filter not paid sum amount plain\n\n\
```data plan as table plain sum planned, left when left < 0 -> red\n\
category, planned:number, spent = sum(bills.cleared), left = planned - sum(bills.amount)\nHome, 1480.00\nFun, 150.00\n```\n";

#[test]
fn figures_read_as_the_client_writes_them() {
    let (html, diags) = parse(BUDGET, &[]);
    assert_eq!(diags, [] as [std::string::String; 0]);
    // Tiles: each total a large figure, with the document's currency (whole pounds where every
    // value is whole), its words without it.
    assert!(
        html.contains("<div class=\"self-stats\"><div class=\"self-stat\"><strong class=\"self-stat-figure\">£1,095</strong><span class=\"self-stat-caption\">spent</span></div>"),
        "{html}"
    );
    assert!(html.contains("<strong class=\"self-stat-figure\">-£1,619.90</strong><span class=\"self-stat-caption\">left</span>"), "{html}");
    // Cells grouped, with the sign; dates in the reader's short form, with the weekday for `due`.
    assert!(html.contains("<td class=\"self-num\">£1,095.00</td>"), "{html}");
    assert!(html.contains("<time datetime=\"2026-09-01\">Tue, 1 Sept 2026</time>"), "{html}");
    // A group's line says how many and its sum; the totals row says Total.
    assert!(html.contains("Home <span class=\"self-count\">2 · Amount £1,191.40</span>"), "{html}");
    assert!(
        html.contains("<tfoot><tr><td class=\"self-total-label\">Total</td><td class=\"self-num\">£3,249.90</td><td></td><td></td></tr></tfoot>"),
        "{html}"
    );
    // A list's totals as words under it, tidy.
    assert!(html.contains("<p class=\"self-view-totals\">Amount £2,154.90</p>"), "{html}");
    // The plain plan: worked-out money in quiet cells, the row over budget in red.
    assert!(html.contains("<tr class=\"self-look\" style=\"--self-look:#e5484d\"><td>Fun</td>"), "{html}");
    assert!(html.contains("<td class=\"self-num self-calc\">-£1,908.50</td>"), "{html}");
    assert!(
        html.contains("<td class=\"self-total-label\">Total</td><td class=\"self-num\">£1,630</td>"),
        "{html}"
    );
    assert!(!html.contains("sum spent"), "{html}");
}

#[test]
fn a_signature_column_is_drawn_small_and_a_printed_form_has_a_line_to_sign_on() {
    // D258: `signature` is a type, so its rules are read; a good cell is drawn with its date.
    let src = "~~~ selfscribe\nuse data\n~~~\n```data consent\nname, sig:signature required\nAna, \"pen 3: 12,96 40,60 61,92; signed 2026-11-21 14:05\"\nBo, Bo signed this\n```\n\nview: consent as form\n";
    let (html, diags) = parse(src, &[]);
    assert_eq!(diags.len(), 1, "{diags:?}");
    assert!(diags[0].contains("'Bo signed this' is not a signature (column 'sig')"), "{diags:?}");
    assert!(!diags[0].contains("unknown type"), "{diags:?}");
    assert!(
        html.contains("<figure class=\"self-sig\"><svg class=\"self-sig-svg\" viewBox=\"0 0 420 150\""),
        "{html}"
    );
    assert!(html.contains("<path d=\"M12 96Q40 60 50.5 76L61 92\"/>"), "{html}");
    assert!(html.contains("<figcaption>21 Nov 2026</figcaption>"), "{html}");
    assert!(html.contains("<span class=\"self-bad\">Bo signed this</span>"), "{html}");
    assert!(html.contains("<svg class=\"self-sig-blank\""), "{html}");
    assert!(
        html.contains("\"type\":\"signature\"") || html.contains("&quot;type&quot;:&quot;signature&quot;"),
        "{html}"
    );
}

#[test]
#[ignore = "timing; run with --release -- --ignored --nocapture"]
fn time_ten_thousand_records() {
    let mut src = String::from(
        "~~~ selfscribe\nuse data\n~~~\n```data big\nname, status:choice(todo|doing|done), due:date, amount:number\n",
    );
    for i in 0..10_000 {
        src.push_str(&format!(
            "Item {i}, {}, 2026-{:02}-{:02}, {}.{}\n",
            ["todo", "doing", "done"][i % 3],
            i % 12 + 1,
            i % 28 + 1,
            (i * 7) % 100,
            i % 10
        ));
    }
    src.push_str("```\n\nview: big sort amount desc sum amount\n");
    let t = std::time::Instant::now();
    let mut n = 0;
    for _ in 0..5 {
        n += parse(&src, &[]).0.len();
    }
    println!(
        "10k records, block and view: {:.1} ms per parse ({n} bytes of html)",
        t.elapsed().as_secs_f64() * 1000.0 / 5.0
    );
}
