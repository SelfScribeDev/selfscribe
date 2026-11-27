//! Chart views (D134): a total per category, drawn as a static SVG with a table of the same
//! numbers, for hosts without the client half. The client draws its own chart from the payload
//! (and the same rules), so the static drawing stays simple: no animation, no legend buttons.

use super::render::{groups, iso, name_of, total, ty_of, Plan, MONTHS};
use super::spec::{Agg, ChartType, Period, Spec};
use super::table::{Record, Table};
use super::types::{days_from_civil, rating_of, ColType, DateVal, Dec};
use selfscribe_core::render::html::{push_escaped_attr, push_escaped_text};
use std::fmt::Write as _;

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

fn measure_name(t: &Table, (agg, c): (Agg, Option<usize>)) -> String {
    match c {
        None => agg.name().to_string(),
        Some(c) => format!("{} {}", agg.name(), name_of(t, c)),
    }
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

// ------------------------------------------------------------------ the static drawing

const W: f64 = 640.0;

fn num(v: Option<&String>) -> Option<f64> {
    v.and_then(|s| s.parse::<f64>().ok()).filter(|f| f.is_finite())
}

/// A round step near `range` (1, 2, 2.5 or 5 times a power of ten), as the chart plugin picks.
fn nice(range: f64) -> f64 {
    let exp = range.log10().floor();
    let f = range / 10f64.powf(exp);
    let nf = if f < 1.5 {
        1.0
    } else if f < 2.25 {
        2.0
    } else if f < 3.5 {
        2.5
    } else if f < 7.5 {
        5.0
    } else {
        10.0
    };
    nf * 10f64.powf(exp)
}

/// Axis ticks covering `lo..hi`: the lowest, the highest and the step.
fn ticks(lo: f64, hi: f64) -> (f64, f64, f64) {
    let (lo, hi) = if (hi - lo).abs() < f64::EPSILON {
        if lo == 0.0 {
            (0.0, 1.0)
        } else {
            (lo - lo.abs() * 0.5, hi + hi.abs() * 0.5)
        }
    } else {
        (lo, hi)
    };
    let step = nice((hi - lo) / 5.0);
    ((lo / step + 1e-9).floor() * step, (hi / step - 1e-9).ceil() * step, step)
}

fn tick_text(v: f64, step: f64) -> String {
    let v = if v.abs() < step / 1e6 { 0.0 } else { v };
    let decimals = if step >= 1.0 { 0 } else { (-step.log10()).ceil().max(0.0) as usize };
    format!("{v:.decimals$}")
}

fn short(s: &str, max: usize) -> String {
    if s.chars().count() > max {
        let mut out: String = s.chars().take(max.saturating_sub(1)).collect();
        out.push('…');
        out
    } else {
        s.to_string()
    }
}

fn title(out: &mut String, cat: &str, series: Option<&str>, v: &str) {
    out.push_str("<title>");
    push_escaped_text(out, cat);
    if let Some(s) = series {
        out.push_str(" · ");
        push_escaped_text(out, s);
    }
    out.push_str(": ");
    push_escaped_text(out, v);
    out.push_str("</title>");
}

/// The series' colour class: eight, then again.
fn colour(i: usize) -> String {
    format!("self-chart-s{}", i % 8 + 1)
}

/// The kind of chart, for the image's label.
fn kind_label(ty: ChartType, data: &ChartData) -> &'static str {
    match ty {
        ChartType::Bar if data.series.len() > 1 => "Grouped bar chart",
        ChartType::Bar => "Bar chart",
        ChartType::Hbar => "Horizontal bar chart",
        ChartType::Line => "Line chart",
        ChartType::Area => "Area chart",
        ChartType::Pie => "Pie chart",
        ChartType::Donut => "Donut chart",
    }
}

fn svg_open(out: &mut String, w: f64, h: f64, label: &str) {
    let _ =
        write!(out, "<svg class=\"self-chart-svg\" viewBox=\"0 0 {w:.0} {h:.0}\" role=\"img\" aria-label=\"");
    push_escaped_attr(out, label);
    out.push_str("\">");
}

