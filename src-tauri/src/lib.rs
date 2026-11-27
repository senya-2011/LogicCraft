mod clf;

use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[derive(Serialize)]
struct FileInfo {
    path: String,
    size: u64,
    name: String,
}

#[tauri::command]
fn list_libraries(app: tauri::AppHandle) -> Result<clf::Catalog, String> {
    let exe_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|p| p.to_path_buf()));
    let res_dir = app.path().resource_dir().ok();
    let candidates = clf::candidate_dirs(res_dir, exe_dir);
    if let Some(dir) = candidates.first() {
        let mut cat = clf::load_catalog(dir);
        if cat.libraries.is_empty() {
            // Try the next plausible directory (e.g. an empty repo-local LIBS).
            for dir in candidates.iter().skip(1) {
                let c = clf::load_catalog(dir);
                if !c.libraries.is_empty() {
                    cat = c;
                    break;
                }
            }
        }
        eprintln!("[LogicCraft] LIBS dir: {:?}, libraries: {}, warnings: {:?}", cat.dir, cat.libraries.len(), cat.warnings);
        return Ok(cat);
    }
    Ok(clf::Catalog { dir: None, libraries: Vec::new(), warnings: vec!["LIBS folder not found".into()] })
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn read_binary_file(path: String) -> Result<Vec<u8>, String> {
    fs::read(&path).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    fs::write(&path, contents).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn write_binary_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    fs::write(&path, contents).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn file_info(path: String) -> Result<FileInfo, String> {
    let p = PathBuf::from(&path);
    let meta = fs::metadata(&p).map_err(|e| format!("{}: {}", path, e))?;
    Ok(FileInfo {
        path,
        size: meta.len(),
        name: p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string(),
    })
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            list_libraries,
            read_text_file,
            read_binary_file,
            write_text_file,
            write_binary_file,
            file_info,
            app_version
        ])
        .run(tauri::generate_context!())
        .expect("error while running LogicCraft");
}
