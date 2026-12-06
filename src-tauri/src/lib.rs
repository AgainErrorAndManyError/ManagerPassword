mod dpapi;
mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(vault::VaultLock::default())
        .invoke_handler(tauri::generate_handler![
            vault::vault_load,
            vault::vault_save,
            vault::vault_info,
            vault::vault_reveal,
            vault::export_file,
            vault::system_accent,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
