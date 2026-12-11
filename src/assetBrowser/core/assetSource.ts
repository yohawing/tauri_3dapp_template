/**
 * Port of the asset browser: where folder listings come from.
 *
 * Paths are the source's own: `""` is the root, and every other path is
 * `/`-separated relative to it ("Models/Props"). The UI only joins and splits
 * them with the helpers below, so an adapter over a real folder (the Tauri
 * `read_dir` adapter, next slice) maps them to native paths on its side and
 * hands native paths out through `nativePath`.
 */

export type AssetKind = "folder" | "model" | "texture" | "hdri" | "audio" | "scene" | "material" | "other";

export interface AssetEntry {
  /** Display name, with extension. */
  name: string;
  /** Source path of the entry (see the module comment). */
  path: string;
  kind: AssetKind;
  /** Bytes; absent for folders and when the source cannot tell. */
  size?: number;
  /** Last modification, ms since the epoch. */
  modified?: number;
}

export interface AssetDataSource {
  /** Label of the root folder (first breadcrumb segment). */
  rootLabel: string;
  /** Entries directly inside `path`. Rejects when the folder cannot be read. */
  list(path: string): Promise<AssetEntry[]>;
  /**
   * Change notifications: `path` is the folder whose listing changed, or
   * undefined when anything may have. Returns the unsubscribe function.
   */
  subscribe?(listener: (path?: string) => void): () => void;
  /**
   * Native filesystem path of an entry, when the source has one. Import into
   * the scene and "Reveal in file manager" need it; the browser fixture has
   * none, so both stay disabled there.
   */
  nativePath?(path: string): string | null;
}

/** Extensions per kind, lower case, without the dot. */
const KIND_EXTENSIONS: Record<Exclude<AssetKind, "folder" | "other">, readonly string[]> = {
  model: ["glb", "gltf", "fbx", "obj", "dae", "usd", "usda", "usdc", "usdz", "stl", "ply", "3ds", "blend", "abc", "vrm"],
  texture: ["png", "jpg", "jpeg", "webp", "tga", "bmp", "gif", "tif", "tiff", "ktx", "ktx2", "dds", "basis", "avif"],
  hdri: ["hdr", "exr"],
  audio: ["wav", "mp3", "ogg", "flac", "m4a", "aac", "aif", "aiff", "opus"],
  scene: ["t3scene"],
  material: ["mtl", "mat", "t3mat", "material"],
};

const KIND_BY_EXTENSION: ReadonlyMap<string, AssetKind> = new Map(
  Object.entries(KIND_EXTENSIONS).flatMap(([kind, extensions]) =>
    extensions.map((extension) => [extension, kind as AssetKind] as const),
  ),
);

/** Extensions `import_scene_asset` accepts (sceneFile.ts ASSET_FILTER). */
const IMPORTABLE_EXTENSIONS: ReadonlySet<string> = new Set(["glb", "gltf", "fbx"]);

/** Lower-case extension after the last dot, or "" (".hidden" has none). */
export function assetExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 || dot === name.length - 1 ? "" : name.slice(dot + 1).toLowerCase();
}

/**
 * Kind of a file from its name. Folders are known from the listing itself,
 * never from a name. The app's scene documents are `*.scene.json`, so that
 * double extension is a scene too.
 */
export function assetKindFromName(name: string): Exclude<AssetKind, "folder"> {
  if (name.toLowerCase().endsWith(".scene.json")) return "scene";
  const kind = KIND_BY_EXTENSION.get(assetExtension(name));
  return kind === undefined || kind === "folder" ? "other" : kind;
}

/** A model the scene can import as it is (glTF / GLB / FBX). */
export function isImportableModel(entry: Pick<AssetEntry, "name" | "kind">): boolean {
  return entry.kind === "model" && IMPORTABLE_EXTENSIONS.has(assetExtension(entry.name));
}

export function joinAssetPath(parent: string, name: string): string {
  return parent === "" ? name : `${parent}/${name}`;
}

/** Parent folder of `path`; the root is its own parent. */
export function parentAssetPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** Folder names from the root down to `path` (empty for the root). */
export function assetPathSegments(path: string): string[] {
  return path === "" ? [] : path.split("/");
}

/** `path` and every folder above it, root first: "a/b" -> ["", "a", "a/b"]. */
export function assetPathAncestry(path: string): string[] {
  const segments = assetPathSegments(path);
  return ["", ...segments.map((_, index) => segments.slice(0, index + 1).join("/"))];
}
