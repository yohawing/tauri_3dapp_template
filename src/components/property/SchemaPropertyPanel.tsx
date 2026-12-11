import type { ReactNode } from "react";
import { AxisField, ScrubField } from "../controls/ScrubField";
import { Toggle } from "../controls/Toggle";
import { Select, type MenuEntry } from "../primitives";
import { useFieldResetText, type FieldResetText } from "../form/fieldRowContext";
import { formatNumberDefault, formatOptionDefault, formatToggleDefault, formatVectorDefault } from "../form/formatDefault";
import { ColorField } from "./ColorField";
import { EulerField } from "./EulerField";
import { PropertyPanel, PropertyRow, PropertySection, type FieldReset } from "./PropertyPanel";
import { ScalarField, decimalsForStep } from "./ScalarField";
import { TextValue } from "./TextValue";
import { quaternionToEuler, quaternionsEquivalent } from "./rotation";
import type {
  PropertyField,
  PropertyFieldBase,
  PropertyFieldRenderer,
  PropertyFieldRenderers,
  PropertyGroup,
} from "./schema";
import { EditRejectionMarker, editValuesEqual, useEditBuffer } from "./useEditBuffer";

type FieldOf<K extends PropertyField["kind"]> = Extract<PropertyField, { kind: K }>;
type Vector3 = [number, number, number];
type Quaternion = [number, number, number, number];

function Vector3Value({ field }: { field: FieldOf<"vector3"> }) {
  const buffer = useEditBuffer<Vector3>(field.value as Vector3, field.onChange);
  return (
    <AxisField
      value={buffer.value}
      onChange={buffer.edit}
      step={field.step}
      decimals={field.decimals}
      unit={field.unit}
      label={field.label}
      disabled={field.disabled || !field.onChange}
    />
  );
}

function sameRotation(a: Quaternion, b: Quaternion): boolean {
  return quaternionsEquivalent(a, b, 1e-10);
}

function EulerValue({ field }: { field: FieldOf<"euler"> }) {
  const buffer = useEditBuffer<Quaternion>(field.value as Quaternion, field.onChange, { equals: sameRotation });
  return <EulerField value={buffer.value} onChange={buffer.edit} label={field.label} disabled={!field.onChange} />;
}

function NumberValue({ field }: { field: FieldOf<"number"> }) {
  const buffer = useEditBuffer(field.value, field.onChange);
  return (
    <ScrubField
      value={buffer.value}
      onChange={buffer.edit}
      step={field.step}
      decimals={field.decimals}
      unit={field.unit}
      min={field.min}
      max={field.max}
      aria-label={field.label}
      disabled={!field.onChange}
    />
  );
}

function ScalarValue({ field }: { field: FieldOf<"scalar"> }) {
  const buffer = useEditBuffer(field.value, field.onChange);
  return (
    <ScalarField
      value={buffer.value}
      onChange={buffer.edit}
      min={field.min}
      max={field.max}
      step={field.step}
      aria-label={field.label}
      disabled={!field.onChange}
    />
  );
}

