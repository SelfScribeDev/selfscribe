//! A git repository as a place (D252): GitHub, GitLab, a server of one's own, any remote git
//! can reach. Each sync is one commit with real history, made through the system's own `git`
//! the way SFTP goes through `sftp`. No password is kept here: git signs in as it always does
//! on this computer (its credential helper, or an SSH key).
//!
//! The place keeps a repository of its own in the app's data, never in the person's folder:
//! a bare one, with no files checked out. Files are read from the fetched commit's objects and
//! written as new objects, so no line-ending or filter setting of git's can change what a file
//! holds. When the engine is done, `finish` makes one commit on top of what was fetched and
//! pushes it, never by force. A push the remote refuses because someone else pushed first
//! comes back as `Finished::Moved`, and the engine runs again from the newer commit.
//!
//! A folder that is itself a git repository is left as it is: its `.git` is never synced or
//! read, its history is not touched, and what the sync brings in lands as ordinary changes
//! in its files, for its owner to commit or not.

use crate::place::{safe_path, Entry, Finished, Place, PlaceError};
use std::collections::BTreeMap;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// The branch a new, empty repository gets when the place names none.
pub const DEFAULT_BRANCH: &str = "main";

#[derive(Clone, Debug, PartialEq, Eq)]
struct Blob {
    /// `100644`, or `100755` for a file that runs.
    mode: String,
    id: String,
    size: u64,
}

/// What the remote held when this run looked.
struct Fetched {
    branch: String,
    /// The commit at the branch's tip; `None` while the branch does not exist yet.
    tip: Option<String>,
    files: BTreeMap<String, Blob>,
}

pub struct Git {
    /// Where the repository is: `https://…`, `ssh://…`, `git@host:path`, or a folder.
    pub url: String,
    /// The branch synced with; empty: the remote's own default (`main` for an empty one).
    pub branch: String,
    /// The repository of the place's own, made on first use.
    pub repo: PathBuf,
    /// The `git` program.
    pub program: PathBuf,
    /// This computer's name, for the commit's message (and its author, when git has none).
    pub device: String,
    fetched: Option<Fetched>,
    /// What this run wrote (`Some`) or removed (`None`), by path.
    changes: BTreeMap<String, Option<Blob>>,
    /// Whether git is set up with an SSH command of its own; asked once.
    ssh_set: Option<bool>,
}

/// Why git said no, in words for a person. `said` is git's own message.
fn plain(code: Option<i32>, said: &str, url: &str) -> PlaceError {
    // The program itself did not run: never to be taken for an empty repository.
    if code.is_none() {
        return PlaceError::Other(format!("Git is not installed on this computer, or the app cannot find it. Install it (git-scm.com), then sync again. ({said})"));
    }
    let low = said.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| low.contains(w));
    if has(&[
        "could not resolve host",
        "failed to connect",
        "connection timed out",
        "connection refused",
        "network is unreachable",
        "operation timed out",
        "could not connect",
        "connection reset",
        "temporary failure in name resolution",
        "unable to access",
    ]) && !has(&["403", "401", "authentication"])
    {
        return PlaceError::Offline(format!("The repository could not be reached: {said}"));
    }
    if has(&[
        "authentication failed",
        "could not read username",
        "could not read password",
        "terminal prompts disabled",
        "permission denied (publickey",
        "host key verification failed",
        "invalid username or password",
        "access denied",
        "the requested url returned error: 403",
        "the requested url returned error: 401",
    ]) {
        return PlaceError::Auth(format!(
            "Git on this computer is not signed in to {url}. Sign in once the way git does here (clone or push the repository in a terminal, or let Git Credential Manager sign you in), or add your SSH key to the server, then sync again. ({said})"
        ));
    }
    if has(&[
        "repository not found",
        "does not appear to be a git repository",
        "not found",
        "no such file or directory",
        "does not exist",
    ]) {
        return PlaceError::Other(format!("No repository was found at {url}. Check the address; a private repository this computer is not signed in to looks the same. ({said})"));
    }
    if has(&["hook declined", "protected branch", "pre-receive hook", "remote rejected"]) {
        return PlaceError::Other(format!(
            "The repository refused the changes (a protected branch, or a rule of the server's): {said}"
        ));
    }
    PlaceError::Other(if said.is_empty() { "git ended with an error".into() } else { format!("git: {said}") })
}

