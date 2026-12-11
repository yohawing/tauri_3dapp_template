import type { AssetDataSource } from "../core/assetSource";
import { createFixtureAssetSource } from "./fixtureAssetSource";
import { createTauriAssetSource } from "./tauriAssetSource";

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** True under the Tauri WebView (native paths, import and reveal possible). */
export const assetBrowserHasNativeRuntime = hasTauriRuntime();

const fixtureSource: AssetDataSource | null = assetBrowserHasNativeRuntime ? null : createFixtureAssetSource();

// One source per root, kept across Outliner remounts so the listings of an
// unchanged root are not thrown away by a dockview tab switch.
let cachedRoot: string | null = null;
let cachedSource: AssetDataSource | null = null;

/**
 * The app's asset source. A plain browser always gets the fixture project
 * tree (mirroring how sceneProjectionDataSource picks DEMO_FIXTURE); under
 * Tauri it is the folder at `root` (assetRoot.ts), or null while no folder is
 * chosen, and the browser then shows its "No asset folder yet" state.
 */
export function appAssetDataSource(root: string | null): AssetDataSource | null {
  if (!assetBrowserHasNativeRuntime) return fixtureSource;
  if (root === null) return null;
  if (root !== cachedRoot || cachedSource === null) {
    cachedRoot = root;
    cachedSource = createTauriAssetSource(root);
  }
  return cachedSource;
}
