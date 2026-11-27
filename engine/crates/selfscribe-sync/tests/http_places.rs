//! WebDAV and S3 against a small server of each kind, run in this process: listings in
//! pages and folder by folder, folders made on the way, names that need encoding, and a
//! wrong sign-in.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use selfscribe_sync::s3::S3;
use selfscribe_sync::webdav::WebDav;
use selfscribe_sync::{sync, Folder, Options, Place, PlaceError, SyncError, What};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write as _;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Default)]
struct Store {
    files: BTreeMap<String, Vec<u8>>,
    dirs: BTreeSet<String>,
    /// Every request line, to see what was asked.
    asked: Vec<String>,
}

struct Request {
    method: String,
    /// The path, decoded, and the query as written.
    path: String,
    query: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Request {
    fn header(&self, name: &str) -> &str {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map_or("", |(_, v)| v.as_str())
    }
}

fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            out.push(u8::from_str_radix(&text[i + 1..i + 3], 16).unwrap());
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).unwrap()
}

fn read_request(stream: &mut TcpStream) -> Option<Request> {
    let mut data = Vec::new();
    let mut buf = [0u8; 4096];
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
        .filter_map(|l| l.split_once(':').map(|(k, v)| (k.trim().to_string(), v.trim().to_string())))
        .collect();
    let length: usize = headers
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case("content-length"))
        .and_then(|(_, v)| v.parse().ok())
        .unwrap_or(0);
    let mut body = data[head_end + 4..].to_vec();
    while body.len() < length {
        let n = stream.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&buf[..n]);
    }
    let (path, query) = target.split_once('?').map_or((target.as_str(), ""), |(p, q)| (p, q));
    Some(Request { method, path: decode(path), query: query.to_string(), headers, body })
}

fn respond(stream: &mut TcpStream, status: u16, headers: &[(&str, String)], body: &[u8]) {
    let mut head = format!("HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n", body.len());
    for (k, v) in headers {
        write!(head, "{k}: {v}\r\n").unwrap();
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body);
}

/// A server's answer: the status, the headers and the body.
type Answer = (u16, Vec<(&'static str, String)>, Vec<u8>);

/// Serves `handle` on a free port of this computer; returns the port.
fn serve(store: Arc<Mutex<Store>>, handle: fn(&mut Store, &Request) -> Answer) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let Some(req) = read_request(&mut stream) else { continue };
            let (status, headers, body) = {
                let mut s = store.lock().unwrap();
                s.asked.push(format!("{} {}", req.method, req.path));
                handle(&mut s, &req)
            };
            respond(&mut stream, status, &headers, &body);
        }
    });
    port
}

fn etag(data: &[u8]) -> String {
    format!(
        "\"{}-{}\"",
        data.len(),
        data.iter().fold(0u32, |a, b| a.wrapping_mul(31).wrapping_add(u32::from(*b)))
    )
}

fn xml(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;")
}

// ------------------------------------------------------------------ a WebDAV server

fn dav(store: &mut Store, req: &Request) -> Answer {
    // user "ana", password "s3cret".
    if req.header("Authorization") != "Basic YW5hOnMzY3JldA==" {
        return (401, vec![], b"who are you".to_vec());
    }
    let Some(rel) = req.path.strip_prefix("/dav/") else { return (404, vec![], vec![]) };
    let rel = rel.trim_end_matches('/').to_string();
    let parent = rel.rsplit_once('/').map_or("", |(d, _)| d).to_string();
    match req.method.as_str() {
        "PROPFIND" => {
            let is_file = store.files.contains_key(&rel);
            if !rel.is_empty() && !is_file && !store.dirs.contains(&rel) {
                return (404, vec![], vec![]);
            }
            let href = |p: &str, dir: bool| {
                format!(
                    "/dav/{}{}",
                    p.split('/')
                        .map(|s| s.replace(' ', "%20").replace('é', "%C3%A9"))
                        .collect::<Vec<_>>()
                        .join("/"),
                    if dir && !p.is_empty() { "/" } else { "" }
                )
            };
            let mut body = String::from("<?xml version=\"1.0\"?><d:multistatus xmlns:d=\"DAV:\">");
            let file = |p: &str, data: &[u8]| {
                format!("<d:response><d:href>{}</d:href><d:propstat><d:prop><d:resourcetype/><d:getetag>{}</d:getetag><d:getcontentlength>{}</d:getcontentlength></d:prop></d:propstat></d:response>", href(p, false), xml(&etag(data)), data.len())
            };
            let dir = |p: &str| {
                format!("<d:response><d:href>{}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>", href(p, true))
            };
            if is_file {
                body.push_str(&file(&rel, &store.files[&rel]));
            } else {
                body.push_str(&dir(&rel));
                // Depth 1: what is directly in it.
                let inside = |p: &str| p.rsplit_once('/').map_or("", |(d, _)| d) == rel;
                for d in store.dirs.iter().filter(|d| inside(d)) {
                    body.push_str(&dir(d));
                }
                for (p, data) in store.files.iter().filter(|(p, _)| inside(p)) {
                    body.push_str(&file(p, data));
                }
            }
            body.push_str("</d:multistatus>");
            (207, vec![], body.into_bytes())
        }
        "MKCOL" => {
            if store.dirs.contains(&rel) {
                return (405, vec![], vec![]);
            }
            if !parent.is_empty() && !store.dirs.contains(&parent) {
                return (409, vec![], vec![]);
            }
            store.dirs.insert(rel);
            (201, vec![], vec![])
        }
        "PUT" => {
            if !parent.is_empty() && !store.dirs.contains(&parent) {
                return (409, vec![], b"no such folder".to_vec());
            }
            let tag = etag(&req.body);
            store.files.insert(rel, req.body.clone());
            // Like some servers, no ETag on the answer: the client must ask.
            let _ = tag;
            (201, vec![], vec![])
        }
        "GET" => {
            store.files.get(&rel).map_or((404, vec![], vec![]), |d| (200, vec![("ETag", etag(d))], d.clone()))
        }
        "DELETE" => {
            if store.files.remove(&rel).is_some() {
                (204, vec![], vec![])
            } else {
                (404, vec![], vec![])
            }
        }
        _ => (405, vec![], vec![]),
    }
}

