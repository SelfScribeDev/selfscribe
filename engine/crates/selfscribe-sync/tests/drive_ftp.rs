//! Google Drive and FTP against a server of each kind run in this process (D199). Drive is
//! asked over HTTP at another address than Google's; FTP is asked by the system's real
//! `curl`, as the app asks it. Each goes the whole journey a sync goes: files up into
//! folders that are not there yet, a file from the other side down, an edit there, a
//! removal here, and a wrong sign-in.
//!
//! What this does not show: Google's own answers, and FTP servers that list differently.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use selfscribe_sync::drive::Drive;
use selfscribe_sync::shell::Ftp;
use selfscribe_sync::{sync, Folder, Options, Place, PlaceError, SyncError, What};
use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

static NEXT: AtomicU32 = AtomicU32::new(0);

struct Here {
    root: PathBuf,
}

impl Here {
    fn new() -> Here {
        let root = std::env::temp_dir().join(format!(
            "selfscribe-sync-more-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        Here { root }
    }
    fn put(&self, path: &str, text: &str) {
        let at = self.root.join(path);
        fs::create_dir_all(at.parent().unwrap()).unwrap();
        fs::write(at, text).unwrap();
    }
    fn run(&self, place: &mut dyn Place) -> Result<selfscribe_sync::Report, SyncError> {
        let opt = Options {
            place: "the server".into(),
            today: "2026-11-18".into(),
            waits: vec![],
            ..Options::default()
        };
        sync(&mut Folder::new(&self.root), place, &self.root.join(".selfscribe/sync/p"), &opt, &mut |_| {})
    }
}

impl Drop for Here {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn did(r: &selfscribe_sync::Report) -> Vec<(String, What)> {
    r.done.iter().map(|d| (d.path.clone(), d.what)).collect()
}

/// What a test may do to the other side, whatever kind of server it is.
trait There {
    fn put(&self, path: &str, data: &[u8]);
    fn get(&self, path: &str) -> Option<Vec<u8>>;
}

/// The journey every place goes (as in `http_places.rs`).
fn journey(here: &Here, place: &mut dyn Place, there: &dyn There) {
    here.put("a.self", "# A\n");
    here.put("notes/deep/b c.self", "# B\n");
    here.put("notes/é.self", "# E\n");
    there.put("from there.self", b"# T\n");
    let r = here.run(place).unwrap();
    assert_eq!(
        did(&r),
        vec![
            ("a.self".into(), What::Uploaded),
            ("from there.self".into(), What::Downloaded),
            ("notes/deep/b c.self".into(), What::Uploaded),
            ("notes/é.self".into(), What::Uploaded)
        ]
    );
    assert_eq!(there.get("notes/deep/b c.self").unwrap(), b"# B\n");
    assert_eq!(there.get("notes/é.self").unwrap(), b"# E\n");
    assert_eq!(fs::read_to_string(here.root.join("from there.self")).unwrap(), "# T\n");
    // Nothing changed: nothing to do.
    let r = here.run(place).unwrap();
    assert_eq!((r.done.len(), r.same), (0, 4));
    // An edit there, a removal here.
    there.put("a.self", b"# A, changed there\n");
    fs::remove_file(here.root.join("notes/é.self")).unwrap();
    let r = here.run(place).unwrap();
    assert_eq!(
        did(&r),
        vec![("a.self".into(), What::Downloaded), ("notes/é.self".into(), What::RemovedThere)]
    );
    assert_eq!(fs::read_to_string(here.root.join("a.self")).unwrap(), "# A, changed there\n");
    assert!(there.get("notes/é.self").is_none());
    assert_eq!(here.run(place).unwrap().done.len(), 0);
}

fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            out.push(u8::from_str_radix(&text[i + 1..i + 3], 16).unwrap());
            i += 3;
        } else {
            out.push(if bytes[i] == b'+' { b' ' } else { bytes[i] });
            i += 1;
        }
    }
    String::from_utf8(out).unwrap()
}

