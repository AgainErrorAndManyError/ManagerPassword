//! Хранилище: один зашифрованный файл vault.dat в папке данных приложения
//! (%APPDATA%\com.local.managerpassword) и ежедневные резервные копии рядом.
//! Пользователь может перенести данные в другую папку: её путь лежит в location.txt в стандартной.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::dpapi;
use crate::sealed::Sealed;

/// Заголовок файла без пароля восстановления: всё после него — блок DPAPI.
/// Файл с паролем восстановления (MPV2) описан в sealed.rs.
const MAGIC: &[u8; 4] = b"MPV1";
const VAULT_FILE: &str = "vault.dat";
const TMP_FILE: &str = "vault.dat.tmp";
const BACKUP_DIR: &str = "backups";
const KEEP_BACKUPS: usize = 14;
/// Путь к папке, которую выбрал пользователь. Нет файла — данные в стандартной папке
const LOCATION_FILE: &str = "location.txt";

/// Чтение и запись идут строго по очереди
#[derive(Default)]
pub struct VaultLock(Mutex<()>);

/// Стандартная папка данных приложения
fn base_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("Не найдена папка данных приложения: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку {}: {e}", dir.display()))?;
    Ok(dir)
}

/// Папка, где данные лежат сейчас
fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    resolve_dir(&base_dir(app)?)
}

/// Выбранную папку не создаём сами: если её нет (отключён диск, переименовали), это ошибка,
/// а не повод молча начать с пустого хранилища.
fn resolve_dir(base: &Path) -> Result<PathBuf, String> {
    let location = base.join(LOCATION_FILE);
    if !location.exists() {
        return Ok(base.to_path_buf());
    }
    let text = fs::read_to_string(&location).map_err(|e| format!("Не удалось прочитать {}: {e}", location.display()))?;
    let dir = PathBuf::from(text.trim());
    if !dir.is_dir() {
        return Err(format!("Папка с данными недоступна: {}. Возможно, отключён диск или папку переименовали.", dir.display()));
    }
    Ok(dir)
}

