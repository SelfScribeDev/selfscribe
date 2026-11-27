//! `self`: the Selfscribe command line (phase 2 contract, "D: CLI").
//!
//! `render`, `check`, `fmt`, `watch`, `pdf` and `serve --stdio` over the `selfscribe-core` engine
//! with the built-in plugins. Arguments are parsed by hand to keep the binary small. The tool is a
//! library so that its two names, `self` and `selfscribe`, are two small binaries over one source.
//! Plugin blocks the engine leaves to the browser are drawn by the embed's script (`embed`);
//! `pdf` prints the page with a headless Chromium browser (`browser`, `cdp`).
#![forbid(unsafe_code)]
#![cfg_attr(test, allow(clippy::unwrap_used, clippy::expect_used))]

mod args;
mod browser;
mod cdp;
mod check;
mod embed;
mod error;
mod fmt;
mod help;
mod json_in;
mod output;
mod pdf;
mod project;
mod render;
mod serve;
mod styles;
mod watch;

use error::{CliError, EXIT_OK, EXIT_USAGE};

/// Runs the tool with its arguments (without the program name) and returns the exit code.
#[must_use]
pub fn run(argv: &[String]) -> i32 {
    let Some((cmd, rest)) = argv.split_first() else {
        output::eprint_line(help::MAIN.trim_end());
        return EXIT_USAGE;
    };
    let result = match cmd.as_str() {
        "render" => render::run(rest),
        "check" => check::run(rest),
        "fmt" => fmt::run(rest),
        "watch" => watch::run(rest),
        "pdf" => pdf::run(rest),
        "serve" => serve::run(rest),
        "help" | "--help" | "-h" => help_for(rest.first().map(String::as_str)),
        "--version" | "-V" => {
            output::write_stdout(concat!("self ", env!("CARGO_PKG_VERSION"), "\n")).map(|()| EXIT_OK)
        }
        other => Err(CliError::Usage(format!("unknown command '{other}'"))),
    };
    match result {
        Ok(code) => code,
        Err(e) => {
            output::eprint_line(&format!("self: {e}"));
            if matches!(e, CliError::Usage(_)) {
                output::eprint_line("Run 'self --help' for usage.");
            }
            EXIT_USAGE
        }
    }
}

/// The arguments the tool was started with, without the program name.
#[must_use]
pub fn argv() -> Vec<String> {
    std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()).collect()
}

fn help_for(cmd: Option<&str>) -> Result<i32, CliError> {
    let text = match cmd {
        None => help::MAIN,
        Some(c) => help::for_command(c).ok_or_else(|| CliError::Usage(format!("unknown command '{c}'")))?,
    };
    output::write_stdout(text)?;
    Ok(EXIT_OK)
}