/// Draws the chart (D134): the SVG, a legend when there are several series or slices, and the
/// numbers as a table.
pub fn draw(out: &mut String, data: &ChartData, ty: ChartType, by_name: &str) {
    let names: Vec<&str> = data.series.iter().map(|s| s.name.as_str()).collect();
    let label = format!("{} of {} by {by_name}", kind_label(ty, data), names.join(", "));
    let _ = write!(out, "<figure class=\"self-chart self-chart-{}\">", ty.name());
    if !data.categories.is_empty() {
        match ty {
            ChartType::Bar => bars(out, data, &label),
            ChartType::Hbar => hbars(out, data, &label),
            ChartType::Line | ChartType::Area => lines(out, data, &label, ty == ChartType::Area),
            ChartType::Pie | ChartType::Donut => pie(out, data, &label, ty == ChartType::Donut),
        }
        let pie_like = matches!(ty, ChartType::Pie | ChartType::Donut);
        if pie_like || data.series.len() > 1 {
            out.push_str("<ul class=\"self-chart-legend\">");
            let items: Vec<&str> =
                if pie_like { data.categories.iter().map(String::as_str).collect() } else { names.clone() };
            for (i, name) in items.iter().enumerate() {
                let _ = write!(out, "<li><span class=\"self-chart-swatch {}\"></span>", colour(i));
                push_escaped_text(out, name);
                out.push_str("</li>");
            }
            out.push_str("</ul>");
        }
    }
    table(out, data, by_name);
    out.push_str("</figure>");
}

/// The numbers behind the chart, for screen readers and for reading off exact values.
fn table(out: &mut String, data: &ChartData, by_name: &str) {
    out.push_str("<details class=\"self-chart-table\"><summary>Numbers</summary><table class=\"self-table\"><thead><tr><th>");
    push_escaped_text(out, by_name);
    out.push_str("</th>");
    for s in &data.series {
        out.push_str("<th class=\"self-num\">");
        push_escaped_text(out, &s.name);
        out.push_str("</th>");
    }
    out.push_str("</tr></thead><tbody>");
    for (i, c) in data.categories.iter().enumerate() {
        out.push_str("<tr><th scope=\"row\">");
        push_escaped_text(out, c);
        out.push_str("</th>");
        for s in &data.series {
            out.push_str("<td class=\"self-num\">");
            if let Some(Some(v)) = s.values.get(i) {
                push_escaped_text(out, v);
            }
            out.push_str("</td>");
        }
        out.push_str("</tr>");
    }
    out.push_str("</tbody></table></details>");
}

/// Ticks for the chart's values: whole steps when every value is whole (a count).
fn value_ticks(data: &ChartData, zero: bool) -> (f64, f64, f64) {
    let (lo, hi) = range(data, zero);
    let (min, max, step) = ticks(lo, hi);
    let whole = data
        .series
        .iter()
        .flat_map(|s| s.values.iter().filter_map(|v| num(v.as_ref())))
        .all(|v| v.fract() == 0.0);
    if whole && step < 1.0 {
        (min.floor(), max.ceil().max(min.floor() + 1.0), 1.0)
    } else {
        (min, max, step)
    }
}

/// The value range of every series, with zero when `zero`.
fn range(data: &ChartData, zero: bool) -> (f64, f64) {
    let all = data.series.iter().flat_map(|s| s.values.iter().filter_map(|v| num(v.as_ref())));
    let (mut lo, mut hi) = all.fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), v| (a.min(v), b.max(v)));
    if !lo.is_finite() {
        return (0.0, 1.0);
    }
    if zero {
        lo = lo.min(0.0);
        hi = hi.max(0.0);
    }
    (lo, hi)
}

/// Gridlines and their labels along the value axis.
fn value_axis(out: &mut String, (min, max, step): (f64, f64, f64), top: f64, bottom: f64, left: f64) {
    let y = |v: f64| bottom - (v - min) / (max - min) * (bottom - top);
    out.push_str("<g class=\"self-chart-axis\">");
    let mut v = min;
    let mut n = 0;
    while v <= max + step / 2.0 && n < 50 {
        let yy = y(v);
        let class = if v.abs() < step / 1e6 { "self-chart-zero" } else { "self-chart-grid" };
        let _ = write!(
            out,
            "<line class=\"{class}\" x1=\"{left:.1}\" x2=\"{:.1}\" y1=\"{yy:.1}\" y2=\"{yy:.1}\"></line><text x=\"{:.1}\" y=\"{:.1}\" text-anchor=\"end\">{}</text>",
            W - 12.0,
            left - 6.0,
            yy + 4.0,
            tick_text(v, step)
        );
        v += step;
        n += 1;
    }
    out.push_str("</g>");
}

fn left_edge(t: (f64, f64, f64)) -> f64 {
    let wide = [t.0, t.1].iter().map(|v| tick_text(*v, t.2).len()).max().unwrap_or(1);
    wide as f64 * 7.0 + 14.0
}

