import { useId, useRef, type ReactNode } from "react";
import { AxisField, ScrubField } from "../controls/ScrubField";
import { Segmented } from "../controls/Segmented";
import { Toggle } from "../controls/Toggle";
import { Select } from "../primitives";
import { ColorField, type ColorPickerLabels } from "../property/ColorField";
import { PropertyPanel, PropertyRow, PropertySection, type FieldReset } from "../property/PropertyPanel";
import { ScalarField, decimalsForStep } from "../property/ScalarField";
import { TextValue } from "../property/TextValue";
import { formValuesEqual, type Form, type FormChange, type FormField, type FormOption, type FormSection, type OptionLabel } from "./defineForm";
import { FieldSectionContext, useFieldResetText, type FieldResetText } from "./fieldRowContext";
import { formatNumberDefault, formatOptionDefault, formatToggleDefault, formatVectorDefault } from "./formatDefault";
import "./FormSurface.css";

/*
 * The one renderer of a form surface. Layout is fixed by construction:
 * `[section heading]` then `[Label | Control]` rows, nothing else.
 *
 * - `panel`: inspector-style sections (collapsible headings, 22px rows).
 * - `popover`: the same rows with static headings, for viewport popovers.
 * - `settings`: the settings dialog: a heading over a card of rows whose
 *   label cell carries a title and a description (the same rule with a
 *   richer label cell).
 *
 * Every row is a PropertyRow, so the control is named by the row's label
 * cell. A field's `isDisabled` greys its row without hiding it, so the
 * layout never jumps. Every row carries the field's reset: the arrow after
 * the label restores `get(defaults)` through the same commit as an edit.
 */

export type FormSurfaceVariant = "panel" | "popover" | "settings";

export interface FormSurfaceProps<T, L extends string> {
  form: Form<T, L> | readonly FormSection<T, L>[];
  value: T;
  /** `next` is the whole struct after the change; `change` says which field moved. */
  onChange: (next: T, change: FormChange) => void;
  /** Resolves message keys in the caller's namespace. */
  text: (key: L) => string;
  variant?: FormSurfaceVariant;
  /**
   * Where a field's `description` goes on `panel` / `popover` rows, which
   * have no room under the label. Omitted, it is not shown there (the
   * default, so existing forms render as before). `"tooltip"`: the row's
   * hint, in a Tooltip over the label and read with the control
   * (PropertyRow `hint`). `settings` rows always show it under the label.
   */
  hints?: "tooltip";
  /** Disables every field (e.g. renderer-only settings in canvas mode). */
  disabled?: boolean;
  /** Colour picker strings. */
  pickerLabels?: Partial<ColorPickerLabels>;
  /** Passed to colour-picker and Select popups (the viewport host). */
  collisionBoundary?: Element | null;
  /** Marks popups as viewport UI so the viewport's outside-click logic ignores them. */
  viewportUi?: boolean;
  className?: string;
  "aria-label"?: string;
}

function optionText<L extends string>(label: OptionLabel<L>, text: (key: L) => string): string {
  return "key" in label ? text(label.key) : label.text;
}

interface ControlProps<T, L extends string> {
  field: FormField<T, L>;
  value: T;
  disabled: boolean;
  commit: (field: FormField<T, L>, next: unknown) => void;
  replace: (field: FormField<T, L>, next: T) => void;
  text: (key: L) => string;
  label: string;
  size: "sm" | "md";
  surface: Pick<FormSurfaceProps<T, L>, "pickerLabels" | "collisionBoundary" | "viewportUi">;
}

function FieldControl<T, L extends string>({ field, value, disabled, commit, replace, text, label, size, surface }: ControlProps<T, L>) {
  const current = field.get(value);
  switch (field.kind) {
    case "toggle":
      return <Toggle aria-label={label} checked={current === true} disabled={disabled} onChange={(next) => commit(field, next)} />;
    case "scalar":
      return (
        <ScalarField
          aria-label={label}
          size={size}
          value={Number(current)}
          min={field.min}
          max={field.max}
          step={field.step}
          decimals={field.decimals}
          unit={field.unit}
          disabled={disabled}
          onChange={(next) => commit(field, next)}
        />
      );
    case "number":
      return (
        <ScrubField
          aria-label={label}
          value={Number(current)}
          min={field.min}
          max={field.max}
          step={field.step}
          decimals={field.decimals}
          unit={field.unit}
          disabled={disabled}
          onChange={(next) => commit(field, next)}
        />
      );
    case "select": {
      const options = field.options as readonly FormOption<string | number, L>[];
      return (
        <Select
          size={size}
          ariaLabel={label}
          viewportUi={surface.viewportUi}
          value={String(current)}
          options={options.map((option) => ({ value: String(option.value), label: optionText(option.label, text) }))}
          disabled={disabled}
          onValueChange={(next) => {
            const option = options.find((candidate) => String(candidate.value) === next);
            if (option) commit(field, option.value);
          }}
        />
      );
    }
    case "segmented":
      return (
        <Segmented
          aria-label={label}
          value={current as string | number}
          options={field.options.map((option) => ({ value: option.value, label: optionText(option.label, text) }))}
          disabled={disabled}
          onChange={(next) => commit(field, next)}
        />
      );
    case "color":
      return (
        <ColorField
          aria-label={label}
          value={String(current)}
          disabled={disabled}
          pickerLabels={surface.pickerLabels}
          collisionBoundary={surface.collisionBoundary}
          viewportUi={surface.viewportUi}
          onChange={(next) => commit(field, next)}
        />
      );
    case "vector3":
      return (
        <AxisField
          label={label}
          value={current as [number, number, number]}
          step={field.step}
          decimals={field.decimals}
          unit={field.unit}
          disabled={disabled}
          onChange={(next) => commit(field, next)}
        />
      );
    case "text":
      return <TextValue>{String(current)}</TextValue>;
    case "custom":
      return <>{field.render({ value, disabled, onChange: (next) => replace(field, next) })}</>;
  }
}