fn same_dir(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// Запоминает, где лежат данные. Для стандартной папки отметка не нужна.
fn set_location(base: &Path, dir: &Path) -> Result<(), String> {
    let location = base.join(LOCATION_FILE);
    let write = || -> std::io::Result<()> {
        if same_dir(base, dir) {
            return if location.exists() { fs::remove_file(&location) } else { Ok(()) };
        }
        let text = dir.to_str().ok_or_else(|| std::io::Error::other("в пути есть недопустимые символы"))?;
        let tmp = base.join("location.txt.tmp");
        fs::write(&tmp, text)?;
        fs::rename(&tmp, &location)
    };
    write().map_err(|e| format!("Не удалось запомнить папку {}: {e}", dir.display()))
}

/// Переносит хранилище и резервные копии. Старые файлы удаляются только после того,
/// как копии сверены и новая папка запомнена; при любой ошибке всё остаётся на прежнем месте.
fn move_data(base: &Path, to: &Path) -> Result<(), String> {
    let from = resolve_dir(base)?;
    if same_dir(&from, to) {
        return Ok(());
    }
    if to.join(VAULT_FILE).exists() {
        return Err(format!("В папке {} уже есть файл vault.dat. Выберите другую папку.", to.display()));
    }
    let mut files = vec![(from.join(VAULT_FILE), to.join(VAULT_FILE))];
    for old in backup_files(&from) {
        let name = old.file_name().unwrap_or_default().to_owned();
        let target = to.join(BACKUP_DIR).join(name);
        // чужую копию с тем же именем не трогаем, а свою оставляем на старом месте
        if !target.exists() {
            files.push((old, target));
        }
    }

    let mut copied: Vec<&Path> = Vec::new();
    let mut copy_all = || -> std::io::Result<()> {
        if files.len() > 1 {
            fs::create_dir_all(to.join(BACKUP_DIR))?;
        }
        for (src, dst) in &files {
            copied.push(dst);
            fs::copy(src, dst)?;
            if fs::read(src)? != fs::read(dst)? {
                return Err(std::io::Error::other("копия не совпала с исходным файлом"));
            }
        }
        Ok(())
    };
    let result = copy_all()
        .map_err(|e| format!("Не удалось перенести данные в {}: {e}. Они остались на прежнем месте.", to.display()))
        .and_then(|()| set_location(base, to));
    if let Err(e) = result {
        for f in copied {
            let _ = fs::remove_file(f);
        }
        return Err(e);
    }
    for (src, _) in &files {
        let _ = fs::remove_file(src);
    }
    let _ = fs::remove_dir(from.join(BACKUP_DIR)); // удалится, только если пуста
    Ok(())
}

fn to_text(plain: Vec<u8>) -> Result<String, String> {
    String::from_utf8(plain).map_err(|_| "Файл хранилища повреждён: данные не читаются как текст.".into())
}

fn encode(json: &str) -> Result<Vec<u8>, String> {
    let mut blob = MAGIC.to_vec();
    blob.extend(dpapi::protect(json.as_bytes())?);
    Ok(blob)
}

fn read_file(path: &Path) -> Result<Vec<u8>, String> {
    fs::read(path).map_err(|e| format!("Не удалось прочитать {}: {e}", path.display()))
}

fn decode(bytes: &[u8]) -> Result<String, String> {
    if Sealed::is_sealed(bytes) {
        return to_text(Sealed::parse(bytes)?.open_local()?);
    }
    if bytes.len() < MAGIC.len() || &bytes[..MAGIC.len()] != MAGIC {
        return Err("Файл хранилища повреждён или сохранён в неизвестном формате.".into());
    }
    to_text(dpapi::unprotect(&bytes[MAGIC.len()..])?)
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
    let base = base_dir(&app)?;
    let dir = resolve_dir(&base)?;
    let path = dir.join(VAULT_FILE);
    if !path.exists() {
        // в выбранной папке файл обязан быть: его туда перенесли
        if !same_dir(&base, &dir) {
            return Err(format!("В папке {} нет файла vault.dat.", dir.display()));
        }
        return Ok(None);
    }
    decode(&read_file(&path)?).map(Some)
}

/// Атомарная запись: сначала во временный файл, потом он подменяет vault.dat.
/// Если запись прервётся, старый файл останется целым.
fn write_vault(dir: &Path, blob: &[u8]) -> Result<(), String> {
    let path = dir.join(VAULT_FILE);
    let tmp = dir.join(TMP_FILE);
    if path.exists() {
        backup_daily(dir, &path);
    }
    let write = || -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(blob)?;
        f.sync_all()?;
        fs::rename(&tmp, &path)
    };
    write().map_err(|e| format!("Не удалось сохранить {}: {e}", path.display()))
}

/// Шифрует и записывает. Если задан пароль восстановления, он продолжает действовать.
fn save_data(dir: &Path, json: &str) -> Result<(), String> {
    let path = dir.join(VAULT_FILE);
    if path.exists() {
        let bytes = read_file(&path)?;
        if Sealed::is_sealed(&bytes) {
            let mut sealed = Sealed::parse(&bytes)?;
            sealed.replace(json.as_bytes())?;
            return write_vault(dir, &sealed.to_bytes());
        }
    }
    write_vault(dir, &encode(json)?)
}

#[tauri::command]
pub fn vault_save(app: AppHandle, lock: State<'_, VaultLock>, json: String) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    save_data(&data_dir(&app)?, &json)
}

/// Задать или сменить пароль восстановления: с ним vault.dat откроется в любой Windows
#[tauri::command]
pub async fn vault_set_recovery(app: AppHandle, lock: State<'_, VaultLock>, password: String) -> Result<(), String> {
    if password.is_empty() {
        return Err("Введите пароль восстановления.".into());
    }
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    let dir = data_dir(&app)?;
    let json = decode(&read_file(&dir.join(VAULT_FILE))?)?;
    write_vault(&dir, &Sealed::create(json.as_bytes(), &password)?.to_bytes())
}

