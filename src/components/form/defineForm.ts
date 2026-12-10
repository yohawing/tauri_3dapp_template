import type { ReactNode } from "react";
import type { HexColor } from "../property/color";

/*
 * Typed form schemas. A form is declared once against a struct type `T`
 * (`ViewportLightingSettings`, `Settings["ui"]`, …) and drawn by the one
 * renderer, `FormSurface`, as `[section heading]` then `[Label | Control]`
 * rows. Authoring is typed; the compiled form is what renders:
 *
 * - `key` is a key of `T`, and the allowed `kind` follows the field's type
 *   (`KindsFor`): number -> scalar / number, boolean -> toggle, a literal
 *   union -> select / segmented (options typed as that union), `HexColor` ->
 *   color, `[number, number, number]` -> vector3, plain string -> text.
 *   A wrong kind for a key is a type error (see the @ts-expect-error cases in defineForm.test.ts).
 * - Labels and descriptions are message keys `L`, never display strings.
 * - `disabledWhen` / `visibleWhen` are pure predicates of `T`.
 * - `get` / `set` default to `t[key]` and `{ ...t, [key]: v }`; override them
 *   for a nested path, or lens a whole section with `lensSection`.
 * - A surface that a schema cannot express (a file pick over IPC) uses a
 *   `custom` field: it is still a labelled row, only its control is custom.
 *
 * `defineForm` also checks the layout rule at definition time: a surface with
 * more than one section titles every section, and a titled section holds two
 * or more fields (a heading never sits over a single control).
 */

export type { HexColor };
export type Vector3 = readonly [number, number, number];

/** An option label: a message key, or literal text that reads the same in every locale (80%, 45°). */
export type OptionLabel<L extends string> = { key: L } | { text: string };

export interface FormOption<V, L extends string> {
  value: V;
  label: OptionLabel<L>;
}

/** The field kinds that may edit a value of type `V`. */
export type KindsFor<V> =
  [V] extends [boolean] ? "toggle"
  : [V] extends [HexColor] ? "color"
  : [V] extends [Vector3] ? "vector3"
  : number extends V ? ([V] extends [number] ? "scalar" | "number" : never)
  : string extends V ? ([V] extends [string] ? "text" : never)
  : [V] extends [string | number] ? "select" | "segmented"
  : never;

export type FieldKind = "toggle" | "color" | "vector3" | "scalar" | "number" | "text" | "select" | "segmented" | "custom";

interface FieldCommon<T, L extends string> {
  /** Stable id (search, restore, `data-field-id`); defaults to the key. */
  id?: string;
  label: L;
  description?: L;
  /** Extra search terms (any language). */
  keywords?: readonly string[];
  disabledWhen?: (value: T) => boolean;
  visibleWhen?: (value: T) => boolean;
}

interface Access<T, V> {
  get?: (value: T) => V;
  set?: (value: T, next: V) => T;
}

type KindProps<V, L extends string, Kind> =
  Kind extends "scalar" ? { min: number; max: number; step: number; unit?: string; decimals?: number }
  : Kind extends "number" ? { min?: number; max?: number; step?: number; unit?: string; decimals?: number }
  : Kind extends "select" | "segmented" ? { options: readonly FormOption<V, L>[] }
  : Kind extends "vector3" ? { step?: number; decimals?: number; unit?: string }
  : unknown;

/** Every valid field for key `K` of `T`: one member per allowed kind. */
export type KeyedFieldDef<T, L extends string, K extends keyof T> = {
  [Kind in KindsFor<T[K]>]: FieldCommon<T, L> & Access<T, T[K]> & { key: K; kind: Kind } & KindProps<T[K], L, Kind>;
}[KindsFor<T[K]>];

export interface CustomFieldProps<T> {
  value: T;
  onChange: (next: T) => void;
  disabled: boolean;
}

export interface CustomFieldDef<T, L extends string> extends FieldCommon<T, L> {
  kind: "custom";
  id: string;
  key?: never;
  render: (props: CustomFieldProps<T>) => ReactNode;
}

export type FormFieldDef<T, L extends string> =
  | { [K in keyof T]-?: KeyedFieldDef<T, L, K> }[keyof T]
  | CustomFieldDef<T, L>;