// ------------------------------------------------------------------ a Drive of our own

#[derive(Clone)]
struct DriveFile {
    id: String,
    name: String,
    parent: String,
    folder: bool,
    data: Vec<u8>,
    trashed: bool,
}

#[derive(Default)]
struct FakeDrive {
    files: Vec<DriveFile>,
    next: u32,
    /// The access tokens handed out; only the last one is taken.
    tokens: u32,
    asked: Vec<String>,
}

impl FakeDrive {
    fn id(&mut self) -> String {
        self.next += 1;
        format!("id{}", self.next)
    }

    /// The id of the folder at `dir` under the root, made if it is not there.
    fn folder(&mut self, dir: &str) -> String {
        let mut parent = "ROOT".to_string();
        for name in dir.split('/').filter(|n| !n.is_empty()) {
            let found = self
                .files
                .iter()
                .find(|f| f.folder && !f.trashed && f.parent == parent && f.name == name)
                .map(|f| f.id.clone());
            parent = if let Some(id) = found {
                id
            } else {
                let id = self.id();
                self.files.push(DriveFile {
                    id: id.clone(),
                    name: name.to_string(),
                    parent: parent.clone(),
                    folder: true,
                    data: vec![],
                    trashed: false,
                });
                id
            };
        }
        parent
    }

    fn path_of(&self, f: &DriveFile) -> String {
        let mut parts = vec![f.name.clone()];
        let mut at = f.parent.clone();
        while at != "ROOT" {
            let Some(p) = self.files.iter().find(|x| x.id == at) else { break };
            parts.push(p.name.clone());
            at = p.parent.clone();
        }
        parts.reverse();
        parts.join("/")
    }

    fn json(f: &DriveFile) -> String {
        let sum = f.data.iter().fold(7u32, |a, b| a.wrapping_mul(31).wrapping_add(u32::from(*b)));
        if f.folder {
            format!(
                r#"{{"id":"{}","name":{},"mimeType":"application/vnd.google-apps.folder"}}"#,
                f.id,
                serde_json::to_string(&f.name).unwrap()
            )
        } else if f.id.starts_with("doc") {
            // One of Google's own kinds: it has no content to fetch.
            format!(
                r#"{{"id":"{}","name":{},"mimeType":"application/vnd.google-apps.document"}}"#,
                f.id,
                serde_json::to_string(&f.name).unwrap()
            )
        } else {
            format!(
                r#"{{"id":"{}","name":{},"mimeType":"text/plain","md5Checksum":"{:08x}{}","size":"{}","modifiedTime":"2026-11-18T10:00:00Z"}}"#,
                f.id,
                serde_json::to_string(&f.name).unwrap(),
                sum,
                f.data.len(),
                f.data.len()
            )
        }
    }
}

struct DriveThere(Arc<Mutex<FakeDrive>>);

impl There for DriveThere {
    fn put(&self, path: &str, data: &[u8]) {
        let mut d = self.0.lock().unwrap();
        let (dir, name) = path.rsplit_once('/').map_or(("", path), |(a, b)| (a, b));
        let parent = d.folder(dir);
        if let Some(f) =
            d.files.iter_mut().find(|f| !f.folder && !f.trashed && f.parent == parent && f.name == name)
        {
            f.data = data.to_vec();
        } else {
            let id = d.id();
            d.files.push(DriveFile {
                id,
                name: name.to_string(),
                parent,
                folder: false,
                data: data.to_vec(),
                trashed: false,
            });
        }
    }
    fn get(&self, path: &str) -> Option<Vec<u8>> {
        let d = self.0.lock().unwrap();
        d.files.iter().find(|f| !f.folder && !f.trashed && d.path_of(f) == path).map(|f| f.data.clone())
    }
}

/// An HTTP request as read: the method, the decoded path, the query, the headers and the body.
type HttpRequest = (String, String, String, Vec<(String, String)>, Vec<u8>);

