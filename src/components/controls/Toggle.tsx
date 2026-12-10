import type { ReactNode } from "react";
import { useFieldRow } from "../form/fieldRowContext";
import "./Toggle.css";

export type ToggleVariant = "switch" | "checkbox";

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Text right of the control; the whole label is the hit area. */
  label?: ReactNode;
  /** Required when there is no visible `label` and no enclosing form row. */
  "aria-label"?: string;
  /** Defaults to the enclosing form row's label cell. */
  "aria-labelledby"?: string;
  /** Id of the element that describes the control (a settings row description). */
  "aria-describedby"?: string;
  /** `switch` (28x16 pill) takes effect immediately; `checkbox` (14px) collects a choice. */
  variant?: ToggleVariant;
  disabled?: boolean;
  className?: string;
  /** Design-catalog specimens only: draw a pointer state without a pointer. */
  previewState?: "hover";
}

/**
 * On/off as a switch or a checkbox over a native checkbox input (keyboard and
 * focus ring come from the input). On is an `ink` fill with a `ground` knob or
 * tick, never mint: mint marks only timeline selection and the HUD live dot.
 */
export function Toggle({
  checked,
  onChange,
  label,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  variant = "switch",
  disabled = false,
  className = "",
  previewState,
}: ToggleProps) {
  const row = useFieldRow();
  const classes = ["toggle", `toggle--${variant}`, className].filter(Boolean).join(" ");
  return (
    <label className={classes} data-preview={previewState}>
      <input
        className="toggle__input"
        type="checkbox"
        role={variant === "switch" ? "switch" : undefined}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy ?? row?.labelledBy}
        aria-describedby={ariaDescribedBy ?? row?.describedBy}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="toggle__control" aria-hidden="true" />
      {label !== undefined && <span className="toggle__label">{label}</span>}
    </label>
  );
}
