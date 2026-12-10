import type { SceneCommand, SceneProjection, SelectedSceneNode } from "../core/projection";

/**
 * Browser-only scene data for `SceneProjectionDataSource` when no Tauri
 * runtime is present. Pure data: no three.js, no Native calls.
 */
export interface SceneFixture {
  /** Initial projection; its `selected` must equal `details(selectedNodeId)`. */
  projection: SceneProjection;
  /** Inspector payload for a node, before any browser-side edit. */
  details(nodeId: string): SelectedSceneNode | null;
  /** Error text when the fixture rejects a command, or null to apply it. */
  reject(command: SceneCommand): string | null;
}
