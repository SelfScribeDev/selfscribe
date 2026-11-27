//! A sealed place (D181): any place, holding only what it cannot read. Every file is
//! encrypted on this computer before it leaves, and so is its name; the place sees a flat
//! folder of files with unreadable names and contents.
//!
//! The scheme is encrypt-then-MAC with standard parts:
//! - **Keys**: PBKDF2-HMAC-SHA-256 of the passphrase with a random salt (kept, unsealed, in
//!   the place's `selfscribe-seal.json` with the number of rounds) gives 96 bytes: a key for
//!   contents, one for the MAC, one for names.
//! - **A file**: `SSEAL1`, a random 16-byte nonce, the content under AES-256 in counter
//!   mode, then HMAC-SHA-256 of all of that. The MAC is checked before anything is decrypted.
//! - **A name**: the whole relative path under AES-256 in counter mode, with the first 16
//!   bytes of HMAC-SHA-256(name key, path) as its nonce. The same path always seals to the
//!   same name (so a listing reads back), and that nonce is also the check when it is read.
//!
//! What a sealed place still shows: how many files there are, about how long each is, and
//! when each changes.

use crate::place::{safe_path, Entry, Place, PlaceError};
use aes::cipher::{generic_array::GenericArray, BlockEncrypt, KeyInit};
use aes::Aes256;
use base64::Engine as _;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

const MAGIC: &[u8; 6] = b"SSEAL1";
const SEAL_FILE: &str = "selfscribe-seal.json";
/// What a new seal is made with (OWASP's figure for PBKDF2-HMAC-SHA-256, as the app's
/// secret blocks use).
pub const ROUNDS: u32 = 600_000;

/// What the place keeps in the open, so the keys can be made again from the passphrase.
#[derive(Serialize, Deserialize)]
struct Seal {
    version: u32,
    kdf: String,
    rounds: u32,
    /// Base64 of 16 random bytes.
    salt: String,
    /// HMAC of a fixed word under the MAC key: a wrong passphrase is told at once.
    check: String,
}

fn mac(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    let mut out = [0u8; 32];
    // HMAC takes a key of any length: this cannot fail.
    if let Ok(mut m) = <Hmac<Sha256> as Mac>::new_from_slice(key) {
        for p in parts {
            m.update(p);
        }
        out.copy_from_slice(&m.finalize().into_bytes());
    }
    out
}

/// True when `tag` is the MAC of `parts`, compared without telling how much of it matched.
fn mac_is(key: &[u8], parts: &[&[u8]], tag: &[u8]) -> bool {
    let Ok(mut m) = <Hmac<Sha256> as Mac>::new_from_slice(key) else { return false };
    for p in parts {
        m.update(p);
    }
    m.verify_slice(tag).is_ok()
}

/// PBKDF2-HMAC-SHA-256 (RFC 8018).
pub fn pbkdf2(passphrase: &[u8], salt: &[u8], rounds: u32, out: &mut [u8]) {
    for (i, chunk) in out.chunks_mut(32).enumerate() {
        let index = (i as u32 + 1).to_be_bytes();
        let mut u = mac(passphrase, &[salt, &index]);
        let mut t = u;
        for _ in 1..rounds {
            u = mac(passphrase, &[&u]);
            for (a, b) in t.iter_mut().zip(u) {
                *a ^= b;
            }
        }
        for (o, v) in chunk.iter_mut().zip(t) {
            *o = v;
        }
    }
}

/// AES-256 in counter mode (NIST SP 800-38A): `data` is encrypted or decrypted in place.
/// The counter is the 16-byte nonce, counted up as one big number.
pub fn ctr(key: &[u8; 32], nonce: &[u8; 16], data: &mut [u8]) {
    let cipher = Aes256::new(GenericArray::from_slice(key));
    let mut counter = *nonce;
    for chunk in data.chunks_mut(16) {
        let mut block = GenericArray::clone_from_slice(&counter);
        cipher.encrypt_block(&mut block);
        for (d, k) in chunk.iter_mut().zip(block) {
            *d ^= k;
        }
        for byte in counter.iter_mut().rev() {
            *byte = byte.wrapping_add(1);
            if *byte != 0 {
                break;
            }
        }
    }
}

struct Keys {
    content: [u8; 32],
    mac: [u8; 32],
    name: [u8; 32],
}

impl Keys {
    fn from(passphrase: &str, salt: &[u8], rounds: u32) -> Keys {
        let mut all = [0u8; 96];
        pbkdf2(passphrase.as_bytes(), salt, rounds, &mut all);
        let mut k = Keys { content: [0; 32], mac: [0; 32], name: [0; 32] };
        k.content.copy_from_slice(all.get(..32).unwrap_or(&[0; 32]));
        k.mac.copy_from_slice(all.get(32..64).unwrap_or(&[0; 32]));
        k.name.copy_from_slice(all.get(64..).unwrap_or(&[0; 32]));
        k
    }
}