// ------------------------------------------------------------------ an S3 server

fn s3(store: &mut Store, req: &Request) -> Answer {
    let auth = req.header("Authorization");
    let signed = auth.starts_with("AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/")
        && auth.contains(
            "/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=",
        )
        && req.header("x-amz-date").len() == 16
        && req.header("x-amz-content-sha256").len() == 64;
    if !signed {
        return (403, vec![], b"<Error><Code>SignatureDoesNotMatch</Code></Error>".to_vec());
    }
    let Some(rest) = req.path.strip_prefix("/docs") else { return (404, vec![], vec![]) };
    let key = rest.trim_start_matches('/').to_string();
    match req.method.as_str() {
        "GET" if key.is_empty() => {
            let get = |name: &str| {
                req.query
                    .split('&')
                    .find_map(|p| p.split_once('=').filter(|(k, _)| *k == name).map(|(_, v)| decode(v)))
                    .unwrap_or_default()
            };
            let prefix = get("prefix");
            let from: usize = get("continuation-token").parse().unwrap_or(0);
            let all: Vec<(&String, &Vec<u8>)> =
                store.files.iter().filter(|(k, _)| k.starts_with(&prefix)).collect();
            // Two to a page, to be asked for the rest.
            let page = &all[from.min(all.len())..(from + 2).min(all.len())];
            let more = from + 2 < all.len();
            let mut body = String::from("<?xml version=\"1.0\"?><ListBucketResult>");
            for (k, data) in page {
                write!(
                    body,
                    "<Contents><Key>{}</Key><ETag>{}</ETag><Size>{}</Size></Contents>",
                    xml(k),
                    xml(&etag(data)),
                    data.len()
                )
                .unwrap();
            }
            write!(body, "<IsTruncated>{more}</IsTruncated>").unwrap();
            if more {
                write!(body, "<NextContinuationToken>{}</NextContinuationToken>", from + 2).unwrap();
            }
            body.push_str("</ListBucketResult>");
            (200, vec![], body.into_bytes())
        }
        "GET" => store
            .files
            .get(&key)
            .map_or((404, vec![], b"<Error><Code>NoSuchKey</Code></Error>".to_vec()), |d| {
                (200, vec![("ETag", etag(d))], d.clone())
            }),
        "PUT" => {
            let tag = etag(&req.body);
            store.files.insert(key, req.body.clone());
            (200, vec![("ETag", tag)], vec![])
        }
        "DELETE" => {
            store.files.remove(&key);
            (204, vec![], vec![])
        }
        _ => (405, vec![], vec![]),
    }
}

// ------------------------------------------------------------------ the tests

static NEXT: AtomicU32 = AtomicU32::new(0);

struct Here {
    root: PathBuf,
}

