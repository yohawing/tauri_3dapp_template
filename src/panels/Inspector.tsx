import { safeDiagnosticText } from "../console/contracts";
import { LazyPanelBoundary } from "../components/LazyPanelBoundary";
import { useT } from "../i18n";
import { dispatchSceneCommand, useSceneProjection } from "../scene/adapters/sceneProjectionDataSource";
import type { SceneProjection } from "../scene/core/projection";
import { InspectorView } from "./InspectorView";
import { SceneNodeInspector } from "./SceneNodeInspector";

export function latestMaterialErrors(results: SceneProjection["commandResults"], nodeId: string): string | undefined {
  const latestByProperty = new Map<string, (typeof results)[number]>();
  for (const result of results) {
    if (
      result.nodeId === nodeId &&
      (result.property === "baseColor" || result.property === "metallic" || result.property === "roughness")
    ) {
      const previous = latestByProperty.get(result.property);
      if (!previous || result.sequence > previous.sequence) latestByProperty.set(result.property, result);
    }
  }
  const errors = [...latestByProperty.values()].flatMap((result) =>
    !result.applied && result.error ? [result.error] : [],
  );
  return errors.length > 0 ? errors.join(" · ") : undefined;
}

/**
 * Data-wired container: subscribes to the Native scene projection singleton
 * and renders the presentational `InspectorView` shell with a
 * `SceneNodeInspector` as its content. `InspectorView` itself has no data
 * source or Tauri dependency — this file wires the app's live scene data and
 * command dispatch to it. The error boundary is keyed on the selection, so a
 * render failure clears when another node is selected.
 */
export function Inspector() {
  const t = useT("inspector");
  const projection = useSceneProjection();
  const selected = projection.selected;
  const summary = projection.nodes.find((node) => node.id === projection.selectedNodeId);
  const materialError = selected ? latestMaterialErrors(projection.commandResults, selected.id) : undefined;
  return (
    <InspectorView summary={summary}>
      {!selected || !summary ? null : (
        <LazyPanelBoundary
          key={selected.id}
          source="inspector"
          diagnosticMessage={(error) => `Inspector controls unavailable: ${safeDiagnosticText(error)}`}
          onError={(error, info) => console.error("[Inspector] controls failed to render", error, info.componentStack)}
          fallback={<div className="inspector-error" role="alert">{t.controlsUnavailable}</div>}
        >
          <SceneNodeInspector
            key={selected.id}
            selected={selected}
            materialError={materialError}
            onCommand={dispatchSceneCommand}
          />
        </LazyPanelBoundary>
      )}
    </InspectorView>
  );
}