/// Category labels under the plot, thinned when they would crowd.
fn category_labels(out: &mut String, cats: &[String], x: impl Fn(usize) -> f64, band: f64, y: f64) {
    let every = ((60.0 / band.max(1.0)).ceil() as usize).max(1);
    let max = ((band * every as f64) / 7.0).floor().max(4.0) as usize;
    out.push_str("<g class=\"self-chart-axis\">");
    for (i, c) in cats.iter().enumerate() {
        if i % every != 0 {
            continue;
        }
        let _ = write!(out, "<text x=\"{:.1}\" y=\"{y:.1}\" text-anchor=\"middle\">", x(i));
        push_escaped_text(out, &short(c, max.min(18)));
        out.push_str("</text>");
    }
    out.push_str("</g>");
}

fn bars(out: &mut String, data: &ChartData, label: &str) {
    let h = 320.0;
    let t = value_ticks(data, true);
    let (top, bottom, left) = (12.0, h - 30.0, left_edge(t));
    svg_open(out, W, h, label);
    value_axis(out, t, top, bottom, left);
    let y = |v: f64| bottom - (v - t.0) / (t.1 - t.0) * (bottom - top);
    let n = data.categories.len();
    let band = (W - 12.0 - left) / n.max(1) as f64;
    let k = data.series.len().max(1);
    let group = band * if k == 1 { 0.62 } else { 0.78 };
    let bar = group / k as f64;
    let zero = y(0.0f64.clamp(t.0, t.1));
    let many = data.series.len() > 1;
    out.push_str("<g class=\"self-chart-marks\">");
    for (i, cat) in data.categories.iter().enumerate() {
        let x0 = left + band * i as f64 + (band - group) / 2.0;
        for (j, s) in data.series.iter().enumerate() {
            let Some(v) = num(s.values.get(i).and_then(Option::as_ref)) else { continue };
            let (a, b) = (zero.min(y(v)), zero.max(y(v)));
            let _ = write!(
                out,
                "<rect class=\"self-chart-bar {}\" x=\"{:.1}\" y=\"{a:.1}\" width=\"{:.1}\" height=\"{:.1}\">",
                colour(j),
                x0 + bar * j as f64,
                (bar - if many { 2.0 } else { 0.0 }).max(0.5),
                (b - a).max(0.5)
            );
            let text = s.values.get(i).and_then(Option::as_deref).unwrap_or("");
            title(out, cat, many.then_some(s.name.as_str()), text);
            out.push_str("</rect>");
        }
    }
    out.push_str("</g>");
    category_labels(out, &data.categories, |i| left + band * i as f64 + band / 2.0, band, bottom + 18.0);
    out.push_str("</svg>");
}

fn hbars(out: &mut String, data: &ChartData, label: &str) {
    let n = data.categories.len();
    let k = data.series.len().max(1);
    let row = if k == 1 { 28.0 } else { 14.0 * k as f64 + 12.0 };
    let (top, plot) = (8.0, (n as f64 * row).max(60.0));
    let h = top + plot + 28.0;
    let t = value_ticks(data, true);
    let wide = data.categories.iter().map(|c| short(c, 20).chars().count()).max().unwrap_or(4);
    let left = (wide as f64 * 7.0 + 14.0).min(170.0);
    let right = W - 20.0;
    let x = |v: f64| left + (v - t.0) / (t.1 - t.0) * (right - left);
    svg_open(out, W, h, label);
    out.push_str("<g class=\"self-chart-axis\">");
    let mut v = t.0;
    let mut guard = 0;
    while v <= t.1 + t.2 / 2.0 && guard < 50 {
        let xx = x(v);
        let class = if v.abs() < t.2 / 1e6 { "self-chart-zero" } else { "self-chart-grid" };
        let _ = write!(
            out,
            "<line class=\"{class}\" x1=\"{xx:.1}\" x2=\"{xx:.1}\" y1=\"{top:.1}\" y2=\"{:.1}\"></line><text x=\"{xx:.1}\" y=\"{:.1}\" text-anchor=\"middle\">{}</text>",
            top + plot,
            top + plot + 18.0,
            tick_text(v, t.2)
        );
        v += t.2;
        guard += 1;
    }
    out.push_str("</g>");
    let band = plot / n.max(1) as f64;
    let group = band * if k == 1 { 0.64 } else { 0.8 };
    let bar = group / k as f64;
    let zero = x(0.0f64.clamp(t.0, t.1));
    let many = data.series.len() > 1;
    out.push_str("<g class=\"self-chart-marks\">");
    for (i, cat) in data.categories.iter().enumerate() {
        let y0 = top + band * i as f64 + (band - group) / 2.0;
        for (j, s) in data.series.iter().enumerate() {
            let Some(v) = num(s.values.get(i).and_then(Option::as_ref)) else { continue };
            let (a, b) = (zero.min(x(v)), zero.max(x(v)));
            let _ = write!(
                out,
                "<rect class=\"self-chart-bar {}\" x=\"{a:.1}\" y=\"{:.1}\" width=\"{:.1}\" height=\"{:.1}\">",
                colour(j),
                y0 + bar * j as f64,
                (b - a).max(0.5),
                (bar - if many { 2.0 } else { 0.0 }).max(0.5)
            );
            let text = s.values.get(i).and_then(Option::as_deref).unwrap_or("");
            title(out, cat, many.then_some(s.name.as_str()), text);
            out.push_str("</rect>");
        }
    }
    out.push_str("</g><g class=\"self-chart-axis\">");
    for (i, cat) in data.categories.iter().enumerate() {
        let _ = write!(
            out,
            "<text x=\"{:.1}\" y=\"{:.1}\" text-anchor=\"end\">",
            left - 8.0,
            top + band * i as f64 + band / 2.0 + 4.0
        );
        push_escaped_text(out, &short(cat, 20));
        out.push_str("</text>");
    }
    out.push_str("</g></svg>");
}

