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
import {
  NATIVE_CUBE_ID,
  NATIVE_CUBE_MATERIAL_DEFAULTS,
  NATIVE_KEY_LIGHT_DEFAULTS,
  NATIVE_KEY_LIGHT_ID,
  NATIVE_TRANSFORM_DEFAULTS,
  NO_AUTHORED_DEFAULT,
  sameDirection,
} from "./nativeSceneDefaults";

export type SceneCommandDispatch = (command: SceneCommand) => void;

/**
 * Per inspector group, the sequence of the latest refused command (from the
 * projection's `commandResults`). A new value drops that group's held edits
 * at once, so a refused edit snaps back without waiting for the buffer's
 * quiet-period release.
 */
export interface SceneNodeRejections {
  transform?: number;
  light?: number;
  material?: number;
}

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
 * snaps back to the projection. Reset arrows restore the Native defaults
 * (nativeSceneDefaults.ts) through the same commands.
 */
export function sceneNodeGroups(
  selected: SelectedSceneNode,
  t: InspectorText,
  dispatch: SceneCommandDispatch,
  materialError?: string,
  rejections: SceneNodeRejections = {},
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
      rejectedSequence: rejections.transform,
      fields: [
        {
          kind: "vector3",
          key: "position",
          label: t.position,
          value: current.translation,
          unit: "m",
          step: 0.01,
          decimals: 3,
          reset: { default: NATIVE_TRANSFORM_DEFAULTS.translation },
          onChange: editable ? (translation) => setTransform({ translation }) : undefined,
        },
        {
          kind: "euler",
          key: "rotation",
          label: t.rotation,
          value: current.rotation,
          reset: { default: NATIVE_TRANSFORM_DEFAULTS.rotation },
          onChange: editable ? (rotation) => setTransform({ rotation }) : undefined,
        },
        {
          kind: "vector3",
          key: "scale",
          label: t.scale,
          value: current.scale,
          step: 0.01,
          decimals: 3,
          reset: { default: NATIVE_TRANSFORM_DEFAULTS.scale },
          onChange: editable ? (scale) => setTransform({ scale }) : undefined,
        },
      ],
    },
  ];

  const light = selected.light;
  if (light) {
    const keyLight = nodeId === NATIVE_KEY_LIGHT_ID ? NATIVE_KEY_LIGHT_DEFAULTS : null;
    const lightReset = <V,>(value: (defaults: typeof NATIVE_KEY_LIGHT_DEFAULTS) => V) =>
      keyLight ? { default: value(keyLight) } : { none: NO_AUTHORED_DEFAULT };
    const fields: PropertyField[] = [
      { kind: "text", key: "type", label: t.type, value: lightTypeLabel(light.lightType, t), reset: { none: "read-only" } },
      {
        kind: "color",
        key: "color",
        label: t.color,
        value: sceneColorToHex(light.color),
        reset: lightReset((defaults) => defaults.color),
        onChange: (hex) => dispatch({ type: "setLightColor", nodeId, color: hexToSceneColor(hex, light.color[3]) }),
      },
      {
        kind: "scalar",
        key: "intensity",
        label: t.intensity,
        value: light.intensity,
        reset: lightReset((defaults) => defaults.intensity),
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
        reset: keyLight ? { default: keyLight.direction, equals: sameDirection } : { none: NO_AUTHORED_DEFAULT },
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
        reset: lightReset((defaults) => defaults.enabled),
        onChange: (enabled) => dispatch({ type: "setLightEnabled", nodeId, enabled }),
      },
      {
        kind: "boolean",
        key: "castShadows",
        label: t.castShadows,
        value: light.castsShadows,
        reset: lightReset((defaults) => defaults.castShadows),
        onChange: (castsShadows) => dispatch({ type: "setLightCastsShadows", nodeId, castsShadows }),
      },
    );
    groups.push({ id: "light", title: t.light, rejectedSequence: rejections.light, fields });
  }

  const material = selected.material;
  if (material) {
    const cube = nodeId === NATIVE_CUBE_ID ? NATIVE_CUBE_MATERIAL_DEFAULTS : null;
    const materialReset = <V,>(value: (defaults: typeof NATIVE_CUBE_MATERIAL_DEFAULTS) => V) =>
      cube ? { default: value(cube) } : { none: NO_AUTHORED_DEFAULT };
    groups.push({
      id: "material",
      title: t.material,
      error: materialError,
      rejectedSequence: rejections.material,
      fields: [
        {
          kind: "color",
          key: "color",
          label: t.color,
          value: sceneColorToHex(material.color),
          reset: materialReset((defaults) => defaults.color),
          onChange: (hex) => dispatch({ type: "setBaseColor", nodeId, color: hexToSceneColor(hex, material.color[3]) }),
        },
        {
          kind: "scalar",
          key: "metallic",
          label: t.metallic,
          value: material.metallic,
          reset: materialReset((defaults) => defaults.metallic),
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
          reset: materialReset((defaults) => defaults.roughness),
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
  /** Latest refused command per group; a change snaps that group's fields back at once. */
  rejections?: SceneNodeRejections;
  /** Where edits go. The host owns the transport (Tauri IPC, fixture, etc). */
  onCommand: SceneCommandDispatch;
}

/**
 * Transform / light / material editor for a Native `SelectedSceneNode`, drawn
 * with the in-house property panel. Values come from the polled projection;
 * each field's edit buffer keeps the user's value on screen until the
 * projection catches up. Key it on the node id so buffers reset per selection.
 */
export function SceneNodeInspector({ selected, materialError, rejections, onCommand }: SceneNodeInspectorProps) {
  const t = useT("inspector");
  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;
  const { transform: transformRejection, light: lightRejection, material: materialRejection } = rejections ?? {};
  const groups = useMemo(
    () =>
      sceneNodeGroups(selected, t, (command) => onCommandRef.current(command), materialError, {
        transform: transformRejection,
        light: lightRejection,
        material: materialRejection,
      }),
    [selected, t, materialError, transformRejection, lightRejection, materialRejection],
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
