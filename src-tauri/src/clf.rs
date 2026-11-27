//! Minimal LogicCraft `.clf` reader used to populate the parts palette.
//! It extracts symbol names and pin names; full symbol geometry is handled by
//! the TypeScript importer for `.cct` and by built-in definitions for known parts.

use serde::Serialize;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug)]
pub struct LibPart {
    pub name: String,
    pub pins: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct Library {
    pub name: String,
    pub path: String,
    pub parts: Vec<LibPart>,
}

#[derive(Serialize, Clone, Debug)]
pub struct Catalog {
    pub dir: Option<String>,
    pub libraries: Vec<Library>,
    pub warnings: Vec<String>,
}

fn latin1(bytes: &[u8]) -> String {
    bytes.iter().map(|&b| b as char).collect()
}

fn is_hex(b: u8) -> bool {
    b.is_ascii_hexdigit()
}

fn parse_hex(bytes: &[u8], mut pos: usize) -> Option<(usize, usize)> {
    let start = pos;
    while pos < bytes.len() && is_hex(bytes[pos]) {
        pos += 1;
    }
    if pos == start {
        return None;
    }
    let s = std::str::from_utf8(&bytes[start..pos]).ok()?;
    let n = usize::from_str_radix(s, 16).ok()?;
    Some((n, pos))
}

/// Find `(8(` records and extract names plus `(h<len> "PIN)` names.
pub fn parse_clf(bytes: &[u8]) -> Vec<LibPart> {
    let mut parts = Vec::new();
    let mut i = 0usize;
    while i + 3 < bytes.len() {
        if &bytes[i..i + 3] != b"(8(" {
            i += 1;
            continue;
        }
        let start = i;
        let mut pos = start + 3;
        let mut name: Option<String> = None;

        if pos < bytes.len() && bytes[pos] == b'l' {
            // (8(l<hex>)(j<hex> "Name)
            if let Some(j) = find_sub(&bytes[pos..], b"(j") {
                let mut q = pos + j + 2;
                if let Some((len, after)) = parse_hex(bytes, q) {
                    q = after;
                    if q < bytes.len() && bytes[q] == b' ' && q + 1 < bytes.len() && bytes[q + 1] == b'"' {
                        let s = q + 2;
                        if s + len <= bytes.len() {
                            name = Some(latin1(&bytes[s..s + len]).trim_end_matches(['\0', ' ', ')']).trim().to_string());
                        }
                    }
                }
            }
        } else {
            // (8(<flags> <hex len> "Name)
            while pos < bytes.len() && !is_hex(bytes[pos]) && bytes[pos] != b'"' {
                pos += 1;
            }
            if let Some((len, after)) = parse_hex(bytes, pos) {
                let mut q = after;
                while q < bytes.len() && (bytes[q] == b' ' || bytes[q] == b'\r' || bytes[q] == b'\n') {
                    q += 1;
                }
                if q < bytes.len() && bytes[q] == b'"' {
                    let s = q + 1;
                    if s + len <= bytes.len() {
                        name = Some(latin1(&bytes[s..s + len]).trim_end_matches(['\0', ' ', ')']).trim().to_string());
                    }
                }
            }
        }

        // block ends at the next `(8(` (good enough: nested records never start with it)
        let end = find_sub(&bytes[start + 3..], b"(8(")
            .map(|off| start + 3 + off)
            .unwrap_or(bytes.len());
        let block = &bytes[start..end];

        if let Some(n) = name {
            if !n.is_empty() && n.len() < 80 && !n.contains('\u{fffd}') {
                let mut pins = Vec::new();
                let mut p = 0usize;
                while p + 2 < block.len() {
                    if &block[p..p + 2] == b"(h" {
                        let mut q = p + 2;
                        if let Some((len, after)) = parse_hex(block, q) {
                            q = after;
                            let mut r = q;
                            while r < block.len() && (block[r] == b' ' || block[r] == b'\r' || block[r] == b'\n') {
                                r += 1;
                            }
                            if r < block.len() && block[r] == b'"' && r + 1 + len <= block.len() {
                                let s = latin1(&block[r + 1..r + 1 + len]);
                                let s = s.trim_end_matches(['\0', ' ', ')']).trim();
                                if !s.is_empty() && s.len() < 40 && !pins.iter().any(|x: &String| x == s) {
                                    pins.push(s.to_string());
                                }
                            }
                        }
                    }
                    p += 1;
                }
                parts.push(LibPart { name: n, pins });
            }
        }
        i = end.max(start + 3);
    }
    parts
}

fn find_sub(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    haystack.windows(needle.len()).position(|w| w == needle)
}

pub fn parse_file(path: &Path) -> Result<Vec<LibPart>, String> {
    let bytes = fs::read(path).map_err(|e| format!("{}: {}", path.display(), e))?;
    Ok(parse_clf(&bytes))
}

pub fn load_catalog(dir: &Path) -> Catalog {
    let mut libs = Vec::new();
    let mut warnings = Vec::new();
    let mut entries: Vec<PathBuf> = Vec::new();
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_file() {
                let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
                if ext == "clf" {
                    entries.push(p);
                }
            }
        }
    }
    entries.sort_by(|a, b| a.file_name().cmp(&b.file_name()));
    for p in entries {
        match parse_file(&p) {
            Ok(mut parts) => {
                parts.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
                libs.push(Library {
                    name: p.file_name().and_then(|s| s.to_str()).unwrap_or("library.clf").to_string(),
                    path: p.to_string_lossy().to_string(),
                    parts,
                });
            }
            Err(e) => warnings.push(e),
        }
    }
    Catalog { dir: Some(dir.to_string_lossy().to_string()), libraries: libs, warnings }
}

/// Directories that may contain the original LIBS folder, most-specific first.
pub fn candidate_dirs(app_dir: Option<PathBuf>, exe_dir: Option<PathBuf>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(p) = std::env::var("LOGICCRAFT_LIBS") {
        out.push(PathBuf::from(p));
    }
    if let Ok(cwd) = std::env::current_dir() {
        for rel in ["LIBS", "../LIBS", "resources/LIBS", "src-tauri/resources/LIBS"] {
            out.push(cwd.join(rel));
        }
    }
    if let Some(e) = exe_dir {
        for rel in ["LIBS", "../LIBS", "../Resources/LIBS", "../../../LIBS", "../../../../LIBS"] {
            out.push(e.join(rel));
        }
    }
    if let Some(a) = app_dir {
        out.push(a.join("LIBS"));
        out.push(a.join("resources/LIBS"));
    }
    let mut seen = BTreeSet::new();
    out.into_iter().filter(|p| p.is_dir() && seen.insert(p.clone())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_simulation_gates() {
        let p = std::path::Path::new("resources/LIBS/Simulation Gates.clf");
        if !p.exists() {
            return;
        }
        let parts = parse_file(p).expect("parse");
        assert!(parts.len() > 40, "parts={}", parts.len());
        let nand = parts.iter().find(|p| p.name == "NAND-2").expect("NAND-2");
        assert!(nand.pins.iter().any(|p| p == "INA"));
        assert!(nand.pins.iter().any(|p| p == "OUT"));
    }

    #[test]
    fn parses_7400_library() {
        let p = std::path::Path::new("resources/LIBS/7400DEVS.CLF");
        if !p.exists() {
            return;
        }
        let parts = parse_file(p).expect("parse");
        assert!(parts.iter().any(|p| p.name == "74_00"));
    }
}