/// Убрать пароль: файл снова открывается только под этой учётной записью Windows
#[tauri::command]
pub async fn vault_clear_recovery(app: AppHandle, lock: State<'_, VaultLock>) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    let dir = data_dir(&app)?;
    let json = decode(&read_file(&dir.join(VAULT_FILE))?)?;
    write_vault(&dir, &encode(&json)?)
}

fn has_recovery(dir: &Path) -> bool {
    fs::read(dir.join(VAULT_FILE)).is_ok_and(|b| Sealed::parse(&b).is_ok())
}

/// Хранилище не открылось само — можно ли открыть его паролем восстановления
#[tauri::command]
pub fn vault_recoverable(app: AppHandle) -> bool {
    data_dir(&app).is_ok_and(|dir| has_recovery(&dir))
}

/// Открыть своё хранилище паролем и привязать к этой Windows: дальше пароль не понадобится
#[tauri::command]
pub async fn vault_unlock(app: AppHandle, lock: State<'_, VaultLock>, password: String) -> Result<(), String> {
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    let dir = data_dir(&app)?;
    let mut sealed = Sealed::parse(&read_file(&dir.join(VAULT_FILE))?)?;
    sealed.adopt(&password)?;
    write_vault(&dir, &sealed.to_bytes())
}

#[derive(Serialize)]
pub struct PickedVault {
    path: String,
    /// None — файл из другой Windows, нужен пароль восстановления
    json: Option<String>,
}

/// Выбрать чужой vault.dat (с другого диска, из резервной копии) для импорта. Сам файл не меняется.
#[tauri::command]
pub async fn vault_pick(app: AppHandle) -> Result<Option<PickedVault>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app
        .dialog()
        .file()
        .set_title("Файл vault.dat")
        .add_filter("Хранилище ManagerPassword", &["dat"])
        .blocking_pick_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let bytes = read_file(&path)?;
    let json = match decode(&bytes) {
        Ok(json) => Some(json),
        Err(_) if Sealed::parse(&bytes).is_ok() => None,
        Err(_) if bytes.starts_with(MAGIC) => {
            return Err("У этого файла нет пароля восстановления, а создан он под другой учётной записью Windows. \
                        Открыть его можно только там."
                .into());
        }
        Err(e) => return Err(e),
    };
    Ok(Some(PickedVault { path: path.display().to_string(), json }))
}

/// Прочитать выбранный файл паролем восстановления
#[tauri::command]
pub async fn vault_read(path: String, password: String) -> Result<String, String> {
    to_text(Sealed::parse(&read_file(Path::new(&path))?)?.open_password(&password)?)
}

#[derive(Serialize)]
pub struct VaultInfo {
    dir: String,
    backups: usize,
    /// Данные лежат не в стандартной папке
    custom: bool,
    /// Задан пароль восстановления
    recovery: bool,
}

#[tauri::command]
pub fn vault_info(app: AppHandle) -> Result<VaultInfo, String> {
    let base = base_dir(&app)?;
    let dir = resolve_dir(&base)?;
    Ok(VaultInfo { backups: backup_files(&dir).len(), custom: !same_dir(&base, &dir), recovery: has_recovery(&dir), dir: dir.display().to_string() })
}

fn pick_folder(app: &AppHandle, title: &str) -> Result<Option<PathBuf>, String> {
    use tauri_plugin_dialog::DialogExt;
    match app.dialog().file().set_title(title).blocking_pick_folder() {
        Some(p) => p.into_path().map(Some).map_err(|e| e.to_string()),
        None => Ok(None),
    }
}

/// Переносит данные в папку, которую выберет пользователь (или обратно в стандартную).
/// false — окно выбора закрыли.
#[tauri::command]
pub async fn vault_move(app: AppHandle, lock: State<'_, VaultLock>, reset: bool) -> Result<bool, String> {
    let base = base_dir(&app)?;
    let to = if reset { Some(base.clone()) } else { pick_folder(&app, "Папка для данных ManagerPassword")? };
    let Some(to) = to else { return Ok(false) };
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    move_data(&base, &to)?;
    Ok(true)
}

