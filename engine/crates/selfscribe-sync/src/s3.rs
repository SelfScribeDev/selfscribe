//! An S3-compatible place: Amazon S3, Cloudflare R2, Backblaze B2, MinIO, Wasabi. Requests
//! are signed with AWS Signature Version 4 and sent path-style, which every one of them takes.

use crate::http::{elements, encode, expect, send, text};
use crate::place::{Entry, Place, PlaceError};
use crate::run::hash_of;
use hmac::{Hmac, Mac};
use sha2::Sha256;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct S3 {
    /// `https://ACCOUNT.r2.cloudflarestorage.com`, `https://s3.eu-west-1.amazonaws.com`, …
    endpoint: String,
    region: String,
    bucket: String,
    /// A folder inside the bucket, with no `/` at either end; empty for the whole bucket.
    prefix: String,
    key: String,
    secret: String,
}

fn hmac(key: &[u8], data: &str) -> Vec<u8> {
    // HMAC takes a key of any length: this cannot fail.
    let Ok(mut mac) = <Hmac<Sha256> as Mac>::new_from_slice(key) else { return Vec::new() };
    mac.update(data.as_bytes());
    mac.finalize().into_bytes().to_vec()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::new(), |mut s, b| {
        use std::fmt::Write as _;
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// `YYYYMMDD` and `YYYYMMDDTHHMMSSZ` for a time in seconds since 1970, in UTC.
pub fn stamps(secs: u64) -> (String, String) {
    let days = (secs / 86_400) as i64;
    let rest = secs % 86_400;
    // Days to a civil date (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    let date = format!("{y:04}{m:02}{d:02}");
    let time = format!("{date}T{:02}{:02}{:02}Z", rest / 3600, rest % 3600 / 60, rest % 60);
    (date, time)
}

impl S3 {
    pub fn new(endpoint: &str, region: &str, bucket: &str, prefix: &str, key: &str, secret: &str) -> S3 {
        S3 {
            endpoint: endpoint.trim_end_matches('/').to_string(),
            region: if region.is_empty() { "auto".into() } else { region.to_string() },
            bucket: bucket.to_string(),
            prefix: prefix.trim_matches('/').to_string(),
            key: key.to_string(),
            secret: secret.to_string(),
        }
    }

    fn object(&self, path: &str) -> String {
        if self.prefix.is_empty() {
            path.to_string()
        } else {
            format!("{}/{path}", self.prefix)
        }
    }

    /// One signed request. `object` is a key in the bucket (empty: the bucket itself);
    /// `query` is the query's pairs, which are sorted and encoded here.
    fn ask(
        &self,
        method: &str,
        object: &str,
        query: &[(&str, &str)],
        body: Option<&[u8]>,
    ) -> Result<crate::http::Answer, PlaceError> {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let (date, time) = stamps(now);
        let host = self.endpoint.split_once("://").map_or(self.endpoint.as_str(), |(_, h)| h);
        let uri = if object.is_empty() {
            format!("/{}", encode(&self.bucket))
        } else {
            format!(
                "/{}/{}",
                encode(&self.bucket),
                object.split('/').map(encode).collect::<Vec<_>>().join("/")
            )
        };
        let mut pairs: Vec<(String, String)> = query.iter().map(|(k, v)| (encode(k), encode(v))).collect();
        pairs.sort();
        let query_text = pairs.iter().map(|(k, v)| format!("{k}={v}")).collect::<Vec<_>>().join("&");
        let payload = hash_of(body.unwrap_or(&[]));
        let canonical = format!("{method}\n{uri}\n{query_text}\nhost:{host}\nx-amz-content-sha256:{payload}\nx-amz-date:{time}\n\nhost;x-amz-content-sha256;x-amz-date\n{payload}");
        let scope = format!("{date}/{}/s3/aws4_request", self.region);
        let to_sign = format!("AWS4-HMAC-SHA256\n{time}\n{scope}\n{}", hash_of(canonical.as_bytes()));
        let mut k = hmac(format!("AWS4{}", self.secret).as_bytes(), &date);
        for part in [self.region.as_str(), "s3", "aws4_request"] {
            k = hmac(&k, part);
        }
        let signature = hex(&hmac(&k, &to_sign));
        let auth = format!("AWS4-HMAC-SHA256 Credential={}/{scope}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature={signature}", self.key);
        let url = if query_text.is_empty() {
            format!("{}{uri}", self.endpoint)
        } else {
            format!("{}{uri}?{query_text}", self.endpoint)
        };
        send(
            method,
            &url,
            &[("Authorization", &auth), ("x-amz-content-sha256", &payload), ("x-amz-date", &time)],
            body,
        )
    }
}

impl Place for S3 {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        let under = if self.prefix.is_empty() { String::new() } else { format!("{}/", self.prefix) };
        let mut out = Vec::new();
        let mut token: Option<String> = None;
        loop {
            let mut query = vec![("list-type", "2"), ("prefix", under.as_str())];
            if let Some(t) = &token {
                query.push(("continuation-token", t.as_str()));
            }
            let answer = expect(self.ask("GET", "", &query, None)?, &[200], "listing the bucket")?;
            let xml = String::from_utf8_lossy(&answer.body);
            for item in elements(&xml, "Contents") {
                let Some(key) = text(item, "Key") else { continue };
                let Some(path) = key.strip_prefix(under.as_str()) else { continue };
                // A key ending in `/` is a folder some tools leave behind.
                if path.is_empty() || path.ends_with('/') {
                    continue;
                }
                let size = text(item, "Size").and_then(|s| s.parse().ok()).unwrap_or(0);
                out.push(Entry { path: path.to_string(), size, tag: text(item, "ETag").unwrap_or_default() });
            }
            token = text(&xml, "NextContinuationToken").filter(|t| !t.is_empty());
            if text(&xml, "IsTruncated").as_deref() != Some("true") || token.is_none() {
                return Ok(out);
            }
        }
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        Ok(expect(self.ask("GET", &self.object(path), &[], None)?, &[200], path)?.body)
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        let answer = expect(self.ask("PUT", &self.object(path), &[], Some(data))?, &[200, 201, 204], path)?;
        Ok(Entry {
            path: path.to_string(),
            size: data.len() as u64,
            tag: answer.header("etag").unwrap_or("").to_string(),
        })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        expect(self.ask("DELETE", &self.object(path), &[], None)?, &[200, 204, 404], path).map(|_| ())
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn dates_are_utc() {
        assert_eq!(stamps(0), ("19700101".into(), "19700101T000000Z".into()));
        assert_eq!(stamps(1_369_353_600), ("20130524".into(), "20130524T000000Z".into()));
        assert_eq!(stamps(1_795_000_000).0, "20261118");
        assert_eq!(stamps(951_782_399).1, "20000228T235959Z");
        assert_eq!(stamps(951_868_800).0, "20000301");
    }

    #[test]
    fn the_signing_key_is_the_one_in_amazons_own_example() {
        // docs.aws.amazon.com, "Examples of how to derive a signing key for Signature Version 4".
        let mut k = hmac(b"AWS4wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", "20120215");
        for part in ["us-east-1", "iam", "aws4_request"] {
            k = hmac(&k, part);
        }
        assert_eq!(hex(&k), "f4780e2d9f65fa895f9c67b32ce1baf0b0d8a43505a000a1a9e090d414db404d");
    }
}
