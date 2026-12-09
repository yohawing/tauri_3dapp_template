import type { ReactNode } from "react";
import { AxisField, ScrubField } from "../controls/ScrubField";
import { Toggle } from "../controls/Toggle";
import { Select } from "../primitives";
import { ColorField } from "./ColorField";
import { EulerField } from "./EulerField";
import { PropertyPanel, PropertyRow, PropertySection } from "./PropertyPanel";
import { ScalarField } from "./ScalarField";
import { TextValue } from "./TextValue";
import { quaternionsEquivalent } from "./rotation";
import type {
  PropertyField,
  PropertyFieldBase,
  PropertyFieldRenderer,
  PropertyFieldRenderers,
  PropertyGroup,
} from "./schema";
import { useEditBuffer } from "./useEditBuffer";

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
 * An unknown kind with no renderer renders nothing rather than throwing.
 */
export function SchemaPropertyPanel<X extends PropertyFieldBase = never>({
  groups,
  fieldRenderers,
  className,
  "aria-label": ariaLabel,
}: SchemaPropertyPanelProps<X>) {
  const renderers = { ...BUILT_IN_RENDERERS, ...fieldRenderers } as unknown as Record<
    string,
    PropertyFieldRenderer<PropertyFieldBase> | undefined
  >;

  const renderField = (field: PropertyField | X): ReactNode => {
    const Renderer = renderers[field.kind];
    if (!Renderer) return null;
    return (
      <PropertyRow key={field.key} label={field.label}>
        <Renderer field={field} />
      </PropertyRow>
    );
  };

  return (
    <PropertyPanel className={className} aria-label={ariaLabel}>
      {groups.map((group) => (
        <PropertySection key={group.id} title={group.title} defaultOpen={group.defaultOpen} error={group.error}>
          {group.fields.map(renderField)}
        </PropertySection>
      ))}
    </PropertyPanel>
  );
}
