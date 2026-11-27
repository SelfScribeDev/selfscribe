//! Just enough of the Chrome DevTools protocol to print a page: a WebSocket (RFC 6455) to the
//! headless browser on 127.0.0.1, one JSON call at a time. Written here so the tool keeps no
//! dependencies; events and answers to other calls are read and skipped.

use std::io::{Read as _, Write as _};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::time::{Duration, Instant};

use selfscribe_core::json::push_str;

use crate::json_in::{self, Value};

/// A frame's kind (RFC 6455 §5.2).
const TEXT: u8 = 0x1;
const CONTINUATION: u8 = 0x0;
const BINARY: u8 = 0x2;
const CLOSE: u8 = 0x8;
const PING: u8 = 0x9;
const PONG: u8 = 0xA;

/// One frame, encoded as a client sends it: final, masked with `mask`.
pub fn encode_frame(opcode: u8, payload: &[u8], mask: [u8; 4]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(payload.len() + 14);
    frame.push(0x80 | opcode);
    let len = payload.len();
    if len < 126 {
        frame.push(0x80 | len as u8);
    } else if len <= 0xFFFF {
        frame.push(0x80 | 0x7E);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(0x80 | 0x7F);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(&mask);
    frame.extend(payload.iter().zip(mask.iter().cycle()).map(|(b, m)| b ^ m));
    frame
}

/// A frame read from the start of `buf`: `(final, opcode, payload, bytes used)`, or `None` until
/// the whole frame is there.
pub fn decode_frame(buf: &[u8]) -> Option<(bool, u8, Vec<u8>, usize)> {
    let b0 = *buf.first()?;
    let b1 = *buf.get(1)?;
    let (len, mut at) = match b1 & 0x7F {
        126 => (u16::from_be_bytes([*buf.get(2)?, *buf.get(3)?]) as usize, 4),
        127 => {
            let bytes: [u8; 8] = buf.get(2..10)?.try_into().ok()?;
            (usize::try_from(u64::from_be_bytes(bytes)).ok()?, 10)
        }
        n => (n as usize, 2),
    };
    let mask: Option<[u8; 4]> = if b1 & 0x80 != 0 {
        let m = buf.get(at..at + 4)?.try_into().ok()?;
        at += 4;
        Some(m)
    } else {
        None
    };
    let end = at.checked_add(len)?;
    let mut payload = buf.get(at..end)?.to_vec();
    if let Some(m) = mask {
        for (b, k) in payload.iter_mut().zip(m.iter().cycle()) {
            *b ^= k;
        }
    }
    Some((b0 & 0x80 != 0, b0 & 0x0F, payload, end))
}

/// A mask for a frame. Only a proxy between client and server reads it (RFC 6455 §10.3), and
/// there is none on 127.0.0.1, so the clock is random enough.
fn mask() -> [u8; 4] {
    let nanos =
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.subsec_nanos());
    nanos.to_le_bytes()
}

/// A connection to the browser.
pub struct Connection {
    stream: TcpStream,
    /// What has arrived and is not read yet.
    buf: Vec<u8>,
    /// Where each read lands before it joins `buf`.
    chunk: Vec<u8>,
    next_id: u64,
}

impl Connection {
    /// Opens the WebSocket at `path` (`/devtools/browser/…`) on 127.0.0.1:`port`.
    pub fn open(port: u16, path: &str, timeout: Duration) -> Result<Self, String> {
        let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
        let mut stream =
            TcpStream::connect_timeout(&addr, timeout).map_err(|e| format!("cannot connect: {e}"))?;
        let _ = stream.set_nodelay(true);
        let request = format!(
            "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
             Sec-WebSocket-Key: c2VsZnNjcmliZSBwcmludHM=\r\nSec-WebSocket-Version: 13\r\n\r\n"
        );
        stream.write_all(request.as_bytes()).map_err(|e| format!("cannot write: {e}"))?;
        let mut conn = Connection { stream, buf: Vec::new(), chunk: vec![0; 64 * 1024], next_id: 0 };
        let deadline = Instant::now() + timeout;
        let end = loop {
            if let Some(i) = conn.buf.windows(4).position(|w| w == b"\r\n\r\n") {
                break i + 4;
            }
            conn.more(deadline)?;
        };
        let head = String::from_utf8_lossy(conn.buf.get(..end).unwrap_or_default()).into_owned();
        if !head.lines().next().is_some_and(|l| l.contains(" 101 ")) {
            return Err(format!("the browser refused the connection: {}", head.lines().next().unwrap_or("")));
        }
        conn.buf.drain(..end);
        Ok(conn)
    }

    /// Reads what has arrived into the buffer, waiting until `deadline` at most.
    fn more(&mut self, deadline: Instant) -> Result<(), String> {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err("the browser did not answer in time".into());
        }
        let _ = self.stream.set_read_timeout(Some(left.max(Duration::from_millis(1))));
        match self.stream.read(&mut self.chunk) {
            Ok(0) => Err("the browser closed the connection".into()),
            Ok(n) => {
                self.buf.extend_from_slice(self.chunk.get(..n).unwrap_or_default());
                Ok(())
            }
            Err(e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {
                Ok(())
            }
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => Ok(()),
            Err(e) => Err(format!("cannot read from the browser: {e}")),
        }
    }

