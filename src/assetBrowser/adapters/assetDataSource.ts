import type { AssetDataSource } from "../core/assetSource";
import { createFixtureAssetSource } from "./fixtureAssetSource";

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** True under the Tauri WebView (native paths, import and reveal possible). */
export const assetBrowserHasNativeRuntime = hasTauriRuntime();

/**
 * The app's asset source. A plain browser gets the fixture project tree
 * (mirroring how sceneProjectionDataSource picks DEMO_FIXTURE); under Tauri
 * there is no folder yet, so the browser shows its "No asset folder yet"
 * state until the `read_dir` adapter (next slice) supplies a source here.
 */
export const appAssetDataSource: AssetDataSource | null = assetBrowserHasNativeRuntime
  ? null
  : createFixtureAssetSource();
