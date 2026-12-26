//! Behaviour of the `self` binary: exit codes, `--strict`, `--standalone`, `fmt` round trips
//! on the templates, `serve --stdio`, project root detection and `..` refusal, stdin input,
//! and `watch`.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::{BufRead as _, BufReader, Write as _};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

fn bin() -> Command {
    Command::new(env!("CARGO_BIN_EXE_self"))
}

/// Runs `self` in `cwd` with `stdin` bytes.
fn run_in(cwd: &Path, args: &[&str], stdin: &[u8]) -> Output {
    let mut child = bin()
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn self");
    let mut input = child.stdin.take().unwrap();
    // A run that stops before reading its input (a usage error) may close the pipe before
    // this writes: that is not the test's failure (found on CI, 28 Nov 2026).
    if let Err(e) = input.write_all(stdin) {
        assert_eq!(e.kind(), std::io::ErrorKind::BrokenPipe, "writing to self's stdin: {e}");
    }
    drop(input);
    child.wait_with_output().unwrap()
}

fn out(o: &Output) -> String {
    String::from_utf8_lossy(&o.stdout).replace("\r\n", "\n")
}

fn err(o: &Output) -> String {
    String::from_utf8_lossy(&o.stderr).into_owned()
}

/// A fresh scratch directory for one test.
fn scratch(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("cli").join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn write(dir: &Path, rel: &str, text: &str) -> PathBuf {
    let p = dir.join(rel);
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    std::fs::write(&p, text).unwrap();
    p
}

fn templates_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../templates")
}

#[test]
fn exit_codes_and_help() {
    let d = scratch("exit");
    write(&d, "ok.self", "*fine*\n");
    write(&d, "bad.self", "~~~ selfscribe\nfoo bar\n~~~\ntext\n");
    let code = |args: &[&str]| run_in(&d, args, b"").status.code();
    assert_eq!(code(&["check", "ok.self"]), Some(0));
    assert_eq!(out(&run_in(&d, &["check", "ok.self"], b"")), "");
    assert_eq!(code(&["check", "bad.self"]), Some(1));
    assert_eq!(code(&["check", "ok.self", "bad.self"]), Some(1));
    assert_eq!(code(&["check", "missing.self"]), Some(2));
    assert_eq!(code(&["check", "bad.self", "missing.self"]), Some(2));
    assert_eq!(code(&["check", "--format", "xml", "ok.self"]), Some(2));
    assert_eq!(code(&["check", "--nope", "ok.self"]), Some(2));
    assert_eq!(code(&["render", "ok.self", "extra.self"]), Some(2));
    assert_eq!(code(&["render", "--css", "separate", "ok.self"]), Some(2));
    assert_eq!(code(&["render", "--ast", "--text", "ok.self"]), Some(2));
    assert_eq!(code(&["render", "missing.self"]), Some(2));
    assert_eq!(code(&["serve"]), Some(2));
    assert_eq!(code(&["frobnicate"]), Some(2));
    assert_eq!(code(&[]), Some(2));
    // Rendering a document with errors still succeeds; diagnostics go to stderr.
    let o = run_in(&d, &["render", "bad.self"], b"");
    assert_eq!(o.status.code(), Some(0));
    assert!(err(&o).contains("bad.self:2:1: error: unknown directive 'foo'"), "{}", err(&o));

    let o = run_in(&d, &["--help"], b"");
    assert_eq!(o.status.code(), Some(0));
    assert!(out(&o).starts_with("self: the Selfscribe command line"));
    for cmd in ["render", "check", "fmt", "watch", "pdf", "serve"] {
        let o = run_in(&d, &[cmd, "--help"], b"");
        assert_eq!(o.status.code(), Some(0), "{cmd}");
        assert!(out(&o).starts_with(&format!("Usage: self {cmd}")), "{cmd}: {}", out(&o));
        assert_eq!(out(&run_in(&d, &["help", cmd], b"")), out(&o));
    }

    let o = run_in(&d, &["check", "--format", "json", "bad.self"], b"");
    assert_eq!(
        out(&o),
        "[{\"file\":\"bad.self\",\"path\":\"bad.self\",\"errors\":1,\"warnings\":0,\"diagnostics\":[\
         {\"severity\":\"error\",\"message\":\"unknown directive 'foo'\",\"span\":[15,18],\"file\":null,\
         \"line\":2,\"col\":1}]}]\n"
    );
}