/// True when git's answer to a push means the remote moved on since it was fetched.
fn moved(said: &str) -> bool {
    let low = said.to_lowercase();
    low.contains("[rejected]")
        && (low.contains("fetch first") || low.contains("non-fast-forward") || low.contains("stale info"))
}

/// This computer's name, as the system tells it.
pub fn device_name() -> String {
    ["COMPUTERNAME", "HOSTNAME"]
        .iter()
        .find_map(|k| std::env::var(k).ok().filter(|v| !v.trim().is_empty()))
        .map_or_else(|| "this computer".into(), |v| v.trim().to_string())
}

/// The commit's message: when, from where, and how many files.
pub fn message(device: &str, secs: u64, added: usize, changed: usize, removed: usize) -> String {
    let (date, _) = crate::s3::stamps(secs);
    let day = format!(
        "{}-{}-{}",
        date.get(..4).unwrap_or(""),
        date.get(4..6).unwrap_or(""),
        date.get(6..8).unwrap_or("")
    );
    let rest = secs % 86_400;
    let files = |n: usize| if n == 1 { "file" } else { "files" };
    let parts: Vec<String> = [(changed, "changed"), (added, "added"), (removed, "removed")]
        .iter()
        .filter(|(n, _)| *n > 0)
        .map(|(n, w)| format!("{n} {} {w}", files(*n)))
        .collect();
    format!(
        "Sync from {device}, {day} {:02}:{:02} UTC: {}",
        rest / 3600,
        rest % 3600 / 60,
        if parts.is_empty() { "nothing changed".into() } else { parts.join(", ") }
    )
}

impl Git {
    /// `work`: a folder of the app's own for this place; the repository is made inside it.
    pub fn new(url: &str, branch: &str, work: &Path) -> Git {
        let url = url.trim().to_string();
        let name = crate::run::hash_of(url.as_bytes());
        Git {
            branch: branch.trim().to_string(),
            repo: work.join(format!("git-{}", name.get(..12).unwrap_or("0"))),
            url,
            program: PathBuf::from("git"),
            device: device_name(),
            fetched: None,
            changes: BTreeMap::new(),
            ssh_set: None,
        }
    }

