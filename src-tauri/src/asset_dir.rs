//! Asset browser backend: lists one folder under the user's asset root and
//! reveals an item in the OS file manager.
//!
//! The frontend speaks in asset paths: `""` is the root, every other path is
//! `/`-separated segments relative to it (see `src/assetBrowser/core/
//! assetSource.ts`). Both commands take the root as the user chose it plus
//! such a path, validate the path, and refuse anything that resolves outside
//! the root once symlinks are followed. Native paths never travel back to the
//! frontend: it builds them itself from the root string, so the Windows
//! verbatim `\\?\` prefix of `canonicalize` stays inside this module.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;

/// Bound on the root and the relative path, matching the scene path limit.
const MAX_ASSET_PATH_BYTES: usize = 4_096;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AssetDirEntry {
    name: String,
    is_dir: bool,
    /// Bytes; files only.
    size: Option<u64>,
    /// Last modification, ms since the epoch.
    modified: Option<f64>,
}

/// Segments of an asset path, or why it is not one.
fn asset_path_segments(path: &str) -> Result<Vec<&str>, String> {
    if path.is_empty() {
        return Ok(Vec::new());
    }
    if path.len() > MAX_ASSET_PATH_BYTES {
        return Err(format!(
            "Asset path exceeds the {MAX_ASSET_PATH_BYTES}-byte limit"
        ));
    }
    if path.starts_with('/') {
        return Err("Asset path must be relative to the asset folder".to_string());
    }
    let segments: Vec<&str> = path.split('/').collect();
    for segment in &segments {
        if segment.is_empty()
            || *segment == "."
            || *segment == ".."
            || segment.contains(['\\', ':', '\0'])
        {
            return Err(format!("Invalid asset path: {path}"));
        }
    }
    Ok(segments)
}

fn io_message(error: &std::io::Error) -> String {
    match error.kind() {
        std::io::ErrorKind::NotFound => "the folder does not exist".to_string(),
        std::io::ErrorKind::PermissionDenied => "access was denied".to_string(),
        _ => error.to_string(),
    }
}

/// The item at `path` under `root`, as the user's root spells it, after
/// checking that its canonical form stays inside the canonical root.
fn resolve_asset_path(root: &str, path: &str) -> Result<PathBuf, String> {
    if root.is_empty() {
        return Err("No asset folder is set".to_string());
    }
    if root.len() > MAX_ASSET_PATH_BYTES {
        return Err(format!(
            "Asset folder path exceeds the {MAX_ASSET_PATH_BYTES}-byte limit"
        ));
    }
    let root_path = Path::new(root);
    if !root_path.is_absolute() {
        return Err("The asset folder must be an absolute path".to_string());
    }
    let segments = asset_path_segments(path)?;
    let canonical_root = fs::canonicalize(root_path)
        .map_err(|error| format!("The asset folder cannot be opened: {}", io_message(&error)))?;
    let mut joined = root_path.to_path_buf();
    for segment in segments {
        joined.push(segment);
    }
    let canonical = fs::canonicalize(&joined)
        .map_err(|error| format!("The item cannot be opened: {}", io_message(&error)))?;
    if !canonical.starts_with(&canonical_root) {
        return Err("The item is outside the asset folder".to_string());
    }
    Ok(joined)
}

#[cfg(windows)]
fn is_hidden_or_system(metadata: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
    const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;
    metadata.file_attributes() & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM) != 0
}

#[cfg(not(windows))]
fn is_hidden_or_system(_metadata: &fs::Metadata) -> bool {
    false
}

fn list_asset_dir_blocking(root: &str, path: &str) -> Result<Vec<AssetDirEntry>, String> {
    let folder = resolve_asset_path(root, path)?;
    let read = fs::read_dir(&folder)
        .map_err(|error| format!("The folder cannot be read: {}", io_message(&error)))?;
    let mut entries = Vec::new();
    for entry in read {
        // One unreadable entry must not hide the rest of the folder.
        let Ok(entry) = entry else { continue };
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        // Follows symlinks; a broken link has no metadata and is skipped.
        let Ok(metadata) = fs::metadata(entry.path()) else {
            continue;
        };
        if is_hidden_or_system(&metadata) {
            continue;
        }
        let is_dir = metadata.is_dir();
        let modified = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as f64);
        entries.push(AssetDirEntry {
            name,
            is_dir,
            size: (!is_dir).then_some(metadata.len()),
            modified,
        });
    }
    Ok(entries)
}

#[tauri::command]
pub(crate) async fn list_asset_dir(
    root: String,
    path: String,
) -> Result<Vec<AssetDirEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || list_asset_dir_blocking(&root, &path))
        .await
        .map_err(|error| format!("Asset folder listing failed: {error}"))?
}

