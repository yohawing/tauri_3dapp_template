import type { ReactNode } from "react";
import type { MenuEntry } from "../primitives";

/*
 * Data-only description of an inspector: groups of typed fields. Generalises
 * `ReflectedField` / `ReflectedGroup` (scene/adapters/threeObjectReflector.ts)
 * so both the Native SceneNode inspector and the three.js reflector can feed
 * one renderer. A field without `onChange` renders read-only (disabled).
 *
 * Every field carries `reset`: its default (the reflector's own, never an
 * invented value), restored through the field's `onChange`, or
 * `{ none: reason }` when the default is not knowable. Read-only kinds
 * (`text`, `custom`) only take `none`. A field without `reset` is a type
 * error (see SchemaPropertyPanel.test.tsx).
 */

/** A field's default and, optionally, how to compare a value with it; or why there is none. */
export type PropertyFieldReset<V> = { default: V; equals?: (a: V, b: V) => boolean } | { none: string };

type Vec3 = readonly [number, number, number];
type Quat = readonly [number, number, number, number];

export type PropertyField =
  | { kind: "vector3"; key: string; label: string; value: Vec3; reset: PropertyFieldReset<Vec3>; onChange?: (v: [number, number, number]) => void; step?: number; decimals?: number; unit?: string; disabled?: boolean }
  | { kind: "euler"; key: string; label: string; value: Quat; reset: PropertyFieldReset<Quat>; onChange?: (q: [number, number, number, number]) => void }
  | { kind: "number"; key: string; label: string; value: number; reset: PropertyFieldReset<number>; onChange?: (v: number) => void; step?: number; decimals?: number; unit?: string; min?: number; max?: number }
  | { kind: "scalar"; key: string; label: string; value: number; reset: PropertyFieldReset<number>; onChange?: (v: number) => void; min: number; max: number; step?: number }
  | { kind: "color"; key: string; label: string; value: string /* #rrggbb sRGB */; reset: PropertyFieldReset<string>; onChange?: (hex: string) => void }
  | { kind: "boolean"; key: string; label: string; value: boolean; reset: PropertyFieldReset<boolean>; onChange?: (v: boolean) => void }
  | { kind: "select"; key: string; label: string; value: string; reset: PropertyFieldReset<string>; options: { value: string; label: string }[]; onChange?: (v: string) => void }
  | { kind: "text"; key: string; label: string; value: string; reset: { none: string } }
  | { kind: "custom"; key: string; label: string; render: () => ReactNode; reset: { none: string } };

export type PropertyFieldKind = PropertyField["kind"];

/** The minimum a field of a custom kind (rendered through `fieldRenderers`) must carry. */
export interface PropertyFieldBase {
  kind: string;
  key: string;
  label: string;
  /**
   * Required. An extra kind with a default also carries `value` and an
   * `onChange(value)` the panel calls to restore it; otherwise `{ none }`.
   */
  reset: { default: unknown } | { none: string };
}

export interface PropertyGroup<F extends PropertyFieldBase = PropertyField> {
  id: string;
  title: string;
  defaultOpen?: boolean;
  error?: string;
  /**
   * The host's latest refused command for this group (any value that changes
   * per refusal, e.g. its command sequence). A change drops the fields' held
   * edits at once, so a refused value is never shown past the refusal.
   */
  rejectedSequence?: number;
  /**
   * The group's own options, appended after the panel's Reset (and a
   * separator) in the section's "..." menu.
   */
  menu?: readonly MenuEntry[];
  fields: F[];
}

/** Renders the value side of one row; the row and its label are drawn by the panel. */
export type PropertyFieldRenderer<F> = (props: { field: F }) => ReactNode;

/**
 * Renderers keyed by kind: required for every extra kind `X`, optional
 * overrides for the built-in kinds.
 */
export type PropertyFieldRenderers<X extends PropertyFieldBase = never> =
  { [K in X["kind"]]: PropertyFieldRenderer<Extract<X, { kind: K }>> }
  & { [K in PropertyFieldKind]?: PropertyFieldRenderer<Extract<PropertyField, { kind: K }>> };
