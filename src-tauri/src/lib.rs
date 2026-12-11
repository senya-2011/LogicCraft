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

/// The webview may only touch LogicCraft document/export files, never arbitrary paths.
fn check_path(path: &str, allowed: &[&str]) -> Result<(), String> {
    let ext = PathBuf::from(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if allowed.contains(&ext.as_str()) {
        Ok(())
    } else {
        Err(format!("{}: file type not allowed", path))
    }
}

const READ_EXT: &[&str] = &["cct", "lcraft", "lclib", "lwlab", "json", "clf", "lctext", "txt"];
const WRITE_EXT: &[&str] = &["lcraft", "lclib", "lwlab", "json", "cct", "svg", "png", "zip", "lctext"];

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    check_path(&path, READ_EXT)?;
    fs::read_to_string(&path).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn read_binary_file(path: String) -> Result<Vec<u8>, String> {
    check_path(&path, READ_EXT)?;
    fs::read(&path).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    check_path(&path, WRITE_EXT)?;
    fs::write(&path, contents).map_err(|e| format!("{}: {}", path, e))
}

#[tauri::command]
fn write_binary_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    check_path(&path, WRITE_EXT)?;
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

/// Only LogicCraft's own GitHub pages and website may be opened in the browser.
fn url_allowed(url: &str) -> bool {
    const BASE: &str = "https://github.com/senya-2011/LogicCraft";
    const SITE: &str = "https://senya-2011.github.io/LogicCraft";
    let allowed = |base: &str| url == base || url.starts_with(&format!("{base}/"));
    (allowed(BASE) || allowed(SITE)) && !url.chars().any(|c| c.is_whitespace() || c == '"')
}

/// Open a project link in the default browser.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url_allowed(&url) {
        return Err("url not allowed".into());
    }
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("rundll32").arg("url.dll,FileProtocolHandler").arg(&url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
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
            app_version,
            open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running LogicCraft");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_known_document_extensions() {
        assert!(check_path("circuit.cct", READ_EXT).is_ok());
        assert!(check_path("project.lcraft", READ_EXT).is_ok());
        assert!(check_path("lib.lclib", READ_EXT).is_ok());
        assert!(check_path("CIRCUIT.CCT", READ_EXT).is_ok());
        assert!(check_path("circuit.lctext", READ_EXT).is_ok());
        // circuit code may be a plain text file: it can be opened, but is saved as .lctext
        assert!(check_path("notes.txt", READ_EXT).is_ok());
        assert!(check_path("notes.txt", WRITE_EXT).is_err());
        assert!(check_path("script.sh", READ_EXT).is_err());
        assert!(check_path("no-extension", READ_EXT).is_err());
        assert!(check_path("image.png", WRITE_EXT).is_ok());
        assert!(check_path("circuit.zip", WRITE_EXT).is_ok());
        assert!(check_path("circuit.zip", READ_EXT).is_err());
        assert!(check_path("image.png", READ_EXT).is_err());
    }

    #[test]
    fn opens_only_logiccraft_urls() {
        assert!(url_allowed("https://github.com/senya-2011/LogicCraft"));
        assert!(url_allowed("https://github.com/senya-2011/LogicCraft/issues"));
        assert!(url_allowed("https://senya-2011.github.io/LogicCraft/"));
        assert!(!url_allowed("https://github.com/senya-2011/LogicCraftX"));
        assert!(!url_allowed("https://example.com"));
        assert!(!url_allowed("https://github.com/senya-2011/LogicCraft/ x"));
        assert!(!url_allowed("https://github.com/senya-2011/LogicCraft/\""));
    }
}
