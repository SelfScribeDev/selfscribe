//! Chart views (D134): a total per category, drawn as a static SVG with a table of the same
//! numbers, for hosts without the client half. The client draws its own chart from the payload
//! (and the same rules); the static drawing (`chartdraw`) has its size and axes, so nothing moves
//! when the client draws over it.

use super::chartdraw::Look;
use super::figures::{heading, total_heading, words_of, Figures};
use super::render::{groups, iso, name_of, total, ty_of, Plan, MONTHS};
use super::spec::{Agg, ChartType, Period, Spec};
use super::table::{Record, Table};
use super::types::{days_from_civil, rating_of, ColType, DateVal, Dec};

pub use super::chartdraw::draw;

/// At most this many date buckets are filled in between the first and the last; a longer
/// range shows only the buckets that have records.
const MAX_FILLED: i64 = 400;

/// One series: a name and a value per category (`None`: no value, a gap).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Series {
    pub name: String,
    pub values: Vec<Option<String>>,
}

/// What a chart shows: categories, series of exact decimal values, and the records left out.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChartData {
    pub categories: Vec<String>,
    pub series: Vec<Series>,
    /// Records without a date, when the categories are dates.
    pub undated: usize,
}

/// The totals a chart draws (D134): each `sum`, `avg`, `min` and `max` of a number or rating
/// column, and `count`, in the order written; `count` when there are none.
pub fn measures(t: &Table, spec: &Spec) -> Vec<(Agg, Option<usize>)> {
    let out: Vec<(Agg, Option<usize>)> = spec
        .totals
        .iter()
        .copied()
        .filter(|(agg, c)| match c {
            None => *agg == Agg::Count,
            Some(c) => matches!(ty_of(t, *c), ColType::Number | ColType::Rating(_)),
        })
        .collect();
    if out.is_empty() {
        vec![(Agg::Count, None)]
    } else {
        out
    }
}

/// A series of one total, named by its column as a heading writes it (`Planned`, `Average
/// joints`, `Records`), as the client names it.
fn measure_name(t: &Table, (agg, c): (Agg, Option<usize>)) -> String {
    total_heading(agg, &c.map(|c| words_of(t, c)).unwrap_or_default())
}

/// One value: `count` is a whole number, the others exact decimals (a rating counts its stars).
fn value(t: &Table, rows: &[&Record], agg: Agg, c: Option<usize>) -> Option<String> {
    if agg == Agg::Count {
        return Some(rows.len().to_string());
    }
    let v = total(t, rows, agg, c)?;
    if matches!(agg, Agg::Min | Agg::Max) {
        let ty = c.map(|c| ty_of(t, c));
        if matches!(ty, Some(ColType::Rating(_))) {
            return rating_of(&v).map(|n| n.to_string());
        }
        return Dec::parse(&v).map(Dec::to_text);
    }
    Some(v)
}

/// The bucket of a date: a day number (day, the Monday of a week) or a month, quarter or year
/// counted from year 0.
fn bucket(p: Period, d: &DateVal) -> i64 {
    let (y, m, day) = d.ymd;
    let days = days_from_civil(y, m, day);
    match p {
        Period::Day => days,
        Period::Week => days - (days + 3).rem_euclid(7),
        Period::Month => i64::from(y) * 12 + i64::from(m) - 1,
        Period::Quarter => i64::from(y) * 4 + (i64::from(m) - 1) / 3,
        Period::Year => i64::from(y),
    }
}

fn bucket_label(p: Period, k: i64) -> String {
    match p {
        Period::Day | Period::Week => iso(k),
        Period::Month => {
            let name = MONTHS.get(k.rem_euclid(12) as usize).map_or("", |n| n.get(..3).unwrap_or(n));
            format!("{name} {}", k.div_euclid(12))
        }
        Period::Quarter => format!("{} Q{}", k.div_euclid(4), k.rem_euclid(4) + 1),
        Period::Year => k.to_string(),
    }
}