impl Here {
    fn new() -> Here {
        let root = std::env::temp_dir().join(format!(
            "selfscribe-sync-http-{}-{}",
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
            today: "2026-11-17".into(),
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

/// The same journey through any place: files go up (into folders that are not there yet,
/// under names that need encoding), a file put there by someone else comes down, an edit
/// there comes down, a removal here is followed there.
fn journey(here: &Here, place: &mut dyn Place, store: &Arc<Mutex<Store>>, key: fn(&str) -> String) {
    here.put("a.self", "# A\n");
    here.put("notes/deep/b c.self", "# B\n");
    here.put("notes/é.self", "# E\n");
    store.lock().unwrap().files.insert(key("from there.self"), b"# T\n".to_vec());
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
    assert_eq!(store.lock().unwrap().files[&key("notes/deep/b c.self")], b"# B\n");
    assert_eq!(store.lock().unwrap().files[&key("notes/é.self")], b"# E\n");
    assert_eq!(fs::read_to_string(here.root.join("from there.self")).unwrap(), "# T\n");
    // Nothing changed: nothing is sent, and nothing is read but the listing.
    let before = store.lock().unwrap().asked.len();
    let r = here.run(place).unwrap();
    assert_eq!((r.done.len(), r.same), (0, 4));
    assert!(
        store.lock().unwrap().asked[before..]
            .iter()
            .all(|a| !a.starts_with("PUT") && !a.starts_with("DELETE")),
        "{:?}",
        &store.lock().unwrap().asked[before..]
    );
    // An edit there, a removal here.
    store.lock().unwrap().files.insert(key("a.self"), b"# A, changed there\n".to_vec());
    fs::remove_file(here.root.join("notes/é.self")).unwrap();
    let r = here.run(place).unwrap();
    assert_eq!(
        did(&r),
        vec![("a.self".into(), What::Downloaded), ("notes/é.self".into(), What::RemovedThere)]
    );
    assert_eq!(fs::read_to_string(here.root.join("a.self")).unwrap(), "# A, changed there\n");
    assert!(!store.lock().unwrap().files.contains_key(&key("notes/é.self")));
    assert_eq!(here.run(place).unwrap().done.len(), 0);
}

#[test]
fn webdav_goes_the_whole_journey() {
    let store = Arc::new(Mutex::new(Store::default()));
    let port = serve(store.clone(), dav);
    let here = Here::new();
    let mut place = WebDav::new(&format!("http://127.0.0.1:{port}/dav"), "ana", "s3cret");
    journey(&here, &mut place, &store, std::string::ToString::to_string);
    // The folders were made on the way, outermost first.
    let asked = store.lock().unwrap().asked.clone();
    let made: Vec<&String> = asked.iter().filter(|a| a.starts_with("MKCOL")).collect();
    assert_eq!(made, vec!["MKCOL /dav/notes/", "MKCOL /dav/notes/deep/"]);
}

#[test]
fn webdav_with_a_wrong_password_says_so_and_changes_nothing() {
    let store = Arc::new(Mutex::new(Store::default()));
    let port = serve(store.clone(), dav);
    let here = Here::new();
    here.put("a.self", "# A\n");
    let mut place = WebDav::new(&format!("http://127.0.0.1:{port}/dav/"), "ana", "wrong");
    match here.run(&mut place) {
        Err(SyncError::Place(PlaceError::Auth(m))) => assert!(m.contains("status 401"), "{m}"),
        other => panic!("{other:?}"),
    }
    assert!(store.lock().unwrap().files.is_empty());
}

#[test]
fn s3_goes_the_whole_journey_under_a_prefix_and_through_pages() {
    let store = Arc::new(Mutex::new(Store::default()));
    let port = serve(store.clone(), s3);
    // Another folder of the same bucket is left alone.
    store.lock().unwrap().files.insert("other/x.self".into(), b"x".to_vec());
    let here = Here::new();
    let mut place =
        S3::new(&format!("http://127.0.0.1:{port}"), "", "docs", "team/notes/", "AKIDEXAMPLE", "secret");
    journey(&here, &mut place, &store, |p| format!("team/notes/{p}"));
    assert_eq!(store.lock().unwrap().files["other/x.self"], b"x");
    assert!(!here.root.join("other").exists());
    // Two to a page: once there were more than two files, each run asked for a second page.
    let lists = store.lock().unwrap().asked.iter().filter(|a| *a == "GET /docs").count();
    assert_eq!(lists, 7, "one page for the first run, two for each of the three after");
}

#[test]
fn s3_with_a_wrong_key_says_so() {
    let store = Arc::new(Mutex::new(Store::default()));
    let port = serve(store.clone(), s3);
    let here = Here::new();
    let mut place = S3::new(&format!("http://127.0.0.1:{port}"), "auto", "docs", "", "SOMEONEELSE", "secret");
    assert!(matches!(here.run(&mut place), Err(SyncError::Place(PlaceError::Auth(_)))));
}

#[test]
fn a_server_that_is_not_there_is_offline_not_broken() {
    let here = Here::new();
    // A port nothing listens on.
    let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let mut place = WebDav::new(&format!("http://127.0.0.1:{port}/dav/"), "", "");
    assert!(matches!(here.run(&mut place), Err(SyncError::Place(PlaceError::Offline(_)))));
}
