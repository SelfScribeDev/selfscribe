//! The static drawing of a chart view (D134, amended 27 Nov 2026). It is the client's chart
//! plugin (`client/chart.ts`) ported: the same view box, axes, ticks, bands and legend, so a
//! page drawn without the client half is the size of the chart the client draws over it, and
//! nothing moves when it does. What a page without a pointer needs is added: each bar carries
//! its value, written as the view's tables write figures, and a pie's legend its share.
//!
//! The numbers behind the chart stay in a table for screen readers (`self-chart-table`), as
//! written, so the client's numbers can be checked against it.

// Values compared exactly are the client's (`v === 0`, `lo === hi`): the same answers here.
#![allow(clippy::float_cmp)]

use super::chart::ChartData;
use super::spec::ChartType;
use selfscribe_core::render::html::{push_escaped_attr, push_escaped_text};
use std::f64::consts::PI;
use std::fmt::Write as _;

/// The width of every chart's view box, as the client's.
const W: f64 = 640.0;

/// What a chart's marks and axes say, from the view and the document (the client's
/// `chartAxes`), and its figures as a page writes them.
#[derive(Clone, Debug, Default)]
pub struct Look {
    /// The measured columns' currency, before each value on the axis (`£`, `CHF `).
    pub prefix: String,
    /// The axis titles, where the categories are numbers.
    pub x_label: Option<String>,
    pub y_label: Option<String>,
    /// The categories as the page shows them (days in the reader's short form).
    pub categories: Vec<String>,
    /// Each series' values as figures (`£1,480.00`), for the labels on the marks.
    pub figures: Vec<Vec<Option<String>>>,
    /// The sum of a donut's slices, as a figure.
    pub total: Option<String>,
}

// ------------------------------------------------------------------ numbers and scales

/// `v` with at most `d` places, thousands grouped, as `Intl.NumberFormat("en")` writes it.
fn plain(v: f64, d: usize) -> String {
    let p = 10f64.powi(i32::try_from(d).unwrap_or(0));
    let r = (v.abs() * p).round() / p;
    let s = format!("{r:.d$}");
    let s = if s.contains('.') { s.trim_end_matches('0').trim_end_matches('.').to_string() } else { s };
    let (int, frac) = s.split_once('.').map_or((s.as_str(), ""), |(a, b)| (a, b));
    let mut out = String::new();
    if v < 0.0 {
        out.push('-');
    }
    out.push_str(&super::figures::grouped(int));
    if !frac.is_empty() {
        out.push('.');
        out.push_str(frac);
    }
    out
}

fn round1(x: f64) -> f64 {
    (x * 10.0).round() / 10.0
}

/// `v` in the compact form (`12.5K`, `3M`), with at most one place.
fn compact(v: f64) -> String {
    const UNITS: [(f64, &str); 4] = [(1e3, "K"), (1e6, "M"), (1e9, "B"), (1e12, "T")];
    let a = v.abs();
    let mut k = UNITS.iter().rposition(|(d, _)| a >= *d).unwrap_or(0);
    let div = |k: usize| UNITS.get(k).map_or(1.0, |u| u.0);
    let mut x = round1(a / div(k));
    // 999,950 rounds to 1,000K: it is 1M.
    if x >= 1000.0 && k + 1 < UNITS.len() {
        k += 1;
        x = round1(a / div(k));
    }
    let unit = UNITS.get(k).map_or("", |u| u.1);
    format!("{}{}{unit}", if v < 0.0 { "-" } else { "" }, plain(x, 1))
}

/// How an axis writes its values: grouped, compact from 10,000, with the currency.
struct Fmt {
    prefix: String,
    decimals: usize,
}

impl Fmt {
    fn new(prefix: &str, step: f64) -> Fmt {
        let decimals = if step > 0.0 && step < 1.0 {
            let five = usize::from(format!("{step}").contains('5'));
            (((-step.log10() - 1e-9).ceil().max(0.0) as usize) + five).min(6)
        } else {
            0
        };
        Fmt { prefix: prefix.to_string(), decimals }
    }

    fn say(&self, v: f64) -> String {
        let body = if v.abs() >= 10000.0 { compact(v) } else { plain(v, self.decimals) };
        if !self.prefix.is_empty() && v < 0.0 {
            format!("-{}{}", self.prefix, body.get(1..).unwrap_or(""))
        } else {
            format!("{}{body}", self.prefix)
        }
    }

    /// A value in full (up to four places), for a mark's title.
    fn exact(&self, v: f64) -> String {
        if v < 0.0 && !self.prefix.is_empty() {
            format!("-{}{}", self.prefix, plain(-v, 4))
        } else {
            format!("{}{}", self.prefix, plain(v, 4))
        }
    }
}