#[test]
fn strict_fails_on_warnings() {
    let d = scratch("strict");
    write(&d, "warn.self", "~~~ selfscribe\nline ! _ -> shout\n~~~\n! hi\n");
    let o = run_in(&d, &["check", "warn.self"], b"");
    assert_eq!(o.status.code(), Some(0));
    assert!(out(&o).contains("warn.self:2:1: warning: unknown target 'shout'"), "{}", out(&o));
    assert_eq!(run_in(&d, &["check", "--strict", "warn.self"], b"").status.code(), Some(1));
    let o = run_in(&d, &["check", "--strict", "--format", "fixture", "warn.self"], b"");
    assert_eq!(out(&o), "warning 2:1 unknown target 'shout'\n");
}

#[test]
fn standalone_page_takes_the_document_style() {
    let d = scratch("styles");
    write(
        &d,
        "house.self",
        "~~~ selfscribe
use markdown
set style serif
~~~
",
    );
    write(
        &d,
        "doc.self",
        "~~~ selfscribe
use ./house.self
set style Dark wide sparkly
line ! _ -> p.hot { color: red }
~~~
# Hi
! hot
",
    );
    write(
        &d,
        "inherit.self",
        "~~~ selfscribe
use ./house.self
~~~
text
",
    );
    write(
        &d,
        "plain.self",
        "~~~ selfscribe
use markdown
set style none
~~~
text
",
    );

    let page = out(&run_in(&d, &["render", "--standalone", "doc.self"], b""));
    assert!(
        page.contains(
            "<body class=\"self-page self-base self-s-dark self-s-wide\">
<main class=\"self-doc\">
<h1>Hi</h1>
"
        ),
        "{page}"
    );
    assert!(
        page.contains(
            "</main>
</body>
</html>
"
        ),
        "{page}"
    );
    let head = page.split("</head>").next().unwrap();
    let styles = head.find(".self-page.self-s-dark").expect("the styles stylesheet is inlined");
    let rules = head.find(".self-r").expect("the document CSS follows");
    assert!(styles < rules, "{head}");

    // The style of an import applies (D15); `none` removes it; fragments are unchanged.
    let page = out(&run_in(&d, &["render", "--standalone", "inherit.self"], b""));
    assert!(page.contains("<body class=\"self-page self-base self-s-serif\">"), "{page}");
    let page = out(&run_in(&d, &["render", "--standalone", "plain.self"], b""));
    assert!(
        page.contains(
            "<body>
<p>text</p>
</body>"
        ),
        "{page}"
    );
    assert!(!page.contains("self-page"), "{page}");
    let fragment = out(&run_in(&d, &["render", "doc.self"], b""));
    assert!(!fragment.contains("self-page") && !fragment.contains("self-s-dark"), "{fragment}");
}

#[test]
fn standalone_views_read_data_files_and_get_the_stylesheet() {
    let d = scratch("views");
    write(&d, "people.csv", "name, since:date\nAda, 2020-01-02\nBo, soon\n");
    write(&d, "doc.self", "~~~ selfscribe\nuse data\n~~~\nview: ./people.csv as cards sort since\n");
    let o = run_in(&d, &["render", "--standalone", "doc.self"], b"");
    let page = out(&o);
    assert!(page.contains("<body class=\"self-page self-base\">"), "{page}");
    assert!(page.contains(":where(.self-view)"), "the stylesheet is inlined");
    assert!(page.contains("<p class=\"self-card-title\">Ada</p>"), "{page}");
    assert!(err(&o).contains("people.csv:3:5"), "{}", err(&o));
}