function sameHex(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function ColorValue({ field }: { field: FieldOf<"color"> }) {
  const buffer = useEditBuffer(field.value, field.onChange, { equals: sameHex });
  return <ColorField value={buffer.value} onChange={buffer.edit} aria-label={field.label} disabled={!field.onChange} />;
}

function BooleanValue({ field }: { field: FieldOf<"boolean"> }) {
  const buffer = useEditBuffer(field.value, field.onChange);
  return <Toggle checked={buffer.value} onChange={buffer.edit} aria-label={field.label} disabled={!field.onChange} />;
}

function SelectValue({ field }: { field: FieldOf<"select"> }) {
  const buffer = useEditBuffer(field.value, field.onChange);
  return (
    <Select
      value={buffer.value}
      onValueChange={buffer.edit}
      options={field.options}
      ariaLabel={field.label}
      size="sm"
      disabled={!field.onChange}
    />
  );
}

function TextFieldValue({ field }: { field: FieldOf<"text"> }) {
  return <TextValue>{field.value}</TextValue>;
}

function CustomValue({ field }: { field: FieldOf<"custom"> }) {
  return <>{field.render()}</>;
}

const BUILT_IN_RENDERERS: { [K in PropertyField["kind"]]: PropertyFieldRenderer<FieldOf<K>> } = {
  vector3: Vector3Value,
  euler: EulerValue,
  number: NumberValue,
  scalar: ScalarValue,
  color: ColorValue,
  boolean: BooleanValue,
  select: SelectValue,
  text: TextFieldValue,
  custom: CustomValue,
};

type AnyField = PropertyFieldBase & { value?: unknown; onChange?: (value: never) => void; disabled?: boolean };

/** How a kind compares a value with its default when the field gives no `equals`. */
function defaultEquals(kind: string): (a: unknown, b: unknown) => boolean {
  if (kind === "euler") return (a, b) => sameRotation(a as Quaternion, b as Quaternion);
  if (kind === "color") return (a, b) => sameHex(String(a), String(b));
  return editValuesEqual;
}

/** The default as the field's control shows it. */
function formatDefault(field: AnyField, value: unknown, text: FieldResetText): string {
  const typed = field as PropertyField;
  switch (typed.kind) {
    case "vector3":
      return formatVectorDefault(value as number[], typed.decimals ?? 3, typed.unit);
    case "euler":
      // EulerField: degrees, 1 decimal.
      return formatVectorDefault(quaternionToEuler(value as Quaternion), 1, "°");
    case "number":
      return formatNumberDefault(Number(value), typed.decimals ?? 3, typed.unit);
    case "scalar":
      return formatNumberDefault(Number(value), decimalsForStep(typed.step ?? 0.01));
    case "boolean":
      return formatToggleDefault(value === true, text);
    case "select":
      return formatOptionDefault(value, typed.options);
    default:
      return String(value);
  }
}

/**
 * The row's reset. A read-only field (no `onChange`, or disabled) cannot be
 * restored, so its row says so rather than offering an arrow that does nothing.
 */
function rowReset(field: AnyField, text: FieldResetText): FieldReset {
  const reset = field.reset;
  if ("none" in reset) return { none: reset.none };
  const onChange = field.onChange as ((value: unknown) => void) | undefined;
  if (!onChange || field.disabled) return { none: "read-only" };
  const equals = (reset as { equals?: (a: unknown, b: unknown) => boolean }).equals ?? defaultEquals(field.kind);
  return {
    isDefault: equals(field.value, reset.default),
    defaultText: formatDefault(field, reset.default, text),
    onReset: () => onChange(reset.default),
  };
}

/**
 * A group's "..." menu: Reset first (every row still away from its default,
 * each through its own `onReset`, the row arrow's path; disabled when no row
 * of the group is), then the group's own entries after a separator.
 */
function groupMenu(resets: readonly FieldReset[], extra: readonly MenuEntry[] | undefined, text: FieldResetText): MenuEntry[] {
  const dirty = resets.flatMap((reset) => ("isDefault" in reset && !reset.isDefault ? [reset] : []));
  const items: MenuEntry[] = [
    {
      id: "reset",
      label: text.resetSection,
      enabled: dirty.length > 0,
      run: () => dirty.forEach((reset) => reset.onReset()),
    },
  ];
  if (extra && extra.length > 0) items.push({ kind: "separator" }, ...extra);
  return items;
}

export interface SchemaPropertyPanelProps<X extends PropertyFieldBase = never> {
  groups: readonly PropertyGroup<PropertyField | X>[];
  /** Renderers for extra field kinds (required per kind in `X`) or overrides for built-ins. */
  fieldRenderers?: PropertyFieldRenderers<X>;
  className?: string;
  "aria-label"?: string;
}

/**
 * Renders `PropertyGroup[]` as sections of labelled rows. Every built-in field
 * runs through `useEditBuffer`, so scrubbing never jumps back to a stale poll.
 * Each row's reset arrow restores the field's `reset.default` through its
 * `onChange`, the same path as an edit; a titled group's "..." menu offers
 * Reset for all its rows at once, then the group's own `menu` entries.
 * An unknown kind with no renderer renders nothing rather than throwing.
 */
export function SchemaPropertyPanel<X extends PropertyFieldBase = never>({
  groups,
  fieldRenderers,
  className,
  "aria-label": ariaLabel,
}: SchemaPropertyPanelProps<X>) {
  const resetText = useFieldResetText();
  const renderers = { ...BUILT_IN_RENDERERS, ...fieldRenderers } as unknown as Record<
    string,
    PropertyFieldRenderer<PropertyFieldBase> | undefined
  >;

  const renderField = (field: PropertyField | X, reset: FieldReset): ReactNode => {
    const Renderer = renderers[field.kind];
    if (!Renderer) return null;
    return (
      <PropertyRow key={field.key} label={field.label} reset={reset}>
        <Renderer field={field} />
      </PropertyRow>
    );
  };

  return (
    <PropertyPanel className={className} aria-label={ariaLabel}>
      {groups.map((group) => {
        // Only rendered rows count towards the group's Reset.
        const rendered = group.fields.filter((field) => renderers[field.kind] !== undefined);
        const resets = rendered.map((field) => rowReset(field as AnyField, resetText));
        return (
          <PropertySection
            key={group.id}
            title={group.title}
            menu={group.title ? groupMenu(resets, group.menu, resetText) : undefined}
            menuLabel={resetText.sectionOptions(group.title)}
            defaultOpen={group.defaultOpen}
            error={group.error}
          >
            <EditRejectionMarker.Provider value={group.rejectedSequence}>
              {rendered.map((field, index) => renderField(field, resets[index]))}
            </EditRejectionMarker.Provider>
          </PropertySection>
        );
      })}
    </PropertyPanel>
  );
}
