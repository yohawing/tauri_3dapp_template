import { useLayoutEffect, useRef, type ComponentPropsWithRef } from "react";
import { assignRef, useFieldChrome, type FieldChromeProps } from "./TextField";
import "./TextField.css";
import "./TextArea.css";

export type TextAreaProps = FieldChromeProps &
  Omit<ComponentPropsWithRef<"textarea">, "children"> & {
    /** Visible lines (the minimum when `autoGrow`). Defaults to 3. */
    rows?: number;
    /** Grow with the content, from `rows` up to `maxRows`, then scroll. */
    autoGrow?: boolean;
    /** Ceiling for `autoGrow`, in lines. Defaults to 8. */
    maxRows?: number;
  };

/**
 * Fits an auto-growing textarea to its content, capped at `maxRows` lines
 * (plus its vertical padding); past the cap it scrolls.
 */
export function fitTextArea(element: HTMLTextAreaElement, maxRows: number): void {
  const style = getComputedStyle(element);
  const line = Number.parseFloat(style.lineHeight);
  const padding = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  const max = Number.isFinite(line) ? line * maxRows + padding : Number.POSITIVE_INFINITY;
  element.style.height = "auto";
  const content = element.scrollHeight;
  element.style.height = `${Math.min(content, max)}px`;
  element.style.overflowY = content > max ? "auto" : "hidden";
}

/**
 * A multi-line text input with TextField's label, hint, error wiring and
 * field look (layer-1 face, hairline-strong rim on hover and while typing,
 * error rim, read-only and disabled states). `rows` sets the height; with
 * `autoGrow` it grows with the content up to `maxRows`, then scrolls.
 */
export function TextArea({
  label,
  hint,
  error,
  rows = 3,
  autoGrow = false,
  maxRows = 8,
  className,
  id,
  disabled,
  readOnly,
  value,
  onInput,
  ref,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: TextAreaProps) {
  const chrome = useFieldChrome(
    { label, hint, error },
    { id, "aria-labelledby": ariaLabelledBy, "aria-describedby": ariaDescribedBy },
  );
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    if (autoGrow && areaRef.current) fitTextArea(areaRef.current, Math.max(rows, maxRows));
  }, [autoGrow, value, rows, maxRows]);

  const controlClasses = [
    "text-field__control",
    "text-field__control--area",
    chrome.invalid && "is-invalid",
    disabled && "is-disabled",
    readOnly && "is-readonly",
  ].filter(Boolean).join(" ");
  const control = (
    <div className={controlClasses}>
      <textarea
        {...rest}
        ref={(node) => {
          areaRef.current = node;
          assignRef(ref, node);
        }}
        id={chrome.inputId}
        className={["text-field__input", "text-field__input--area", autoGrow && "is-auto-grow"].filter(Boolean).join(" ")}
        rows={rows}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={chrome.invalid || undefined}
        aria-labelledby={chrome.ariaLabelledBy}
        aria-describedby={chrome.ariaDescribedBy}
        onInput={(event) => {
          // Uncontrolled text has no value change to re-run the effect on.
          if (autoGrow) fitTextArea(event.currentTarget, Math.max(rows, maxRows));
          onInput?.(event);
        }}
      />
    </div>
  );
  return chrome.wrap(control, ["text-field", "text-field--area", className].filter(Boolean).join(" "));
}