#[test]
fn render_outputs_and_standalone_title() {
    let d = scratch("standalone");
    write(
        &d,
        "page.self",
        "~~~ selfscribe\nset title Q3 <Plan> & more\nline ! _ -> p.hot { color: red }\n~~~\n! hi\n",
    );
    write(&d, "untitled.self", "plain\n");

    let o = run_in(&d, &["render", "--standalone", "page.self"], b"");
    let page = out(&o);
    assert!(page.starts_with("<!doctype html>\n<html>\n<head>\n"), "{page}");
    assert!(page.contains("<title>Q3 &lt;Plan&gt; &amp; more</title>"), "{page}");
    let head = page.split("</head>").next().unwrap();
    assert!(head.contains("<style>\n/* page.self:3 */\n.self-r1 { color: red }\n</style>"), "{page}");
    assert!(page.contains("<body>\n<p class=\"hot self-r1\">hi</p>\n</body>\n</html>\n"), "{page}");

    // Class styles apply inside `.self-doc`, so a page with them gets one (D130).
    write(&d, "class.self", "~~~ selfscribe\nclass hot { color: red }\nline ! _ -> p.hot\n~~~\n! hi\n");
    let page = out(&run_in(&d, &["render", "--standalone", "class.self"], b""));
    assert!(
        page.contains("<body>\n<main class=\"self-doc\">\n<p class=\"hot\">hi</p>\n</main>\n</body>"),
        "{page}"
    );

    let o = run_in(&d, &["render", "--standalone", "untitled.self"], b"");
    assert!(out(&o).contains("<title>untitled</title>"));
    assert!(!out(&o).contains("<style>"));

    // Default: inline style block before the body. `--css none`: body only.
    let o = run_in(&d, &["render", "page.self"], b"");
    assert_eq!(
        out(&o),
        "<style>\n/* page.self:3 */\n.self-r1 { color: red }\n</style>\n<p class=\"hot self-r1\">hi</p>\n"
    );
    assert_eq!(
        out(&run_in(&d, &["render", "--css", "none", "page.self"], b"")),
        "<p class=\"hot self-r1\">hi</p>\n"
    );

    // `--css separate`: OUT.css next to OUT, linked from a standalone page.
    let o = run_in(
        &d,
        &["render", "--standalone", "--css", "separate", "-o", "site/page.html", "page.self"],
        b"",
    );
    assert_eq!(o.status.code(), Some(2), "site/ does not exist yet");
    std::fs::create_dir_all(d.join("site")).unwrap();
    let o =
        run_in(&d, &["render", "--standalone", "--css=separate", "-o", "site/page.html", "page.self"], b"");
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    assert_eq!(out(&o), "");
    let html = std::fs::read_to_string(d.join("site/page.html")).unwrap();
    assert!(html.contains("<link rel=\"stylesheet\" href=\"page.css\">\n</head>"), "{html}");
    assert!(!html.contains("<style>"));
    let css = std::fs::read_to_string(d.join("site/page.css")).unwrap();
    assert_eq!(css, "/* page.self:3 */\n.self-r1 { color: red }\n");

    let ast = out(&run_in(&d, &["render", "--ast", "page.self"], b""));
    assert!(ast.starts_with("{\"nodes\":[{\"kind\":\"element\",\"target\":\"p\""), "{ast}");
    assert!(ast.contains("\"title\":\"Q3 <Plan> & more\""));
    assert_eq!(out(&run_in(&d, &["render", "--text", "page.self"], b"")), "hi\n");
}

/// Runs `self` in `cwd` with the embed folder named by `SELFSCRIBE_EMBED` (or none).
fn run_with_embed(cwd: &Path, args: &[&str], embed: Option<&Path>) -> Output {
    let mut cmd = bin();
    cmd.args(args).current_dir(cwd).stdin(Stdio::null());
    match embed {
        Some(e) => cmd.env("SELFSCRIBE_EMBED", e),
        None => cmd.env_remove("SELFSCRIBE_EMBED"),
    };
    cmd.output().expect("run self")
}

