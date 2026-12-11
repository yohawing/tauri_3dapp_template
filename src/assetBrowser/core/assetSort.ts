import { assetExtension, type AssetEntry, type AssetKind } from "./assetSource";

export type AssetSortKey = "name" | "kind" | "size" | "modified";
export type AssetSortDirection = "asc" | "desc";

export interface AssetSort {
  key: AssetSortKey;
  direction: AssetSortDirection;
}

export const DEFAULT_ASSET_SORT: AssetSort = { key: "name", direction: "asc" };

/** Fixed order of kinds for the Type column (folders are always first anyway). */
const KIND_ORDER: Record<AssetKind, number> = {
  folder: 0,
  scene: 1,
  model: 2,
  material: 3,
  texture: 4,
  hdri: 5,
  audio: 6,
  other: 7,
};

/** Natural, case-insensitive name order ("crate2" before "crate10"). */
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function stem(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? name : name.slice(0, dot);
}

/** Stems first, as file managers do: "crate.glb" before "crate_damaged.glb". */
export function compareAssetNames(a: string, b: string): number {
  return collator.compare(stem(a), stem(b)) || collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

function compareKey(a: AssetEntry, b: AssetEntry, key: AssetSortKey): number {
  switch (key) {
    case "name":
      return 0;
    case "kind":
      return KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
        || compareAssetNames(assetExtension(a.name), assetExtension(b.name));
    case "size":
      return (a.size ?? -1) - (b.size ?? -1);
    case "modified":
      return (a.modified ?? -1) - (b.modified ?? -1);
  }
}

/**
 * Folders first in either direction (Explorer / Finder / VS Code), then by
 * the key; ties fall back to the name in the same direction so the order is
 * total and stable across reloads.
 */
export function sortAssetEntries(entries: readonly AssetEntry[], sort: AssetSort): AssetEntry[] {
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...entries].sort((a, b) => {
    const folderFirst = Number(b.kind === "folder") - Number(a.kind === "folder");
    if (folderFirst !== 0) return folderFirst;
    return sign * (compareKey(a, b, sort.key) || compareAssetNames(a.name, b.name));
  });
}

/** Header click: the same column flips the direction, another starts ascending. */
export function toggleAssetSort(sort: AssetSort, key: AssetSortKey): AssetSort {
  return sort.key === key
    ? { key, direction: sort.direction === "asc" ? "desc" : "asc" }
    : { key, direction: "asc" };
}