/// An axis: its lowest and highest value, the step, and the values marked on it.
struct Ticks {
    min: f64,
    max: f64,
    step: f64,
    marks: Vec<f64>,
}

/// `v` to twelve significant digits, as `Number(v.toPrecision(12))`.
fn prec12(v: f64) -> f64 {
    format!("{v:.11e}").parse().unwrap_or(v)
}

/// A step of 1, 2 or 5 times a power of ten near `range`.
fn nice_num(range: f64) -> f64 {
    let exp = range.log10().floor();
    let f = range / 10f64.powf(exp);
    let nf = if f < 1.5 {
        1.0
    } else if f < 3.0 {
        2.0
    } else if f < 7.0 {
        5.0
    } else {
        10.0
    };
    nf * 10f64.powf(exp)
}

/// Nice axis ticks covering `lo..hi` with about five intervals; whole steps for whole numbers.
fn nice_ticks(lo: f64, hi: f64, whole: bool) -> Ticks {
    if !lo.is_finite() || !hi.is_finite() {
        return Ticks { min: 0.0, max: 1.0, step: 0.2, marks: vec![0.0, 0.2, 0.4, 0.6, 0.8, 1.0] };
    }
    let (mut lo, mut hi) = (lo, hi);
    if lo == hi {
        let pad = if lo == 0.0 { 1.0 } else { lo.abs() * 0.5 };
        if lo != 0.0 {
            lo -= pad;
        }
        hi += pad;
    }
    let raw = nice_num((hi - lo) / 5.0);
    let step = if whole { raw.max(1.0) } else { raw };
    let min = (lo / step + 1e-9).floor() * step;
    let max = (hi / step - 1e-9).ceil() * step;
    let mut marks = Vec::new();
    let mut v = min;
    while v <= max + step / 2.0 && marks.len() < 60 {
        marks.push(if v.abs() < step / 1e6 { 0.0 } else { prec12(v) });
        v += step;
    }
    Ticks { min, max, step, marks }
}

/// Rough text width in view box units at `size` (the UI font's average advance).
fn text_width(text: &str, size: f64) -> f64 {
    let mut w = 0.0;
    for ch in text.chars() {
        w += if "ilj.,:;'|!1 ".contains(ch) {
            0.3
        } else if "mwMW@%".contains(ch) {
            0.85
        } else if ch.is_ascii_uppercase() || ch.is_ascii_digit() {
            0.64
        } else {
            0.54
        };
    }
    w * size
}

fn truncate(text: &str, max: usize) -> String {
    if text.chars().count() > max {
        let mut out: String = text.chars().take(max.saturating_sub(1)).collect();
        out.push('…');
        out
    } else {
        text.to_string()
    }
}

/// A coordinate, to two places at most.
fn n(v: f64) -> String {
    let s = format!("{v:.2}");
    let s = s.trim_end_matches('0').trim_end_matches('.');
    if s == "-0" {
        "0".to_string()
    } else {
        s.to_string()
    }
}

/// The series' colour class: eight, then again.
fn colour(i: usize) -> String {
    format!("self-chart-s{}", i % 8 + 1)
}

// ------------------------------------------------------------------ the drawing

struct Ctx<'a> {
    data: &'a ChartData,
    look: &'a Look,
    /// The values as numbers, per series.
    vals: Vec<Vec<Option<f64>>>,
    fmt: Fmt,
}

impl Ctx<'_> {
    fn cat(&self, i: usize) -> &str {
        self.look.categories.get(i).or_else(|| self.data.categories.get(i)).map_or("", String::as_str)
    }

    fn figure(&self, j: usize, i: usize, v: f64) -> String {
        self.look
            .figures
            .get(j)
            .and_then(|s| s.get(i))
            .and_then(Clone::clone)
            .unwrap_or_else(|| self.fmt.exact(v))
    }

    fn whole(&self) -> bool {
        self.vals.iter().flatten().flatten().all(|v| v.fract() == 0.0)
    }

    fn range(&self) -> (f64, f64) {
        let mut it = self.vals.iter().flatten().flatten().copied();
        let Some(first) = it.next() else { return (0.0, 1.0) };
        it.fold((first, first), |(a, b), v| (a.min(v), b.max(v)))
    }

    fn y_scale(&self, zero: bool) -> Ticks {
        let (mut lo, mut hi) = self.range();
        if zero {
            lo = lo.min(0.0);
            hi = hi.max(0.0);
        }
        let mut t = nice_ticks(lo, hi, self.whole());
        let (min, max, step) = (t.min, t.max, t.step);
        t.marks.retain(|v| *v >= min - step / 1e6 && *v <= max + step / 1e6);
        t
    }

    fn tick_width(&self, t: &Ticks) -> f64 {
        t.marks.iter().map(|v| text_width(&self.fmt.say(*v), 11.0)).fold(0.0, f64::max) + 14.0
    }

    fn many(&self) -> bool {
        self.data.series.len() > 1
    }
}