/// A stand-in for the embed: a script that "draws" chart blocks and marks the page, and the
/// one target name it draws.
fn fake_embed(dir: &Path) -> PathBuf {
    let embed = dir.join("embed");
    write(
        &embed,
        "hydrate.js",
        "document.querySelectorAll('[data-self-plugin=\"chart\"]').forEach(function (el) { el.textContent = 'drawn'; });\n\
         setTimeout(function () { document.documentElement.setAttribute('data-self-ready', 'done'); }, 200);\n",
    );
    write(&embed, "plugins.txt", "# targets\nchart\n");
    embed
}

const CHART_DOC: &str = "~~~ selfscribe\nset title Sales\nset currency €\nblock ``` chart ... ``` -> chart verbatim\n~~~\n```chart\nbar\nMon 3\n```\n";

#[test]
fn plugins_page_draws_its_blocks_with_the_embed_script() {
    let d = scratch("plugins");
    let embed = fake_embed(&d);
    write(&d, "doc.self", CHART_DOC);

    // Without --plugins nothing changes: the chart is an unknown target, and there is no script.
    let o = run_with_embed(&d, &["render", "--standalone", "doc.self"], Some(&embed));
    let plain = out(&o);
    assert!(plain.contains("self-unknown") && !plain.contains("<script"), "{plain}");
    assert!(err(&o).contains("unknown target 'chart'"), "{}", err(&o));

    std::fs::create_dir_all(d.join("site")).unwrap();
    let o = run_with_embed(&d, &["render", "doc.self", "--plugins", "-o", "site/doc.html"], Some(&embed));
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    assert!(!err(&o).contains("unknown target"), "{}", err(&o));
    let page = std::fs::read_to_string(d.join("site/doc.html")).unwrap();
    assert!(page.contains("<div data-self-plugin=\"chart\">"), "{page}");
    assert!(page.contains("<script src=\"selfscribe-embed/hydrate.js\" defer></script>\n</head>"), "{page}");
    assert!(
        page.contains("<script type=\"application/json\" id=\"selfscribe-settings\">{\"values\":["),
        "{page}"
    );
    assert!(page.contains("[\"currency\",\"€\"]"), "{page}");
    assert!(page.contains("<body class=\"self-page self-base\">\n<main class=\"self-doc\">"), "{page}");
    assert!(!page.contains("data-self-static"), "{page}");
    let copied = std::fs::read_to_string(d.join("site/selfscribe-embed/hydrate.js")).unwrap();
    assert!(copied.contains("data-self-ready"), "{copied}");

    // The folder can be named: `--plugins DIR` (a folder that exists) and `--plugins=DIR`.
    let embed_s = embed.to_str().unwrap();
    let o = run_with_embed(&d, &["render", "doc.self", "--plugins", embed_s, "-o", "site/b.html"], None);
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    let o = run_with_embed(
        &d,
        &["render", &format!("--plugins={embed_s}"), "doc.self", "-o", "site/c.html"],
        None,
    );
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    assert!(std::fs::read_to_string(d.join("site/c.html")).unwrap().contains("data-self-plugin=\"chart\""));

    // It needs -o (the script goes beside OUT), HTML output, and the embed folder.
    let code = |args: &[&str], e: Option<&Path>| run_with_embed(&d, args, e).status.code();
    assert_eq!(code(&["render", "--plugins", "doc.self"], Some(&embed)), Some(2));
    assert_eq!(code(&["render", "--plugins", "--text", "-o", "x.txt", "doc.self"], Some(&embed)), Some(2));
    let o =
        run_with_embed(&d, &["render", "--plugins", "-o", "site/d.html", "doc.self"], Some(&d.join("site")));
    assert_eq!(o.status.code(), Some(2));
    assert!(err(&o).contains("SELFSCRIBE_EMBED"), "{}", err(&o));
}