/// A place that holds everything sealed under a passphrase.
pub struct Sealed {
    inner: Box<dyn Place>,
    keys: Keys,
}

const NAMES: base64::engine::GeneralPurpose = base64::engine::general_purpose::URL_SAFE_NO_PAD;
const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

impl Sealed {
    /// Opens `inner` sealed under `passphrase`. A place never sealed before gets a new seal
    /// (made with `rounds` rounds); one sealed before is opened with its own, and a wrong
    /// passphrase is `PlaceError::Auth`.
    pub fn open(mut inner: Box<dyn Place>, passphrase: &str, rounds: u32) -> Result<Sealed, PlaceError> {
        if passphrase.is_empty() {
            return Err(PlaceError::Auth("a sealed place needs a passphrase".into()));
        }
        let seal = match inner.read(SEAL_FILE) {
            Ok(data) => Some(
                serde_json::from_slice::<Seal>(&data)
                    .map_err(|e| PlaceError::Other(format!("{SEAL_FILE} does not read: {e}")))?,
            ),
            Err(PlaceError::NotFound(_)) => None,
            Err(e) => return Err(e),
        };
        if let Some(seal) = seal {
            if seal.version != 1
                || seal.kdf != "pbkdf2-sha256"
                || seal.rounds == 0
                || seal.rounds > 50_000_000
            {
                return Err(PlaceError::Other(format!(
                    "{SEAL_FILE} is of a kind this version does not know"
                )));
            }
            let salt = B64
                .decode(&seal.salt)
                .map_err(|_| PlaceError::Other(format!("{SEAL_FILE} does not read")))?;
            let keys = Keys::from(passphrase, &salt, seal.rounds);
            let check = B64.decode(&seal.check).unwrap_or_default();
            if !mac_is(&keys.mac, &[b"selfscribe-seal-check"], &check) {
                return Err(PlaceError::Auth("that is not the passphrase this place was sealed with".into()));
            }
            Ok(Sealed { inner, keys })
        } else {
            // Sealing a place that already holds files in the open would hide them from
            // every later listing: said, not done.
            if inner.list()?.iter().any(|e| e.path != SEAL_FILE) {
                return Err(PlaceError::Other(
                    "the place already holds files that are not sealed: seal an empty one".into(),
                ));
            }
            let mut salt = [0u8; 16];
            getrandom::getrandom(&mut salt)
                .map_err(|e| PlaceError::Other(format!("no random numbers: {e}")))?;
            let keys = Keys::from(passphrase, &salt, rounds.max(1));
            let seal = Seal {
                version: 1,
                kdf: "pbkdf2-sha256".into(),
                rounds: rounds.max(1),
                salt: B64.encode(salt),
                check: B64.encode(mac(&keys.mac, &[b"selfscribe-seal-check"])),
            };
            let text = serde_json::to_vec(&seal).map_err(|e| PlaceError::Other(e.to_string()))?;
            inner.write(SEAL_FILE, &text)?;
            Ok(Sealed { inner, keys })
        }
    }

    /// The name a path is kept under: two letters of folder (so no folder grows without
    /// end), then the sealed path.
    fn seal_name(&self, path: &str) -> Result<String, PlaceError> {
        let full = mac(&self.keys.name, &[path.as_bytes()]);
        let mut nonce = [0u8; 16];
        nonce.copy_from_slice(full.get(..16).unwrap_or(&[0; 16]));
        let mut body = path.as_bytes().to_vec();
        ctr(&self.keys.name, &nonce, &mut body);
        let mut all = nonce.to_vec();
        all.extend_from_slice(&body);
        let name = NAMES.encode(all);
        // Most storage takes names of 255 bytes.
        if name.len() > 240 {
            return Err(PlaceError::Other(format!(
                "'{path}' is too long a path for a sealed place (about 160 characters fit)"
            )));
        }
        let shelf: String =
            name.chars().filter(char::is_ascii_alphanumeric).take(2).collect::<String>().to_lowercase();
        Ok(format!("{shelf}/{name}"))
    }

    /// The path a sealed name stands for; `None` for a file that is not one of ours.
    fn open_name(&self, sealed: &str) -> Option<String> {
        let name = sealed.rsplit('/').next()?;
        let all = NAMES.decode(name).ok()?;
        let mut nonce = [0u8; 16];
        nonce.copy_from_slice(all.get(..16)?);
        let mut body = all.get(16..)?.to_vec();
        ctr(&self.keys.name, &nonce, &mut body);
        // The nonce is the path's own MAC: a name made up or changed does not check.
        if mac(&self.keys.name, &[&body]).get(..16) != Some(&nonce[..]) {
            return None;
        }
        let path = String::from_utf8(body).ok()?;
        safe_path(&path).then_some(path)
    }

