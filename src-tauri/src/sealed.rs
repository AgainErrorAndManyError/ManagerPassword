//! Формат MPV2: хранилище с паролем восстановления.
//!
//! Данные зашифрованы случайным ключом (XChaCha20-Poly1305). Сам ключ лежит в файле дважды:
//! под Windows DPAPI — чтобы на своём компьютере всё открывалось без пароля, и под ключом,
//! полученным из пароля восстановления (Argon2id), — чтобы файл открывался в любой Windows.

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, AeadCore, KeyInit, OsRng, Payload, rand_core::RngCore};
use chacha20poly1305::{Key, XChaCha20Poly1305, XNonce};

use crate::dpapi;

pub const MAGIC: &[u8; 4] = b"MPV2";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 24;
/// Ключ 32 байта + проверочный код 16 байт
const WRAPPED_LEN: usize = 48;

/// Цена одной попытки подбора: 128 МБ памяти и 4 прохода
const M_COST: u32 = 128 * 1024;
const T_COST: u32 = 4;
const P_COST: u32 = 1;
/// Больше этого из файла не принимаем: испорченный файл не должен занять всю память
const MAX_M_COST: u32 = 1024 * 1024;
const MAX_T_COST: u32 = 32;
const MAX_P_COST: u32 = 16;

const BROKEN: &str = "Файл хранилища повреждён.";

pub struct Sealed {
    local: Vec<u8>,
    salt: [u8; SALT_LEN],
    cost: [u32; 3],
    key_nonce: [u8; NONCE_LEN],
    wrapped: [u8; WRAPPED_LEN],
    nonce: [u8; NONCE_LEN],
    body: Vec<u8>,
}

fn cipher(key: &[u8]) -> Result<XChaCha20Poly1305, String> {
    if key.len() != 32 {
        return Err(BROKEN.into());
    }
    Ok(XChaCha20Poly1305::new(Key::from_slice(key)))
}

fn new_nonce() -> [u8; NONCE_LEN] {
    XChaCha20Poly1305::generate_nonce(&mut OsRng).into()
}

fn encrypt(key: &[u8], nonce: &[u8; NONCE_LEN], msg: &[u8]) -> Result<Vec<u8>, String> {
    cipher(key)?
        .encrypt(XNonce::from_slice(nonce), Payload { msg, aad: MAGIC })
        .map_err(|_| "Не удалось зашифровать данные.".to_string())
}

fn password_key(password: &str, salt: &[u8], [m, t, p]: [u32; 3]) -> Result<[u8; 32], String> {
    let params = Params::new(m, t, p, Some(32)).map_err(|_| BROKEN)?;
    let mut out = [0u8; 32];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, &mut out)
        .map_err(|e| format!("Не удалось обработать пароль: {e}"))?;
    Ok(out)
}

impl Sealed {
    pub fn create(plain: &[u8], password: &str) -> Result<Self, String> {
        let key = XChaCha20Poly1305::generate_key(&mut OsRng);
        let mut salt = [0u8; SALT_LEN];
        OsRng.fill_bytes(&mut salt);
        let cost = [M_COST, T_COST, P_COST];
        let key_nonce = new_nonce();
        let wrapped = encrypt(&password_key(password, &salt, cost)?, &key_nonce, &key)?;
        let nonce = new_nonce();
        Ok(Self {
            local: dpapi::protect(&key)?,
            salt,
            cost,
            key_nonce,
            wrapped: wrapped.try_into().map_err(|_| BROKEN)?,
            nonce,
            body: encrypt(&key, &nonce, plain)?,
        })
    }

    pub fn is_sealed(bytes: &[u8]) -> bool {
        bytes.starts_with(MAGIC)
    }