/// The size of a PDF's first page, in points, from its `/MediaBox`.
fn media_box(pdf: &[u8]) -> Option<(f64, f64)> {
    let text = String::from_utf8_lossy(pdf);
    let at = text.find("/MediaBox")?;
    let rest = &text[at + "/MediaBox".len()..];
    let open = rest.find('[')?;
    let close = rest.find(']')?;
    let nums: Vec<f64> = rest[open + 1..close].split_whitespace().filter_map(|n| n.parse().ok()).collect();
    match nums.as_slice() {
        [x0, y0, x1, y1] => Some((x1 - x0, y1 - y0)),
        _ => None,
    }
}

#[test]
fn pdf_is_printed_by_a_browser_once_the_page_is_drawn() {
    let d = scratch("pdf");
    let embed = fake_embed(&d);
    write(&d, "doc.self", CHART_DOC);
    write(
        &d,
        "two.self",
        "~~~ selfscribe\nuse markdown\nset page Letter landscape\n~~~\n# One\n\n---page---\n\n# Two\n",
    );
    let o = run_with_embed(&d, &["pdf", "doc.self", "-o", "doc.pdf"], Some(&embed));
    if o.status.code() == Some(2) && err(&o).contains("no Chromium browser found") {
        eprintln!("skipped: no Chromium browser on this computer");
        return;
    }
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    assert!(err(&o).contains("self pdf: wrote doc.pdf (1 page)"), "{}", err(&o));
    assert!(!err(&o).contains("not drawn"), "{}", err(&o));
    let pdf = std::fs::read(d.join("doc.pdf")).unwrap();
    assert!(pdf.starts_with(b"%PDF-"), "not a PDF");
    let (w, h) = media_box(&pdf).expect("a page size");
    assert!((w - 595.0).abs() < 2.0 && (h - 842.0).abs() < 2.0, "A4 by default: {w} x {h}");

    // `set page` and a page break; the default OUT is beside the document.
    let o = run_with_embed(&d, &["pdf", "two.self", "--no-plugins"], None);
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    assert!(err(&o).contains("wrote two.pdf (2 pages)"), "{}", err(&o));
    let (w, h) = media_box(&std::fs::read(d.join("two.pdf")).unwrap()).expect("a page size");
    assert!((w - 792.0).abs() < 2.0 && (h - 612.0).abs() < 2.0, "Letter landscape: {w} x {h}");

    // The options win over `set page`.
    let o = run_with_embed(&d, &["pdf", "two.self", "--no-plugins", "--page", "a5", "-o", "a5.pdf"], None);
    assert_eq!(o.status.code(), Some(0), "{}", err(&o));
    let (w, h) = media_box(&std::fs::read(d.join("a5.pdf")).unwrap()).expect("a page size");
    assert!((w - 595.3).abs() < 2.0 && (h - 419.5).abs() < 2.0, "A5 landscape: {w} x {h}");

    // A wrong option is a usage error; so is a missing embed folder for plugins.
    assert_eq!(run_with_embed(&d, &["pdf", "doc.self", "--page", "B7"], None).status.code(), Some(2));
    let o = run_with_embed(&d, &["pdf", "doc.self", "--plugins=nowhere"], None);
    assert_eq!(o.status.code(), Some(2));
    assert!(err(&o).contains("--plugins"), "{}", err(&o));
}

#[test]
fn stdin_input() {
    let d = scratch("stdin");
    write(&d, "style.self", "~~~ selfscribe\nline %% _ -> p.cw\n~~~\n");
    let doc = b"~~~ selfscribe\nuse ./style.self\n~~~\n%% from stdin\n";
    let o = run_in(&d, &["render", "-"], doc);
    assert_eq!(out(&o), "<p class=\"cw\">from stdin</p>\n", "{}", err(&o));
    // No FILE means stdin too; its key is `stdin.self` under the current directory.
    let o = run_in(&d, &["render", "--ast"], doc);
    assert!(out(&o).contains("\"origin\":{\"file\":\"style.self\""), "{}", out(&o));
    let o = run_in(&d, &["check", "--format", "fixture"], b"~~~ selfscribe\nbad\n~~~\n");
    assert_eq!(out(&o), "error 2:1 unknown directive 'bad'\n");
    assert_eq!(o.status.code(), Some(1));
    let o = run_in(&d, &["check", "--format", "fixture", "-"], b"\xff\xfe*a*\n");
    assert_eq!(out(&o), "error 1:1 input is not valid UTF-8\n");
    assert_eq!(o.status.code(), Some(1));
    let o = run_in(&d, &["render", "-"], b"*a\xff*\n");
    assert_eq!(out(&o), "<p><em>a\u{FFFD}</em></p>\n");
    assert_eq!(run_in(&d, &["check", "-", "-"], b"").status.code(), Some(2));
}