fn svg_open(out: &mut String, w: f64, h: f64, label: &str, extra: &str) {
    let _ = write!(
        out,
        "<svg class=\"self-chart-svg{extra}\" viewBox=\"0 0 {} {}\" role=\"img\" aria-label=\"",
        n(w),
        n(h)
    );
    push_escaped_attr(out, label);
    out.push_str("\">");
}

fn title(out: &mut String, text: &str) {
    out.push_str("<title>");
    push_escaped_text(out, text);
    out.push_str("</title>");
}

fn text(out: &mut String, attrs: &str, body: &str) {
    let _ = write!(out, "<text {attrs}>");
    push_escaped_text(out, body);
    out.push_str("</text>");
}

/// A bar as a path with rounded ends away from the baseline.
fn bar_path(x: f64, y: f64, w: f64, h: f64, dir: char) -> String {
    let r = 4f64.min(w / 2.0).min(h / 2.0).max(0.0);
    if r == 0.0 {
        return format!("M{},{}h{}v{}h{}Z", n(x), n(y), n(w), n(h), n(-w));
    }
    match dir {
        'u' => format!(
            "M{},{}V{}Q{},{} {},{}H{}Q{},{} {},{}V{}Z",
            n(x),
            n(y + h),
            n(y + r),
            n(x),
            n(y),
            n(x + r),
            n(y),
            n(x + w - r),
            n(x + w),
            n(y),
            n(x + w),
            n(y + r),
            n(y + h)
        ),
        'd' => format!(
            "M{},{}V{}Q{},{} {},{}H{}Q{},{} {},{}V{}Z",
            n(x),
            n(y),
            n(y + h - r),
            n(x),
            n(y + h),
            n(x + r),
            n(y + h),
            n(x + w - r),
            n(x + w),
            n(y + h),
            n(x + w),
            n(y + h - r),
            n(y)
        ),
        'r' => format!(
            "M{},{}H{}Q{},{} {},{}V{}Q{},{} {},{}H{}Z",
            n(x),
            n(y),
            n(x + w - r),
            n(x + w),
            n(y),
            n(x + w),
            n(y + r),
            n(y + h - r),
            n(x + w),
            n(y + h),
            n(x + w - r),
            n(y + h),
            n(x)
        ),
        _ => format!(
            "M{},{}H{}Q{},{} {},{}V{}Q{},{} {},{}H{}Z",
            n(x + w),
            n(y),
            n(x + r),
            n(x),
            n(y),
            n(x),
            n(y + r),
            n(y + h - r),
            n(x),
            n(y + h),
            n(x + r),
            n(y + h),
            n(x + w)
        ),
    }
}