export interface FormSectionDef<T, L extends string> {
  id: string;
  /** Required when the form has more than one section. */
  title?: L;
  fields: readonly FormFieldDef<T, L>[];
}

export interface FormDef<T, L extends string> {
  sections: readonly FormSectionDef<T, L>[];
}

// ---------- compiled (render-time) shape ----------

interface CompiledCommon<T, L extends string> {
  id: string;
  /** The struct key this field edits, when it edits one directly. */
  key?: string;
  labelKey: L;
  descriptionKey?: L;
  keywords: readonly string[];
  get: (value: T) => unknown;
  /** Validates `next` for its kind; an invalid value returns `value` unchanged. */
  set: (value: T, next: unknown) => T;
  isDisabled: (value: T) => boolean;
  isVisible: (value: T) => boolean;
}

export type FormField<T, L extends string> =
  | (CompiledCommon<T, L> & { kind: "toggle" })
  | (CompiledCommon<T, L> & { kind: "scalar"; min: number; max: number; step: number; unit?: string; decimals?: number })
  | (CompiledCommon<T, L> & { kind: "number"; min?: number; max?: number; step?: number; unit?: string; decimals?: number })
  | (CompiledCommon<T, L> & { kind: "select" | "segmented"; options: readonly FormOption<string | number, L>[] })
  | (CompiledCommon<T, L> & { kind: "color" })
  | (CompiledCommon<T, L> & { kind: "vector3"; step?: number; decimals?: number; unit?: string })
  | (CompiledCommon<T, L> & { kind: "text" })
  | (CompiledCommon<T, L> & { kind: "custom"; render: (props: CustomFieldProps<T>) => ReactNode });

export interface FormSection<T, L extends string> {
  id: string;
  titleKey?: L;
  fields: readonly FormField<T, L>[];
}

export interface Form<T, L extends string> {
  sections: readonly FormSection<T, L>[];
}

/** What changed, passed with every `FormSurface` change. */
export interface FormChange {
  fieldId: string;
  /** The struct key, when the field edits one directly (not for lensed or custom fields). */
  key?: string;
  value: unknown;
}

const HEX = /^#[0-9a-f]{6}$/i;

function isVector3(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === "number" && Number.isFinite(part));
}

/** Whether `next` is a value this field accepts, and the value to store. */
function accept(field: FormField<unknown, string>, next: unknown): { ok: true; value: unknown } | { ok: false } {
  switch (field.kind) {
    case "toggle":
      return typeof next === "boolean" ? { ok: true, value: next } : { ok: false };
    case "scalar":
      if (typeof next !== "number" || !Number.isFinite(next)) return { ok: false };
      return { ok: true, value: Math.min(field.max, Math.max(field.min, next)) };
    case "number": {
      if (typeof next !== "number" || !Number.isFinite(next)) return { ok: false };
      let value = next;
      if (field.min !== undefined) value = Math.max(field.min, value);
      if (field.max !== undefined) value = Math.min(field.max, value);
      return { ok: true, value };
    }
    case "select":
    case "segmented":
      return field.options.some((option) => Object.is(option.value, next)) ? { ok: true, value: next } : { ok: false };
    case "color":
      return typeof next === "string" && HEX.test(next) ? { ok: true, value: next.toLowerCase() } : { ok: false };
    case "vector3":
      return isVector3(next) ? { ok: true, value: [next[0], next[1], next[2]] } : { ok: false };
    case "text":
      return typeof next === "string" ? { ok: true, value: next } : { ok: false };
    case "custom":
      return { ok: false };
  }
}

/** Kind-specific props copied from a definition into its compiled field. */
const KIND_PROPS = ["min", "max", "step", "unit", "decimals", "options"] as const;

