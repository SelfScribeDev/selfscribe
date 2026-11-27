//! `self pdf FILE [-o OUT.pdf] [--page SIZE] [--landscape] [--plugins[=DIR] | --no-plugins]
//! [--browser PATH] [--wait SECONDS]`: the document's standalone page, its plugin blocks drawn,
//! printed to PDF by a Chromium browser (Edge, Chrome, Chromium, Brave) running headless.
//!
//! The page goes into a folder of its own in the temporary folder, with `<base>` at the
//! document's folder so its pictures are found, and the browser opens it there. It is printed
//! once the embed's script has marked it drawn (`data-self-ready` on `<html>`), or after the
//! wait. The paper is `--page`, else the document's `set page` (a size, landscape, margins),
//! else A4, as in the app's page setup. Page breaks and the document's print rules apply.
//!
//! The browser is driven over its debugging port (see `cdp`), which is how the page can be
//! waited for. Where that port is shut (a browser managed by an organisation), it prints with
//! `--print-to-pdf` and a time budget instead.

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use selfscribe_core::json::{push_str, string};
use selfscribe_core::Document;

use crate::args::{self, Opt};
use crate::browser;
use crate::cdp::{self, Connection};
use crate::embed;
use crate::error::{CliError, EXIT_OK};
use crate::json_in::Value;
use crate::output::{self, CssMode};
use crate::project;
use crate::render::{self, Kind, PluginPage, RenderArgs};

pub const OPTS: &[Opt] = &[
    Opt::value("output").short('o'),
    Opt::value("page"),
    Opt::flag("landscape"),
    Opt::folder("plugins"),
    Opt::flag("no-plugins"),
    Opt::value("browser"),
    Opt::value("wait"),
    Opt::value("root"),
    Opt::value("library"),
    Opt::flag("allow-re"),
];

/// Seconds to wait for the plugins unless `--wait` says otherwise.
const WAIT_SECS: u64 = 30;

/// Paper sizes in millimetres, portrait (the app's page setup, D117).
const PAPERS: &[(&str, f64, f64)] = &[
    ("A4", 210.0, 297.0),
    ("Letter", 215.9, 279.4),
    ("A5", 148.0, 210.0),
    ("A3", 297.0, 420.0),
    ("Legal", 215.9, 355.6),
];

/// Margins in millimetres.
const MARGINS: &[(&str, f64)] = &[("narrow", 12.0), ("normal", 20.0), ("wide", 28.0)];

/// The paper a document is printed on.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Paper {
    pub size: &'static str,
    pub landscape: bool,
    pub margin_mm: f64,
}

impl Default for Paper {
    fn default() -> Self {
        Paper { size: "A4", landscape: false, margin_mm: 20.0 }
    }
}

/// A paper size by its name, whatever its case.
pub fn paper_size(word: &str) -> Option<&'static str> {
    PAPERS.iter().find(|(n, ..)| n.eq_ignore_ascii_case(word)).map(|(n, ..)| *n)
}

impl Paper {
    /// Reads a `set page` value: a size, `portrait` or `landscape`, and a margin word
    /// (`margins wide`), in any order and case. Other words are skipped.
    pub fn apply(&mut self, value: &str) {
        for w in value.split(|c: char| c.is_whitespace() || c == ',').filter(|w| !w.is_empty()) {
            if let Some(size) = paper_size(w) {
                self.size = size;
            } else if w.eq_ignore_ascii_case("landscape") {
                self.landscape = true;
            } else if w.eq_ignore_ascii_case("portrait") {
                self.landscape = false;
            } else if let Some((_, mm)) = MARGINS.iter().find(|(n, _)| n.eq_ignore_ascii_case(w)) {
                self.margin_mm = *mm;
            }
        }
    }

    /// Width and height in millimetres, as the sheet lies.
    pub fn mm(&self) -> (f64, f64) {
        let (w, h) =
            PAPERS.iter().find(|(n, ..)| *n == self.size).map_or((210.0, 297.0), |(_, w, h)| (*w, *h));
        if self.landscape {
            (h, w)
        } else {
            (w, h)
        }
    }

    /// The CSS page size: `A4`, `letter landscape`.
    pub fn css_size(&self) -> String {
        let name = match self.size {
            "Letter" => "letter",
            "Legal" => "legal",
            other => other,
        };
        if self.landscape {
            format!("{name} landscape")
        } else {
            name.to_string()
        }
    }
}

