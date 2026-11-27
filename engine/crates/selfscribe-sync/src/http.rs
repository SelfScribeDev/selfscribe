//! What the HTTP places share: one request with its answer read whole, an answer's status
//! turned into what the engine can act on, percent-encoding, and a reader for the little XML
//! that WebDAV and S3 speak.

use crate::place::PlaceError;
use std::io::Read as _;
use std::time::Duration;

/// An answer: its status, the headers asked for, and its body.
pub struct Answer {
    pub status: u16,
    pub body: Vec<u8>,
    headers: Vec<(String, String)>,
}

impl Answer {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

/// At most this much of one file is read into memory: a place is for documents.
const MAX_BODY: u64 = 512 * 1024 * 1024;

/// Sends one request. A status is an answer, not an error: the caller says which ones it
/// takes (`expect`). Only a place that could not be reached is an error here.
pub fn send(
    method: &str,
    url: &str,
    headers: &[(&str, &str)],
    body: Option<&[u8]>,
) -> Result<Answer, PlaceError> {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(120))
        .timeout_write(Duration::from_secs(120))
        .redirects(0)
        .build();
    let mut req = agent.request(method, url);
    for (k, v) in headers {
        req = req.set(k, v);
    }
    let result = match body {
        Some(data) => req.send_bytes(data),
        None => req.call(),
    };
    let resp = match result {
        Ok(r) | Err(ureq::Error::Status(_, r)) => r,
        Err(ureq::Error::Transport(t)) => return Err(PlaceError::Offline(t.to_string())),
    };
    let status = resp.status();
    let headers = ["etag", "last-modified", "content-length", "location", "www-authenticate"]
        .iter()
        .filter_map(|h| resp.header(h).map(|v| ((*h).to_string(), v.to_string())))
        .collect();
    let mut body = Vec::new();
    resp.into_reader()
        .take(MAX_BODY)
        .read_to_end(&mut body)
        .map_err(|e| PlaceError::Offline(e.to_string()))?;
    Ok(Answer { status, body, headers })
}

/// Turns an answer whose status is not one of `ok` into the engine's kind of error.
pub fn expect(answer: Answer, ok: &[u16], what: &str) -> Result<Answer, PlaceError> {
    if ok.contains(&answer.status) {
        return Ok(answer);
    }
    let said: String =
        String::from_utf8_lossy(&answer.body).chars().filter(|c| !c.is_control()).take(160).collect();
    let detail = if said.trim().is_empty() {
        format!("{what}: status {}", answer.status)
    } else {
        format!("{what}: status {} ({})", answer.status, said.trim())
    };
    Err(match answer.status {
        401 | 403 => PlaceError::Auth(detail),
        404 | 410 => PlaceError::NotFound(what.to_string()),
        408 | 425 | 429 | 500 | 502 | 503 | 504 => PlaceError::Offline(detail),
        _ => PlaceError::Other(detail),
    })
}

/// Percent-encodes one part of a path (or one value of a query): letters, digits and
/// `-._~` stay, everything else is `%XX` of its UTF-8.
pub fn encode(part: &str) -> String {
    let mut out = String::with_capacity(part.len());
    for b in part.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~') {
            out.push(b as char);
        } else {
            use std::fmt::Write as _;
            let _ = write!(out, "%{b:02X}");
        }
    }
    out
}

/// A relative path with each of its parts percent-encoded.
pub fn encode_path(path: &str) -> String {
    path.split('/').map(encode).collect::<Vec<_>>().join("/")
}

