import { useMemo, useRef } from "react";
import {
  SchemaPropertyPanel,
  hexToLinear,
  linearToHex,
  type PropertyField,
  type PropertyGroup,
} from "../components/property";
import { useT } from "../i18n";
import type { inspectorMessages } from "../i18n/messages/inspector";
import type {
  SceneCommand,
  SceneLightType,
  SceneTransform,
  SelectedSceneNode,
} from "../scene/core/projection";
import { INSPECTOR_FIELD_RENDERERS } from "./InspectorFields";

export type SceneCommandDispatch = (command: SceneCommand) => void;

type InspectorText = (typeof inspectorMessages)["en"];
type Vector3 = [number, number, number];
type Rgba = [number, number, number, number];

/*
 * Colour boundary. The Native projection carries kiss3d colours, which are
 * linear: the renderer decodes its own hex constants with `powf(2.2)`
 * (`ds_color` in src-tauri/src/renderer.rs) and the tonemap pass encodes every
 * frame with `pow(c, 1 / 2.2)` (vendor/kiss3d-toon/.../tonemap_ops.wgsl). The
 * inspector shows the on-screen sRGB hex, so it converts with the same plain
 * 2.2 curve, not the piecewise sRGB one (that is three.js's, see
 * ThreeObjectInspector).
 */
const SCENE_COLOR_CURVE = "gamma22";

/** Linear scene colour -> the display hex the viewport shows. */
export function sceneColorToHex(color: readonly number[]): string {
  return linearToHex([color[0] ?? 0, color[1] ?? 0, color[2] ?? 0], SCENE_COLOR_CURVE);
}

/** Display hex -> linear scene colour, keeping the existing alpha. */
export function hexToSceneColor(hex: string, alpha: number): Rgba {
  const [r, g, b] = hexToLinear(hex, SCENE_COLOR_CURVE);
  return [r, g, b, alpha];
}

function lightTypeLabel(type: SceneLightType, t: InspectorText): string {
  if (type === "directional") return t.lightDirectional;
  if (type === "point") return t.lightPoint;
  return t.lightSpot;
}

/** Null when Native would refuse the transform (non-finite, zero quaternion, non-positive scale). */
function validTransform(transform: SceneTransform): SceneTransform | null {
  const { translation, rotation, scale } = transform;
  if (![...translation, ...rotation, ...scale].every(Number.isFinite)) return null;
  if (rotation.every((component) => component === 0)) return null;
  if (scale.some((component) => component <= 0)) return null;
  return transform;
}

function validDirection(direction: Vector3): Vector3 | null {
  if (!direction.every(Number.isFinite) || direction.every((component) => component === 0)) return null;
  return direction;
}

/**
 * The inspector's sections for one Native selection, as property groups:
 * Transform, then Light or Material. Every edit becomes a `SceneCommand`;
 * edits Native would refuse are dropped here, and the field's edit buffer
 * snaps back to the projection.
 */