fn http_request(stream: &mut TcpStream) -> Option<HttpRequest> {
    let mut data = Vec::new();
    let mut buf = [0u8; 8192];
    let head_end = loop {
        if let Some(at) = data.windows(4).position(|w| w == b"\r\n\r\n") {
            break at;
        }
        let n = stream.read(&mut buf).ok()?;
        if n == 0 {
            return None;
        }
        data.extend_from_slice(&buf[..n]);
    };
    let head = String::from_utf8_lossy(&data[..head_end]).into_owned();
    let mut lines = head.lines();
    let mut first = lines.next()?.split(' ');
    let method = first.next()?.to_string();
    let target = first.next()?.to_string();
    let headers: Vec<(String, String)> = lines
        .filter_map(|l| l.split_once(':').map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string())))
        .collect();
    let length: usize =
        headers.iter().find(|(k, _)| k == "content-length").and_then(|(_, v)| v.parse().ok()).unwrap_or(0);
    let mut body = data[head_end + 4..].to_vec();
    while body.len() < length {
        let n = stream.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&buf[..n]);
    }
    let (path, query) = target
        .split_once('?')
        .map_or((target.clone(), String::new()), |(p, q)| (p.to_string(), q.to_string()));
    Some((method, decode(&path), query, headers, body))
}

fn param(query: &str, name: &str) -> Option<String> {
    query.split('&').filter_map(|p| p.split_once('=')).find(|(k, _)| *k == name).map(|(_, v)| decode(v))
}