#[test]
fn project_root_detection_and_dotdot_refusal() {
    let d = scratch("root");
    // A project with selfscribe.self: it is the default for every file below it (D18).
    write(&d, "proj/selfscribe.self", "~~~ selfscribe\nuse markdown\nline !! _ -> p.alert\n~~~\n");
    write(&d, "proj/style.self", "~~~ selfscribe\nline @@ _ -> p.up\n~~~\n");
    write(&d, "proj/sub/doc.self", "!! hi\n*x*\n");
    write(&d, "proj/sub/up.self", "~~~ selfscribe\nuse ../style.self\n~~~\n@@ y\n");
    write(
        &d,
        "proj/sub/escape.self",
        "~~~ selfscribe\nuse ../../outside.self\nuse ./../../outside.self\n~~~\nz\n",
    );
    write(&d, "proj/sub/off.self", "~~~ selfscribe\nset project off\n~~~\n!! plain\n");
    write(&d, "outside.self", "~~~ selfscribe\nline z -> p.leak\n~~~\n");

    let o = run_in(&d, &["render", "--css", "none", "proj/sub/doc.self"], b"");
    assert_eq!(out(&o), "<p class=\"alert\">hi</p>\n<p><em>x</em></p>\n", "{}", err(&o));
    let ast = out(&run_in(&d, &["render", "--ast", "proj/sub/doc.self"], b""));
    assert!(ast.contains("{\"key\":\"selfscribe.self\",\"level\":\"project\",\"resolved\":true}"), "{ast}");
    let o = run_in(&d, &["render", "--css", "none", "proj/sub/up.self"], b"");
    assert_eq!(out(&o), "<p class=\"up\">y</p>\n", "{}", err(&o));
    let o = run_in(&d, &["render", "--css", "none", "proj/sub/off.self"], b"");
    assert_eq!(out(&o), "<p>!! plain</p>\n");
    // The project file itself does not apply itself.
    let o = run_in(&d, &["check", "--format", "fixture", "proj/selfscribe.self"], b"");
    assert_eq!((o.status.code(), out(&o)), (Some(0), String::new()));

    // `..` above the root stays in the key and is refused (D67), though the file exists.
    let o = run_in(&d, &["check", "--format", "fixture", "proj/sub/escape.self"], b"");
    assert_eq!(
        out(&o),
        "error 2:1 cannot resolve import '../../outside.self'\n\
         error 3:1 cannot resolve import './../../outside.self'\n"
    );
    assert_eq!(o.status.code(), Some(1));
    let o = run_in(&d, &["render", "--ast", "proj/sub/escape.self"], b"");
    assert!(out(&o).contains("{\"key\":\"../outside.self\",\"level\":\"import\",\"resolved\":false}"));
    assert!(!out(&o).contains("leak"));

    // No selfscribe.self: the current directory if the file is inside it, else the file's folder.
    write(&d, "cw/style.self", "~~~ selfscribe\nline %% _ -> p.cw\n~~~\n");
    write(&d, "cw/sub/style.self", "~~~ selfscribe\nline %% _ -> p.dir\n~~~\n");
    write(&d, "cw/sub/doc.self", "~~~ selfscribe\nuse /style.self\n~~~\n%% a\n");
    std::fs::create_dir_all(d.join("other")).unwrap();
    let cw = d.join("cw");
    let o = run_in(&cw, &["render", "--css", "none", "sub/doc.self"], b"");
    assert_eq!(out(&o), "<p class=\"cw\">a</p>\n", "{}", err(&o));
    let doc_abs = d.join("cw/sub/doc.self");
    let doc_abs = doc_abs.to_str().unwrap();
    let o = run_in(&d.join("other"), &["render", "--css", "none", doc_abs], b"");
    assert_eq!(out(&o), "<p class=\"dir\">a</p>\n", "{}", err(&o));
    let o = run_in(&d.join("other"), &["render", "--css", "none", "--root", "../cw", doc_abs], b"");
    assert_eq!(out(&o), "<p class=\"cw\">a</p>\n", "{}", err(&o));
    // `--root` must contain the file.
    let o = run_in(&d.join("other"), &["render", "--root", ".", doc_abs], b"");
    assert_eq!(o.status.code(), Some(2));
    assert!(err(&o).contains("is not inside the project root"), "{}", err(&o));
}

