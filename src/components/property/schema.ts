import type { ReactNode } from "react";

/*
 * Data-only description of an inspector: groups of typed fields. Generalises
 * `ReflectedField` / `ReflectedGroup` (scene/adapters/threeObjectReflector.ts)
 * so both the Native SceneNode inspector and the three.js reflector can feed
 * one renderer. A field without `onChange` renders read-only (disabled).
 */

export type PropertyField =
  | { kind: "vector3"; key: string; label: string; value: readonly [number, number, number]; onChange?: (v: [number, number, number]) => void; step?: number; decimals?: number; unit?: string; disabled?: boolean }
  | { kind: "euler"; key: string; label: string; value: readonly [number, number, number, number]; onChange?: (q: [number, number, number, number]) => void }
  | { kind: "number"; key: string; label: string; value: number; onChange?: (v: number) => void; step?: number; decimals?: number; unit?: string; min?: number; max?: number }
  | { kind: "scalar"; key: string; label: string; value: number; onChange?: (v: number) => void; min: number; max: number; step?: number }
  | { kind: "color"; key: string; label: string; value: string /* #rrggbb sRGB */; onChange?: (hex: string) => void }
  | { kind: "boolean"; key: string; label: string; value: boolean; onChange?: (v: boolean) => void }
  | { kind: "select"; key: string; label: string; value: string; options: { value: string; label: string }[]; onChange?: (v: string) => void }
  | { kind: "text"; key: string; label: string; value: string }
  | { kind: "custom"; key: string; label: string; render: () => ReactNode };

export type PropertyFieldKind = PropertyField["kind"];

/** The minimum a field of a custom kind (rendered through `fieldRenderers`) must carry. */
export interface PropertyFieldBase {
  kind: string;
  key: string;
  label: string;
}

export interface PropertyGroup<F extends PropertyFieldBase = PropertyField> {
  id: string;
  title: string;
  defaultOpen?: boolean;
  error?: string;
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