    /// Runs git on the place's repository. `index`: a file of its own to stage in.
    fn run(
        &mut self,
        args: &[&str],
        input: Option<&[u8]>,
        index: Option<&Path>,
        env: &[(&str, String)],
    ) -> Result<Vec<u8>, (Option<i32>, String)> {
        let mut cmd = Command::new(&self.program);
        let dir = format!("--git-dir={}", self.repo.to_string_lossy());
        // Never ask a person anything; never run a program a remote's address names; speak
        // English, so that what it says can be read here.
        cmd.args([dir.as_str(), "-c", "protocol.ext.allow=never"]);
        cmd.args(args);
        for k in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE"] {
            cmd.env_remove(k);
        }
        cmd.env("GIT_TERMINAL_PROMPT", "0").env("LC_ALL", "C").env("LANGUAGE", "");
        if self.ssh_set == Some(false) {
            cmd.env(
                "GIT_SSH_COMMAND",
                "ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=20",
            );
        }
        if let Some(i) = index {
            cmd.env("GIT_INDEX_FILE", i);
        }
        for (k, v) in env {
            cmd.env(k, v);
        }
        #[cfg(windows)]
        {
            // No console window flashes up for each run of git.
            use std::os::windows::process::CommandExt as _;
            cmd.creation_flags(0x0800_0000);
        }
        let mut child = cmd
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| (None, format!("{} could not be started: {e}", self.program.display())))?;
        let feeder = child.stdin.take().map(|mut stdin| {
            let data = input.map(<[u8]>::to_vec).unwrap_or_default();
            // Written from a thread of its own: git may answer before it has read it all.
            std::thread::spawn(move || {
                let _ = stdin.write_all(&data);
            })
        });
        let out = child.wait_with_output().map_err(|e| (None, e.to_string()))?;
        if let Some(f) = feeder {
            let _ = f.join();
        }
        if out.status.success() {
            Ok(out.stdout)
        } else {
            let said = format!(
                "{}\n{}",
                String::from_utf8_lossy(&out.stderr).trim(),
                String::from_utf8_lossy(&out.stdout).trim()
            );
            Err((out.status.code(), said.trim().to_string()))
        }
    }

    fn git(&mut self, args: &[&str]) -> Result<Vec<u8>, PlaceError> {
        let url = self.url.clone();
        self.run(args, None, None, &[]).map_err(|(code, said)| plain(code, &said, &url))
    }

    fn text(&mut self, args: &[&str]) -> Result<String, PlaceError> {
        Ok(String::from_utf8_lossy(&self.git(args)?).trim().to_string())
    }

    /// The repository of the place's own is there, and git is ready to be run on it.
    fn ready(&mut self) -> Result<(), PlaceError> {
        if !self.repo.join("HEAD").exists() {
            std::fs::create_dir_all(&self.repo)
                .map_err(|e| PlaceError::Other(format!("{}: {e}", self.repo.display())))?;
            let at = self.repo.to_string_lossy().into_owned();
            let url = self.url.clone();
            // Made without `--git-dir`, which would name a repository not yet there.
            let mut cmd = Command::new(&self.program);
            cmd.args(["init", "--bare", "--quiet", "--", at.as_str()])
                .env("LC_ALL", "C")
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt as _;
                cmd.creation_flags(0x0800_0000);
            }
            let out = cmd.output().map_err(|e| {
                plain(None, &format!("{} could not be started: {e}", self.program.display()), &url)
            })?;
            if !out.status.success() {
                return Err(plain(out.status.code(), String::from_utf8_lossy(&out.stderr).trim(), &url));
            }
        }
        if self.ssh_set.is_none() {
            // git's own setting is kept; without one, ssh is told never to ask.
            let set = matches!(self.run(&["config", "--get", "core.sshCommand"], None, None, &[]), Ok(out) if !out.is_empty())
                || std::env::var_os("GIT_SSH_COMMAND").is_some()
                || std::env::var_os("GIT_SSH").is_some();
            self.ssh_set = Some(set);
        }
        Ok(())
    }

    /// The branch the remote calls its own, or `main` for a repository with nothing in it.
    fn default_branch(&mut self) -> Result<String, PlaceError> {
        let url = self.url.clone();
        let said = self.text(&["ls-remote", "--symref", "--", url.as_str(), "HEAD"])?;
        Ok(said
            .lines()
            .find_map(|l| l.strip_prefix("ref: refs/heads/").and_then(|r| r.split('\t').next()))
            .map_or_else(|| DEFAULT_BRANCH.to_string(), str::to_string))
    }

    /// Fetches the branch, once a run: what the remote holds now.
    fn fetch(&mut self) -> Result<(), PlaceError> {
        if self.fetched.is_some() {
            return Ok(());
        }
        self.ready()?;
        let branch = if self.branch.is_empty() { self.default_branch()? } else { self.branch.clone() };
        let local = format!("refs/sync/{branch}");
        let spec = format!("+refs/heads/{branch}:{local}");
        let url = self.url.clone();
        let tip = match self.run(
            &["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--", url.as_str(), spec.as_str()],
            None,
            None,
            &[],
        ) {
            Ok(_) => {
                Some(self.text(&["rev-parse", "--verify", "--quiet", &format!("{local}^{{commit}}")])?)
            }
            // A repository with nothing in it, or without this branch yet: the first sync makes it.
            Err((Some(_), said)) if said.to_lowercase().contains("couldn't find remote ref") => None,
            Err((code, said)) => return Err(plain(code, &said, &url)),
        };
        let mut files = BTreeMap::new();
        if let Some(tip) = &tip {
            let listed = self.git(&["ls-tree", "-r", "-z", "--long", "--full-tree", tip.as_str()])?;
            for item in listed.split(|b| *b == 0).filter(|i| !i.is_empty()) {
                let item = String::from_utf8_lossy(item);
                let Some((head, path)) = item.split_once('\t') else { continue };
                let mut f = head.split_whitespace();
                let (Some(mode), Some(kind), Some(id), Some(size)) = (f.next(), f.next(), f.next(), f.next())
                else {
                    continue;
                };
                // Links and submodules stay as they are in the tree; only files are synced.
                if kind != "blob" || !matches!(mode, "100644" | "100755") || !safe_path(path) {
                    continue;
                }
                files.insert(
                    path.to_string(),
                    Blob { mode: mode.to_string(), id: id.to_string(), size: size.parse().unwrap_or(0) },
                );
            }
        }
        self.fetched = Some(Fetched { branch, tip, files });
        Ok(())
    }

    /// The file as this run sees it: what it wrote, or what was fetched.
    fn blob(&self, path: &str) -> Option<Blob> {
        match self.changes.get(path) {
            Some(changed) => changed.clone(),
            None => self.fetched.as_ref().and_then(|f| f.files.get(path).cloned()),
        }
    }

    /// The changes that differ from what was fetched: (added, changed, removed) and the lines
    /// that stage them.
    fn staged(&self) -> (usize, usize, usize, Vec<u8>) {
        let Some(f) = &self.fetched else { return (0, 0, 0, Vec::new()) };
        let zeros = "0".repeat(f.tip.as_ref().map_or(40, String::len));
        let (mut added, mut changed, mut removed, mut lines) = (0, 0, 0, Vec::new());
        for (path, now) in &self.changes {
            let was = f.files.get(path);
            match (was, now) {
                (Some(w), Some(n)) if w.id == n.id && w.mode == n.mode => continue,
                (None, None) => continue,
                (Some(_), Some(_)) => changed += 1,
                (None, Some(_)) => added += 1,
                (Some(_), None) => removed += 1,
            }
            let line = match now {
                Some(n) => format!("{} {}\t{path}", n.mode, n.id),
                None => format!("0 {zeros}\t{path}"),
            };
            lines.extend_from_slice(line.as_bytes());
            lines.push(0);
        }
        (added, changed, removed, lines)
    }

    /// Forgets what this run fetched and wrote: the next look fetches again.
    fn forget(&mut self) {
        self.fetched = None;
        self.changes.clear();
    }

    /// One commit of what this run changed, on top of what was fetched, pushed. `Moved`: the
    /// remote took another commit meanwhile and refused this one.
    fn send(&mut self) -> Result<Finished, PlaceError> {
        let (added, changed, removed, lines) = self.staged();
        let Some(f) = &self.fetched else { return Ok(Finished::Done) };
        if lines.is_empty() {
            return Ok(Finished::Done);
        }
        let (branch, tip) = (f.branch.clone(), f.tip.clone());
        let index = self.repo.join("selfscribe-index");
        let _ = std::fs::remove_file(&index);
        let url = self.url.clone();
        let staged = (|| -> Result<String, (Option<i32>, String)> {
            match &tip {
                Some(t) => self.run(&["read-tree", t.as_str()], None, Some(&index), &[])?,
                None => self.run(&["read-tree", "--empty"], None, Some(&index), &[])?,
            };
            self.run(&["update-index", "-z", "--index-info"], Some(&lines), Some(&index), &[])?;
            Ok(String::from_utf8_lossy(&self.run(&["write-tree"], None, Some(&index), &[])?)
                .trim()
                .to_string())
        })();
        let _ = std::fs::remove_file(&index);
        let tree = staged.map_err(|(code, said)| plain(code, &said, &url))?;
        // Git's own name and address for the author, when it has them; else this computer's.
        let mut who = Vec::new();
        let name = self.text(&["config", "--get", "user.name"]).unwrap_or_default();
        let email = self.text(&["config", "--get", "user.email"]).unwrap_or_default();
        if name.is_empty() {
            who.push(("GIT_AUTHOR_NAME", self.device.clone()));
            who.push(("GIT_COMMITTER_NAME", self.device.clone()));
        }
        if email.is_empty() {
            let host: String =
                self.device.to_lowercase().chars().filter(char::is_ascii_alphanumeric).collect();
            let address =
                format!("sync@{}.selfscriber.local", if host.is_empty() { "computer" } else { &host });
            who.push(("GIT_AUTHOR_EMAIL", address.clone()));
            who.push(("GIT_COMMITTER_EMAIL", address));
        }
        let secs =
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let text = message(&self.device, secs, added, changed, removed);
        let mut args = vec!["commit-tree", tree.as_str()];
        if let Some(t) = &tip {
            args.push("-p");
            args.push(t.as_str());
        }
        args.extend(["-F", "-"]);
        let commit = self
            .run(&args, Some(text.as_bytes()), None, &who)
            .map_err(|(code, said)| plain(code, &said, &url))?;
        let commit = String::from_utf8_lossy(&commit).trim().to_string();
        let to = format!("{commit}:refs/heads/{branch}");
        match self.run(&["push", "--porcelain", "--", url.as_str(), to.as_str()], None, None, &[]) {
            Ok(_) => {
                // The next fetch starts from here.
                let _ = self.run(
                    &["update-ref", &format!("refs/sync/{branch}"), commit.as_str()],
                    None,
                    None,
                    &[],
                );
                Ok(Finished::Done)
            }
            Err((_, said)) if moved(&said) => Ok(Finished::Moved),
            Err((code, said)) => Err(plain(code, &said, &url)),
        }
    }
}