/// The print rules of the app's PDF export: the paper and its margins, wide sections on a
/// landscape sheet, page breaks, headings kept with what follows them.
/// `boxes` are the page's margin boxes (the document's own header and footer, [`margin_boxes`]).
/// Where pages break (headings kept with what follows, tables running on with their header row)
/// is in the document styles stylesheet, which the app's export prints with too.
pub fn print_css(p: &Paper, boxes: &str) -> String {
    let wide = Paper { landscape: true, ..*p }.css_size();
    let boxes = if boxes.is_empty() { String::new() } else { format!(" {boxes}") };
    format!(
        "<style>\n@page {{ size: {size}; margin: {m}mm;{boxes} }}\n@page selfwide {{ size: {wide}; }}\n\
         [data-self-page=\"landscape\"] {{ page: selfwide; }}\n@media print {{\n\
         \x20 html, body {{ background: var(--doc-bg, #fff) !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}\n\
         \x20 .self-base {{ min-height: 0; }}\n\
         \x20 .self-base .self-doc {{ max-width: none; padding: 0; }}\n\
         \x20 .self-pagebreak {{ break-after: page; border: 0; margin: 0; height: 0; visibility: hidden; }}\n}}\n</style>\n",
        size = p.css_size(),
        m = p.margin_mm,
    )
}

/// A band the document sets for itself, as the app's export reads it: `set footer LEFT |
/// CENTRE | RIGHT`; one text is the centre, two are the left and the right; `none` turns it
/// off. `{name}` shows another setting of the document; `{title}`, `{date}`, `{page}` and
/// `{pages}` stay for [`band_content`].
pub fn band(value: &str, setting: &dyn Fn(&str) -> Option<String>) -> Option<[String; 3]> {
    let v = value.trim();
    if v.is_empty() || ["none", "off", "no"].iter().any(|w| v.eq_ignore_ascii_case(w)) {
        return None;
    }
    let filled = fill_braces(v, &|name| {
        if FIELDS.contains(&name.to_ascii_lowercase().as_str()) {
            None
        } else {
            setting(&name.to_ascii_lowercase())
        }
    });
    let parts: Vec<String> = filled.split('|').map(|s| s.trim().to_string()).collect();
    Some(match parts.as_slice() {
        [one] => [String::new(), one.clone(), String::new()],
        [left, right] => [left.clone(), String::new(), right.clone()],
        [left, centre, rest @ ..] => [left.clone(), centre.clone(), rest.join(" | ")],
        [] => return None,
    })
}

/// The placeholders every band knows.
const FIELDS: [&str; 4] = ["title", "date", "page", "pages"];

/// `text` with each `{name}` that `value` knows replaced; the others are left as written.
fn fill_braces(text: &str, value: &dyn Fn(&str) -> Option<String>) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('{') {
        let (before, from) = rest.split_at(open);
        out.push_str(before);
        let Some(close) = from.find('}') else {
            out.push_str(from);
            return out;
        };
        let (whole, after) = from.split_at(close + 1);
        let name = whole.trim_start_matches('{').trim_end_matches('}').trim();
        match value(name) {
            Some(v) => out.push_str(&v),
            None => out.push_str(whole),
        }
        rest = after;
    }
    out.push_str(rest);
    out
}

