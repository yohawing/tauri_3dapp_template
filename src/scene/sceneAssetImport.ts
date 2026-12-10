import { createContext, useContext } from "react";

/**
 * Imports a 3D asset into the open scene by its native path (the scene file
 * controller's importAssetAtPath). App provides it to the docked panels; null
 * where there is no scene file controller (catalog, tests).
 */
export const SceneAssetImportContext = createContext<((path: string) => void) | null>(null);

export function useSceneAssetImport(): ((path: string) => void) | null {
  return useContext(SceneAssetImportContext);
}