function compileField<T, L extends string>(def: FormFieldDef<T, L>): FormField<T, L> {
  const always = () => false;
  const common = {
    keywords: def.keywords ?? [],
    labelKey: def.label,
    descriptionKey: def.description,
    isDisabled: def.disabledWhen ?? always,
    isVisible: def.visibleWhen ?? (() => true),
  };
  if (def.kind === "custom") {
    // Generic `T` keeps TS from narrowing the keyed union away here.
    const custom = def as CustomFieldDef<T, L>;
    return {
      ...common,
      id: custom.id,
      kind: "custom",
      render: custom.render,
      get: (value) => value,
      set: (value) => value,
    };
  }
  // The typed layer guaranteed `kind` matches `T[key]`; from here values are checked at run time.
  const typed = def as FieldCommon<T, L> & Access<T, unknown> & {
    key: keyof T & string;
    kind: Exclude<FieldKind, "custom">;
  } & Partial<Record<(typeof KIND_PROPS)[number], unknown>>;
  const { key, kind } = typed;
  const extra: Record<string, unknown> = {};
  for (const prop of KIND_PROPS) {
    if (typed[prop] !== undefined) extra[prop] = typed[prop];
  }
  const read = typed.get ?? ((value: T) => value[key]);
  const write = typed.set ?? ((value: T, next: unknown) => ({ ...value, [key]: next }) as T);
  const field = { ...common, ...extra, id: typed.id ?? key, key, kind, get: read } as unknown as FormField<T, L>;
  field.set = (value, next) => {
    const checked = accept(field as FormField<unknown, string>, next);
    return checked.ok ? write(value, checked.value) : value;
  };
  return field;
}

/** Compiles a typed schema into the form `FormSurface` renders, checking the layout rule. */
export function defineForm<T, L extends string>(def: FormDef<T, L>): Form<T, L> {
  const multiple = def.sections.length > 1;
  for (const section of def.sections) {
    if (multiple && section.title === undefined) {
      throw new Error(`form section "${section.id}": a form with several sections titles each one`);
    }
    if (section.title !== undefined && section.fields.length < 2) {
      throw new Error(`form section "${section.id}": a heading groups two or more rows, not a single control`);
    }
  }
  return {
    sections: def.sections.map((section) => ({
      id: section.id,
      titleKey: section.title,
      fields: section.fields.map(compileField),
    })),
  };
}

/**
 * Re-targets a section over an inner struct `I` at a place inside an outer
 * struct `O` (a settings sub-struct inside `Settings`). Field ids get
 * `idPrefix`; the inner `key` no longer applies to `O` and is dropped.
 */
export function lensSection<O, I, L extends string>(
  section: FormSection<I, L>,
  lens: { get: (outer: O) => I; set: (outer: O, inner: I) => O },
  options: { id?: string; idPrefix?: string } = {},
): FormSection<O, L> {
  const prefix = options.idPrefix ?? "";
  return {
    id: options.id ?? section.id,
    titleKey: section.titleKey,
    fields: section.fields.map((field) => {
      const lensed = {
        ...field,
        id: `${prefix}${field.id}`,
        key: undefined,
        get: (outer: O) => field.get(lens.get(outer)),
        set: (outer: O, next: unknown) => {
          const inner = lens.get(outer);
          const updated = field.set(inner, next);
          return Object.is(updated, inner) ? outer : lens.set(outer, updated);
        },
        isDisabled: (outer: O) => field.isDisabled(lens.get(outer)),
        isVisible: (outer: O) => field.isVisible(lens.get(outer)),
      };
      if (field.kind === "custom") {
        return {
          ...lensed,
          kind: "custom",
          render: ({ value, onChange, disabled }: CustomFieldProps<O>) =>
            field.render({ value: lens.get(value), onChange: (inner) => onChange(lens.set(value, inner)), disabled }),
        } as FormField<O, L>;
      }
      return lensed as unknown as FormField<O, L>;
    }),
  };
}

/** Every field of a form, in order. */
export function formFields<T, L extends string>(form: Form<T, L> | readonly FormSection<T, L>[]): FormField<T, L>[] {
  const sections = "sections" in form ? form.sections : form;
  return sections.flatMap((section) => [...section.fields]);
}

/** Structural equality for field values (numbers, strings, booleans, vectors). */
export function formValuesEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((part, index) => Object.is(part, b[index]));
  }
  return Object.is(a, b);
}

/** The one-key patch a change makes to `next` (`{}` for a change without a key). */
export function formPatch<T>(next: T, change: FormChange): Partial<T> {
  if (change.key === undefined) return {};
  return { [change.key]: next[change.key as keyof T] } as Partial<T>;
}