export function sceneNodeGroups(
  selected: SelectedSceneNode,
  t: InspectorText,
  dispatch: SceneCommandDispatch,
  materialError?: string,
): PropertyGroup[] {
  const nodeId = selected.id;
  const current = selected.transform;
  const setTransform = (patch: Partial<SceneTransform>) => {
    const transform = validTransform({ ...current, ...patch });
    if (transform) dispatch({ type: "setTransform", nodeId, transform });
  };
  const editable = selected.transformEditable;

  const groups: PropertyGroup[] = [
    {
      id: "transform",
      title: t.transform,
      fields: [
        {
          kind: "vector3",
          key: "position",
          label: t.position,
          value: current.translation,
          unit: "m",
          step: 0.01,
          decimals: 3,
          onChange: editable ? (translation) => setTransform({ translation }) : undefined,
        },
        {
          kind: "euler",
          key: "rotation",
          label: t.rotation,
          value: current.rotation,
          onChange: editable ? (rotation) => setTransform({ rotation }) : undefined,
        },
        {
          kind: "vector3",
          key: "scale",
          label: t.scale,
          value: current.scale,
          step: 0.01,
          decimals: 3,
          onChange: editable ? (scale) => setTransform({ scale }) : undefined,
        },
      ],
    },
  ];

  const light = selected.light;
  if (light) {
    const fields: PropertyField[] = [
      { kind: "text", key: "type", label: t.type, value: lightTypeLabel(light.lightType, t) },
      {
        kind: "color",
        key: "color",
        label: t.color,
        value: sceneColorToHex(light.color),
        onChange: (hex) => dispatch({ type: "setLightColor", nodeId, color: hexToSceneColor(hex, light.color[3]) }),
      },
      {
        kind: "scalar",
        key: "intensity",
        label: t.intensity,
        value: light.intensity,
        min: 0,
        max: 20,
        step: 0.1,
        onChange: (value) => dispatch({ type: "setLightIntensity", nodeId, value }),
      },
    ];
    if (light.direction) {
      fields.push({
        kind: "vector3",
        key: "direction",
        label: t.direction,
        value: light.direction,
        step: 0.01,
        decimals: 3,
        onChange: (value) => {
          const direction = validDirection(value);
          if (direction) dispatch({ type: "setLightDirection", nodeId, direction });
        },
      });
    }
    fields.push(
      {
        kind: "boolean",
        key: "enabled",
        label: t.enabled,
        value: light.enabled,
        onChange: (enabled) => dispatch({ type: "setLightEnabled", nodeId, enabled }),
      },
      {
        kind: "boolean",
        key: "castShadows",
        label: t.castShadows,
        value: light.castsShadows,
        onChange: (castsShadows) => dispatch({ type: "setLightCastsShadows", nodeId, castsShadows }),
      },
    );
    groups.push({ id: "light", title: t.light, fields });
  }

  const material = selected.material;
  if (material) {
    groups.push({
      id: "material",
      title: t.material,
      error: materialError,
      fields: [
        {
          kind: "color",
          key: "color",
          label: t.color,
          value: sceneColorToHex(material.color),
          onChange: (hex) => dispatch({ type: "setBaseColor", nodeId, color: hexToSceneColor(hex, material.color[3]) }),
        },
        {
          kind: "scalar",
          key: "metallic",
          label: t.metallic,
          value: material.metallic,
          min: 0,
          max: 1,
          step: 0.01,
          onChange: (value) => dispatch({ type: "setMetallic", nodeId, value }),
        },
        {
          kind: "scalar",
          key: "roughness",
          label: t.roughness,
          value: material.roughness,
          min: 0,
          max: 1,
          step: 0.01,
          onChange: (value) => dispatch({ type: "setRoughness", nodeId, value }),
        },
      ],
    });
  }

  return groups;
}

export interface SceneNodeInspectorProps {
  selected: SelectedSceneNode;
  /** Latest refused material command, shown on the Material section. */
  materialError?: string;
  /** Where edits go. The host owns the transport (Tauri IPC, fixture, etc). */
  onCommand: SceneCommandDispatch;
}

/**
 * Transform / light / material editor for a Native `SelectedSceneNode`, drawn
 * with the in-house property panel. Values come from the polled projection;
 * each field's edit buffer keeps the user's value on screen until the
 * projection catches up. Key it on the node id so buffers reset per selection.
 */
export function SceneNodeInspector({ selected, materialError, onCommand }: SceneNodeInspectorProps) {
  const t = useT("inspector");
  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;
  const groups = useMemo(
    () => sceneNodeGroups(selected, t, (command) => onCommandRef.current(command), materialError),
    [selected, t, materialError],
  );
  return (
    <SchemaPropertyPanel
      groups={groups}
      fieldRenderers={INSPECTOR_FIELD_RENDERERS}
      className="inspector-properties"
      aria-label={t.inspector}
    />
  );
}