/// Normalises a formatted template for comparison: the HTML and CSS (without origin
/// comments) of the template's rules applied to a sample body.
fn rendered(dir: &Path, name: &str, text: &str) -> (String, String) {
    const BODY: &str = "\n# Title\n## Sub\n- item\n  - nested\n- [ ] task\n1. one\n> quote\n| a | b |\n\
        |---|---|\n**b** *i* `c` [l](http://x) ~~d~~\n// ! crit\n// ? q\nTODO: x FIXME: y\n\
        [b]bold[/b] [url=http://x]u[/url]\n? Name\n[ ] check\n( ) radio\n{{name}}\n```js\ncode\n```\n---\n";
    let file = write(dir, name, &format!("{text}{BODY}"));
    let o = run_in(dir, &["render", "--standalone", file.to_str().unwrap()], b"");
    let page = out(&o);
    let css: String = page.lines().filter(|l| !l.starts_with("/*")).collect::<Vec<_>>().join("\n");
    let diags = err(&o).lines().count().to_string();
    (css, diags)
}

#[test]
fn fmt_round_trip_on_templates() {
    let d = scratch("fmt");
    let mut seen = 0;
    for entry in std::fs::read_dir(templates_dir()).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_none_or(|e| e != "self") {
            continue;
        }
        seen += 1;
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        let original = std::fs::read_to_string(&path).unwrap();
        let p = path.to_str().unwrap();
        let full = out(&run_in(&d, &["fmt", "--full", p], b""));
        let full_file = write(&d, &format!("full-{name}"), &full);
        let short = out(&run_in(&d, &["fmt", "--short", full_file.to_str().unwrap()], b""));
        let short_file = write(&d, &format!("short-{name}"), &short);
        // Fixed points: short form is stable, and full form of it is the same full form.
        assert_eq!(out(&run_in(&d, &["fmt", short_file.to_str().unwrap()], b"")), short, "{name}");
        assert_eq!(out(&run_in(&d, &["fmt", "--full", short_file.to_str().unwrap()], b"")), full, "{name}");
        if name != "plain.self" {
            assert_ne!(full, original, "{name}: --full changed nothing");
            assert!(full.contains("\nrule"), "{name}");
        }
        assert!(!short.contains("\nrule"), "{name}: {short}");
        // All three forms mean the same thing.
        let a = rendered(&d, &format!("a-{name}"), &original);
        assert_eq!(rendered(&d, &format!("b-{name}"), &full), a, "{name} full");
        assert_eq!(rendered(&d, &format!("c-{name}"), &short), a, "{name} short");
    }
    assert_eq!(seen, 7);

    // `--write` rewrites in place; stdin works; `--write` needs a file.
    let f = write(&d, "w.self", "~~~ selfscribe\nline ! _ -> p.x  # note\n~~~\n! a\n");
    let o = run_in(&d, &["fmt", "--full", "--write", "w.self"], b"");
    assert_eq!((o.status.code(), out(&o)), (Some(0), String::new()));
    let full = std::fs::read_to_string(&f).unwrap();
    assert!(full.starts_with("~~~ selfscribe\n# note\nrule\n"), "{full}");
    assert!(full.ends_with("~~~\n! a\n"));
    let o = run_in(&d, &["fmt", "-"], full.as_bytes());
    assert_eq!(out(&o), "~~~ selfscribe\n# note\nline    ! _  -> p.x\n~~~\n! a\n");
    assert_eq!(run_in(&d, &["fmt", "--write"], b"x").status.code(), Some(2));
    assert_eq!(run_in(&d, &["fmt", "--full", "--short", "w.self"], b"").status.code(), Some(2));
}