impl Place for Git {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        self.fetch()?;
        let Some(f) = &self.fetched else { return Ok(Vec::new()) };
        let mut all: BTreeMap<&String, Option<&Blob>> = f.files.iter().map(|(p, b)| (p, Some(b))).collect();
        for (p, b) in &self.changes {
            all.insert(p, b.as_ref());
        }
        Ok(all
            .into_iter()
            .filter_map(|(p, b)| b.map(|b| Entry { path: p.clone(), size: b.size, tag: b.id.clone() }))
            .collect())
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        self.fetch()?;
        let Some(b) = self.blob(path) else { return Err(PlaceError::NotFound(path.to_string())) };
        self.git(&["cat-file", "blob", b.id.as_str()])
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        if !safe_path(path) {
            return Err(PlaceError::Other(format!("'{path}' is not a path inside the repository")));
        }
        self.fetch()?;
        let url = self.url.clone();
        let id = self
            .run(&["hash-object", "-w", "--stdin"], Some(data), None, &[])
            .map_err(|(code, said)| plain(code, &said, &url))?;
        let id = String::from_utf8_lossy(&id).trim().to_string();
        let mode = self.blob(path).map_or_else(|| "100644".to_string(), |b| b.mode);
        self.changes.insert(path.to_string(), Some(Blob { mode, id: id.clone(), size: data.len() as u64 }));
        Ok(Entry { path: path.to_string(), size: data.len() as u64, tag: id })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        self.fetch()?;
        if self.blob(path).is_some() {
            self.changes.insert(path.to_string(), None);
        }
        Ok(())
    }

    fn finish(&mut self) -> Result<Finished, PlaceError> {
        let sent = self.send();
        // Pushed or not, the next look starts from what the remote holds then.
        self.forget();
        sent
    }

    fn gathers(&self) -> bool {
        true
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;
    use crate::place::Folder;
    use crate::run::{sync, Options, SyncError, What};
    use std::fs;
    use std::sync::atomic::{AtomicU32, Ordering};

    /// Each write's time is a little later than the one before (see `Device::put`).
    static NEXT: AtomicU32 = AtomicU32::new(1);

    /// A folder of the test's own, emptied first.
    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("selfscribe-git-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sh(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .current_dir(dir)
            .args(args)
            .env("GIT_AUTHOR_NAME", "Test")
            .env("GIT_AUTHOR_EMAIL", "test@example.org")
            .env("GIT_COMMITTER_NAME", "Test")
            .env("GIT_COMMITTER_EMAIL", "test@example.org")
            .output()
            .unwrap();
        assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    /// A bare repository to be the remote, as a server's would be.
    fn remote(dir: &Path) -> String {
        sh(dir, &["init", "--bare", "--quiet", "remote.git"]);
        dir.join("remote.git").to_string_lossy().replace('\\', "/")
    }

    /// One computer: its folder, its record of the last sync, and its place.
    struct Device {
        folder: PathBuf,
        state: PathBuf,
        place: Git,
        name: String,
    }

    fn device(dir: &Path, name: &str, url: &str, branch: &str) -> Device {
        let folder = dir.join(name).join("notes");
        fs::create_dir_all(&folder).unwrap();
        let mut place = Git::new(url, branch, &dir.join(name).join("app-data"));
        place.device = name.to_string();
        Device { folder, state: dir.join(name).join("state"), place, name: name.to_string() }
    }

    fn opt(name: &str) -> Options {
        Options { place: name.into(), today: "2026-11-21".into(), waits: vec![], ..Options::default() }
    }

    impl Device {
        fn sync(&mut self) -> Result<crate::run::Report, SyncError> {
            let mut folder = Folder::new(&self.folder);
            sync(&mut folder, &mut self.place, &self.state, &opt(&self.name), &mut |_| {})
        }
        fn put(&self, path: &str, text: &str) {
            let at = self.folder.join(path);
            fs::create_dir_all(at.parent().unwrap()).unwrap();
            fs::write(&at, text).unwrap();
            // A rewrite of the same length within one tick of the file system's clock must not
            // look like the same file (found on CI, 28 Nov 2026), as in tests/engine.rs.
            let later = std::time::SystemTime::now()
                + std::time::Duration::from_millis(u64::from(NEXT.fetch_add(1, Ordering::SeqCst)) * 10);
            fs::File::options().write(true).open(&at).unwrap().set_modified(later).unwrap();
        }
        fn get(&self, path: &str) -> String {
            fs::read_to_string(self.folder.join(path)).unwrap()
        }
    }

    /// The commits of the remote's branch, newest first, as their messages' first lines.
    fn log(url: &str, branch: &str) -> Vec<String> {
        let out = sh(Path::new("."), &["--git-dir", url, "log", "--format=%s", branch]);
        out.lines().map(str::to_string).collect()
    }

    fn show(url: &str, at: &str) -> String {
        sh(Path::new("."), &["--git-dir", url, "show", at])
    }

    #[test]
    fn the_first_sync_makes_the_branch_with_one_commit_and_a_plain_message() {
        let dir = scratch("first");
        let url = remote(&dir);
        let mut ana = device(&dir, "ana-pc", &url, "");
        ana.put("a.self", "# A\n");
        ana.put("notes/b.md", "line\r\nkept as written\r\n");
        let r = ana.sync().unwrap();
        assert_eq!(r.count(What::Uploaded), 2);
        let commits = log(&url, DEFAULT_BRANCH);
        assert_eq!(commits.len(), 1, "{commits:?}");
        assert!(
            commits[0].starts_with("Sync from ana-pc, ") && commits[0].ends_with(" UTC: 2 files added"),
            "{}",
            commits[0]
        );
        // What a file holds is sent byte for byte, line endings too.
        assert_eq!(show(&url, "main:notes/b.md"), "line\r\nkept as written");
        // Nothing new: no empty commit.
        assert_eq!(ana.sync().unwrap().done, vec![]);
        assert_eq!(log(&url, DEFAULT_BRANCH).len(), 1);
        // Nothing was made in the person's folder but their own files.
        assert!(!ana.folder.join(".git").exists());
    }

    #[test]
    fn two_computers_follow_each_other_and_a_change_on_both_sides_is_merged() {
        let dir = scratch("two");
        let url = remote(&dir);
        let mut ana = device(&dir, "ana-pc", &url, "notes");
        let mut bo = device(&dir, "bo-laptop", &url, "notes");
        ana.put("plan.self", "one\ntwo\nthree\nfour\nfive\n");
        ana.sync().unwrap();
        assert_eq!(bo.sync().unwrap().count(What::Downloaded), 1);
        assert_eq!(bo.get("plan.self"), "one\ntwo\nthree\nfour\nfive\n");
        // Each changes another line, and Bo removes nothing Ana has.
        ana.put("plan.self", "ONE\ntwo\nthree\nfour\nfive\n");
        bo.put("plan.self", "one\ntwo\nthree\nfour\nFIVE\n");
        bo.put("new.md", "from Bo\n");
        ana.sync().unwrap();
        let r = bo.sync().unwrap();
        assert_eq!(r.count(What::Merged), 1, "{r:?}");
        assert_eq!(bo.get("plan.self"), "ONE\ntwo\nthree\nfour\nFIVE\n");
        ana.sync().unwrap();
        assert_eq!(ana.get("plan.self"), "ONE\ntwo\nthree\nfour\nFIVE\n");
        assert_eq!(ana.get("new.md"), "from Bo\n");
        // A removal goes over as a removal, and history keeps the file.
        fs::remove_file(ana.folder.join("new.md")).unwrap();
        ana.sync().unwrap();
        bo.sync().unwrap();
        assert!(!bo.folder.join("new.md").exists());
        assert_eq!(show(&url, "notes~1:new.md"), "from Bo");
        let commits = log(&url, "notes");
        assert!(commits[0].contains("1 file removed") && commits.len() == 4, "{commits:?}");
    }

    #[test]
    fn the_same_line_changed_on_both_keeps_both_versions() {
        let dir = scratch("conflict");
        let url = remote(&dir);
        let mut ana = device(&dir, "ana-pc", &url, "");
        let mut bo = device(&dir, "bo-laptop", &url, "");
        ana.put("price.self", "price: 10\n");
        ana.sync().unwrap();
        bo.sync().unwrap();
        ana.put("price.self", "price: 12\n");
        bo.put("price.self", "price: 15\n");
        ana.sync().unwrap();
        let r = bo.sync().unwrap();
        assert_eq!(r.count(What::Conflict), 1, "{r:?}");
        assert_eq!(bo.get("price.self"), "price: 15\n");
        assert_eq!(bo.get("price (from bo-laptop 2026-11-21).self"), "price: 12\n");
        ana.sync().unwrap();
        assert_eq!(ana.get("price.self"), "price: 15\n");
        assert_eq!(ana.get("price (from bo-laptop 2026-11-21).self"), "price: 12\n");
    }

    /// A place that lets another computer push just before it sends, `times` times.
    struct Racing<'a> {
        inner: &'a mut Git,
        other: &'a mut Device,
        times: usize,
        line: usize,
    }

    impl Place for Racing<'_> {
        fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
            self.inner.list()
        }
        fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
            self.inner.read(path)
        }
        fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
            self.inner.write(path, data)
        }
        fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
            self.inner.remove(path)
        }
        fn finish(&mut self) -> Result<Finished, PlaceError> {
            if self.times > 0 {
                self.times -= 1;
                self.line += 1;
                let text = format!("Bo's line {}\n", self.line);
                self.other.put(&format!("bo-{}.md", self.line), &text);
                self.other.sync().unwrap();
            }
            self.inner.finish()
        }
        fn gathers(&self) -> bool {
            true
        }
    }

    #[test]
    fn a_push_refused_because_another_came_first_is_done_again_once_and_nothing_is_lost() {
        let dir = scratch("race");
        let url = remote(&dir);
        let mut ana = device(&dir, "ana-pc", &url, "");
        let mut bo = device(&dir, "bo-laptop", &url, "");
        ana.put("shared.self", "a\nb\nc\nd\ne\n");
        ana.sync().unwrap();
        bo.sync().unwrap();
        ana.put("shared.self", "A\nb\nc\nd\ne\n");
        ana.put("mine.md", "Ana's\n");
        let mut place = std::mem::replace(&mut ana.place, Git::new("x", "", &dir));
        let r = {
            let mut racing = Racing { inner: &mut place, other: &mut bo, times: 1, line: 0 };
            let mut folder = Folder::new(&ana.folder);
            sync(&mut folder, &mut racing, &ana.state, &opt("ana-pc"), &mut |_| {}).unwrap()
        };
        ana.place = place;
        // Bo's file came in on the second go, and Ana's went up then.
        assert!(r.done.iter().any(|d| d.path == "bo-1.md" && d.what == What::Downloaded), "{r:?}");
        assert!(r.done.iter().any(|d| d.path == "mine.md" && d.what == What::Uploaded), "{r:?}");
        assert_eq!(show(&url, "main:mine.md"), "Ana's");
        assert_eq!(show(&url, "main:bo-1.md"), "Bo's line 1");
        assert_eq!(show(&url, "main:shared.self"), "A\nb\nc\nd\ne");
        // Ana's commit sits on top of Bo's: history is a line, nothing forced.
        let commits = log(&url, DEFAULT_BRANCH);
        assert!(
            commits[0].starts_with("Sync from ana-pc") && commits[1].starts_with("Sync from bo-laptop"),
            "{commits:?}"
        );
        // And a sync after it finds nothing to do on either side.
        assert_eq!(ana.sync().unwrap().done, vec![]);
        assert_eq!(bo.sync().unwrap().count(What::Uploaded), 0);
        assert_eq!(bo.get("mine.md"), "Ana's\n");
    }

    #[test]
    fn refused_twice_it_says_so_and_the_next_sync_sends_it_all() {
        let dir = scratch("race-twice");
        let url = remote(&dir);
        let mut ana = device(&dir, "ana-pc", &url, "");
        let mut bo = device(&dir, "bo-laptop", &url, "");
        ana.put("start.md", "start\n");
        ana.sync().unwrap();
        bo.sync().unwrap();
        ana.put("mine.md", "Ana's\n");
        let mut place = std::mem::replace(&mut ana.place, Git::new("x", "", &dir));
        let result = {
            let mut racing = Racing { inner: &mut place, other: &mut bo, times: 2, line: 0 };
            let mut folder = Folder::new(&ana.folder);
            sync(&mut folder, &mut racing, &ana.state, &opt("ana-pc"), &mut |_| {})
        };
        ana.place = place;
        match result {
            Err(SyncError::Place(PlaceError::Other(m))) => assert!(m.contains("moved on twice"), "{m}"),
            other => panic!("{other:?}"),
        }
        // What was brought in stays; what Ana wrote was not lost, and goes up now.
        assert!(ana.folder.join("bo-1.md").exists());
        let r = ana.sync().unwrap();
        assert!(r.done.iter().any(|d| d.path == "mine.md" && d.what == What::Uploaded), "{r:?}");
        assert_eq!(show(&url, "main:mine.md"), "Ana's");
        assert_eq!(show(&url, "main:bo-2.md"), "Bo's line 2");
        assert_eq!(ana.get("start.md"), "start\n");
    }

    #[test]
    fn a_folder_that_is_a_repository_keeps_its_history_and_its_uncommitted_work() {
        let dir = scratch("own-repo");
        let url = remote(&dir);
        let mut ana = device(&dir, "ana-pc", &url, "");
        sh(&ana.folder, &["init", "--quiet"]);
        ana.put("a.self", "committed\n");
        sh(&ana.folder, &["add", "a.self"]);
        sh(&ana.folder, &["commit", "--quiet", "-m", "my own"]);
        ana.put("a.self", "not committed yet\n");
        let head = sh(&ana.folder, &["rev-parse", "HEAD"]);
        ana.sync().unwrap();
        assert_eq!(sh(&ana.folder, &["rev-parse", "HEAD"]), head);
        assert_eq!(sh(&ana.folder, &["status", "--porcelain"]), "M a.self");
        assert_eq!(show(&url, "main:a.self"), "not committed yet");
        // The folder's .git is never sent.
        assert!(!sh(Path::new("."), &["--git-dir", &url, "ls-tree", "-r", "--name-only", "main"])
            .contains(".git"));
    }

    #[test]
    fn what_cannot_work_is_said_plainly() {
        let dir = scratch("errors");
        // No git at all.
        let mut none = Git::new("https://example.org/a.git", "", &dir);
        none.program = PathBuf::from("no-such-git-program-here");
        match none.list() {
            Err(PlaceError::Other(m)) => assert!(m.starts_with("Git is not installed"), "{m}"),
            other => panic!("{other:?}"),
        }
        // No repository at the address.
        let missing = dir.join("nothing-here.git").to_string_lossy().replace('\\', "/");
        match Git::new(&missing, "", &dir).list() {
            Err(PlaceError::Other(m)) => assert!(m.starts_with("No repository was found"), "{m}"),
            other => panic!("{other:?}"),
        }
        // What git says is read the same way whatever it was.
        assert!(matches!(
            plain(Some(128), "fatal: Authentication failed for 'https://github.com/a/b.git/'", "u"),
            PlaceError::Auth(_)
        ));
        assert!(matches!(
            plain(Some(128), "git@github.com: Permission denied (publickey).", "u"),
            PlaceError::Auth(_)
        ));
        assert!(matches!(
            plain(
                Some(128),
                "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
                "u"
            ),
            PlaceError::Auth(_)
        ));
        assert!(matches!(
            plain(Some(128), "fatal: unable to access 'https://x/': Could not resolve host: x", "u"),
            PlaceError::Offline(_)
        ));
        assert!(
            matches!(plain(Some(128), "remote: Repository not found.", "u"), PlaceError::Other(m) if m.starts_with("No repository"))
        );
        assert!(
            matches!(plain(Some(1), "! [remote rejected] main -> main (protected branch hook declined)", "u"), PlaceError::Other(m) if m.contains("refused"))
        );
        assert!(moved("To x\n!\tabc:refs/heads/main\t[rejected] (fetch first)\nDone"));
        assert!(!moved("! [remote rejected] main (pre-receive hook declined)"));
    }

    #[test]
    fn the_message_says_when_where_and_how_many() {
        assert_eq!(
            message("ANA-PC", 1_795_000_000, 1, 2, 0),
            "Sync from ANA-PC, 2026-11-18 11:06 UTC: 2 files changed, 1 file added"
        );
        assert_eq!(message("bo", 0, 0, 0, 3), "Sync from bo, 1970-01-01 00:00 UTC: 3 files removed");
    }
}
