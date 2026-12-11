import { useId, useRef, type ComponentPropsWithRef, type ReactNode, type Ref } from "react";
import { Button } from "../controls/Button";
import { useFieldRow } from "../form/fieldRowContext";
import { Icon, type IconName } from "../icons";
import "./TextField.css";

export type TextFieldSize = "sm" | "md";

/** Label, hint and error shared by TextField and TextArea. */
export interface FieldChromeProps {
  /**
   * Visible label above the field (`<label for>`). Leave it out inside a
   * PropertyRow: the row's label cell names the field there.
   */
  label?: ReactNode;
  /** Quiet ink-3 line under the field; it also describes the field. */
  hint?: ReactNode;
  /** Error line under the field: sets aria-invalid and describes the field. */
  error?: ReactNode;
}

export interface FieldChrome {
  inputId: string;
  invalid: boolean;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** The label above and the hint / error lines below the control. */
  wrap: (control: ReactNode, className: string) => ReactNode;
}

/**
 * Ids and wiring shared by the text fields: `<label for>` when there is a
 * label, otherwise the enclosing PropertyRow's labelling; aria-describedby
 * lists the caller's ids, the row description, the hint and the error.
 */
export function useFieldChrome(
  { label, hint, error }: FieldChromeProps,
  own: { id?: string; "aria-labelledby"?: string; "aria-describedby"?: string },
): FieldChrome {
  const row = useFieldRow();
  const autoId = useId();
  const hintId = useId();
  const errorId = useId();
  const inputId = own.id ?? autoId;
  const hasLabel = label !== undefined && label !== null;
  const hasHint = hint !== undefined && hint !== null && hint !== false;
  const invalid = error !== undefined && error !== null && error !== false;
  const describedBy = [
    own["aria-describedby"],
    row?.describedBy,
    hasHint ? hintId : undefined,
    invalid ? errorId : undefined,
  ].filter(Boolean).join(" ");
  return {
    inputId,
    invalid,
    ariaLabelledBy: own["aria-labelledby"] ?? (hasLabel ? undefined : row?.labelledBy),
    ariaDescribedBy: describedBy || undefined,
    wrap: (control, className) => (
      <div className={className}>
        {hasLabel && <label className="text-field__label" htmlFor={inputId}>{label}</label>}
        {control}
        {hasHint && <p className="text-field__hint" id={hintId}>{hint}</p>}
        {invalid && <p className="text-field__error" id={errorId}>{error}</p>}
      </div>
    ),
  };
}

type TextFieldClearProps =
  | { onClear?: undefined; clearLabel?: undefined }
  | {
      /** Shows a ghost × at the right end while the value is not empty (search use). */
      onClear: () => void;
      /** Accessible name of the × button, e.g. "Clear search". */
      clearLabel: string;
    };

export type TextFieldProps = FieldChromeProps &
  TextFieldClearProps &
  Omit<ComponentPropsWithRef<"input">, "size" | "children"> & {
    /** `md` = --control-height (28px, default), `sm` = --control-height-sm (22px, PropertyRow). */
    size?: TextFieldSize;
    /** Leading 14px glyph, e.g. `search`. */
    icon?: IconName;
  };

/**
 * A single-line text input in the field look of Select / ScrubField /
 * ColorField hex: a layer-1 face with no rim at rest, layer-2 + a
 * hairline-strong rim on hover, and while typing a layer-3 face with that
 * rim (typing is not focus: no ring). Invalid draws a 1px error rim, read-only
 * drops the face for a hairline rim (and shows the focus ring), disabled
 * fades to 0.4. Native input props pass through (`type`, `value`,
 * `onChange`, `placeholder`, `ref`, ...).
 */
export function TextField({
  label,
  hint,
  error,
  size = "md",
  icon,
  onClear,
  clearLabel,
  className,
  id,
  disabled,
  readOnly,
  value,
  ref,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: TextFieldProps) {
  const chrome = useFieldChrome(
    { label, hint, error },
    { id, "aria-labelledby": ariaLabelledBy, "aria-describedby": ariaDescribedBy },
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const setRef = (node: HTMLInputElement | null) => {
    inputRef.current = node;
    assignRef(ref, node);
  };
  const showClear = onClear !== undefined && !disabled && !readOnly && value !== undefined && String(value) !== "";
  const controlClasses = [
    "text-field__control",
    `text-field__control--${size}`,
    chrome.invalid && "is-invalid",
    disabled && "is-disabled",
    readOnly && "is-readonly",
  ].filter(Boolean).join(" ");
  const control = (
    <div className={controlClasses}>
      {icon && <Icon name={icon} size={14} className="text-field__icon" />}
      <input
        {...rest}
        ref={setRef}
        id={chrome.inputId}
        className={`text-field__input text-field__input--${size}`}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={chrome.invalid || undefined}
        aria-labelledby={chrome.ariaLabelledBy}
        aria-describedby={chrome.ariaDescribedBy}
      />
      {showClear && (
        <Button
          iconOnly
          icon="x"
          size="sm"
          className="text-field__clear"
          aria-label={clearLabel}
          onClick={() => {
            onClear();
            inputRef.current?.focus();
          }}
        />
      )}
    </div>
  );
  return chrome.wrap(control, ["text-field", `text-field--${size}`, className].filter(Boolean).join(" "));
}

/** Sets a callback or object ref (React 19 ref prop). */
export function assignRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === "function") ref(node);
  else if (ref) (ref as { current: T | null }).current = node;
}