#[test]
fn serve_stdio_round_trip() {
    let d = scratch("serve");
    write(&d, "sub/style.self", "~~~ selfscribe\nline ! _ -> p.hot { color: red }\n~~~\n");
    let mut child = bin()
        .args(["serve", "--stdio"])
        .current_dir(&d)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let mut ask = |line: &str| {
        stdin.write_all(line.as_bytes()).unwrap();
        stdin.write_all(b"\n").unwrap();
        stdin.flush().unwrap();
        let mut resp = String::new();
        stdout.read_line(&mut resp).unwrap();
        resp
    };
    let r1 = ask(
        r#"{"id":1,"method":"render","params":{"source":"~~~ selfscribe\nuse ./style.self\n~~~\n! hi","path":"sub/doc.self"}}"#,
    );
    assert_eq!(
        r1,
        "{\"id\":1,\"result\":{\"html\":\"<p class=\\\"hot self-r1\\\">hi</p>\\n\",\
         \"css\":\"/* sub/style.self:2 */\\n.self-r1 { color: red }\\n\",\
         \"blocks\":[{\"span\":[36,40],\"html\":\"<p class=\\\"hot self-r1\\\">hi</p>\"}],\"diagnostics\":[]}}\n"
    );
    let r2 = ask(r#"{"id":2,"method":"render""#);
    assert!(r2.starts_with("{\"id\":null,\"error\":{\"code\":-32700,\"message\":\"invalid JSON:"), "{r2}");
    assert!(r2.ends_with("}}\n"));
    let r3 = ask(r#"{"id":"three","method":"parse","params":{"source":"~~~ selfscribe\nfoo\n~~~\n"}}"#);
    assert!(r3.starts_with("{\"id\":\"three\",\"result\":{\"nodes\":[],\"folds\":["), "{r3}");
    assert!(
        r3.contains("\"diagnostics\":[{\"severity\":\"error\",\"message\":\"unknown directive 'foo'\""),
        "{r3}"
    );
    assert!(r3.ends_with("]}}\n"));
    // Blank lines get no response; the server keeps going after errors and exits on EOF.
    let r4 = ask("  
{\"id\":4,\"method\":\"parse\",\"params\":{\"source\":\"\"}}");
    assert!(r4.starts_with("{\"id\":4,"), "{r4}");
    drop(stdin);
    let status = child.wait().unwrap();
    assert_eq!(status.code(), Some(0));
}

#[test]
fn watch_rerenders_when_an_import_changes() {
    let d = scratch("watch");
    write(&d, "doc.self", "~~~ selfscribe\nuse ./s.self\n~~~\n%% a\n");
    let style = write(&d, "s.self", "~~~ selfscribe\nline %% _ -> p.first\n~~~\n");
    let mut child = bin()
        .args(["watch", "doc.self", "-o", "out.html", "--css", "none"])
        .current_dir(&d)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let wait_for = |needle: &str| {
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(20) {
            if std::fs::read_to_string(d.join("out.html")).is_ok_and(|s| s.contains(needle)) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        false
    };
    let first = wait_for("p class=\"first\"");
    // Make sure the new modification time differs even on coarse file systems.
    std::thread::sleep(Duration::from_millis(1100));
    std::fs::write(&style, "~~~ selfscribe\nline %% _ -> p.second\n~~~\n").unwrap();
    let second = wait_for("p class=\"second\"");
    let _ = child.kill();
    let _ = child.wait();
    assert!(first, "first render never appeared");
    assert!(second, "watch did not re-render after the import changed");
}
