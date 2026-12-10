import { invoke } from "@tauri-apps/api/core";
import {
  assetKindFromName,
  joinAssetPath,
  type AssetDataSource,
  type AssetEntry,
} from "../core/assetSource";

/*
 * The asset source over a real folder under Tauri: `list_asset_dir` and
 * `reveal_asset_path` in src-tauri/src/asset_dir.rs. Rust validates the asset
 * path and keeps it inside the root; native paths are built here from the
 * root string the user chose, so they never carry a canonicalized `\\?\`
 * prefix.
 */

/** One listing entry as `list_asset_dir` sends it. */
interface AssetDirEntry {
  name: string;
  isDir: boolean;
  size: number | null;
  modified: number | null;
}

/** Last component of a native folder path ("D:\\Art\\Project\\" -> "Project"). */
export function assetRootLabel(root: string): string {
  const trimmed = root.replace(/[\\/]+$/, "");
  const label = trimmed.slice(Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\")) + 1);
  // A drive or filesystem root has no last component; show it whole.
  return label === "" || label.endsWith(":") ? root : label;
}

/** Native path of an asset path, with the root's own separator. */
export function nativeAssetPath(root: string, path: string): string {
  if (path === "") return root;
  const separator = root.includes("\\") ? "\\" : "/";
  const base = root.endsWith(separator) ? root : `${root}${separator}`;
  return base + path.split("/").join(separator);
}

function toAssetEntry(parent: string, entry: AssetDirEntry): AssetEntry {
  const result: AssetEntry = {
    name: entry.name,
    path: joinAssetPath(parent, entry.name),
    kind: entry.isDir ? "folder" : assetKindFromName(entry.name),
  };
  if (!entry.isDir && typeof entry.size === "number") result.size = entry.size;
  if (typeof entry.modified === "number") result.modified = entry.modified;
  return result;
}

export function createTauriAssetSource(root: string): AssetDataSource {
  return {
    rootLabel: assetRootLabel(root),
    async list(path) {
      const entries = await invoke<AssetDirEntry[]>("list_asset_dir", { root, path });
      return entries.map((entry) => toAssetEntry(path, entry));
    },
    // No file watcher: refresh every open listing when the window regains
    // focus, which covers coming back from the file manager.
    subscribe(listener) {
      const onFocus = () => listener(undefined);
      window.addEventListener("focus", onFocus);
      return () => window.removeEventListener("focus", onFocus);
    },
    nativePath: (path) => nativeAssetPath(root, path),
  };
}

/**
 * Asset path of a native path built by `nativeAssetPath`, or null when it is
 * not under `root` (the inverse the reveal callback needs).
 */
export function assetPathFromNative(root: string, native: string): string | null {
  if (native === root) return "";
  const separator = root.includes("\\") ? "\\" : "/";
  const base = root.endsWith(separator) ? root : `${root}${separator}`;
  if (!native.startsWith(base) || native.length === base.length) return null;
  return native.slice(base.length).split(separator).join("/");
}

/** Shows the native path `native` (inside `root`) in the OS file manager. */
export function revealNativeAssetPath(root: string, native: string): Promise<void> {
  const path = assetPathFromNative(root, native);
  if (path === null) return Promise.reject(new Error("The item is outside the asset folder"));
  return invoke<void>("reveal_asset_path", { root, path });
}