    pub fn parse(bytes: &[u8]) -> Result<Self, String> {
        fn take<'a>(rest: &mut &'a [u8], n: usize) -> Result<&'a [u8], String> {
            let (head, tail) = rest.split_at_checked(n).ok_or(BROKEN)?;
            *rest = tail;
            Ok(head)
        }
        fn number(rest: &mut &[u8]) -> Result<u32, String> {
            Ok(u32::from_le_bytes(take(rest, 4)?.try_into().map_err(|_| BROKEN)?))
        }
        let mut rest = bytes.strip_prefix(MAGIC.as_slice()).ok_or(BROKEN)?;
        let local_len = number(&mut rest)? as usize;
        let local = take(&mut rest, local_len)?.to_vec();
        let salt = take(&mut rest, SALT_LEN)?.try_into().map_err(|_| BROKEN)?;
        let cost = [number(&mut rest)?, number(&mut rest)?, number(&mut rest)?];
        if cost[0] > MAX_M_COST || cost[1] > MAX_T_COST || cost[2] > MAX_P_COST {
            return Err(BROKEN.into());
        }
        Ok(Self {
            local,
            salt,
            cost,
            key_nonce: take(&mut rest, NONCE_LEN)?.try_into().map_err(|_| BROKEN)?,
            wrapped: take(&mut rest, WRAPPED_LEN)?.try_into().map_err(|_| BROKEN)?,
            nonce: take(&mut rest, NONCE_LEN)?.try_into().map_err(|_| BROKEN)?,
            body: rest.to_vec(),
        })
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = MAGIC.to_vec();
        out.extend((self.local.len() as u32).to_le_bytes());
        out.extend(&self.local);
        out.extend(self.salt);
        for n in self.cost {
            out.extend(n.to_le_bytes());
        }
        out.extend(self.key_nonce);
        out.extend(self.wrapped);
        out.extend(self.nonce);
        out.extend(&self.body);
        out
    }

    fn open(&self, key: &[u8]) -> Result<Vec<u8>, String> {
        cipher(key)?
            .decrypt(XNonce::from_slice(&self.nonce), Payload { msg: &self.body, aad: MAGIC })
            .map_err(|_| BROKEN.to_string())
    }

    /// Открыть под своей учётной записью Windows, без пароля
    pub fn open_local(&self) -> Result<Vec<u8>, String> {
        self.open(&dpapi::unprotect(&self.local)?)
    }

    fn key_from_password(&self, password: &str) -> Result<Vec<u8>, String> {
        cipher(&password_key(password, &self.salt, self.cost)?)?
            .decrypt(XNonce::from_slice(&self.key_nonce), Payload { msg: &self.wrapped, aad: MAGIC })
            .map_err(|_| "Неверный пароль восстановления.".to_string())
    }

    pub fn open_password(&self, password: &str) -> Result<Vec<u8>, String> {
        self.open(&self.key_from_password(password)?)
    }

    /// Привязать файл к текущей учётной записи Windows. Пароль восстановления остаётся прежним.
    pub fn adopt(&mut self, password: &str) -> Result<(), String> {
        let key = self.key_from_password(password)?;
        self.open(&key)?;
        self.local = dpapi::protect(&key)?;
        Ok(())
    }

    /// Записать новые данные тем же ключом: пароль для этого не нужен
    pub fn replace(&mut self, plain: &[u8]) -> Result<(), String> {
        let key = dpapi::unprotect(&self.local)?;
        self.nonce = new_nonce();
        self.body = encrypt(&key, &self.nonce, plain)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_locally_and_with_password() {
        let bytes = Sealed::create("Тест".as_bytes(), "1234").unwrap().to_bytes();
        let s = Sealed::parse(&bytes).unwrap();
        assert_eq!(s.open_local().unwrap(), "Тест".as_bytes());
        assert_eq!(s.open_password("1234").unwrap(), "Тест".as_bytes());
        assert!(s.open_password("12345").is_err());
    }

    #[test]
    fn password_survives_saving() {
        let mut s = Sealed::create(b"old", "1234").unwrap();
        s.replace(b"new").unwrap();
        let s = Sealed::parse(&s.to_bytes()).unwrap();
        assert_eq!(s.open_password("1234").unwrap(), b"new");
    }

    /// Другая Windows: часть под DPAPI не открывается, пароль открывает и привязывает файл заново
    #[test]
    fn foreign_windows_needs_password_once() {
        let mut s = Sealed::create(b"data", "1234").unwrap();
        s.local = vec![0; 40];
        assert!(s.open_local().is_err());
        assert!(s.adopt("wrong").is_err());
        s.adopt("1234").unwrap();
        assert_eq!(s.open_local().unwrap(), b"data");
        assert_eq!(s.open_password("1234").unwrap(), b"data");
    }

    #[test]
    fn damaged_file_is_an_error() {
        let mut bytes = Sealed::create(b"data", "1234").unwrap().to_bytes();
        for cut in [0, 4, 7, 20, bytes.len() - 60] {
            assert!(Sealed::parse(&bytes[..cut]).and_then(|s| s.open_local()).is_err());
        }
        *bytes.last_mut().unwrap() ^= 1;
        assert!(Sealed::parse(&bytes).unwrap().open_local().is_err());
    }
}
