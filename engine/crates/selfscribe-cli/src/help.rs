//! Usage texts for `self --help` and `self <command> --help`.

pub const MAIN: &str = "\
self: the Selfscribe command line (also called selfscribe)

Usage: self <command> [options]

Commands:
  render   Render a document to HTML, AST JSON or plain text
  pdf      Print a document to PDF, plugins drawn, with a Chromium browser
  check    Report diagnostics; exit 1 on errors
  fmt      Rewrite the rules block in full or short form
  watch    Re-render a document whenever it or its imports change
  serve    Answer parse/render requests as JSON lines (--stdio)
  help     Show help for a command

Files are read as bytes (invalid UTF-8 is reported, D8). '-' means stdin, which is
treated as 'stdin.self' in the current directory. Imports resolve from disk under the
project root: the nearest ancestor folder with a selfscribe.self (which then applies as the
project default rules), else the current directory if the file is inside it, else the
file's folder. --root DIR overrides. Import paths with '..' segments are refused.

Run 'self <command> --help' for details. Exit status: 0 ok, 1 errors found, 2 usage or I/O error.
";

pub const RENDER: &str = "\
Usage: self render [FILE|-] [options]

Render a document (stdin when FILE is omitted or '-'). Diagnostics go to stderr.

Options:
  -o, --output OUT     Write to OUT instead of stdout
      --css MODE       inline (default): a <style> block before the HTML (in <head> with
                       --standalone); separate: write the CSS to OUT with a .css extension
                       (needs -o); none: no CSS
      --standalone     A full HTML page, <title> from 'set title', styled by the
                       document's 'set style' (dark, wide, paper, newspaper, ...)
      --plugins[=DIR]  A full page whose charts, diagrams, music and maths are drawn
                       when it opens in a browser, as in the app (needs -o: the
                       script that draws them is copied to selfscribe-embed/ beside
                       OUT). DIR is the embed folder; default: selfscribe-embed next
                       to this program, or $SELFSCRIBE_EMBED
      --ast            Print the AST as JSON instead of HTML
      --text           Print plain text instead of HTML
      --tree           Print the element tree (JSON, D114) instead of HTML
      --allow-re       Run `re` rules (regular expressions), as hosts may allow
      --root DIR       Project root for imports and selfscribe.self
      --library DIR    Saved rulebooks for `use NAME` (default ~/.selfscribe/rulebooks)
  -h, --help           Show this help
";

pub const CHECK: &str = "\
Usage: self check [FILE|-]... [options]

Parse documents and report diagnostics (stdin when no FILE is given).

Options:
      --strict         Warnings also fail the check
      --format FMT     human (default): FILE:LINE:COL: SEVERITY: MESSAGE
                       fixture: SEVERITY [FILE:]LINE:COL MESSAGE (the conformance format)
                       json: [{file, path, errors, warnings, diagnostics}]
      --allow-re       Run `re` rules (regular expressions), as hosts may allow
      --root DIR       Project root for imports and selfscribe.self
      --library DIR    Saved rulebooks for `use NAME` (default ~/.selfscribe/rulebooks)
  -h, --help           Show this help

Exit status: 0 no errors, 1 errors (or warnings with --strict), 2 usage or I/O error.
";

pub const FMT: &str = "\
Usage: self fmt [FILE|-] [options]

Rewrite every rule in the rules block in one form. Rules with their own diagnostics, and
everything outside the rules, are left exactly as written. Prints to stdout unless --write.

Options:
      --short          Short form, one line per rule (default)
      --full           Full form, a 'rule' line with indented keys
  -w, --write          Rewrite FILE in place (only if it changes)
  -h, --help           Show this help
";

pub const WATCH: &str = "\
Usage: self watch FILE [options]

Render FILE, then render again whenever FILE, anything it imports or includes, or the
project's selfscribe.self changes (polled every 200 ms). Stop with Ctrl-C.

Options: the same as 'self render' (-o, --css, --standalone, --plugins, --ast, --text, --tree,
--allow-re, --root).
";

pub const PDF: &str = "\
Usage: self pdf FILE [options]

Print a document to PDF as the app exports it, with its charts, diagrams, music and maths
drawn. A Chromium browser already on the computer (Edge, Chrome, Chromium or Brave) does
the printing, without a window.

The paper is the document's 'set page' (A4, Letter, A5, A3, Legal; landscape; margins
narrow, normal or wide), else A4. Its 'set header' and 'set footer' run on every page.
Page breaks (---page---) apply; tables run on over pages with their header row.

Options:
  -o, --output OUT     Write to OUT (default: FILE with .pdf, beside it)
      --page SIZE      Paper: A4, Letter, A5, A3 or Legal (over 'set page')
      --landscape      Landscape (over 'set page')
      --plugins=DIR    The embed folder that draws the plugins (default: selfscribe-embed
                       next to this program, or $SELFSCRIBE_EMBED)
      --no-plugins     Print the page as the engine writes it, blocks as text
      --browser PATH   The browser to print with (default: $SELFSCRIBE_BROWSER, else
                       Edge, Chrome, Chromium or Brave where they are installed)
      --wait SECONDS   How long slow blocks may take to draw (default 30)
      --allow-re       Run `re` rules (regular expressions), as hosts may allow
      --root DIR       Project root for imports and selfscribe.self
      --library DIR    Saved rulebooks for `use NAME` (default ~/.selfscribe/rulebooks)
  -h, --help           Show this help

Examples:
  self pdf report.self                      # report.pdf beside it
  self pdf tune.self -o tune.pdf --page Letter --landscape
";

pub const SERVE: &str = "\
Usage: self serve --stdio [--root DIR]

Read one JSON request per line on stdin, write one JSON response per line on stdout:
  {\"id\": 1, \"method\": \"parse\" | \"render\",
   \"params\": {\"source\": \"...\", \"path\"?: \"doc.self\", \"options\"?: {...}}}
  -> {\"id\": 1, \"result\": ...}  or  {\"id\": 1, \"error\": {\"code\": N, \"message\": \"...\"}}
parse returns the AST JSON; render returns {html, css, blocks, diagnostics}.
options: forms, unsafe_html, allow_re (booleans), vars (object), plugins (array).
Imports resolve from disk under the project root (detected from the current directory).
";

/// The help text for a command name.
pub fn for_command(cmd: &str) -> Option<&'static str> {
    Some(match cmd {
        "render" => RENDER,
        "check" => CHECK,
        "fmt" => FMT,
        "watch" => WATCH,
        "pdf" => PDF,
        "serve" => SERVE,
        _ => return None,
    })
}
