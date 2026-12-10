import { useCallback, useEffect, useRef, useState } from "react";
import { appAssetDataSource, assetBrowserHasNativeRuntime } from "../assetBrowser/adapters/assetDataSource";
import { revealNativeAssetPath } from "../assetBrowser/adapters/tauriAssetSource";
import { chooseAssetRoot, useAssetRoot } from "../assetBrowser/assetRoot";
import { createNavigationHistory } from "../assetBrowser/core/navigationHistory";
import { boundedDiagnosticText } from "../console/contracts";
import { useSceneAssetImport } from "../scene/sceneAssetImport";
import {
  dispatchSceneCommand,
  selectSceneNode,
  useSceneProjection,
} from "../scene/adapters/sceneProjectionDataSource";
import type { SceneNodeSummary } from "../scene/core/projection";
import {
  OutlinerView,
  MAX_OUTLINER_QUERY_BYTES,
  normalizeOutlinerQuery,
  type OutlinerOpenState,
  type OutlinerTab,
} from "./OutlinerView";
import { AssetBrowserView, createAssetBrowserState, type AssetBrowserState } from "./AssetBrowserView";

export { MAX_OUTLINER_QUERY_BYTES, normalizeOutlinerQuery };

// Module-level (outside React) so expand/collapse state survives this
// container unmounting — e.g. dockview closing/reopening the Outliner tab —
// as long as the module itself stays loaded. Mirrors how
// sceneProjectionDataSource's own singleton survives the same remounts.
// Scoped to the process/tab lifetime only: a full page reload resets it,
// same as every other in-memory projection state this panel already reads.
let sharedOutlinerOpenState: OutlinerOpenState = {};
// Same lifetime for the selected tab and the asset browser's folder,
// history, view mode and sort.
let sharedOutlinerTab: OutlinerTab = "outliner";
let sharedAssetBrowserState: AssetBrowserState = createAssetBrowserState();
// Root the shared asset state belongs to; undefined until the first render.
let sharedAssetRoot: string | null | undefined;

function reportAssetFailure(action: string, error: unknown) {
  const message = `${action} failed: ${boundedDiagnosticText(error)}`;
  console.warn(`[Assets] ${message}`);
  window.dispatchEvent(
    new CustomEvent("tauri3d:diagnostic", {
      detail: { level: "error", source: "outliner", message },
    }),
  );
}

const chooseRoot = () => {
  chooseAssetRoot().catch((error: unknown) => reportAssetFailure("Choosing the asset folder", error));
};

/**
 * Data-wired container: subscribes to the Native scene projection singleton
 * and renders the presentational `OutlinerView`. All scene-shape logic
 * (tree building, row rendering, search filtering) lives in OutlinerView —
 * this file's only job is wiring the app's live data source to it.
 */
export function Outliner({ uiScale = 1 }: { uiScale?: number }) {
  const projection = useSceneProjection();
  const [query, setQuery] = useState("");
  const [openState, setOpenState] = useState<OutlinerOpenState>(sharedOutlinerOpenState);
  const [activeTab, setActiveTab] = useState<OutlinerTab>(sharedOutlinerTab);
  const [assetState, setAssetState] = useState<AssetBrowserState>(sharedAssetBrowserState);
  const importAsset = useSceneAssetImport();
  const visibilityFailureRef = useRef<number | null>(null);
  const assetRoot = useAssetRoot();
  const assetSource = appAssetDataSource(assetRoot);

  if (sharedAssetRoot === undefined) {
    sharedAssetRoot = assetRoot;
  } else if (sharedAssetRoot !== assetRoot) {
    // A new root: back to its top with no history; view and sort stay.
    // Selection and search reset too, because the view is keyed by root.
    sharedAssetRoot = assetRoot;
    sharedAssetBrowserState = { ...sharedAssetBrowserState, history: createNavigationHistory() };
    setAssetState(sharedAssetBrowserState);
  }

  const handleActiveTabChange = useCallback((next: OutlinerTab) => {
    sharedOutlinerTab = next;
    setActiveTab(next);
  }, []);

  const handleAssetStateChange = useCallback((next: AssetBrowserState) => {
    sharedAssetBrowserState = next;
    setAssetState(next);
  }, []);

  const handleOpenStateChange = useCallback((next: OutlinerOpenState) => {
    sharedOutlinerOpenState = next;
    setOpenState(next);
  }, []);

  useEffect(() => {
    const failure = [...projection.commandResults]
      .reverse()
      .find((result) => result.property === "visibility" && !result.applied);
    if (!failure || visibilityFailureRef.current === failure.sequence) return;
    visibilityFailureRef.current = failure.sequence;
    const message = `Visibility rejected for ${failure.nodeId}: ${failure.error ?? "unsupported scene node"}`;
    console.warn(`[Outliner] ${message}`);
    window.dispatchEvent(
      new CustomEvent("tauri3d:diagnostic", {
        detail: { level: "warn", source: "outliner", message },
      }),
    );
  }, [projection.commandResults]);

  const onSelect = useCallback((nodeId: string) => {
    selectSceneNode(nodeId);
  }, []);

  const onToggleVisibility = useCallback((node: SceneNodeSummary) => {
    dispatchSceneCommand({ type: "setVisibility", nodeId: node.id, visible: !node.visible });
  }, []);

  const revealAsset = useCallback(
    (nativePath: string) => {
      if (assetRoot === null) return;
      revealNativeAssetPath(assetRoot, nativePath).catch((error: unknown) =>
        reportAssetFailure("Reveal in file manager", error),
      );
    },
    [assetRoot],
  );

  return (
    <OutlinerView
      nodes={projection.nodes}
      selectedNodeId={projection.selectedNodeId}
      query={query}
      uiScale={uiScale}
      onQueryChange={setQuery}
      onSelect={onSelect}
      onToggleVisibility={onToggleVisibility}
      openState={openState}
      onOpenStateChange={handleOpenStateChange}
      activeTab={activeTab}
      onActiveTabChange={handleActiveTabChange}
      assets={(
        <AssetBrowserView
          key={assetRoot ?? ""}
          source={assetSource}
          state={assetState}
          onStateChange={handleAssetStateChange}
          uiScale={uiScale}
          onImport={importAsset ?? undefined}
          onReveal={assetBrowserHasNativeRuntime && assetRoot !== null ? revealAsset : undefined}
          onChooseRoot={assetBrowserHasNativeRuntime ? chooseRoot : undefined}
        />
      )}
    />
  );
}