/// Undoes percent-encoding; what is not valid UTF-8 afterwards is `None`.
pub fn decode(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while let Some(&b) = bytes.get(i) {
        if b == b'%' {
            let hex = text.get(i + 1..i + 3)?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// The text of the entities XML allows in content.
fn unescape(text: &str) -> String {
    if !text.contains('&') {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(rest.get(..at).unwrap_or(""));
        let tail = rest.get(at..).unwrap_or("");
        let end = tail.find(';').filter(|e| *e <= 10);
        let entity = end.and_then(|e| tail.get(1..e));
        let known = match entity {
            Some("amp") => Some('&'),
            Some("lt") => Some('<'),
            Some("gt") => Some('>'),
            Some("quot") => Some('"'),
            Some("apos") => Some('\''),
            Some(n) if n.starts_with("#x") => {
                n.get(2..).and_then(|h| u32::from_str_radix(h, 16).ok()).and_then(char::from_u32)
            }
            Some(n) if n.starts_with('#') => {
                n.get(1..).and_then(|d| d.parse::<u32>().ok()).and_then(char::from_u32)
            }
            _ => None,
        };
        if let (Some(c), Some(e)) = (known, end) {
            out.push(c);
            rest = tail.get(e + 1..).unwrap_or("");
        } else {
            out.push('&');
            rest = tail.get(1..).unwrap_or("");
        }
    }
    out.push_str(rest);
    out
}

/// The name of the tag that starts at `<` in `xml[at..]`, without its prefix, and where the
/// tag ends; `None` for a comment, a declaration or a closing tag.
fn open_tag(xml: &str, at: usize) -> Option<(&str, usize, bool)> {
    let rest = xml.get(at + 1..)?;
    if rest.starts_with('/') || rest.starts_with('?') || rest.starts_with('!') {
        return None;
    }
    let end = rest.find('>')?;
    let inside = rest.get(..end)?;
    let name = inside.split(|c: char| c.is_whitespace() || c == '/').next()?;
    let local = name.rsplit(':').next()?;
    Some((local, at + 1 + end + 1, inside.ends_with('/')))
}

/// The contents of every element called `name` (whatever its prefix), in order. Elements of
/// that name inside one another are not expected in what WebDAV and S3 send.
pub fn elements<'a>(xml: &'a str, name: &str) -> Vec<&'a str> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(found) = xml.get(at..).and_then(|r| r.find('<')) {
        let start = at + found;
        match open_tag(xml, start) {
            Some((local, after, empty)) if local == name => {
                if empty {
                    out.push("");
                    at = after;
                    continue;
                }
                // The closing tag of the same local name.
                let mut scan = after;
                let mut close = None;
                while let Some(c) = xml.get(scan..).and_then(|r| r.find("</")) {
                    let tag_at = scan + c;
                    let rest = xml.get(tag_at + 2..).unwrap_or("");
                    let end = rest.find('>').unwrap_or(rest.len());
                    let local = rest.get(..end).unwrap_or("").trim().rsplit(':').next().unwrap_or("");
                    if local == name {
                        close = Some((tag_at, tag_at + 2 + end + 1));
                        break;
                    }
                    scan = tag_at + 2;
                }
                match close {
                    Some((content_end, next)) => {
                        out.push(xml.get(after..content_end).unwrap_or(""));
                        at = next;
                    }
                    None => break,
                }
            }
            Some((_, after, _)) => at = after,
            None => at = start + 1,
        }
    }
    out
}

/// The text of the first element called `name`, with its entities read.
pub fn text(xml: &str, name: &str) -> Option<String> {
    let content = elements(xml, name).into_iter().next()?;
    let content = content.strip_prefix("<![CDATA[").and_then(|c| c.strip_suffix("]]>")).unwrap_or(content);
    Some(unescape(content.trim()))
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn paths_are_encoded_part_by_part_and_read_back() {
        assert_eq!(encode_path("notes/a b/é&c.self"), "notes/a%20b/%C3%A9%26c.self");
        assert_eq!(decode("notes/a%20b/%C3%A9%26c.self").unwrap(), "notes/a b/é&c.self");
        assert_eq!(decode("%zz"), None);
    }

    #[test]
    fn the_xml_of_a_listing_is_read_by_local_name() {
        let xml = r#"<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/a%20b.self</d:href><d:propstat><d:prop><d:getetag>&quot;abc&quot;</d:getetag><d:resourcetype/></d:prop></d:propstat></d:response><D:response><D:href>/dav/notes/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response></d:multistatus>"#;
        let all = elements(xml, "response");
        assert_eq!(all.len(), 2);
        assert_eq!(text(all[0], "href").unwrap(), "/dav/a%20b.self");
        assert_eq!(text(all[0], "getetag").unwrap(), "\"abc\"");
        assert_eq!(elements(all[0], "collection").len(), 0);
        assert_eq!(elements(all[1], "collection").len(), 1);
        assert_eq!(text("<Key>a &amp; b &#233;</Key>", "Key").unwrap(), "a & b é");
    }
}