    fn seal(&self, data: &[u8]) -> Result<Vec<u8>, PlaceError> {
        let mut nonce = [0u8; 16];
        getrandom::getrandom(&mut nonce).map_err(|e| PlaceError::Other(format!("no random numbers: {e}")))?;
        let mut body = data.to_vec();
        ctr(&self.keys.content, &nonce, &mut body);
        let tag = mac(&self.keys.mac, &[MAGIC, &nonce, &body]);
        let mut out = Vec::with_capacity(body.len() + 54);
        out.extend_from_slice(MAGIC);
        out.extend_from_slice(&nonce);
        out.extend_from_slice(&body);
        out.extend_from_slice(&tag);
        Ok(out)
    }

    fn unseal(&self, path: &str, sealed: &[u8]) -> Result<Vec<u8>, PlaceError> {
        let broken = || {
            PlaceError::Other(format!(
                "{path} was changed in the place, or was not sealed with this passphrase: it is not read"
            ))
        };
        if sealed.len() < 54 || sealed.get(..6) != Some(&MAGIC[..]) {
            return Err(broken());
        }
        let (head, tag) = sealed.split_at(sealed.len() - 32);
        let nonce_bytes = head.get(6..22).ok_or_else(broken)?;
        let body = head.get(22..).ok_or_else(broken)?;
        if !mac_is(&self.keys.mac, &[MAGIC, nonce_bytes, body], tag) {
            return Err(broken());
        }
        let mut nonce = [0u8; 16];
        nonce.copy_from_slice(nonce_bytes);
        let mut out = body.to_vec();
        ctr(&self.keys.content, &nonce, &mut out);
        Ok(out)
    }
}

impl Place for Sealed {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        Ok(self
            .inner
            .list()?
            .into_iter()
            .filter_map(|e| {
                self.open_name(&e.path).map(|path| Entry {
                    path,
                    size: e.size.saturating_sub(54),
                    tag: e.tag,
                })
            })
            .collect())
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        let sealed = self.inner.read(&self.seal_name(path)?).map_err(|e| match e {
            PlaceError::NotFound(_) => PlaceError::NotFound(path.to_string()),
            other => other,
        })?;
        self.unseal(path, &sealed)
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        let there = self.inner.write(&self.seal_name(path)?, &self.seal(data)?)?;
        Ok(Entry { path: path.to_string(), size: data.len() as u64, tag: there.tag })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        let name = self.seal_name(path)?;
        self.inner.remove(&name)
    }

    fn finish(&mut self) -> Result<crate::place::Finished, PlaceError> {
        self.inner.finish()
    }

    fn gathers(&self) -> bool {
        self.inner.gathers()
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        use std::fmt::Write as _;
        bytes.iter().fold(String::new(), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
    }

    fn unhex(text: &str) -> Vec<u8> {
        (0..text.len()).step_by(2).map(|i| u8::from_str_radix(&text[i..i + 2], 16).unwrap()).collect()
    }

    #[test]
    fn counter_mode_is_nists() {
        // NIST SP 800-38A, F.5.5 CTR-AES256.Encrypt, all four blocks.
        let key: [u8; 32] =
            unhex("603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4").try_into().unwrap();
        let nonce: [u8; 16] = unhex("f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff").try_into().unwrap();
        let mut data = unhex("6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411e5fbc1191a0a52eff69f2445df4f9b17ad2b417be66c3710");
        ctr(&key, &nonce, &mut data);
        assert_eq!(hex(&data), "601ec313775789a5b7a7f504bbf3d228f443e3ca4d62b59aca84e990cacaf5c52b0930daa23de94ce87017ba2d84988ddfc9c58db67aada613c2dd08457941a6");
        // The same again gives the text back, and a part of a block works too.
        ctr(&key, &nonce, &mut data);
        assert_eq!(hex(&data[..16]), "6bc1bee22e409f96e93d7e117393172a");
        let mut short = unhex("6bc1bee22e");
        ctr(&key, &nonce, &mut short);
        assert_eq!(hex(&short), "601ec31377");
    }

    #[test]
    fn the_key_derivation_is_the_standards() {
        // RFC 7914 section 11, PBKDF2-HMAC-SHA-256 test vectors.
        let mut out = [0u8; 64];
        pbkdf2(b"passwd", b"salt", 1, &mut out);
        assert_eq!(hex(&out), "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783");
        pbkdf2(b"Password", b"NaCl", 80000, &mut out);
        assert_eq!(hex(&out), "4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d");
    }
}