/// A CSS string: in double quotes, with quotes, backslashes and line breaks escaped.
fn css_string(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            '\r' | '\n' => out.push(' '),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// A band text as a margin box's `content` (`"Page " counter(page)`), or `None` when empty.
pub fn band_content(text: &str, title: &str, date: &str) -> Option<String> {
    if text.trim().is_empty() {
        return None;
    }
    let mut parts: Vec<String> = Vec::new();
    let mut literal = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('{') {
        let (before, from) = rest.split_at(open);
        literal.push_str(before);
        let close = from.find('}').unwrap_or(from.len().saturating_sub(1));
        let (whole, after) = from.split_at((close + 1).min(from.len()));
        let field = whole.trim_start_matches('{').trim_end_matches('}').trim().to_ascii_lowercase();
        let piece = match field.as_str() {
            "page" => Some("counter(page)".to_string()),
            "pages" => Some("counter(pages)".to_string()),
            "title" => Some(css_string(title)),
            "date" => Some(css_string(date)),
            _ => None,
        };
        match piece {
            Some(p) => {
                if !literal.is_empty() {
                    parts.push(css_string(&literal));
                    literal.clear();
                }
                parts.push(p);
            }
            None => literal.push_str(whole),
        }
        rest = after;
    }
    literal.push_str(rest);
    if !literal.is_empty() {
        parts.push(css_string(&literal));
    }
    Some(parts.join(" "))
}

/// The page's margin boxes for the header and footer the document sets itself (`set header`,
/// `set footer`): on every page, in the export's small grey type.
pub fn margin_boxes(doc: &Document, title: &str) -> String {
    let value = |name: &str| setting(doc, name).map(str::to_string);
    let date = value("date").map_or_else(|| long_date(today()), |d| iso_date(&d).map_or(d, long_date));
    let mut out: Vec<String> = Vec::new();
    for (key, boxes) in [
        ("header", ["@top-left", "@top-center", "@top-right"]),
        ("footer", ["@bottom-left", "@bottom-center", "@bottom-right"]),
    ] {
        let Some(texts) = value(key).and_then(|v| band(&v, &value)) else { continue };
        for (text, place) in texts.iter().zip(boxes) {
            if let Some(content) = band_content(text, title, &date) {
                out.push(format!(
                    "{place} {{ content: {content}; font: 9pt system-ui, sans-serif; color: #777; }}"
                ));
            }
        }
    }
    out.join(" ")
}

/// A date written `2026-11-26`, as (year, month, day).
fn iso_date(s: &str) -> Option<(i64, u32, u32)> {
    let mut it = s.trim().splitn(3, '-');
    let (y, m, d) = (it.next()?, it.next()?, it.next()?);
    if y.len() != 4 || m.len() != 2 || d.len() != 2 {
        return None;
    }
    let (m, d): (u32, u32) = (m.parse().ok()?, d.parse().ok()?);
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then_some((y.parse().ok()?, m, d))
}

/// `26 November 2026`.
fn long_date((y, m, d): (i64, u32, u32)) -> String {
    const MONTHS: [&str; 12] = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ];
    let month = MONTHS.get(m.saturating_sub(1) as usize).copied().unwrap_or("");
    format!("{d} {month} {y}")
}

/// Today in UTC, from the days since 1970 (the civil calendar, proleptic Gregorian).
fn today() -> (i64, u32, u32) {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let z = (secs / 86_400) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = u32::try_from(doy - (153 * mp + 2) / 5 + 1).unwrap_or(1);
    let m = u32::try_from(if mp < 10 { mp + 3 } else { mp - 9 }).unwrap_or(1);
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d)
}

/// A `file:` address for an absolute path, with what an address cannot hold percent-encoded.
pub fn file_url(path: &Path) -> String {
    let s = path.to_string_lossy().replace('\\', "/");
    // `\\?\C:\…` and `\\?\UNC\server\…` are the same files as `C:\…` and `\\server\…`.
    let s = match s.strip_prefix("//?/") {
        Some(rest) => rest.strip_prefix("UNC/").map_or_else(|| rest.to_string(), |unc| format!("//{unc}")),
        None => s,
    };
    let (start, rest) = if let Some(unc) = s.strip_prefix("//") {
        ("file://", unc.to_string())
    } else if s.starts_with('/') {
        ("file://", s)
    } else {
        ("file:///", s)
    };
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::from(start);
    for b in rest.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~' | b'/' | b':') {
            out.push(char::from(b));
        } else {
            out.push('%');
            out.push(char::from(HEX[usize::from(b >> 4)]));
            out.push(char::from(HEX[usize::from(b & 0xF)]));
        }
    }
    out
}

/// How many pages a PDF has: its `/Type /Page` objects (not `/Pages`).
pub fn page_count(pdf: &[u8]) -> usize {
    let mut n = 0;
    let mut rest = pdf;
    while let Some(at) = rest.windows(5).position(|w| w == b"/Type") {
        rest = rest.get(at + 5..).unwrap_or_default();
        let word = rest
            .iter()
            .position(|b| !b.is_ascii_whitespace())
            .and_then(|i| rest.get(i..))
            .unwrap_or_default();
        if word.starts_with(b"/Page") && !word.get(5).is_some_and(u8::is_ascii_alphanumeric) {
            n += 1;
        }
    }
    n
}