fn reveal_blocking(root: &str, path: &str) -> Result<(), String> {
    let item = resolve_asset_path(root, path)?;
    let mut command = reveal_command(&item);
    let mut child = command
        .spawn()
        .map_err(|error| format!("The file manager could not be opened: {error}"))?;
    // Explorer exits with 1 even on success, so the status means nothing;
    // wait only so the child is reaped.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(windows)]
fn reveal_command(item: &Path) -> std::process::Command {
    use std::os::windows::process::CommandExt;
    // Explorer parses `/select,"<path>"` itself and wants backslashes; the
    // default argument quoting would wrap the whole switch and break it.
    let native = item.to_string_lossy().replace('/', "\\");
    let mut command = std::process::Command::new("explorer.exe");
    command.raw_arg(format!("/select,\"{native}\""));
    command
}

#[cfg(target_os = "macos")]
fn reveal_command(item: &Path) -> std::process::Command {
    let mut command = std::process::Command::new("open");
    command.arg("-R").arg(item);
    command
}

#[cfg(all(not(windows), not(target_os = "macos")))]
fn reveal_command(item: &Path) -> std::process::Command {
    let folder = if item.is_dir() {
        item
    } else {
        item.parent().unwrap_or(item)
    };
    let mut command = std::process::Command::new("xdg-open");
    command.arg(folder);
    command
}

#[tauri::command]
pub(crate) async fn reveal_asset_path(root: String, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || reveal_blocking(&root, &path))
        .await
        .map_err(|error| format!("Reveal failed: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::SystemTime;

    fn temp_root(label: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let root = std::env::temp_dir().join(format!("tauri3d-asset-dir-{label}-{nonce}"));
        fs::create_dir_all(&root).expect("create temp root");
        root
    }

    #[test]
    fn accepts_the_root_and_relative_segments() {
        assert_eq!(asset_path_segments("").unwrap(), Vec::<&str>::new());
        assert_eq!(asset_path_segments("Models").unwrap(), vec!["Models"]);
        assert_eq!(
            asset_path_segments("Models/Props/crate.glb").unwrap(),
            vec!["Models", "Props", "crate.glb"]
        );
        assert_eq!(
            asset_path_segments("my file..glb").unwrap(),
            vec!["my file..glb"]
        );
    }

    #[test]
    fn rejects_escaping_and_malformed_paths() {
        for path in [
            "/Models",
            "Models/",
            "Models//Props",
            ".",
            "..",
            "Models/../..",
            "Models/./Props",
            "Models\\Props",
            "C:",
            "C:/Windows",
            "a\0b",
        ] {
            assert!(
                asset_path_segments(path).is_err(),
                "{path:?} should be rejected"
            );
        }
        assert!(asset_path_segments(&"a".repeat(MAX_ASSET_PATH_BYTES + 1)).is_err());
    }

    #[test]
    fn lists_files_and_folders_without_dot_entries() {
        let root = temp_root("list");
        fs::create_dir(root.join("Models")).unwrap();
        fs::write(root.join("crate.glb"), [0u8; 10]).unwrap();
        fs::write(root.join(".hidden"), b"x").unwrap();
        fs::create_dir(root.join(".git")).unwrap();
        fs::write(root.join("Models").join("robot.fbx"), [0u8; 3]).unwrap();
        let root_text = root.to_str().unwrap();

        let mut entries = list_asset_dir_blocking(root_text, "").unwrap();
        entries.sort_by(|a, b| a.name.cmp(&b.name));
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].name, "Models");
        assert!(entries[0].is_dir);
        assert_eq!(entries[0].size, None);
        assert_eq!(entries[1].name, "crate.glb");
        assert!(!entries[1].is_dir);
        assert_eq!(entries[1].size, Some(10));
        assert!(entries[1].modified.is_some_and(|ms| ms > 0.0));

        let nested = list_asset_dir_blocking(root_text, "Models").unwrap();
        assert_eq!(nested.len(), 1);
        assert_eq!(nested[0].name, "robot.fbx");
        assert_eq!(nested[0].size, Some(3));

        let json = serde_json::to_value(&nested[0]).unwrap();
        assert_eq!(json["isDir"], false);
        assert!(json.get("is_dir").is_none());

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn refuses_parent_segments_and_missing_folders() {
        let root = temp_root("reject");
        fs::create_dir(root.join("Inner")).unwrap();
        let inner = root.join("Inner");
        let inner_text = inner.to_str().unwrap();

        assert!(list_asset_dir_blocking(inner_text, "..").is_err());
        assert!(list_asset_dir_blocking(inner_text, "../Inner").is_err());
        let missing = list_asset_dir_blocking(inner_text, "Nope").unwrap_err();
        assert!(missing.contains("does not exist"), "{missing}");
        let gone = list_asset_dir_blocking(root.join("Gone").to_str().unwrap(), "").unwrap_err();
        assert!(gone.contains("asset folder"), "{gone}");
        assert!(list_asset_dir_blocking("relative/root", "").is_err());
        assert!(list_asset_dir_blocking("", "").is_err());

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_file_is_not_a_folder() {
        let root = temp_root("file");
        fs::write(root.join("notes.md"), b"x").unwrap();
        assert!(list_asset_dir_blocking(root.to_str().unwrap(), "notes.md").is_err());
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn skips_hidden_and_system_entries_on_windows() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = temp_root("attrs");
        fs::write(root.join("visible.png"), b"x").unwrap();
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .attributes(0x2)
            .open(root.join("desktop.ini"))
            .unwrap();
        let entries = list_asset_dir_blocking(root.to_str().unwrap(), "").unwrap();
        let names: Vec<_> = entries.iter().map(|entry| entry.name.as_str()).collect();
        assert_eq!(names, vec!["visible.png"]);
        fs::remove_dir_all(&root).unwrap();
    }
}