/// The categories of `rows` and the records in each, in order (D134): dates by period, oldest
/// first, with empty periods in between; other values as groups are (choices in order, then
/// first appearance, then `(none)`).
fn categories<'r>(
    t: &Table,
    rows: &[&'r Record],
    by: usize,
    period: Period,
) -> (Vec<(String, Vec<&'r Record>)>, usize) {
    if ty_of(t, by) != &ColType::Date {
        let out = groups(t, rows, by, false)
            .into_iter()
            .map(|(label, list)| (if label.is_empty() { "(none)".to_string() } else { label }, list))
            .collect();
        return (out, 0);
    }
    let mut keyed: Vec<(i64, Vec<&Record>)> = Vec::new();
    let mut undated = 0;
    for r in rows {
        let Some(d) = DateVal::parse(t.cell(r, by).trim()) else {
            undated += 1;
            continue;
        };
        let k = bucket(period, &d);
        match keyed.iter_mut().find(|(x, _)| *x == k) {
            Some((_, list)) => list.push(r),
            None => keyed.push((k, vec![r])),
        }
    }
    keyed.sort_by_key(|(k, _)| *k);
    let step = if period == Period::Week { 7 } else { 1 };
    let bounds = keyed.first().map(|x| x.0).zip(keyed.last().map(|x| x.0));
    if let Some((lo, hi)) = bounds {
        if (hi - lo) / step <= MAX_FILLED {
            let mut filled = Vec::new();
            let mut it = keyed.into_iter().peekable();
            let mut k = lo;
            while k <= hi {
                match it.peek() {
                    Some((x, _)) if *x == k => {
                        if let Some(next) = it.next() {
                            filled.push(next);
                        }
                    }
                    _ => filled.push((k, Vec::new())),
                }
                k += step;
            }
            keyed = filled;
        }
    }
    let out = keyed.into_iter().map(|(k, list)| (bucket_label(period, k), list)).collect();
    (out, undated)
}

/// The chart of `rows` (already filtered, searched and sorted, D134).
pub fn build(t: &Table, spec: &Spec, plan: &Plan, rows: &[&Record]) -> ChartData {
    let Some(by) = plan.by.filter(|&c| c < t.columns.len()) else { return ChartData::default() };
    let (cats, undated) = categories(t, rows, by, spec.period.unwrap_or(Period::Day));
    let measures = measures(t, spec);
    let mut series = Vec::new();
    match (plan.group, measures.first()) {
        // `group`: one series per value of the column, of the first total.
        (Some(g), Some(&(agg, c))) => {
            let recs: Vec<&Record> = cats.iter().flat_map(|(_, list)| list.iter().copied()).collect();
            for (label, _) in groups(t, &recs, g, false) {
                let values = cats
                    .iter()
                    .map(|(_, list)| {
                        let sub: Vec<&Record> =
                            list.iter().copied().filter(|r| t.cell(r, g).trim() == label).collect();
                        value(t, &sub, agg, c)
                    })
                    .collect();
                series.push(Series { name: if label.is_empty() { "(none)".into() } else { label }, values });
            }
        }
        _ => {
            for &(agg, c) in &measures {
                let values = cats.iter().map(|(_, list)| value(t, list, agg, c)).collect();
                series.push(Series { name: measure_name(t, (agg, c)), values });
            }
        }
    }
    ChartData { categories: cats.into_iter().map(|(label, _)| label).collect(), series, undated }
}

/// What the chart's axes say and how its figures read (the client's `chartAxes`): the measured
/// columns' currency on the values when they share one; where the categories are numbers, the
/// category column's name under them and the measured column's beside them; the categories as
/// the page writes dates; and each value as the view's tables write that column's totals.
pub fn look(t: &Table, spec: &Spec, plan: &Plan, fig: &Figures, ty: ChartType, data: &ChartData) -> Look {
    let pie_like = matches!(ty, ChartType::Pie | ChartType::Donut);
    let all = measures(t, spec);
    // With a series per group, only the first total is drawn; a pie draws only the first.
    let ms: Vec<(Agg, Option<usize>)> =
        if plan.group.is_some() || pie_like { all.into_iter().take(1).collect() } else { all };
    let cols: Vec<Option<usize>> = ms.iter().map(|(_, c)| *c).collect();
    let sign = fig.shared_sign(&cols, t);
    let prefix = if sign.len() == 3 && sign.bytes().all(|b| b.is_ascii_uppercase()) {
        format!("{sign} ")
    } else {
        sign
    };
    let by = plan.by.unwrap_or(0);
    let (mut x_label, mut y_label) = (None, None);
    if !pie_like && ty_of(t, by) == &ColType::Number {
        // Axis titles read as headings: `Temperature`, `Rate`.
        let mut names: Vec<String> = Vec::new();
        for (_, c) in &ms {
            let name = heading(&c.map_or_else(|| "records".to_string(), |c| words_of(t, c)));
            if !names.contains(&name) {
                names.push(name);
            }
        }
        let measured = if names.len() == 1 { names.pop() } else { None };
        if ty == ChartType::Hbar {
            x_label = measured;
        } else {
            x_label = Some(heading(name_of(t, by)));
            y_label = measured;
        }
    }
    // Days and weeks of a date column read as the view's dates do; months and years already read.
    let categories = if ty_of(t, by) == &ColType::Date {
        data.categories.iter().map(|c| fig.date(by, c)).collect()
    } else {
        data.categories.clone()
    };
    let figures = data
        .series
        .iter()
        .enumerate()
        .map(|(j, s)| {
            let (agg, c) = if plan.group.is_some() { ms.first() } else { ms.get(j) }
                .copied()
                .unwrap_or((Agg::Count, None));
            s.values.iter().map(|v| v.as_ref().map(|v| fig.total(t, agg, c, v))).collect()
        })
        .collect();
    // A donut's middle: the sum of its slices, as its column's total.
    let total = data.series.first().and_then(|s| {
        let (agg, c) = ms.first().copied()?;
        let ds: Vec<Dec> = s.values.iter().flatten().filter_map(|v| Dec::parse(v)).collect();
        let sum = Dec::sum(&ds).to_text();
        Some(fig.total(t, if agg == Agg::Count { Agg::Count } else { Agg::Sum }, c, &sum))
    });
    Look { prefix, x_label, y_label, categories, figures, total }
}

/// The first day of a date bucket, for tests.
#[cfg(test)]
fn bucket_start(p: Period, k: i64) -> String {
    match p {
        Period::Day | Period::Week => iso(k),
        Period::Month => format!("{}-{:02}-01", k.div_euclid(12), k.rem_euclid(12) + 1),
        Period::Quarter => format!("{}-{:02}-01", k.div_euclid(4), k.rem_euclid(4) * 3 + 1),
        Period::Year => format!("{k}-01-01"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::figures::PageLook;
    use crate::data::render::{civil_from_days, Plan};
    use crate::data::spec::{parse, tokenize, Kind};
    use crate::data::table::{self, Format};

    const EXPENSES: &str = "item, kind:choice(home|food|fun), amount:number, date:date\nRent, home, 950.00, 2026-07-01\nFood, food, 80.50, 2026-07-12\nCinema, fun, 24, 2026-09-03\nMore food, food, 19.50, 2026-09-20\nNo date, fun, 5,\n";

    fn table() -> Table {
        let lines = table::lines_of(EXPENSES, 0, EXPENSES.len(), "");
        let mut t = table::read(EXPENSES, &lines, Format::Csv);
        table::finish(&mut t);
        t
    }

    fn spec_of(t: &Table, text: &str) -> (Spec, Vec<String>) {
        let toks = tokenize(text);
        let (s, p) = parse(&toks, text, t);
        (s, p.into_iter().map(|p| p.message).collect())
    }

    fn planned(t: &Table, text: &str) -> (Spec, Plan) {
        let (spec, problems) = spec_of(t, text);
        assert!(problems.is_empty(), "{problems:?}");
        let mut diags = Vec::new();
        let plan: Plan = crate::data::plan(t, &spec, 0, Kind::Table, &mut diags);
        (spec, plan)
    }

    fn chart(text: &str) -> ChartData {
        let t = table();
        let (spec, plan) = planned(&t, text);
        let rows: Vec<&Record> = t.records.iter().collect();
        build(&t, &spec, &plan, &rows)
    }

    fn vals(s: &Series) -> Vec<&str> {
        s.values.iter().map(|v| v.as_deref().unwrap_or("-")).collect()
    }

    #[test]
    fn parses_chart_words() {
        let t = table();
        let (s, p) = spec_of(&t, "as chart line by date month sum amount");
        assert!(p.is_empty(), "{p:?}");
        assert_eq!(
            (s.kind, s.chart, s.period),
            (Some(Kind::Chart), Some(ChartType::Line), Some(Period::Month))
        );
        assert_eq!(s.by, Some(3));
        let (s, p) = spec_of(&t, "as chart by month");
        assert!(p.is_empty(), "{p:?}");
        assert_eq!((s.chart, s.by, s.period), (None, Some(3), Some(Period::Month)));
        let (_, p) = spec_of(&t, "as chart sideways by kind");
        assert_eq!(p, vec!["unknown chart type 'sideways'"]);
        let (s, p) = spec_of(&t, "as chart pie by kind count");
        assert_eq!(p, [] as [std::string::String; 0]);
        assert_eq!((s.chart, s.by, s.period), (Some(ChartType::Pie), Some(1), None));
    }

    #[test]
    fn by_month_needs_a_date_column() {
        let text = "a, b:number\nx, 1\n";
        let lines = table::lines_of(text, 0, text.len(), "");
        let mut t = table::read(text, &lines, Format::Csv);
        table::finish(&mut t);
        let (_, p) = spec_of(&t, "as chart by month");
        assert_eq!(p, vec!["'by month' needs a date column"]);
    }

    #[test]
    fn sums_by_category() {
        let c = chart("as chart by kind sum amount");
        assert_eq!(c.categories, vec!["home", "food", "fun"]);
        assert_eq!(c.series.len(), 1);
        assert_eq!(c.series[0].name, "Amount");
        assert_eq!(vals(&c.series[0]), vec!["950.00", "100.00", "29"]);
    }

    #[test]
    fn counts_when_there_is_no_total() {
        let c = chart("as chart");
        assert_eq!(c.categories, vec!["home", "food", "fun"]);
        assert_eq!(c.series[0].name, "Records");
        assert_eq!(vals(&c.series[0]), vec!["1", "2", "2"]);
    }

    #[test]
    fn months_fill_gaps_and_leave_out_undated() {
        let c = chart("as chart line by date month sum amount avg amount");
        assert_eq!(c.categories, vec!["Jul 2026", "Aug 2026", "Sep 2026"]);
        assert_eq!(vals(&c.series[0]), vec!["1030.50", "0", "43.50"]);
        assert_eq!(c.series[1].name, "Average amount");
        assert_eq!(vals(&c.series[1]), vec!["515.25", "-", "21.75"]);
        assert_eq!(c.undated, 1);
    }

    #[test]
    fn group_adds_series() {
        let c = chart("as chart by date quarter group kind sum amount");
        assert_eq!(c.categories, vec!["2026 Q3"]);
        let names: Vec<&str> = c.series.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, vec!["home", "food", "fun"]);
        assert_eq!(vals(&c.series[1]), vec!["100.00"]);
    }

    #[test]
    fn weeks_start_on_monday() {
        let d = DateVal::parse("2026-09-20").unwrap();
        assert_eq!(bucket_start(Period::Week, bucket(Period::Week, &d)), "2026-09-14");
        assert_eq!(bucket_label(Period::Quarter, bucket(Period::Quarter, &d)), "2026 Q3");
        assert_eq!(bucket_label(Period::Year, bucket(Period::Year, &d)), "2026");
        assert_eq!(civil_from_days(bucket(Period::Day, &d)), (2026, 9, 20));
    }

    fn drawn(text: &str, ty: ChartType, set: &[(&str, &str)]) -> String {
        let t = table();
        let (spec, plan) = planned(&t, text);
        let rows: Vec<&Record> = t.records.iter().collect();
        let data = build(&t, &spec, &plan, &rows);
        let values: Vec<(String, String)> =
            set.iter().map(|(k, v)| ((*k).to_string(), (*v).to_string())).collect();
        let fig = Figures::new(&t, &PageLook::from_settings(&values));
        let look = look(&t, &spec, &plan, &fig, ty, &data);
        let mut out = String::new();
        draw(&mut out, &data, ty, name_of(&t, plan.by.unwrap_or(0)), &look);
        out
    }

    #[test]
    fn draws_the_clients_chart_with_values_and_a_table() {
        let out = drawn("as chart by kind sum amount", ChartType::Bar, &[]);
        // The client's view box: 640 wide, 340 high for bars.
        assert!(out.contains("viewBox=\"0 0 640 340\""), "{out}");
        assert_eq!(out.matches("<path class=\"self-chart-bar").count(), 3);
        assert!(out.contains("aria-label=\"Bar chart of Amount by kind\""));
        // The value over each bar, as the column's totals read; the numbers as written for readers.
        assert!(out.contains(">950.00</text>"), "{out}");
        assert!(out.contains("<th scope=\"row\">food</th><td>100.00</td>"), "{out}");
        for ty in [ChartType::Hbar, ChartType::Line, ChartType::Area, ChartType::Pie, ChartType::Donut] {
            let out = drawn("as chart by kind sum amount", ty, &[]);
            assert!(out.contains("<svg"), "{ty:?}");
        }
    }

    #[test]
    fn money_carries_the_documents_currency_on_axis_and_values() {
        let out = drawn("as chart hbar by kind sum amount", ChartType::Hbar, &[("currency", "£")]);
        assert!(out.contains(">£950.00</text>"), "{out}");
        assert!(out.contains(">£800</text>"), "{out}");
        // Rows of 30 for one series, never under 120: 8 + 120 + 30.
        assert!(out.contains("viewBox=\"0 0 640 158\""), "{out}");
        let pie = drawn("as chart pie by kind sum amount", ChartType::Pie, &[("currency", "£")]);
        assert!(pie.contains("£950.00 · 88%"), "{pie}");
    }
}