/** The default as the field's control would show it. */
function formatDefault<T, L extends string>(field: FormField<T, L>, value: unknown, text: (key: L) => string, resetText: FieldResetText): string {
  switch (field.kind) {
    case "toggle":
      return formatToggleDefault(value === true, resetText);
    case "scalar":
      return formatNumberDefault(Number(value), field.decimals ?? decimalsForStep(field.step), field.unit);
    case "number":
      // ScrubField's own default is 3 decimals.
      return formatNumberDefault(Number(value), field.decimals ?? 3, field.unit);
    case "select":
    case "segmented":
      return formatOptionDefault(value, field.options.map((option) => ({ value: option.value, label: optionText(option.label, text) })));
    case "vector3":
      return formatVectorDefault(value as number[], field.decimals ?? 3, field.unit);
    case "color":
    case "text":
    case "custom":
      return String(value);
  }
}

/** Renders a form (or a list of its sections) as `[heading] / [Label | Control]` rows. */
export function FormSurface<T, L extends string>({
  form,
  value,
  onChange,
  text,
  variant = "panel",
  hints,
  disabled = false,
  pickerLabels,
  collisionBoundary,
  viewportUi,
  className = "",
  "aria-label": ariaLabel,
}: FormSurfaceProps<T, L>) {
  const sections = "sections" in form ? form.sections : form;
  // Rapid edits (a scrub) chain from the last value handed out, not a stale prop.
  const latest = useRef(value);
  latest.current = value;
  const commit = (field: FormField<T, L>, next: unknown) => {
    const updated = field.set(latest.current, next);
    if (Object.is(updated, latest.current)) return;
    latest.current = updated;
    onChange(updated, { fieldId: field.id, key: field.key, value: field.get(updated) });
  };
  const replace = (field: FormField<T, L>, next: T) => {
    latest.current = next;
    onChange(next, { fieldId: field.id, key: field.key, value: next });
  };
  const surface = { pickerLabels, collisionBoundary, viewportUi };
  const resetText = useFieldResetText();
  const resetOf = (field: FormField<T, L>): FieldReset => {
    const spec = field.reset;
    if (spec.kind === "none") return { none: spec.reason };
    return {
      isDefault: formValuesEqual(field.get(value), spec.value),
      defaultText: formatDefault(field, spec.value, text, resetText),
      onReset: () => commit(field, spec.value),
    };
  };
  const size = variant === "settings" ? "md" : "sm";

  const rows = (section: FormSection<T, L>) =>
    section.fields.filter((field) => field.isVisible(value)).map((field) => {
      const label = text(field.labelKey);
      const fieldDisabled = disabled || field.isDisabled(value);
      const description = field.descriptionKey ? text(field.descriptionKey) : undefined;
      return (
        <PropertyRow
          key={field.id}
          fieldId={field.id}
          label={label}
          reset={resetOf(field)}
          description={variant === "settings" ? description : undefined}
          hint={variant !== "settings" && hints === "tooltip" ? description : undefined}
          disabled={fieldDisabled}
        >
          <FieldControl
            field={field}
            value={value}
            disabled={fieldDisabled}
            commit={commit}
            replace={replace}
            text={text}
            label={label}
            size={size}
            surface={surface}
          />
        </PropertyRow>
      );
    });

  if (variant === "settings") {
    return (
      <div className={`form-surface form-surface--settings ${className}`.trim()} data-form-surface="" aria-label={ariaLabel}>
        {sections.map((section) => (
          <SettingsSection key={section.id} title={section.titleKey === undefined ? undefined : text(section.titleKey)}>
            {rows(section)}
          </SettingsSection>
        ))}
      </div>
    );
  }

  return (
    <PropertyPanel className={`form-surface form-surface--${variant} ${className}`.trim()} aria-label={ariaLabel}>
      {sections.map((section) => (
        <PropertySection
          key={section.id}
          title={section.titleKey === undefined ? undefined : text(section.titleKey)}
          collapsible={variant === "panel"}
        >
          {rows(section)}
        </PropertySection>
      ))}
    </PropertyPanel>
  );
}

/** A settings section: a heading over one card of described rows. */
function SettingsSection({ title, children }: { title?: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section className="form-surface__section">
      {title !== undefined && <h2 className="form-surface__title" id={headingId}>{title}</h2>}
      <div className="form-surface__card">
        <FieldSectionContext.Provider value={title !== undefined ? headingId : null}>{children}</FieldSectionContext.Provider>
      </div>
    </section>
  );
}