    fn send(&mut self, opcode: u8, payload: &[u8]) -> Result<(), String> {
        self.stream
            .write_all(&encode_frame(opcode, payload, mask()))
            .map_err(|e| format!("cannot write to the browser: {e}"))
    }

    /// The next whole message (pings are answered on the way).
    fn message(&mut self, deadline: Instant) -> Result<String, String> {
        let mut message = Vec::new();
        loop {
            let Some((fin, opcode, payload, used)) = decode_frame(&self.buf) else {
                self.more(deadline)?;
                continue;
            };
            self.buf.drain(..used);
            match opcode {
                TEXT | BINARY | CONTINUATION => {
                    message.extend_from_slice(&payload);
                    if fin {
                        return String::from_utf8(message)
                            .map_err(|_| "the browser sent text that is not UTF-8".into());
                    }
                }
                CLOSE => return Err("the browser closed the connection".into()),
                PING => self.send(PONG, &payload)?,
                _ => {}
            }
        }
    }

    /// Calls `method` with `params` (a JSON object), in `session` when given, and returns its
    /// `result`, or the browser's error message.
    pub fn call(
        &mut self,
        session: Option<&str>,
        method: &str,
        params: &str,
        deadline: Instant,
    ) -> Result<Value, String> {
        self.next_id += 1;
        let id = self.next_id.to_string();
        let mut msg = format!("{{\"id\":{id},");
        if let Some(s) = session {
            msg.push_str("\"sessionId\":");
            push_str(&mut msg, s);
            msg.push(',');
        }
        msg.push_str("\"method\":");
        push_str(&mut msg, method);
        msg.push_str(",\"params\":");
        msg.push_str(params);
        msg.push('}');
        self.send(TEXT, msg.as_bytes())?;
        loop {
            let text = self.message(deadline)?;
            // Events have no id; answers to other calls have another.
            let Ok(value) = json_in::parse(&text) else { continue };
            if !matches!(value.get("id"), Some(Value::Num(n)) if *n == id) {
                continue;
            }
            if let Some(err) = value.get("error") {
                let m = err.get("message").and_then(Value::as_str).unwrap_or("unknown error");
                return Err(format!("{method}: {m}"));
            }
            return Ok(take(value, "result").unwrap_or(Value::Null));
        }
    }
}

/// The member `key` of an object, moved out of it.
pub fn take(value: Value, key: &str) -> Option<Value> {
    match value {
        Value::Obj(members) => members.into_iter().rev().find(|(k, _)| k == key).map(|(_, v)| v),
        _ => None,
    }
}

/// Base64 (the standard alphabet, padding optional, whitespace skipped), or `None` for anything else.
pub fn base64_decode(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let mut acc: u32 = 0;
    let mut bits = 0;
    for c in text.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            // Padding ends a group of four: what is left over of it is not data.
            b'=' => {
                acc = 0;
                bits = 0;
                continue;
            }
            b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return None,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_round_trip_at_every_length_form() {
        for len in [0usize, 5, 125, 126, 300, 65535, 65536, 200_000] {
            let payload: Vec<u8> = (0..len).map(|i| (i % 251) as u8).collect();
            let frame = encode_frame(TEXT, &payload, [1, 2, 3, 4]);
            let (fin, op, back, used) = decode_frame(&frame).unwrap();
            assert!(fin);
            assert_eq!((op, used), (TEXT, frame.len()));
            assert_eq!(back, payload, "{len}");
            // Not all there yet: nothing.
            assert!(decode_frame(&frame[..frame.len() - 1]).is_none() || len == 0);
        }
        // A server's frame is not masked; a second frame after it is left in the buffer.
        let mut buf = vec![0x81, 3, b'a', b'b', b'c'];
        buf.extend_from_slice(&[0x80, 1, b'd']);
        let (fin, op, payload, used) = decode_frame(&buf).unwrap();
        assert_eq!((fin, op, payload.as_slice(), used), (true, TEXT, b"abc".as_slice(), 5));
        let (_, op, payload, _) = decode_frame(&buf[used..]).unwrap();
        assert_eq!((op, payload.as_slice()), (CONTINUATION, b"d".as_slice()));
        assert!(decode_frame(&[0x81]).is_none());
    }

    #[test]
    fn base64() {
        assert_eq!(base64_decode("JVBERi0xLjQ=").unwrap(), b"%PDF-1.4");
        assert_eq!(base64_decode("aGVsbG8gd29ybGQ").unwrap(), b"hello world");
        assert_eq!(base64_decode("YQ==\nYg==").unwrap(), b"ab");
        assert_eq!(base64_decode("").unwrap(), b"");
        assert!(base64_decode("not*base64").is_none());
    }

    #[test]
    fn take_moves_a_member_out() {
        let v = json_in::parse(r#"{"id":3,"result":{"data":"QQ=="}}"#).unwrap();
        let result = take(v, "result").unwrap();
        assert_eq!(result.get("data").and_then(Value::as_str), Some("QQ=="));
        assert!(take(Value::Null, "x").is_none());
    }
}