/// Указать папку, где уже лежит vault.dat, — если её переименовали или перенесли вручную.
#[tauri::command]
pub async fn vault_locate(app: AppHandle, lock: State<'_, VaultLock>) -> Result<bool, String> {
    let base = base_dir(&app)?;
    let Some(dir) = pick_folder(&app, "Папка, где лежит vault.dat")? else { return Ok(false) };
    let _guard = lock.0.lock().map_err(|_| "Хранилище занято")?;
    let bytes = read_file(&dir.join(VAULT_FILE))?;
    // файл из другой Windows тоже подходит, если его можно открыть паролем
    if Sealed::parse(&bytes).is_err() {
        decode(&bytes)?;
    }
    set_location(&base, &dir)?;
    Ok(true)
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

    /// Пустая временная папка: base — стандартная, other — выбранная пользователем
    fn temp_dirs(name: &str) -> (PathBuf, PathBuf) {
        let root = std::env::temp_dir().join(format!("mp-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (base, other) = (root.join("base"), root.join("Мои данные"));
        fs::create_dir_all(base.join(BACKUP_DIR)).unwrap();
        fs::create_dir_all(&other).unwrap();
        fs::write(base.join(VAULT_FILE), b"vault").unwrap();
        fs::write(base.join(BACKUP_DIR).join("vault-2026-12-05.dat"), b"backup").unwrap();
        (base, other)
    }

    #[test]
    fn moves_data_there_and_back() {
        let (base, other) = temp_dirs("move");
        move_data(&base, &other).unwrap();
        assert!(same_dir(&resolve_dir(&base).unwrap(), &other));
        assert_eq!(fs::read(other.join(VAULT_FILE)).unwrap(), b"vault");
        assert_eq!(backup_files(&other).len(), 1);
        assert!(!base.join(VAULT_FILE).exists());

        move_data(&base, &base).unwrap();
        assert!(same_dir(&resolve_dir(&base).unwrap(), &base));
        assert_eq!(fs::read(base.join(VAULT_FILE)).unwrap(), b"vault");
        assert_eq!(backup_files(&base).len(), 1);
        assert!(!other.join(VAULT_FILE).exists());
        fs::remove_dir_all(base.parent().unwrap()).unwrap();
    }

    #[test]
    fn saving_keeps_recovery_password() {
        let (base, _) = temp_dirs("recovery");
        save_data(&base, "one").unwrap();
        assert!(!has_recovery(&base));
        write_vault(&base, &Sealed::create(b"one", "1234").unwrap().to_bytes()).unwrap();
        save_data(&base, "two").unwrap();
        assert!(has_recovery(&base));
        let bytes = fs::read(base.join(VAULT_FILE)).unwrap();
        assert_eq!(decode(&bytes).unwrap(), "two");
        assert_eq!(Sealed::parse(&bytes).unwrap().open_password("1234").unwrap(), b"two");
        fs::remove_dir_all(base.parent().unwrap()).unwrap();
    }

    #[test]
    fn move_never_overwrites_another_vault() {
        let (base, other) = temp_dirs("busy");
        fs::write(other.join(VAULT_FILE), b"other").unwrap();
        assert!(move_data(&base, &other).is_err());
        assert_eq!(fs::read(other.join(VAULT_FILE)).unwrap(), b"other");
        assert_eq!(fs::read(base.join(VAULT_FILE)).unwrap(), b"vault");
        assert!(same_dir(&resolve_dir(&base).unwrap(), &base));
        fs::remove_dir_all(base.parent().unwrap()).unwrap();
    }

    #[test]
    fn missing_custom_folder_is_an_error() {
        let (base, other) = temp_dirs("gone");
        move_data(&base, &other).unwrap();
        fs::remove_dir_all(&other).unwrap();
        assert!(resolve_dir(&base).is_err());
        assert!(!other.exists());
        fs::remove_dir_all(base.parent().unwrap()).unwrap();
    }

    #[test]
    fn rejects_foreign_file() {
        assert!(decode(b"hello world").is_err());
    }
}