fn drive_answer(
    d: &mut FakeDrive,
    method: &str,
    path: &str,
    query: &str,
    headers: &[(String, String)],
    body: &[u8],
) -> (u16, String, Vec<u8>) {
    let json = |text: String| (200, "application/json".to_string(), text.into_bytes());
    if path == "/token" {
        let form = String::from_utf8_lossy(body);
        if !form.contains("refresh_token=r1") || !form.contains("client_id=cid") {
            return (400, "application/json".into(), br#"{"error":"invalid_grant"}"#.to_vec());
        }
        d.tokens += 1;
        return json(format!(r#"{{"access_token":"t{}","expires_in":3600}}"#, d.tokens));
    }
    let bearer = headers.iter().find(|(k, _)| k == "authorization").map_or("", |(_, v)| v.as_str());
    if bearer != format!("Bearer t{}", d.tokens) {
        return (401, "application/json".into(), br#"{"error":"unauthorized"}"#.to_vec());
    }
    // A listing: two to a page, so that pages are followed.
    if method == "GET" && path == "/drive/v3/files" {
        let q = param(query, "q").unwrap_or_default();
        let parent = q.split('\'').nth(1).unwrap_or("").to_string();
        let all: Vec<&DriveFile> = d.files.iter().filter(|f| f.parent == parent && !f.trashed).collect();
        let from: usize = param(query, "pageToken").and_then(|t| t.parse().ok()).unwrap_or(0);
        let page: Vec<String> = all.iter().skip(from).take(2).map(|f| FakeDrive::json(f)).collect();
        let next =
            if from + 2 < all.len() { format!(r#""nextPageToken":"{}","#, from + 2) } else { String::new() };
        return json(format!(r#"{{{next}"files":[{}]}}"#, page.join(",")));
    }
    if method == "POST" && path == "/drive/v3/files" {
        let v: serde_json::Value = serde_json::from_slice(body).unwrap();
        let id = d.id();
        d.files.push(DriveFile {
            id: id.clone(),
            name: v["name"].as_str().unwrap().to_string(),
            parent: v["parents"][0].as_str().unwrap().to_string(),
            folder: true,
            data: vec![],
            trashed: false,
        });
        return json(format!(r#"{{"id":"{id}"}}"#));
    }
    if method == "POST" && path == "/upload/drive/v3/files" {
        // The name and folder, then the content, as one request.
        let kind = headers.iter().find(|(k, _)| k == "content-type").map_or("", |(_, v)| v.as_str());
        let boundary = kind.split("boundary=").nth(1).unwrap();
        let mark = format!("--{boundary}");
        let text = body;
        let find = |hay: &[u8], needle: &[u8], from: usize| {
            hay[from..].windows(needle.len()).position(|w| w == needle).map(|p| p + from)
        };
        let first = find(text, mark.as_bytes(), 0).unwrap();
        let meta_at = find(text, b"\r\n\r\n", first).unwrap() + 4;
        let second = find(text, mark.as_bytes(), meta_at).unwrap();
        let meta: serde_json::Value = serde_json::from_slice(&text[meta_at..second - 2]).unwrap();
        let data_at = find(text, b"\r\n\r\n", second).unwrap() + 4;
        let end = find(text, format!("\r\n{mark}--").as_bytes(), data_at).unwrap();
        let id = d.id();
        let file = DriveFile {
            id,
            name: meta["name"].as_str().unwrap().to_string(),
            parent: meta["parents"][0].as_str().unwrap().to_string(),
            folder: false,
            data: text[data_at..end].to_vec(),
            trashed: false,
        };
        let out = FakeDrive::json(&file);
        d.files.push(file);
        return json(out);
    }
    if let Some(id) = path.strip_prefix("/upload/drive/v3/files/") {
        if method == "PATCH" {
            let Some(f) = d.files.iter_mut().find(|f| f.id == id) else {
                return (404, "text/plain".into(), vec![]);
            };
            f.data = body.to_vec();
            return json(FakeDrive::json(f));
        }
    }
    if let Some(id) = path.strip_prefix("/drive/v3/files/") {
        let Some(f) = d.files.iter_mut().find(|f| f.id == id) else {
            return (404, "text/plain".into(), vec![]);
        };
        if method == "GET" && param(query, "alt").as_deref() == Some("media") {
            return (200, "application/octet-stream".into(), f.data.clone());
        }
        if method == "PATCH" && String::from_utf8_lossy(body).contains("\"trashed\":true") {
            f.trashed = true;
            return json(FakeDrive::json(f));
        }
    }
    (400, "text/plain".into(), format!("not understood: {method} {path}").into_bytes())
}

fn serve_drive(drive: Arc<Mutex<FakeDrive>>) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let Some((method, path, query, headers, body)) = http_request(&mut stream) else { continue };
            let (status, kind, out) = {
                let mut d = drive.lock().unwrap();
                d.asked.push(format!("{method} {path}"));
                drive_answer(&mut d, &method, &path, &query, &headers, &body)
            };
            let head = format!("HTTP/1.1 {status} X\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", out.len());
            let _ = stream.write_all(head.as_bytes());
            let _ = stream.write_all(&out);
        }
    });
    port
}

fn drive_at(port: u16, refresh: &str) -> Drive {
    let mut place = Drive::new("ROOT", "cid", "csecret", refresh);
    place.api = format!("http://127.0.0.1:{port}");
    place.token_url = format!("http://127.0.0.1:{port}/token");
    place
}

#[test]
fn drive_goes_the_whole_journey_through_folders_pages_and_a_new_sign_in() {
    let drive = Arc::new(Mutex::new(FakeDrive::default()));
    let port = serve_drive(drive.clone());
    let here = Here::new();
    let mut place = drive_at(port, "r1");
    // Something of Google's own in the folder (a Doc) is not a file to sync.
    drive.lock().unwrap().files.push(DriveFile {
        id: "doc1".into(),
        name: "A Google Doc".into(),
        parent: "ROOT".into(),
        folder: false,
        data: vec![],
        trashed: false,
    });
    journey(&here, &mut place, &DriveThere(drive.clone()));
    // The folders were made on the way, each once.
    let d = drive.lock().unwrap();
    let folders: Vec<String> = d.files.iter().filter(|f| f.folder).map(|f| d.path_of(f)).collect();
    assert_eq!(folders, vec!["notes", "notes/deep"]);
    // A removal went to Drive's trash, where it can be taken back.
    assert!(d.files.iter().any(|f| f.name == "é.self" && f.trashed));
    // One sign-in served every run.
    assert_eq!(d.tokens, 1);
    drop(d);

    // Google takes the access back before its time: the place signs in again and goes on.
    drive.lock().unwrap().tokens += 1;
    here.put("later.self", "# L\n");
    assert_eq!(did(&here.run(&mut place).unwrap()), vec![("later.self".into(), What::Uploaded)]);
    assert_eq!(drive.lock().unwrap().tokens, 3);
}

#[test]
fn drive_with_a_sign_in_it_no_longer_takes_says_so_and_changes_nothing() {
    let drive = Arc::new(Mutex::new(FakeDrive::default()));
    let port = serve_drive(drive.clone());
    let here = Here::new();
    here.put("a.self", "# A\n");
    match here.run(&mut drive_at(port, "an old one")) {
        Err(SyncError::Place(PlaceError::Auth(m))) => assert!(m.contains("sign in again"), "{m}"),
        other => panic!("{other:?}"),
    }
    match here.run(&mut drive_at(port, "")) {
        Err(SyncError::Place(PlaceError::Auth(m))) => assert!(m.contains("not signed in"), "{m}"),
        other => panic!("{other:?}"),
    }
    assert!(drive.lock().unwrap().files.is_empty());
}

// ------------------------------------------------------------------ an FTP server of our own

#[derive(Default)]
struct FakeFtp {
    /// Files by their whole path on the server, with no `/` in front.
    files: BTreeMap<String, Vec<u8>>,
    dirs: Vec<String>,
    asked: Vec<String>,
}

impl FakeFtp {
    fn has_dir(&self, dir: &str) -> bool {
        dir.is_empty()
            || self.dirs.iter().any(|d| d == dir)
            || self.files.keys().any(|f| f.starts_with(&format!("{dir}/")))
    }

    /// A folder's listing as `ls -l` writes it.
    fn list(&self, dir: &str, names_only: bool) -> String {
        let prefix = if dir.is_empty() { String::new() } else { format!("{dir}/") };
        let mut out = String::new();
        let mut seen: Vec<String> = Vec::new();
        for (path, data) in &self.files {
            let Some(rest) = path.strip_prefix(&prefix) else { continue };
            match rest.split_once('/') {
                None if names_only => write!(out, "{rest}\r\n").unwrap(),
                None => write!(
                    out,
                    "-rw-r--r--   1 ana  staff  {:>8} Nov 18 10:{:02} {rest}\r\n",
                    data.len(),
                    data.len() % 60
                )
                .unwrap(),
                Some((sub, _)) => {
                    if !seen.iter().any(|s| s == sub) {
                        seen.push(sub.to_string());
                    }
                }
            }
        }
        for d in &self.dirs {
            if let Some(rest) = d.strip_prefix(&prefix) {
                if !rest.is_empty() && !rest.contains('/') && !seen.iter().any(|s| s == rest) {
                    seen.push(rest.to_string());
                }
            }
        }
        for sub in seen {
            if names_only {
                write!(out, "{sub}\r\n").unwrap();
            } else {
                write!(out, "drwxr-xr-x   2 ana  staff         0 Nov 18 10:00 {sub}\r\n").unwrap();
            }
        }
        out
    }
}

struct FtpThere(Arc<Mutex<FakeFtp>>, &'static str);

impl There for FtpThere {
    fn put(&self, path: &str, data: &[u8]) {
        self.0.lock().unwrap().files.insert(format!("{}/{path}", self.1), data.to_vec());
    }
    fn get(&self, path: &str) -> Option<Vec<u8>> {
        self.0.lock().unwrap().files.get(&format!("{}/{path}", self.1)).cloned()
    }
}

/// Where `arg` leads from `cwd`: an absolute path or one below the folder we are in.
fn resolve(cwd: &str, arg: &str) -> String {
    let mut parts: Vec<&str> =
        if arg.starts_with('/') { vec![] } else { cwd.split('/').filter(|p| !p.is_empty()).collect() };
    for p in arg.split('/').filter(|p| !p.is_empty()) {
        if p == ".." {
            parts.pop();
        } else if p != "." {
            parts.push(p);
        }
    }
    parts.join("/")
}

fn ftp_session(mut control: TcpStream, ftp: &Arc<Mutex<FakeFtp>>) {
    let mut lines = BufReader::new(control.try_clone().unwrap());
    let mut say = |text: &str| {
        let _ = control.write_all(format!("{text}\r\n").as_bytes());
    };
    say("220 a small FTP server for tests");
    let mut user = String::new();
    let mut signed_in = false;
    let mut cwd = String::new();
    let mut data: Option<TcpListener> = None;
    let mut line = String::new();
    loop {
        line.clear();
        if lines.read_line(&mut line).unwrap_or(0) == 0 {
            return;
        }
        let text = line.trim_end_matches(['\r', '\n']).to_string();
        let (verb, arg) = text.split_once(' ').map_or((text.as_str(), ""), |(v, a)| (v, a));
        let verb = verb.to_ascii_uppercase();
        ftp.lock().unwrap().asked.push(if verb == "PASS" { "PASS ***".into() } else { text.clone() });
        if !signed_in && !matches!(verb.as_str(), "USER" | "PASS" | "QUIT" | "FEAT" | "AUTH") {
            say("530 sign in first");
            continue;
        }
        match verb.as_str() {
            "USER" => {
                user = arg.to_string();
                say("331 and the password");
            }
            "PASS" => {
                signed_in = user == "ana" && arg == "s3cret";
                say(if signed_in { "230 in" } else { "530 not you" });
            }
            "PWD" => say(&format!("257 \"/{cwd}\" is where you are")),
            "SYST" => say("215 UNIX Type: L8"),
            "TYPE" => say("200 as you say"),
            "CWD" => {
                let to = resolve(&cwd, arg);
                if ftp.lock().unwrap().has_dir(&to) {
                    cwd = to;
                    say("250 there");
                } else {
                    say("550 no such folder");
                }
            }
            "MKD" => {
                let to = resolve(&cwd, arg);
                ftp.lock().unwrap().dirs.push(to.clone());
                say(&format!("257 \"/{to}\" made"));
            }
            "EPSV" => {
                let listener = TcpListener::bind("127.0.0.1:0").unwrap();
                say(&format!(
                    "229 Entering Extended Passive Mode (|||{}|)",
                    listener.local_addr().unwrap().port()
                ));
                data = Some(listener);
            }
            "PASV" => {
                let listener = TcpListener::bind("127.0.0.1:0").unwrap();
                let port = listener.local_addr().unwrap().port();
                say(&format!("227 Entering Passive Mode (127,0,0,1,{},{})", port / 256, port % 256));
                data = Some(listener);
            }
            "LIST" | "NLST" => {
                let Some(listener) = data.take() else {
                    say("425 no way to send it");
                    continue;
                };
                let dir =
                    if arg.is_empty() || arg.starts_with('-') { cwd.clone() } else { resolve(&cwd, arg) };
                say("150 here it comes");
                let listing = ftp.lock().unwrap().list(&dir, verb == "NLST");
                if let Ok((mut stream, _)) = listener.accept() {
                    let _ = stream.write_all(listing.as_bytes());
                }
                say("226 that is all");
            }
            "SIZE" => match ftp.lock().unwrap().files.get(&resolve(&cwd, arg)) {
                Some(f) => say(&format!("213 {}", f.len())),
                None => say("550 no such file"),
            },
            "RETR" => {
                let found = ftp.lock().unwrap().files.get(&resolve(&cwd, arg)).cloned();
                let (Some(bytes), Some(listener)) = (found, data.take()) else {
                    say("550 no such file");
                    continue;
                };
                say("150 here it comes");
                if let Ok((mut stream, _)) = listener.accept() {
                    let _ = stream.write_all(&bytes);
                }
                say("226 that is all");
            }
            "STOR" => {
                let Some(listener) = data.take() else {
                    say("425 no way to take it");
                    continue;
                };
                say("150 send it");
                let mut bytes = Vec::new();
                if let Ok((mut stream, _)) = listener.accept() {
                    let _ = stream.read_to_end(&mut bytes);
                }
                ftp.lock().unwrap().files.insert(resolve(&cwd, arg), bytes);
                say("226 kept");
            }
            "DELE" => {
                let gone = ftp.lock().unwrap().files.remove(&resolve(&cwd, arg)).is_some();
                say(if gone { "250 gone" } else { "550 no such file" });
            }
            "QUIT" => {
                say("221 bye");
                return;
            }
            _ => say("502 not a thing this server does"),
        }
    }
}

fn serve_ftp(ftp: Arc<Mutex<FakeFtp>>) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue };
            let ftp = ftp.clone();
            std::thread::spawn(move || ftp_session(stream, &ftp));
        }
    });
    port
}

/// True when this computer has the `curl` the app would use; without it there is nothing to try.
fn has_curl() -> bool {
    std::process::Command::new("curl")
        .arg("--version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

#[test]
fn ftp_goes_the_whole_journey_with_the_real_curl() {
    if !has_curl() {
        eprintln!("no curl on this computer: the FTP journey was not tried");
        return;
    }
    let ftp = Arc::new(Mutex::new(FakeFtp::default()));
    let port = serve_ftp(ftp.clone());
    let here = Here::new();
    // A folder that is not there yet: the first sync makes it.
    let mut place = Ftp::new("127.0.0.1", port, "ana", "s3cret", "site/notes", false);
    // Another folder of the same server is left alone.
    ftp.lock().unwrap().files.insert("other/x.self".into(), b"x".to_vec());
    journey(&here, &mut place, &FtpThere(ftp.clone(), "site/notes"));
    assert_eq!(ftp.lock().unwrap().files["other/x.self"], b"x");
    assert!(!here.root.join("other").exists());
    // The password was on no command line: `curl` read it from its standard input. (What
    // the server heard is the proof that it arrived.)
    assert!(ftp.lock().unwrap().asked.iter().any(|a| a == "PASS ***"));
}

#[test]
fn ftp_into_a_folder_that_is_not_there_yet() {
    if !has_curl() {
        return;
    }
    let ftp = Arc::new(Mutex::new(FakeFtp::default()));
    let port = serve_ftp(ftp.clone());
    let here = Here::new();
    here.put("a.self", "# A\n");
    here.put("notes/b.self", "# B\n");
    // Nothing on the server at all: the first sync is a copy of the folder, not an error.
    let mut place = Ftp::new("127.0.0.1", port, "ana", "s3cret", "fresh/place", false);
    let r = here.run(&mut place).unwrap();
    assert_eq!(did(&r), vec![("a.self".into(), What::Uploaded), ("notes/b.self".into(), What::Uploaded)]);
    assert_eq!(ftp.lock().unwrap().files["fresh/place/notes/b.self"], b"# B\n");
    assert_eq!(here.run(&mut place).unwrap().done.len(), 0);
}

// ------------------------------------------------------------------ SFTP, the real protocol

/// The other side of an SFTP place that is a folder of this computer, served by a real
/// `sftp-server`: what a test does there, it does to the folder.
struct FolderThere(PathBuf);

impl There for FolderThere {
    fn put(&self, path: &str, data: &[u8]) {
        let at = self.0.join(path);
        fs::create_dir_all(at.parent().unwrap()).unwrap();
        fs::write(at, data).unwrap();
    }
    fn get(&self, path: &str) -> Option<Vec<u8>> {
        fs::read(self.0.join(path)).ok()
    }
}

/// Git for Windows brings an `sftp-server`; with the system's `sftp` that is the whole
/// protocol with no SSH server to set up. Returns the server program in a form `sftp -D`
/// takes (no space in it), and puts its library folder on this process's path.
#[cfg(windows)]
fn local_sftp_server() -> Option<PathBuf> {
    let git = PathBuf::from(std::env::var("ProgramFiles").ok()?).join("Git");
    let server = git.join("usr").join("lib").join("ssh").join("sftp-server.exe");
    // Looked for, not run: asked for its version where there is no console, `sftp` never ends.
    let has_sftp = std::env::var_os("PATH")
        .is_some_and(|p| std::env::split_paths(&p).any(|dir| dir.join("sftp.exe").is_file()));
    if !server.exists() || !has_sftp {
        return None;
    }
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        let path = std::env::var("PATH").unwrap_or_default();
        // The server program needs the library beside Git's other programs.
        std::env::set_var("PATH", format!("{};{path}", git.join("usr").join("bin").display()));
    });
    // `sftp -D` splits what it is given at spaces: the short name of "Program Files" has none.
    Some(PathBuf::from(server.to_string_lossy().replace("Program Files", "PROGRA~1")))
}

#[cfg(not(windows))]
fn local_sftp_server() -> Option<PathBuf> {
    [
        "/usr/lib/openssh/sftp-server",
        "/usr/libexec/sftp-server",
        "/usr/lib/ssh/sftp-server",
        "/usr/libexec/openssh/sftp-server",
    ]
    .iter()
    .map(PathBuf::from)
    .find(|p| p.exists())
}

/// A folder of this computer as the local `sftp-server` names it.
fn as_the_server_sees(path: &std::path::Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    if cfg!(windows) && text.len() > 2 && text.as_bytes()[1] == b':' {
        format!("/{}{}", text[..1].to_ascii_lowercase(), &text[2..])
    } else {
        text
    }
}

#[test]
fn sftp_goes_the_whole_journey_over_the_real_protocol() {
    let Some(server) = local_sftp_server() else {
        eprintln!("no sftp and sftp-server on this computer: the SFTP journey was not tried");
        return;
    };
    let there = Here::new();
    let here = Here::new();
    // A folder under it that is not there yet: the first sync makes it.
    let root = there.root.join("srv").join("notes");
    let mut place = selfscribe_sync::shell::Sftp::new("unused", 0, "", &as_the_server_sees(&root), None);
    place.direct = Some(server);
    fs::create_dir_all(there.root.join("srv")).unwrap();
    // The first sync into a folder that does not exist: a copy, not an error.
    here.put("first.self", "# F\n");
    let r = here.run(&mut place).unwrap();
    assert_eq!(did(&r), vec![("first.self".into(), What::Uploaded)], "{:?}", r.done);
    assert_eq!(fs::read(root.join("first.self")).unwrap(), b"# F\n");
    // No half-written file is left under its other name.
    assert!(!root.join("first.self.~part").exists());
    fs::remove_file(here.root.join("first.self")).unwrap();
    assert_eq!(did(&here.run(&mut place).unwrap()), vec![("first.self".into(), What::RemovedThere)]);
    journey(&here, &mut place, &FolderThere(root.clone()));
}

#[test]
fn ftp_with_a_wrong_password_says_so_and_a_server_that_is_not_there_is_offline() {
    if !has_curl() {
        return;
    }
    let ftp = Arc::new(Mutex::new(FakeFtp::default()));
    let port = serve_ftp(ftp.clone());
    let here = Here::new();
    here.put("a.self", "# A\n");
    let mut wrong = Ftp::new("127.0.0.1", port, "ana", "not it", "site", false);
    assert!(
        matches!(here.run(&mut wrong), Err(SyncError::Place(PlaceError::Auth(_)))),
        "a wrong password is a sign-in to redo"
    );
    assert!(ftp.lock().unwrap().files.is_empty());
    let nowhere = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let mut away = Ftp::new("127.0.0.1", nowhere, "ana", "s3cret", "site", false);
    assert!(matches!(here.run(&mut away), Err(SyncError::Place(PlaceError::Offline(_)))));
}