/// The last value of `set KEY` in a document.
fn setting<'a>(doc: &'a Document, key: &str) -> Option<&'a str> {
    doc.settings.values.iter().rev().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
}

/// How the page was when it was printed.
#[derive(Debug, Default)]
struct Drawn {
    /// The script's mark arrived (`done` or `timeout`), or nothing when the wait ran out.
    mark: Option<String>,
    /// Plugins that could not draw a block.
    failed: Vec<String>,
    /// Printed with a time budget: whether the page was drawn is not known.
    budget: bool,
}

/// A browser that is gone when this is dropped, however the printing ended: one asked to close
/// gets a few seconds to do so, any other is stopped.
struct Running {
    child: Child,
    closing: bool,
}

impl Drop for Running {
    fn drop(&mut self) {
        let until = Instant::now() + Duration::from_secs(if self.closing { 5 } else { 0 });
        while Instant::now() < until {
            if !matches!(self.child.try_wait(), Ok(None)) {
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The switches every headless run gets: a profile of its own, and nothing that reaches out.
fn headless(browser: &Path, profile: &Path, log: &Path) -> Command {
    let mut cmd = Command::new(browser);
    cmd.args([
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-default-apps",
        "--disable-sync",
        "--mute-audio",
        "--hide-scrollbars",
    ]);
    cmd.arg(format!("--user-data-dir={}", profile.display()));
    // Chromium will not start its sandbox as root (a container, a build machine).
    if running_as_root() {
        cmd.arg("--no-sandbox");
    }
    cmd.stdin(Stdio::null()).stdout(Stdio::null());
    match std::fs::File::create(log) {
        Ok(f) => cmd.stderr(f),
        Err(_) => cmd.stderr(Stdio::null()),
    };
    cmd
}

/// Whether this runs as root on Linux (read from /proc: there is no libc call here).
fn running_as_root() -> bool {
    cfg!(target_os = "linux")
        && std::fs::read_to_string("/proc/self/status").is_ok_and(|s| {
            s.lines()
                .any(|l| l.strip_prefix("Uid:").is_some_and(|ids| ids.split_whitespace().next() == Some("0")))
        })
}

/// Why printing over the debugging port did not work: before the browser answered (so the
/// time budget may still work), or after.
enum Failed {
    Start(String),
    Print(String),
}

/// What the page is asked, again and again until it is drawn: how far it is, as
/// `PROTOCOL|STATE|MARKED|MARK|FAILED` (`file:|complete|y|done|chart`).
const HOW_FAR: &str = "(() => { const h = document.documentElement; \
    const marked = !!h && h.hasAttribute('data-self-ready'); \
    return [location.protocol, document.readyState, marked ? 'y' : 'n', \
    (h && h.getAttribute('data-self-ready')) || '', (h && h.getAttribute('data-self-failed')) || ''].join('|'); })()";

/// The page's answer to [`HOW_FAR`], when it is the page itself, loaded, and (with plugins)
/// marked drawn by the script.
fn drawn_from(answer: &str, need_mark: bool) -> Option<Drawn> {
    let mut parts = answer.split('|');
    let (protocol, state, marked) = (parts.next()?, parts.next()?, parts.next()?);
    if protocol != "file:" || state != "complete" || (need_mark && marked != "y") {
        return None;
    }
    let mark = parts.next().unwrap_or_default().to_string();
    let failed =
        parts.next().unwrap_or_default().split(',').filter(|s| !s.is_empty()).map(str::to_string).collect();
    Some(Drawn { mark: need_mark.then_some(mark), failed, budget: false })
}

/// Prints `url` to `out` over the browser's debugging port, once the page is drawn.
fn print_devtools(
    browser: &Path,
    url: &str,
    out: &Path,
    paper: &Paper,
    wait: Duration,
    need_mark: bool,
    work: &Path,
) -> Result<Drawn, Failed> {
    let profile = work.join("profile");
    let child = headless(browser, &profile, &work.join("browser.log"))
        .args(["--remote-debugging-port=0", "about:blank"])
        .spawn()
        .map_err(|e| Failed::Start(format!("cannot start {}: {e}", browser.display())))?;
    let mut running = Running { child, closing: false };
    // The browser writes the port it listens on into its profile.
    let port_file = profile.join("DevToolsActivePort");
    let started = Instant::now();
    let (port, path) = loop {
        if let Ok(text) = std::fs::read_to_string(&port_file) {
            let mut lines = text.lines();
            if let (Some(Ok(port)), Some(path)) =
                (lines.next().map(|l| l.trim().parse::<u16>()), lines.next())
            {
                break (port, path.trim().to_string());
            }
        }
        if let Ok(Some(status)) = running.child.try_wait() {
            return Err(Failed::Start(format!("the browser stopped as it started ({status})")));
        }
        if started.elapsed() > Duration::from_secs(30) {
            return Err(Failed::Start("the browser did not open its debugging port".into()));
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let mut conn = Connection::open(port, &path, Duration::from_secs(15)).map_err(Failed::Start)?;
    let soon = |secs: u64| Instant::now() + Duration::from_secs(secs);

    let mut params = String::from("{\"url\":");
    push_str(&mut params, url);
    params.push('}');
    let target = conn.call(None, "Target.createTarget", &params, soon(30)).map_err(Failed::Print)?;
    let target_id = target.get("targetId").and_then(Value::as_str).unwrap_or_default().to_string();
    let attach = format!("{{\"targetId\":{},\"flatten\":true}}", string(&target_id));
    let attached = conn.call(None, "Target.attachToTarget", &attach, soon(30)).map_err(Failed::Print)?;
    let Some(session) = attached.get("sessionId").and_then(Value::as_str).map(str::to_string) else {
        return Err(Failed::Print("the browser opened no page".into()));
    };

    // Asked until it is drawn. A page still on its way may not answer, or answer for the blank
    // page before it: both mean ask again.
    let mut ask = String::from("{\"expression\":");
    push_str(&mut ask, HOW_FAR);
    ask.push_str(",\"returnByValue\":true}");
    let until = Instant::now() + wait;
    let drawn = loop {
        let got = conn.call(Some(&session), "Runtime.evaluate", &ask, soon(10));
        let answer = got.ok().and_then(|r| cdp::take(r, "result")).and_then(|v| cdp::take(v, "value"));
        if let Some(drawn) = answer.as_ref().and_then(Value::as_str).and_then(|a| drawn_from(a, need_mark)) {
            break drawn;
        }
        if Instant::now() >= until {
            break Drawn::default();
        }
        std::thread::sleep(Duration::from_millis(100));
    };

    let (w, h) = paper.mm();
    let inch = |mm: f64| mm / 25.4;
    let print = format!(
        "{{\"printBackground\":true,\"preferCSSPageSize\":true,\"displayHeaderFooter\":false,\
         \"paperWidth\":{:.4},\"paperHeight\":{:.4},\"marginTop\":{m:.4},\"marginBottom\":{m:.4},\
         \"marginLeft\":{m:.4},\"marginRight\":{m:.4}}}",
        inch(w),
        inch(h),
        m = inch(paper.margin_mm),
    );
    let printed = conn.call(Some(&session), "Page.printToPDF", &print, soon(180)).map_err(Failed::Print)?;
    let Some(Value::Str(data)) = cdp::take(printed, "data") else {
        return Err(Failed::Print("the browser printed nothing".into()));
    };
    let bytes =
        cdp::base64_decode(&data).ok_or_else(|| Failed::Print("the browser's PDF did not decode".into()))?;
    std::fs::write(out, bytes)
        .map_err(|e| Failed::Print(format!("cannot write '{}': {e}", out.display())))?;
    // The browser closes itself; dropping `running` waits for it, and stops it if it does not.
    running.closing = true;
    let _ = conn.call(None, "Browser.close", "{}", soon(5));
    drop(running);
    Ok(drawn)
}

/// Prints `url` to `out` with the browser's own `--print-to-pdf`, after a time budget.
fn print_budget(browser: &Path, url: &str, out: &Path, wait: Duration, work: &Path) -> Result<Drawn, String> {
    let _ = std::fs::remove_file(out);
    let child = headless(browser, &work.join("profile-print"), &work.join("browser-print.log"))
        .arg("--no-pdf-header-footer")
        .arg("--print-to-pdf-no-header")
        .arg(format!("--print-to-pdf={}", out.display()))
        .arg(format!("--virtual-time-budget={}", wait.as_millis()))
        .arg(url)
        .spawn()
        .map_err(|e| format!("cannot start {}: {e}", browser.display()))?;
    let mut running = Running { child, closing: true };
    let until = Instant::now() + wait + Duration::from_secs(90);
    while matches!(running.child.try_wait(), Ok(None)) {
        if Instant::now() > until {
            running.closing = false;
            return Err("the browser did not finish printing".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    drop(running);
    match std::fs::metadata(out) {
        Ok(m) if m.len() > 0 => Ok(Drawn { budget: true, ..Drawn::default() }),
        _ => Err("the browser wrote no PDF".into()),
    }
}

/// A folder of its own in the temporary folder.
fn work_folder() -> Result<PathBuf, CliError> {
    let nanos =
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let dir = std::env::temp_dir().join(format!("selfscribe-pdf-{}-{nanos}", std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| CliError::io("create", &dir, &e))?;
    Ok(dir)
}

/// Removes the work folder, waiting a little for the browser to let go of its profile.
fn remove_folder(dir: &Path) {
    for _ in 0..40 {
        if std::fs::remove_dir_all(dir).is_ok() || !dir.exists() {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// `self pdf`.
pub fn run(argv: &[String]) -> Result<i32, CliError> {
    let p = args::parse(argv, OPTS)?;
    if p.has("help") {
        output::write_stdout(crate::help::PDF)?;
        return Ok(EXIT_OK);
    }
    let input = match p.positionals.as_slice() {
        [] => return Err(CliError::Usage("missing FILE".into())),
        [one] => one.clone(),
        [_, extra, ..] => return Err(CliError::Usage(format!("unexpected argument '{extra}'"))),
    };
    if p.has("plugins") && p.has("no-plugins") {
        return Err(CliError::Usage("--plugins and --no-plugins cannot be combined".into()));
    }
    let size = match p.value("page") {
        None => None,
        Some(v) => Some(paper_size(v).ok_or_else(|| {
            CliError::Usage(format!("--page must be A4, Letter, A5, A3 or Legal, not '{v}'"))
        })?),
    };
    let wait_secs = match p.value("wait") {
        None => WAIT_SECS,
        Some(v) => v.trim().parse::<u64>().ok().filter(|s| (1..=600).contains(s)).ok_or_else(|| {
            CliError::Usage(format!("--wait must be a number of seconds from 1 to 600, not '{v}'"))
        })?,
    };
    project::set_library(p.value("library"));
    let loc = project::locate(&input, p.value("root"))?;
    let cwd = std::env::current_dir()
        .map_err(|e| CliError::Io(format!("cannot read the current directory: {e}")))?;
    let out = match p.value("output").filter(|o| *o != "-") {
        Some(o) => project::absolute(&cwd, Path::new(o)),
        None if loc.stdin => return Err(CliError::Usage("a document from stdin needs -o OUT.pdf".into())),
        None => loc.file.with_extension("pdf"),
    };
    if out == loc.file {
        return Err(CliError::Usage("OUT would replace the document itself".into()));
    }
    // The browser and the plugin files first: a missing one is said before any work is done.
    let browser = browser::find_here(p.value("browser"))?;
    let plugins = if p.has("no-plugins") {
        None
    } else {
        let embed = embed::find(p.value("plugins"))?;
        let script = project::absolute(&cwd, &embed.dir.join(embed::SCRIPT));
        Some(PluginPage { embed, script_href: Some(file_url(&script)), wait_ms: Some(wait_secs * 1000) })
    };
    let need_mark = plugins.is_some();
    let mut ra = RenderArgs {
        input,
        kind: Kind::Html,
        css: CssMode::Inline,
        standalone: true,
        out: None,
        root: p.value("root").map(str::to_string),
        allow_re: p.has("allow-re"),
        plugins,
        base_href: None,
        head_extra: String::new(),
        still: true,
    };
    let registry = selfscribe_plugins::builtins();
    let (doc, _) = render::parse_doc(&ra, &loc, &registry)?;
    let mut paper = Paper::default();
    if let Some(v) = setting(&doc, "page") {
        paper.apply(v);
    }
    if let Some(s) = size {
        paper.size = s;
    }
    if p.has("landscape") {
        paper.landscape = true;
    }
    // Pictures and files the document names are found from its own folder.
    let folder = loc.file.parent().map_or_else(|| cwd.clone(), Path::to_path_buf);
    let mut base = file_url(&folder);
    if !base.ends_with('/') {
        base.push('/');
    }
    ra.base_href = Some(base);
    // The document's own header and footer (`set header`, `set footer`) are part of its pages.
    ra.head_extra = print_css(&paper, &margin_boxes(&doc, &output::title_of(&doc, &loc)));
    let html = render::html_of(&ra, &loc, &doc)?;

    let work = work_folder()?;
    let page = work.join("page.html");
    let result = std::fs::write(&page, html).map_err(|e| CliError::io("write", &page, &e)).and_then(|()| {
        let url = file_url(&page);
        // The script's own wait, then time for the page to load and settle around it.
        let wait = Duration::from_secs(wait_secs + 15);
        match print_devtools(&browser, &url, &out, &paper, wait, need_mark, &work) {
            Ok(drawn) => Ok(drawn),
            Err(Failed::Print(m)) => Err(CliError::Io(format!("printing failed: {m}"))),
            Err(Failed::Start(m)) => {
                output::eprint_line(&format!("self pdf: {m}; printing after a time budget instead"));
                print_budget(&browser, &url, &out, Duration::from_secs(wait_secs), &work)
                    .map_err(|m| CliError::Io(format!("printing failed: {m}")))
            }
        }
    });
    remove_folder(&work);
    let drawn = result?;
    if need_mark && !drawn.budget {
        match drawn.mark.as_deref() {
            None => output::eprint_line(&format!(
                "self pdf: the page was not drawn after {wait_secs} s; printed what was there (give it longer with --wait)"
            )),
            Some("timeout") => output::eprint_line(&format!(
                "self pdf: some blocks were still drawing after {wait_secs} s; printed what was there (give them longer with --wait)"
            )),
            Some(_) => {}
        }
        if !drawn.failed.is_empty() {
            output::eprint_line(&format!(
                "self pdf: could not draw these blocks: {}",
                drawn.failed.join(", ")
            ));
        }
    }
    let pages = std::fs::read(&out).map_or(0, |b| page_count(&b));
    let shown = out.strip_prefix(&cwd).unwrap_or(&out).display().to_string();
    let count = match pages {
        0 => String::new(),
        1 => " (1 page)".to_string(),
        n => format!(" ({n} pages)"),
    };
    output::eprint_line(&format!("self pdf: wrote {shown}{count}"));
    Ok(EXIT_OK)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paper_from_set_page_and_the_options() {
        let mut p = Paper::default();
        assert_eq!((p.size, p.landscape, p.margin_mm), ("A4", false, 20.0));
        p.apply("letter, Landscape margins wide sparkly");
        assert_eq!((p.size, p.landscape, p.margin_mm), ("Letter", true, 28.0));
        assert_eq!(p.css_size(), "letter landscape");
        assert_eq!(p.mm(), (279.4, 215.9));
        p.apply("A5 portrait narrow");
        assert_eq!((p.size, p.landscape, p.margin_mm, p.css_size()), ("A5", false, 12.0, "A5".to_string()));
        assert_eq!(paper_size("legal"), Some("Legal"));
        assert_eq!(paper_size("B5"), None);
        let css = print_css(&Paper::default(), "");
        assert!(css.contains("@page { size: A4; margin: 20mm; }"), "{css}");
        assert!(css.contains("@page selfwide { size: A4 landscape; }"), "{css}");
        assert!(css.contains(".self-pagebreak { break-after: page;"), "{css}");
        // Where pages break is the shared stylesheet's: no table is kept whole here.
        assert!(!css.contains("table"), "{css}");
        let css = print_css(&Paper::default(), "@bottom-center { content: counter(page); }");
        assert!(
            css.contains("@page { size: A4; margin: 20mm; @bottom-center { content: counter(page); } }"),
            "{css}"
        );
    }

    #[test]
    fn the_documents_own_header_and_footer() {
        let none = |_: &str| None;
        assert_eq!(band("{page}", &none), Some([String::new(), "{page}".into(), String::new()]));
        assert_eq!(
            band("Hadley | | Annual report", &none),
            Some(["Hadley".into(), String::new(), "Annual report".into()])
        );
        assert_eq!(band("a | b", &none), Some(["a".into(), String::new(), "b".into()]));
        assert_eq!(band("a | b | c | d", &none), Some(["a".into(), "b".into(), "c | d".into()]));
        assert_eq!(band("none", &none), None);
        assert_eq!(band("  ", &none), None);
        let record = |name: &str| (name == "record").then(|| "THJ-01".to_string());
        assert_eq!(
            band("No. {Record} {page} {x}", &record),
            Some([String::new(), "No. THJ-01 {page} {x}".into(), String::new()])
        );
        assert_eq!(
            band_content("Page {page} of {pages}", "T", "D").as_deref(),
            Some("\"Page \" counter(page) \" of \" counter(pages)")
        );
        assert_eq!(
            band_content("{title} \"q\" {odd", "My \"report\"", "D").as_deref(),
            Some("\"My \\\"report\\\"\" \" \\\"q\\\" {odd\"")
        );
        assert_eq!(band_content("", "T", "D"), None);
        let opts = selfscribe_core::ParseOptions::default();
        let doc = selfscribe_core::parse(
            "~~~ selfscribe\nset date 2026-03-31\nset header Hadley | | {date}\nset footer {page}\n~~~\nx\n",
            &opts,
        );
        let boxes = margin_boxes(&doc, "Report");
        assert!(boxes.contains("@top-left { content: \"Hadley\";"), "{boxes}");
        assert!(boxes.contains("@top-right { content: \"31 March 2026\";"), "{boxes}");
        assert!(boxes.contains("@bottom-center { content: counter(page);"), "{boxes}");
        assert!(!boxes.contains("@top-center"), "{boxes}");
        assert!(margin_boxes(&selfscribe_core::parse("plain\n", &opts), "T").is_empty());
    }

    #[test]
    fn dates() {
        assert_eq!(iso_date("2026-11-26"), Some((2026, 11, 26)));
        assert_eq!(iso_date("26 Nov"), None);
        assert_eq!(iso_date("2026-13-01"), None);
        assert_eq!(long_date((2026, 11, 26)), "26 November 2026");
        let (y, m, d) = today();
        assert!(y >= 2026 && (1..=12).contains(&m) && (1..=31).contains(&d));
    }

    #[test]
    fn file_addresses() {
        if cfg!(windows) {
            assert_eq!(
                file_url(Path::new("C:\\Users\\Ann Lee\\notes #1\\café.self")),
                "file:///C:/Users/Ann%20Lee/notes%20%231/caf%C3%A9.self"
            );
            assert_eq!(file_url(Path::new("\\\\?\\C:\\x\\y.html")), "file:///C:/x/y.html");
            assert_eq!(file_url(Path::new("\\\\server\\share\\a.html")), "file://server/share/a.html");
        } else {
            assert_eq!(
                file_url(Path::new("/home/ann/notes #1/café.self")),
                "file:///home/ann/notes%20%231/caf%C3%A9.self"
            );
        }
    }

    #[test]
    fn pages_of_a_pdf() {
        let pdf = b"%PDF-1.4\n1 0 obj <</Type /Pages /Count 2>>\n2 0 obj <</Type /Page>>\n3 0 obj <</Type/Page /Parent 1 0 R>>\n4 0 obj <</Type /PageLabel>>";
        assert_eq!(page_count(pdf), 2);
        assert_eq!(page_count(b""), 0);
    }

    #[test]
    fn when_the_page_is_drawn() {
        // The blank page before it, and the page still loading, are not it.
        assert!(drawn_from("about:|complete|n||", true).is_none());
        assert!(drawn_from("file:|interactive|n||", false).is_none());
        // Without plugins the loaded page is enough; with them, the script's mark.
        assert!(drawn_from("file:|complete|n||", false).is_some_and(|d| d.mark.is_none()));
        assert!(drawn_from("file:|complete|n||", true).is_none());
        let d = drawn_from("file:|complete|y|done|chart,music", true).unwrap();
        assert_eq!(
            (d.mark.as_deref(), d.failed.as_slice()),
            (Some("done"), ["chart".to_string(), "music".to_string()].as_slice())
        );
        assert_eq!(drawn_from("file:|complete|y|timeout|", true).unwrap().mark.as_deref(), Some("timeout"));
        assert!(drawn_from("garbled", true).is_none());
        assert!(HOW_FAR.contains("data-self-ready") && HOW_FAR.contains("data-self-failed"));
    }
}