fn lines(out: &mut String, data: &ChartData, label: &str, area: bool) {
    let h = 300.0;
    let t = value_ticks(data, area);
    let (top, bottom, left) = (12.0, h - 30.0, left_edge(t));
    let right = W - 20.0;
    svg_open(out, W, h, label);
    value_axis(out, t, top, bottom, left);
    let y = |v: f64| bottom - (v - t.0) / (t.1 - t.0) * (bottom - top);
    let n = data.categories.len();
    let step = if n > 1 { (right - left) / (n - 1) as f64 } else { 0.0 };
    let x = |i: usize| if n > 1 { left + step * i as f64 } else { (left + right) / 2.0 };
    let floor = y(0.0f64.clamp(t.0, t.1));
    let many = data.series.len() > 1;
    out.push_str("<g class=\"self-chart-marks\">");
    for (j, s) in data.series.iter().enumerate() {
        // Runs of points: a category without a value breaks the line.
        let mut runs: Vec<Vec<(f64, f64)>> = vec![Vec::new()];
        for (i, v) in s.values.iter().enumerate() {
            match num(v.as_ref()) {
                Some(v) => {
                    if let Some(run) = runs.last_mut() {
                        run.push((x(i), y(v)));
                    }
                }
                None => runs.push(Vec::new()),
            }
        }
        for run in runs.iter().filter(|r| !r.is_empty()) {
            let d: Vec<String> = run.iter().map(|(a, b)| format!("{a:.1},{b:.1}")).collect();
            if area {
                let (first, last) = (run.first().map_or(0.0, |p| p.0), run.last().map_or(0.0, |p| p.0));
                let _ = write!(
                    out,
                    "<path class=\"self-chart-area {}\" d=\"M{first:.1},{floor:.1}L{}L{last:.1},{floor:.1}Z\"></path>",
                    colour(j),
                    d.join("L")
                );
            }
            if run.len() > 1 {
                let _ = write!(
                    out,
                    "<path class=\"self-chart-line {}\" d=\"M{}\"></path>",
                    colour(j),
                    d.join("L")
                );
            }
        }
        for (i, v) in s.values.iter().enumerate() {
            let Some(f) = num(v.as_ref()) else { continue };
            let _ = write!(
                out,
                "<circle class=\"self-chart-dot {}\" cx=\"{:.1}\" cy=\"{:.1}\" r=\"{}\">",
                colour(j),
                x(i),
                y(f),
                if n > 40 { 2 } else { 3 }
            );
            let cat = data.categories.get(i).map_or("", String::as_str);
            title(out, cat, many.then_some(s.name.as_str()), v.as_deref().unwrap_or(""));
            out.push_str("</circle>");
        }
    }
    out.push_str("</g>");
    let band = if n > 1 { step } else { right - left };
    category_labels(out, &data.categories, x, band, bottom + 18.0);
    out.push_str("</svg>");
}

