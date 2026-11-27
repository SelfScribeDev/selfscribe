//! `self watch FILE [-o OUT] [render options]`: renders, then polls the modification times
//! of the file, every key the engine asked the resolver for (imports, includes) and the
//! project default every 200 ms, and renders again when any of them changes. Ctrl-C stops.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use crate::args;
use crate::error::{CliError, EXIT_OK};
use crate::output;
use crate::project::{self, PROJECT_FILE};
use crate::render::{self, RenderArgs};

const POLL: Duration = Duration::from_millis(200);

/// A file's identity for change detection: modification time and length, or absent.
type Stamp = Option<(SystemTime, u64)>;

fn stamp(path: &Path) -> Stamp {
    let meta = std::fs::metadata(path).ok()?;
    Some((meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), meta.len()))
}

/// `self watch`. Returns only on a usage error; otherwise runs until interrupted.
pub fn run(argv: &[String]) -> Result<i32, CliError> {
    let p = args::parse(argv, render::OPTS)?;
    if p.has("help") {
        output::write_stdout(crate::help::WATCH)?;
        return Ok(EXIT_OK);
    }
    let ra = RenderArgs::from_parsed(&p, true)?;
    if ra.input == "-" {
        return Err(CliError::Usage("watch needs a FILE, not stdin".into()));
    }
    let loc = project::locate(&ra.input, ra.root.as_deref())?;
    let registry = selfscribe_plugins::builtins();
    let target = ra.out.as_ref().map_or_else(|| "stdout".to_string(), |o| o.display().to_string());
    loop {
        let mut watched: Vec<PathBuf> = vec![loc.file.clone(), loc.root.join(PROJECT_FILE)];
        match render::render_once(&ra, &loc, &registry) {
            Ok(r) => {
                watched.extend(r.asked.iter().filter_map(|k| project::key_path(&loc.root, k)));
                output::eprint_line(&format!(
                    "self watch: rendered {} -> {target} ({})",
                    loc.shown,
                    output::summary(&r.diagnostics)
                ));
            }
            Err(e) => output::eprint_line(&format!("self watch: {e}")),
        }
        watched.sort();
        watched.dedup();
        let before: Vec<Stamp> = watched.iter().map(|p| stamp(p)).collect();
        loop {
            std::thread::sleep(POLL);
            if watched.iter().map(|p| stamp(p)).ne(before.iter().copied()) {
                break;
            }
        }
    }
}
