//! Хранилище: один зашифрованный файл vault.dat в папке данных приложения
//! (%APPDATA%\com.local.managerpassword) и ежедневные резервные копии рядом.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::dpapi;

/// Заголовок файла: формат и версия. Всё после него — блок DPAPI.
const MAGIC: &[u8; 4] = b"MPV1";
const VAULT_FILE: &str = "vault.dat";
const TMP_FILE: &str = "vault.dat.tmp";
const BACKUP_DIR: &str = "backups";
const KEEP_BACKUPS: usize = 14;

/// Чтение и запись идут строго по очереди
#[derive(Default)]
pub struct VaultLock(Mutex<()>);

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("Не найдена папка данных приложения: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку {}: {e}", dir.display()))?;
    Ok(dir)
}

fn decode(bytes: &[u8]) -> Result<String, String> {
    if bytes.len() < MAGIC.len() || &bytes[..MAGIC.len()] != MAGIC {
        return Err("Файл хранилища повреждён или сохранён в неизвестном формате.".into());
    }
    let plain = dpapi::unprotect(&bytes[MAGIC.len()..])?;
    String::from_utf8(plain).map_err(|_| "Файл хранилища повреждён: данные не читаются как текст.".into())
}

/// Дата по UTC в виде 2026-12-05 — без внешних зависимостей (алгоритм Howard Hinnant)
fn today() -> String {
    let days = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() / 86_400).unwrap_or(0) as i64;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

fn backup_files(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir.join(BACKUP_DIR))
        .map(|rd| {
            rd.filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| {
                    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                    name.starts_with("vault-") && name.ends_with(".dat")
                })
                .collect()
        })
        .unwrap_or_default();
    files.sort();
    files
}

/// Перед первым сохранением за день копируем прежний файл в backups/vault-ГГГГ-ММ-ДД.dat.
/// Хранятся последние KEEP_BACKUPS копий. Ошибка резервной копии не мешает сохранению.
fn backup_daily(dir: &Path, vault: &Path) {
    let bdir = dir.join(BACKUP_DIR);
    if fs::create_dir_all(&bdir).is_err() {
        return;
    }
    let target = bdir.join(format!("vault-{}.dat", today()));
    if !target.exists() && fs::copy(vault, &target).is_err() {
        return;
    }
    let files = backup_files(dir);
    for old in files.iter().take(files.len().saturating_sub(KEEP_BACKUPS)) {
        let _ = fs::remove_file(old);
    }
}

/// JSON хранилища или None, если приложение запущено впервые
#[tauri::command]
pub fn vault_load(app: AppHandle, lock: State<'_, VaultLock>) -> Result<Option<String>, String> {
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    let path = data_dir(&app)?.join(VAULT_FILE);
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| format!("Не удалось прочитать {}: {e}", path.display()))?;
    decode(&bytes).map(Some)
}

/// Шифрует и атомарно записывает: сначала во временный файл, потом подменяет vault.dat.
/// Если запись прервётся, старый файл останется целым.
#[tauri::command]
pub fn vault_save(app: AppHandle, lock: State<'_, VaultLock>, json: String) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    let dir = data_dir(&app)?;
    let path = dir.join(VAULT_FILE);
    let tmp = dir.join(TMP_FILE);

    let mut blob = MAGIC.to_vec();
    blob.extend(dpapi::protect(json.as_bytes())?);

    if path.exists() {
        backup_daily(&dir, &path);
    }
    let write = || -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(&blob)?;
        f.sync_all()?;
        fs::rename(&tmp, &path)
    };
    write().map_err(|e| format!("Не удалось сохранить {}: {e}", path.display()))
}

#[derive(Serialize)]
pub struct VaultInfo {
    dir: String,
    backups: usize,
}

#[tauri::command]
pub fn vault_info(app: AppHandle) -> Result<VaultInfo, String> {
    let dir = data_dir(&app)?;
    Ok(VaultInfo { backups: backup_files(&dir).len(), dir: dir.display().to_string() })
}

/// Открывает папку с хранилищем в Проводнике
#[tauri::command]
pub fn vault_reveal(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = data_dir(&app)?;
    let target = dir.join(VAULT_FILE);
    let target = if target.exists() { target } else { dir };
    app.opener().reveal_item_in_dir(target).map_err(|e| e.to_string())
}

/// Сохранение файла через системное окно «Сохранить как». Возвращает путь или None, если окно закрыли.
#[tauri::command]
pub async fn export_file(
    app: AppHandle,
    name: String,
    contents: String,
    filter: String,
    ext: String,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().set_file_name(&name).add_filter(&filter, &[ext.as_str()]).blocking_save_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, contents.as_bytes()).map_err(|e| format!("Не удалось записать {}: {e}", path.display()))?;
    Ok(Some(path.display().to_string()))
}

/// Цвет акцента Windows (Параметры → Персонализация → Цвета) в виде #RRGGBB.
///
/// Берём светлый оттенок из палитры акцента — им Windows 11 в тёмном режиме красит кнопки
/// и переключатели. Если палитры нет, берём базовый цвет окон из DWM.
#[tauri::command]
pub fn system_accent() -> Option<String> {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::ERROR_SUCCESS;
        use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_BINARY, RRF_RT_REG_DWORD, RegGetValueW};
        use windows::core::w;

        // AccentPalette: 8 цветов по 4 байта (R, G, B, A) от самого светлого к самому тёмному
        let mut palette = [0u8; 32];
        let mut size = palette.len() as u32;
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Accent"),
                w!("AccentPalette"),
                RRF_RT_REG_BINARY,
                None,
                Some(palette.as_mut_ptr() as *mut _),
                Some(&mut size),
            )
        };
        if status == ERROR_SUCCESS && size >= 8 {
            let [r, g, b] = [palette[4], palette[5], palette[6]];
            return Some(format!("#{r:02X}{g:02X}{b:02X}"));
        }

        let mut value: u32 = 0;
        let mut size = std::mem::size_of::<u32>() as u32;
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\DWM"),
                w!("AccentColor"),
                RRF_RT_REG_DWORD,
                None,
                Some(&mut value as *mut u32 as *mut _),
                Some(&mut size),
            )
        };
        if status != ERROR_SUCCESS {
            return None;
        }
        // В реестре хранится 0xAABBGGRR
        let (r, g, b) = (value & 0xFF, (value >> 8) & 0xFF, (value >> 16) & 0xFF);
        Some(format!("#{r:02X}{g:02X}{b:02X}"))
    }
    #[cfg(not(windows))]
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn today_has_iso_shape() {
        let t = today();
        assert_eq!(t.len(), 10);
        assert_eq!(&t[4..5], "-");
    }

    #[test]
    fn roundtrip_through_dpapi() {
        let json = r#"{"profiles":[{"name":"Тест"}]}"#;
        let mut blob = MAGIC.to_vec();
        blob.extend(dpapi::protect(json.as_bytes()).unwrap());
        assert_ne!(&blob[4..], json.as_bytes());
        assert_eq!(decode(&blob).unwrap(), json);
    }

    #[test]
    fn accent_is_hex_when_present() {
        if let Some(c) = system_accent() {
            println!("accent = {c}");
            assert!(c.len() == 7 && c.starts_with('#'));
        }
    }

    #[test]
    fn rejects_foreign_file() {
        assert!(decode(b"hello world").is_err());
    }
}