fn pie(out: &mut String, data: &ChartData, label: &str, donut: bool) {
    let Some(s) = data.series.first() else { return };
    let values: Vec<f64> = s.values.iter().map(|v| num(v.as_ref()).unwrap_or(0.0).max(0.0)).collect();
    let sum: f64 = values.iter().sum();
    let (size, r) = (280.0, 128.0);
    let (c, ri) = (size / 2.0, if donut { 80.0 } else { 0.0 });
    svg_open(out, size, size, label);
    out.push_str("<g class=\"self-chart-marks\">");
    let mut a0 = -std::f64::consts::FRAC_PI_2;
    let p = |a: f64, rad: f64| format!("{:.1},{:.1}", c + rad * a.cos(), c + rad * a.sin());
    for (i, v) in values.iter().enumerate() {
        if *v <= 0.0 || sum <= 0.0 {
            continue;
        }
        let frac = v / sum;
        let a1 = a0 + frac * std::f64::consts::TAU;
        let large = u8::from(a1 - a0 > std::f64::consts::PI);
        let d = if frac >= 0.9999 {
            // A whole circle is two half arcs.
            let half = a0 + std::f64::consts::PI;
            if donut {
                format!(
                    "M{}A{r},{r} 0 1 1 {}A{r},{r} 0 1 1 {}ZM{}A{ri},{ri} 0 1 0 {}A{ri},{ri} 0 1 0 {}Z",
                    p(a0, r),
                    p(half, r),
                    p(a0, r),
                    p(a0, ri),
                    p(half, ri),
                    p(a0, ri)
                )
            } else {
                format!("M{}A{r},{r} 0 1 1 {}A{r},{r} 0 1 1 {}Z", p(a0, r), p(half, r), p(a0, r))
            }
        } else if donut {
            format!(
                "M{}A{r},{r} 0 {large} 1 {}L{}A{ri},{ri} 0 {large} 0 {}Z",
                p(a0, r),
                p(a1, r),
                p(a1, ri),
                p(a0, ri)
            )
        } else {
            format!("M{c:.1},{c:.1}L{}A{r},{r} 0 {large} 1 {}Z", p(a0, r), p(a1, r))
        };
        let _ =
            write!(out, "<path class=\"self-chart-slice {}\" fill-rule=\"evenodd\" d=\"{d}\">", colour(i));
        let cat = data.categories.get(i).map_or("", String::as_str);
        let text = s.values.get(i).and_then(Option::as_deref).unwrap_or("");
        title(out, cat, None, &format!("{text} ({:.0}%)", frac * 100.0));
        out.push_str("</path>");
        a0 = a1;
    }
    out.push_str("</g></svg>");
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

    fn chart(text: &str) -> ChartData {
        let t = table();
        let (spec, problems) = spec_of(&t, text);
        assert!(problems.is_empty(), "{problems:?}");
        let mut diags = Vec::new();
        let plan: Plan = crate::data::plan(&t, &spec, 0, Kind::Table, &mut diags);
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
        assert_eq!(c.series[0].name, "sum amount");
        assert_eq!(vals(&c.series[0]), vec!["950.00", "100.00", "29"]);
    }

    #[test]
    fn counts_when_there_is_no_total() {
        let c = chart("as chart");
        assert_eq!(c.categories, vec!["home", "food", "fun"]);
        assert_eq!(c.series[0].name, "count");
        assert_eq!(vals(&c.series[0]), vec!["1", "2", "2"]);
    }

    #[test]
    fn months_fill_gaps_and_leave_out_undated() {
        let c = chart("as chart line by date month sum amount avg amount");
        assert_eq!(c.categories, vec!["Jul 2026", "Aug 2026", "Sep 2026"]);
        assert_eq!(vals(&c.series[0]), vec!["1030.50", "0", "43.50"]);
        assert_eq!(c.series[1].name, "avg amount");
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

    #[test]
    fn draws_an_svg_and_a_table() {
        let c = chart("as chart by kind sum amount");
        let mut out = String::new();
        draw(&mut out, &c, ChartType::Bar, "kind");
        assert_eq!(out.matches("<rect class=\"self-chart-bar").count(), 3);
        assert!(out.contains("aria-label=\"Bar chart of sum amount by kind\""));
        assert!(out.contains("<th scope=\"row\">food</th><td class=\"self-num\">100.00</td>"));
        for ty in [ChartType::Hbar, ChartType::Line, ChartType::Area, ChartType::Pie, ChartType::Donut] {
            let mut out = String::new();
            draw(&mut out, &c, ty, "kind");
            assert!(out.contains("<svg"), "{ty:?}");
        }
    }
}
