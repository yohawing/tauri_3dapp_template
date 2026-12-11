import { open } from "@tauri-apps/plugin-dialog";
import { useSyncExternalStore } from "react";

/*
 * The asset browser's root folder under Tauri: one native path kept in
 * localStorage (not in the Settings schema), read through an external store
 * so the Outliner re-renders when it changes.
 */

export const ASSET_ROOT_STORAGE_KEY = "tauri3d.assetRoot";

/** Same bound as scene paths (sceneFile.ts MAX_SCENE_PATH_BYTES). */
const MAX_ASSET_ROOT_LENGTH = 4_096;

function storage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    // Access to localStorage can be denied by the embedding WebView; the
    // root then lasts for this session only (as settings/model.ts does).
    return undefined;
  }
}

function readStoredRoot(): string | null {
  try {
    const value = storage()?.getItem(ASSET_ROOT_STORAGE_KEY) ?? null;
    return value !== null && value.length > 0 && value.length <= MAX_ASSET_ROOT_LENGTH ? value : null;
  } catch {
    return null;
  }
}

let currentRoot: string | null | undefined;
const listeners = new Set<() => void>();

export function getAssetRoot(): string | null {
  if (currentRoot === undefined) currentRoot = readStoredRoot();
  return currentRoot;
}

export function setAssetRoot(root: string | null): void {
  const next = root !== null && root.length > 0 && root.length <= MAX_ASSET_ROOT_LENGTH ? root : null;
  if (next === getAssetRoot()) return;
  currentRoot = next;
  try {
    const store = storage();
    if (next === null) store?.removeItem(ASSET_ROOT_STORAGE_KEY);
    else store?.setItem(ASSET_ROOT_STORAGE_KEY, next);
  } catch {
    // Quota or denied access: keep the in-memory value.
  }
  for (const listener of listeners) listener();
}

function subscribeAssetRoot(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAssetRoot(): string | null {
  return useSyncExternalStore(subscribeAssetRoot, getAssetRoot, getAssetRoot);
}

/**
 * Asks for a folder with the native dialog and stores it. Resolves to the new
 * root, or null when the user cancelled (the root stays as it was).
 */
export async function chooseAssetRoot(): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, defaultPath: getAssetRoot() ?? undefined });
  if (typeof picked !== "string" || picked.length === 0) return null;
  if (picked.length > MAX_ASSET_ROOT_LENGTH) {
    throw new Error(`Asset folder path exceeds the ${MAX_ASSET_ROOT_LENGTH}-character limit`);
  }
  setAssetRoot(picked);
  return getAssetRoot();
}

/** Test hook: forget the cached root so the next read goes to storage. */
export function resetAssetRootForTests(): void {
  currentRoot = undefined;
  listeners.clear();
}