struct Box {
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

/// Horizontal gridlines and the value labels beside them; the value to y mapping.
fn axis_y(out: &mut String, c: &Ctx<'_>, t: &Ticks, b: &Box) -> impl Fn(f64) -> f64 {
    let (min, span, top, bottom) =
        (t.min, if t.max - t.min == 0.0 { 1.0 } else { t.max - t.min }, b.top, b.bottom);
    let y = move |v: f64| bottom - (v - min) / span * (bottom - top);
    out.push_str("<g class=\"self-chart-axis\">");
    for v in &t.marks {
        let yy = n(y(*v));
        let class = if *v == 0.0 { "self-chart-zero" } else { "self-chart-grid" };
        let _ = write!(
            out,
            "<line class=\"{class}\" x1=\"{}\" x2=\"{}\" y1=\"{yy}\" y2=\"{yy}\"></line>",
            n(b.left),
            n(b.right)
        );
        text(
            out,
            &format!("x=\"{}\" y=\"{yy}\" text-anchor=\"end\" dominant-baseline=\"middle\"", n(b.left - 8.0)),
            &c.fmt.say(*v),
        );
    }
    out.push_str("</g>");
    y
}

/// Vertical gridlines and the value labels under them; the value to x mapping.
fn axis_x(out: &mut String, c: &Ctx<'_>, t: &Ticks, b: &Box) -> impl Fn(f64) -> f64 {
    let (min, span, left, right) =
        (t.min, if t.max - t.min == 0.0 { 1.0 } else { t.max - t.min }, b.left, b.right);
    let x = move |v: f64| left + (v - min) / span * (right - left);
    out.push_str("<g class=\"self-chart-axis\">");
    for v in &t.marks {
        let xx = n(x(*v));
        let class = if *v == 0.0 { "self-chart-zero" } else { "self-chart-grid" };
        let _ = write!(
            out,
            "<line class=\"{class}\" x1=\"{xx}\" x2=\"{xx}\" y1=\"{}\" y2=\"{}\"></line>",
            n(b.top),
            n(b.bottom)
        );
        text(out, &format!("x=\"{xx}\" y=\"{}\" text-anchor=\"middle\"", n(b.bottom + 18.0)), &c.fmt.say(*v));
    }
    out.push_str("</g>");
    x
}

fn axis_titles(out: &mut String, b: &Box, height: f64, x_label: Option<&str>, y_label: Option<&str>) {
    if let Some(l) = x_label {
        text(
            out,
            &format!(
                "class=\"self-chart-axis-title\" x=\"{}\" y=\"{}\" text-anchor=\"middle\"",
                n((b.left + b.right) / 2.0),
                n(height - 6.0)
            ),
            l,
        );
    }
    if let Some(l) = y_label {
        let cy = n((b.top + b.bottom) / 2.0);
        text(out, &format!("class=\"self-chart-axis-title\" x=\"14\" y=\"{cy}\" text-anchor=\"middle\" transform=\"rotate(-90 14 {cy})\""), l);
    }
}

/// Whether category labels under a band axis must turn, and the height they then take.
fn label_room(c: &Ctx<'_>, band: f64) -> (bool, f64) {
    let longest =
        (0..c.data.categories.len()).map(|i| text_width(&truncate(c.cat(i), 18), 11.0)).fold(0.0, f64::max);
    if longest <= band * 0.92 {
        (false, 0.0)
    } else {
        (true, (longest * 0.7).min(80.0))
    }
}

fn label_at(out: &mut String, cx: f64, bottom: f64, rotate: bool, anchor: &str, full: &str) {
    let shown = truncate(full, 18);
    let attrs = if rotate {
        format!(
            "x=\"{}\" y=\"{}\" text-anchor=\"end\" transform=\"rotate(-40 {} {})\"",
            n(cx),
            n(bottom + 14.0),
            n(cx),
            n(bottom + 14.0)
        )
    } else {
        format!("x=\"{}\" y=\"{}\" text-anchor=\"{anchor}\"", n(cx), n(bottom + 19.0))
    };
    let _ = write!(out, "<text {attrs}>");
    push_escaped_text(out, &shown);
    if shown != full {
        title(out, full);
    }
    out.push_str("</text>");
}

fn bars(out: &mut String, c: &Ctx<'_>, label: &str) {
    let n_cat = c.data.categories.len();
    let k = c.data.series.len().max(1);
    let height = 340.0;
    let t = c.y_scale(true);
    let left = c.tick_width(&t) + if c.look.y_label.is_some() { 22.0 } else { 4.0 };
    let (rotate, extra) = label_room(c, (W - left - 12.0) / n_cat.max(1) as f64);
    let b = Box {
        left,
        right: W - 12.0,
        top: 14.0,
        bottom: height - 30.0 - extra - if c.look.x_label.is_some() { 20.0 } else { 0.0 },
    };
    svg_open(out, W, height, label, "");
    let y = axis_y(out, c, &t, &b);
    let band = (b.right - b.left) / n_cat.max(1) as f64;
    let group = band * if k == 1 { 0.62 } else { 0.78 };
    let bar_w = group / k as f64;
    let gap = if k > 1 { 3f64.min(bar_w * 0.12) } else { 0.0 };
    let zero = y(0f64.clamp(t.min, t.max));
    out.push_str("<g class=\"self-chart-marks\">");
    for i in 0..n_cat {
        let cx = b.left + band * i as f64 + band / 2.0;
        for (j, s) in c.data.series.iter().enumerate() {
            let Some(v) = c.vals.get(j).and_then(|x| x.get(i)).copied().flatten() else { continue };
            let (y0, y1) = (zero, y(v));
            let x = cx - group / 2.0 + j as f64 * bar_w + gap / 2.0;
            let top = y0.min(y1);
            let h = (y1 - y0).abs().max(0.5);
            let _ = write!(
                out,
                "<path class=\"self-chart-bar {}\" d=\"{}\">",
                colour(j),
                bar_path(x, top, bar_w - gap, h, if v >= 0.0 { 'u' } else { 'd' })
            );
            title(out, &format!("{} · {}: {}", c.cat(i), s.name, c.fmt.exact(v)));
            out.push_str("</path>");
            // The value over its bar, where the bar is wide enough to carry it.
            let fig = c.figure(j, i, v);
            if text_width(&fig, 10.5) <= (bar_w - gap).max(band * if k == 1 { 0.95 } else { 0.0 }) {
                let ly = if v >= 0.0 { top - 5.0 } else { top + h + 12.0 };
                text(
                    out,
                    &format!(
                        "class=\"self-chart-value\" x=\"{}\" y=\"{}\" text-anchor=\"middle\"",
                        n(x + (bar_w - gap) / 2.0),
                        n(ly)
                    ),
                    &fig,
                );
            }
        }
    }
    out.push_str("</g><g class=\"self-chart-axis\">");
    let every = if rotate && band < 9.0 { (9.0 / band).ceil() as usize } else { 1 };
    for i in (0..n_cat).step_by(every.max(1)) {
        label_at(out, b.left + band * i as f64 + band / 2.0, b.bottom, rotate, "middle", c.cat(i));
    }
    out.push_str("</g>");
    axis_titles(out, &b, height, c.look.x_label.as_deref(), c.look.y_label.as_deref());
    out.push_str("</svg>");
}

fn hbars(out: &mut String, c: &Ctx<'_>, label: &str) {
    let n_cat = c.data.categories.len();
    let k = c.data.series.len().max(1);
    let per_row = if k == 1 { 30.0 } else { 16.0 * k as f64 + 12.0 };
    let plot = (n_cat as f64 * per_row).max(120.0);
    let t = c.y_scale(true);
    let label_w =
        ((0..n_cat).map(|i| text_width(&truncate(c.cat(i), 24), 11.0)).fold(0.0, f64::max) + 14.0).min(160.0);
    let b = Box { left: label_w + 6.0, right: W - 24.0, top: 8.0, bottom: 8.0 + plot };
    let x_label = c.look.x_label.as_deref().or(c.look.y_label.as_deref());
    let height = b.bottom + 30.0 + if c.look.x_label.is_some() { 20.0 } else { 0.0 };
    svg_open(out, W, height, label, "");
    let x = axis_x(out, c, &t, &b);
    let band = plot / n_cat.max(1) as f64;
    let group = band * if k == 1 { 0.64 } else { 0.8 };
    let bar_h = group / k as f64;
    let zero = x(0f64.clamp(t.min, t.max));
    out.push_str("<g class=\"self-chart-marks\">");
    let mut names = String::from("<g class=\"self-chart-axis\">");
    for i in 0..n_cat {
        let cy = b.top + band * i as f64 + band / 2.0;
        let full = c.cat(i);
        let shown = truncate(full, 24);
        let _ = write!(
            names,
            "<text x=\"{}\" y=\"{}\" text-anchor=\"end\" dominant-baseline=\"middle\">",
            n(b.left - 10.0),
            n(cy)
        );
        push_escaped_text(&mut names, &shown);
        if shown != full {
            title(&mut names, full);
        }
        names.push_str("</text>");
        for (j, s) in c.data.series.iter().enumerate() {
            let Some(v) = c.vals.get(j).and_then(|x| x.get(i)).copied().flatten() else { continue };
            let (x0, x1) = (zero, x(v));
            let yy = cy - group / 2.0 + j as f64 * bar_h + 1.0;
            let hh = bar_h - 2.0;
            let left = x0.min(x1);
            let w = (x1 - x0).abs().max(0.5);
            let _ = write!(
                out,
                "<path class=\"self-chart-bar {}\" d=\"{}\">",
                colour(j),
                bar_path(left, yy, w, hh, if v >= 0.0 { 'r' } else { 'l' })
            );
            title(out, &format!("{} · {}: {}", full, s.name, c.fmt.exact(v)));
            out.push_str("</path>");
            // The value at the end of its bar; inside it where it would run off the chart.
            let fig = c.figure(j, i, v);
            let fw = text_width(&fig, 10.5);
            let (lx, anchor, class) = if v >= 0.0 {
                if left + w + 5.0 + fw <= W - 2.0 || w < fw + 10.0 {
                    (left + w + 5.0, "start", "self-chart-value")
                } else {
                    (left + w - 6.0, "end", "self-chart-value self-chart-value-in")
                }
            } else if left - 5.0 - fw >= 2.0 || w < fw + 10.0 {
                (left - 5.0, "end", "self-chart-value")
            } else {
                (left + 6.0, "start", "self-chart-value self-chart-value-in")
            };
            text(
                out,
                &format!(
                    "class=\"{class}\" x=\"{}\" y=\"{}\" dominant-baseline=\"middle\" text-anchor=\"{anchor}\"",
                    n(lx),
                    n(yy + hh / 2.0)
                ),
                &fig,
            );
        }
    }
    names.push_str("</g>");
    out.push_str("</g>");
    out.push_str(&names);
    axis_titles(out, &b, height, x_label, None);
    out.push_str("</svg>");
}

fn lines(out: &mut String, c: &Ctx<'_>, label: &str, area: bool) {
    let n_cat = c.data.categories.len();
    let height = 320.0;
    let t = c.y_scale(area);
    let left = c.tick_width(&t) + if c.look.y_label.is_some() { 22.0 } else { 4.0 };
    let (rotate, extra) = label_room(c, (W - left - 20.0) / (n_cat.max(2) - 1) as f64);
    let b = Box {
        left,
        right: W - 20.0,
        top: 14.0,
        bottom: height - 30.0 - extra - if c.look.x_label.is_some() { 20.0 } else { 0.0 },
    };
    svg_open(out, W, height, label, "");
    let y = axis_y(out, c, &t, &b);
    let step = if n_cat > 1 { (b.right - b.left) / (n_cat - 1) as f64 } else { 0.0 };
    let px = |i: usize| if n_cat > 1 { b.left + step * i as f64 } else { (b.left + b.right) / 2.0 };
    let floor = y(t.min.max(0.0));
    let one = !c.many();
    let mut marks = String::from("<g class=\"self-chart-marks\">");
    let mut dots = String::from("<g class=\"self-chart-dots\">");
    for (j, s) in c.data.series.iter().enumerate() {
        let vals = c.vals.get(j).map_or(&[][..], Vec::as_slice);
        // Runs of points: a category without a value breaks the line.
        let mut runs: Vec<Vec<(f64, f64)>> = vec![Vec::new()];
        for (i, v) in vals.iter().enumerate() {
            match v {
                Some(v) => {
                    if let Some(run) = runs.last_mut() {
                        run.push((px(i), y(*v)));
                    }
                }
                None => runs.push(Vec::new()),
            }
        }
        for run in runs.iter().filter(|r| !r.is_empty()) {
            let d: Vec<String> = run.iter().map(|(a, b)| format!("{},{}", n(*a), n(*b))).collect();
            if area {
                let back: Vec<String> =
                    run.iter().rev().map(|(a, _)| format!("{},{}", n(*a), n(floor))).collect();
                let _ = write!(
                    marks,
                    "<path class=\"self-chart-area {}\" d=\"M{}L{}Z\"></path>",
                    colour(j),
                    d.join("L"),
                    back.join("L")
                );
            }
            if run.len() > 1 {
                let _ = write!(
                    marks,
                    "<path class=\"self-chart-line {}\" d=\"M{}\"></path>",
                    colour(j),
                    d.join("L")
                );
            }
        }
        for (i, v) in vals.iter().enumerate() {
            let Some(v) = v else { continue };
            let _ = write!(
                dots,
                "<circle class=\"self-chart-dot {}\" cx=\"{}\" cy=\"{}\" r=\"{}\">",
                colour(j),
                n(px(i)),
                n(y(*v)),
                if n_cat > 40 { "2" } else { "3.5" }
            );
            title(&mut dots, &format!("{} · {}: {}", c.cat(i), s.name, c.fmt.exact(*v)));
            dots.push_str("</circle>");
            // One line's values over its points, where they have room.
            let fig = c.figure(j, i, *v);
            if one && (n_cat == 1 || text_width(&fig, 10.5) <= step * 0.9) {
                text(
                    &mut dots,
                    &format!(
                        "class=\"self-chart-value\" x=\"{}\" y=\"{}\" text-anchor=\"middle\"",
                        n(px(i)),
                        n(y(*v) - 9.0)
                    ),
                    &fig,
                );
            }
        }
    }
    marks.push_str("</g>");
    dots.push_str("</g>");
    out.push_str(&marks);
    out.push_str(&dots);
    out.push_str("<g class=\"self-chart-axis\">");
    let max_labels = ((b.right - b.left) / 34.0).floor().max(1.0);
    let every = if rotate {
        (n_cat as f64 / (max_labels * 1.6).max(1.0)).ceil().max(1.0) as usize
    } else {
        (n_cat as f64 / max_labels).ceil().max(1.0) as usize
    };
    for i in 0..n_cat {
        if i % every.max(1) != 0 && i + 1 != n_cat {
            continue;
        }
        let anchor = if n_cat > 1 && i == 0 {
            "start"
        } else if n_cat > 1 && i + 1 == n_cat {
            "end"
        } else {
            "middle"
        };
        label_at(out, px(i), b.bottom, rotate, anchor, c.cat(i));
    }
    out.push_str("</g>");
    axis_titles(out, &b, height, c.look.x_label.as_deref(), c.look.y_label.as_deref());
    out.push_str("</svg>");
}

/// A share as a percent with at most one place (`40%`, `12.5%`).
fn percent(frac: f64) -> String {
    format!("{}%", plain(frac * 100.0, 1))
}

fn pie(out: &mut String, c: &Ctx<'_>, label: &str, donut: bool) {
    let values: Vec<f64> =
        c.vals.first().map_or_else(Vec::new, |s| s.iter().map(|v| v.unwrap_or(0.0)).collect());
    let total: f64 = values.iter().sum();
    let (size, r) = (280.0, 128.0);
    let ri = if donut { 80.0 } else { 0.0 };
    let cc = size / 2.0;
    out.push_str("<div class=\"self-chart-pie-row\"><div class=\"self-chart-pie-wrap\">");
    svg_open(out, size, size, label, " self-chart-pie-svg");
    let mut marks = String::from("<g class=\"self-chart-marks\">");
    let mut labels = String::from("<g class=\"self-chart-slice-labels\">");
    let p = |a: f64, rad: f64| format!("{},{}", n(cc + rad * a.cos()), n(cc + rad * a.sin()));
    let mut a0 = -PI / 2.0;
    for (i, v) in values.iter().enumerate() {
        if *v <= 0.0 {
            continue;
        }
        let frac = v / total;
        let a1 = a0 + frac * PI * 2.0;
        let d = if frac >= 0.9999 {
            if donut {
                format!(
                    "M{cc},{}A{r},{r} 0 1 1 {},{}ZM{cc},{}A{ri},{ri} 0 1 0 {},{}Z",
                    n(cc - r),
                    n(cc - 0.01),
                    n(cc - r),
                    n(cc - ri),
                    n(cc + 0.01),
                    n(cc - ri)
                )
            } else {
                format!("M{cc},{}A{r},{r} 0 1 1 {},{}Z", n(cc - r), n(cc - 0.01), n(cc - r))
            }
        } else {
            let large = u8::from(a1 - a0 > PI);
            if donut {
                format!(
                    "M{}A{r},{r} 0 {large} 1 {}L{}A{ri},{ri} 0 {large} 0 {}Z",
                    p(a0, r),
                    p(a1, r),
                    p(a1, ri),
                    p(a0, ri)
                )
            } else {
                format!("M{cc},{cc}L{}A{r},{r} 0 {large} 1 {}Z", p(a0, r), p(a1, r))
            }
        };
        let _ =
            write!(marks, "<path class=\"self-chart-slice {}\" fill-rule=\"evenodd\" d=\"{d}\">", colour(i));
        title(&mut marks, &format!("{}: {} ({})", c.cat(i), c.fmt.exact(*v), percent(frac)));
        marks.push_str("</path>");
        if frac >= 0.06 {
            let mid = (a0 + a1) / 2.0;
            let lr = if donut { (r + ri) / 2.0 } else { r * 0.64 };
            text(
                &mut labels,
                &format!(
                    "class=\"self-chart-slice-label\" x=\"{}\" y=\"{}\" text-anchor=\"middle\" dominant-baseline=\"central\"",
                    n(cc + lr * mid.cos()),
                    n(cc + lr * mid.sin())
                ),
                &percent(frac),
            );
        }
        a0 = a1;
    }
    marks.push_str("</g>");
    labels.push_str("</g>");
    out.push_str(&marks);
    out.push_str(&labels);
    if donut {
        let sum = c.look.total.clone().unwrap_or_else(|| c.fmt.say(total));
        text(
            out,
            &format!(
                "class=\"self-chart-donut-total\" x=\"{}\" y=\"{}\" text-anchor=\"middle\"",
                n(cc),
                n(cc - 4.0)
            ),
            &sum,
        );
        let name = c.data.series.first().map_or("", |s| s.name.as_str());
        let name = if name.is_empty() || name == "Value" { "Total" } else { name };
        text(
            out,
            &format!(
                "class=\"self-chart-donut-label\" x=\"{}\" y=\"{}\" text-anchor=\"middle\"",
                n(cc),
                n(cc + 18.0)
            ),
            &truncate(name, 20),
        );
    }
    out.push_str("</svg></div><ul class=\"self-chart-legend self-chart-legend-pie\">");
    for (i, v) in values.iter().enumerate() {
        let share = if total == 0.0 { 0.0 } else { v / total };
        let _ = write!(
            out,
            "<li><span class=\"self-chart-swatch {}\"></span><span class=\"self-chart-legend-name\">",
            colour(i)
        );
        push_escaped_text(out, c.cat(i));
        out.push_str("</span><span class=\"self-chart-legend-value\">");
        push_escaped_text(out, &format!("{} · {}", c.figure(0, i, *v), percent(share)));
        out.push_str("</span></li>");
    }
    out.push_str("</ul></div>");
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

/// Draws the chart (D134): a legend over it when there are several series (beside a pie), the
/// SVG, and the numbers behind it for screen readers.
pub fn draw(out: &mut String, data: &ChartData, ty: ChartType, by_name: &str, look: &Look) {
    let names: Vec<&str> = data.series.iter().map(|s| s.name.as_str()).collect();
    let label = format!("{} of {} by {by_name}", kind_label(ty, data), names.join(", "));
    let vals: Vec<Vec<Option<f64>>> = data
        .series
        .iter()
        .map(|s| {
            s.values
                .iter()
                .map(|v| v.as_deref().and_then(|x| x.parse::<f64>().ok()).filter(|f| f.is_finite()))
                .collect()
        })
        .collect();
    let mut c = Ctx { data, look, vals, fmt: Fmt::new(&look.prefix, 1.0) };
    // Values on an axis use that axis' own step; a pie's, the step of its values from zero.
    let pie_like = matches!(ty, ChartType::Pie | ChartType::Donut);
    let step = if pie_like {
        let (lo, hi) = c.range();
        nice_ticks(lo.min(0.0), hi.max(0.0), c.whole()).step
    } else {
        c.y_scale(matches!(ty, ChartType::Bar | ChartType::Hbar | ChartType::Area)).step
    };
    c.fmt = Fmt::new(&look.prefix, step);
    let _ = write!(out, "<figure class=\"self-chart self-chart-{}\">", ty.name());
    if !data.categories.is_empty() {
        if pie_like {
            pie(out, &c, &label, ty == ChartType::Donut);
        } else {
            if c.many() {
                out.push_str("<ul class=\"self-chart-legend\">");
                for (i, name) in names.iter().enumerate() {
                    let _ = write!(out, "<li><span class=\"self-chart-swatch {}\"></span><span class=\"self-chart-legend-name\">", colour(i));
                    push_escaped_text(out, name);
                    out.push_str("</span></li>");
                }
                out.push_str("</ul>");
            }
            out.push_str("<div class=\"self-chart-plot\">");
            match ty {
                ChartType::Hbar => hbars(out, &c, &label),
                ChartType::Line | ChartType::Area => lines(out, &c, &label, ty == ChartType::Area),
                _ => bars(out, &c, &label),
            }
            out.push_str("</div>");
        }
    }
    numbers(out, data, by_name);
    out.push_str("</figure>");
}

/// The numbers behind the chart, as written, for screen readers.
fn numbers(out: &mut String, data: &ChartData, by_name: &str) {
    out.push_str("<div class=\"self-chart-table\"><table><caption>Chart data</caption><thead><tr><th>");
    push_escaped_text(out, by_name);
    out.push_str("</th>");
    for s in &data.series {
        out.push_str("<th>");
        push_escaped_text(out, &s.name);
        out.push_str("</th>");
    }
    out.push_str("</tr></thead><tbody>");
    for (i, c) in data.categories.iter().enumerate() {
        out.push_str("<tr><th scope=\"row\">");
        push_escaped_text(out, c);
        out.push_str("</th>");
        for s in &data.series {
            out.push_str("<td>");
            if let Some(Some(v)) = s.values.get(i) {
                push_escaped_text(out, v);
            }
            out.push_str("</td>");
        }
        out.push_str("</tr>");
    }
    out.push_str("</tbody></table></div>");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn axis_values_read_as_the_client_writes_them() {
        let f = Fmt::new("£", 250.0);
        assert_eq!(f.say(1250.0), "£1,250");
        assert_eq!(f.say(-500.0), "-£500");
        assert_eq!(f.say(12500.0), "£12.5K");
        assert_eq!(Fmt::new("", 0.5).say(1.5), "1.5");
        assert_eq!(Fmt::new("", 0.2).say(0.4), "0.4");
        assert_eq!(Fmt::new("CHF ", 1.0).exact(1455.25), "CHF 1,455.25");
        assert_eq!(compact(999_960.0), "1M");
        assert_eq!(compact(-25_000.0), "-25K");
        let t = nice_ticks(0.0, 1480.0, false);
        assert_eq!((t.min, t.max, t.step), (0.0, 1600.0, 200.0));
        assert_eq!(t.marks.len(), 9);
        let t = nice_ticks(0.0, 3.0, true);
        assert_eq!(t.step, 1.0);
        assert_eq!(percent(0.125), "12.5%");
        assert_eq!(percent(0.4), "40%");
    }
}
