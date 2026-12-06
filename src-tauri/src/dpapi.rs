//! Шифрование через Windows DPAPI (CryptProtectData).
//!
//! Ключ привязан к учётной записи Windows: расшифровать файл может только тот же
//! пользователь на этом же компьютере. Мастер-пароль не нужен.

/// Дополнительная «соль» приложения: даже другой процесс этого пользователя,
/// вызвавший DPAPI без неё, не расшифрует хранилище.
#[cfg(windows)]
const ENTROPY: &[u8] = b"ManagerPassword.vault.v1";

#[cfg(windows)]
mod imp {
    use super::ENTROPY;
    use windows::Win32::Foundation::{HLOCAL, LocalFree};
    use windows::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
    };
    use windows::core::PCWSTR;

    fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 }
    }

    /// Копирует результат DPAPI в Vec и освобождает память, выделенную Windows
    unsafe fn take(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        unsafe {
            let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
            v
        }
    }

    pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
        let input = blob(data);
        let entropy = blob(ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptProtectData(&input, PCWSTR::null(), Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
                .map_err(|e| format!("Не удалось зашифровать данные: {e}"))?;
            Ok(take(out))
        }
    }

    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
        let input = blob(data);
        let entropy = blob(ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptUnprotectData(&input, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out).map_err(
                |e| {
                    format!(
                        "Не удалось расшифровать хранилище. Его можно открыть только под той учётной записью Windows, \
                         под которой оно создано. ({e})"
                    )
                },
            )?;
            Ok(take(out))
        }
    }
}

#[cfg(not(windows))]
mod imp {
    // Вне Windows шифрования нет — приложение рассчитано только на Windows.
    pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
        Ok(data.to_vec())
    }
    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
        Ok(data.to_vec())
    }
}

pub use imp::{protect, unprotect};
