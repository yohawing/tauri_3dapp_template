import { useMemo, useRef, useState } from "react";
import type * as THREE from "three";
import { SchemaPropertyPanel, type PropertyField, type PropertyGroup } from "../components/property";
import { useT } from "../i18n";
import type { inspectorMessages } from "../i18n/messages/inspector";
import {
  reflectThreeObject,
  type ReflectedField,
  type ReflectedGroup,
} from "../scene/adapters/threeObjectReflector";
import { INSPECTOR_FIELD_RENDERERS } from "./InspectorFields";
import "./Inspector.css";

type InspectorText = (typeof inspectorMessages)["en"];
type Vector3 = [number, number, number];

const DEGREES_PER_RADIAN = 180 / Math.PI;

/** Reflector group titles and field keys that have an inspector string; others keep the reflector's label. */
const GROUP_TITLES: Record<string, keyof InspectorText> = {
  Object: "object",
  Transform: "transform",
  Light: "light",
  Material: "material",
};
const FIELD_LABELS: Record<string, keyof InspectorText> = {
  name: "name",
  visible: "visible",
  position: "position",
  rotation: "rotation",
  scale: "scale",
  color: "color",
  intensity: "intensity",
  distance: "distance",
  decay: "decay",
  groundColor: "groundColor",
  opacity: "opacity",
  wireframe: "wireframe",
  metalness: "metallic",
  roughness: "roughness",
};

function translated(t: InspectorText, keys: Record<string, keyof InspectorText>, id: string, fallback: string): string {
  const key = keys[id];
  return key ? t[key] : fallback;
}

function toTuple(value: unknown): Vector3 {
  const { x, y, z } = (value ?? {}) as { x?: number; y?: number; z?: number };
  return [x ?? 0, y ?? 0, z ?? 0];
}

/**
 * One reflected binding as a property field. Colours are already sRGB hex:
 * three.js keeps `Color` channels linear and the reflector reads and writes
 * through `getHexString` / `set(hex)`, which apply the sRGB transfer. Rotation
 * is a radian `Euler` in three.js and is shown in degrees.
 */
/** The reflector's default (from three.js's own class defaults) mapped through `map`, or its reason for none. */
function resetOf<V>(field: ReflectedField, map: (value: unknown) => V): { default: V } | { none: string } {
  return "default" in field.reset ? { default: map(field.reset.default) } : { none: field.reset.none };
}

function toDegrees(value: unknown): Vector3 {
  const radians = toTuple(value);
  return [radians[0] * DEGREES_PER_RADIAN, radians[1] * DEGREES_PER_RADIAN, radians[2] * DEGREES_PER_RADIAN];
}

function toPropertyField(field: ReflectedField, label: string, write: (value: unknown) => void): PropertyField {
  const base = { key: field.key, label };
  const value = field.get();
  if (field.kind === "string" || field.readonly) {
    return { ...base, kind: "text", value: String(value), reset: { none: "read-only" } };
  }
  if (field.kind === "boolean") {
    return { ...base, kind: "boolean", value: Boolean(value), reset: resetOf(field, Boolean), onChange: write };
  }
  if (field.kind === "color") {
    return { ...base, kind: "color", value: String(value), reset: resetOf(field, String), onChange: write };
  }
  if (field.kind === "number") {
    const { min, max, step } = field.options ?? {};
    const reset = resetOf(field, Number);
    return min !== undefined && max !== undefined
      ? { ...base, kind: "scalar", value: Number(value), reset, min, max, step, onChange: write }
      : { ...base, kind: "number", value: Number(value), reset, min, max, step, onChange: write };
  }
  if (field.key === "rotation") {
    return {
      ...base,
      kind: "vector3",
      value: toDegrees(value),
      reset: resetOf(field, toDegrees),
      unit: "°",
      step: 0.5,
      decimals: 1,
      onChange: ([x, y, z]) => write({ x: x / DEGREES_PER_RADIAN, y: y / DEGREES_PER_RADIAN, z: z / DEGREES_PER_RADIAN }),
    };
  }
  return {
    ...base,
    kind: "vector3",
    value: toTuple(value),
    reset: resetOf(field, toTuple),
    unit: field.key === "position" ? "m" : undefined,
    step: field.options?.step,
    decimals: 3,
    onChange: ([x, y, z]) => write({ x, y, z }),
  };
}

/** Property groups for a reflection; `write` sets one field then re-reads every value. */
export function threeObjectGroups(
  groups: readonly ReflectedGroup[],
  t: InspectorText,
  write: (field: ReflectedField, value: unknown) => void,
): PropertyGroup[] {
  return groups.map((group) => ({
    id: group.title,
    title: translated(t, GROUP_TITLES, group.title, group.title),
    fields: group.fields.map((field) =>
      toPropertyField(field, translated(t, FIELD_LABELS, field.key, field.label), (value) => write(field, value)),
    ),
  }));
}

/**
 * Property panel over `reflectThreeObject`'s bindings, for a host that selected
 * a real `THREE.Object3D` (no Native `SelectedSceneNode` DTO) — e.g. an
 * external three.js viewport. Every edit writes straight back to `object`;
 * the panel then re-reads all values, so an edit the reflector refused snaps
 * back once the field's edit buffer lets go.
 */
export function ThreeObjectInspector({
  object,
  onChange,
}: {
  object: THREE.Object3D;
  /** Called after any field writes back to `object` (e.g. to republish a
   * `ThreeSceneGraphController` snapshot so the Outliner picks up a changed
   * name/visibility). */
  onChange?: () => void;
}) {
  const t = useT("inspector");
  const [, setRevision] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // The reflector calls back only for writes it accepted.
  const reflection = useMemo(() => reflectThreeObject(object, () => onChangeRef.current?.()), [object]);
  const groups = threeObjectGroups(reflection.groups, t, (field, value) => {
    field.set(value);
    setRevision((revision) => revision + 1);
  });
  return (
    <SchemaPropertyPanel
      key={reflection.objectId}
      groups={groups}
      fieldRenderers={INSPECTOR_FIELD_RENDERERS}
      className="inspector-properties"
      aria-label={t.inspector}
    />
  );
}
