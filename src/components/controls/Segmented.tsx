import { useRef, type KeyboardEvent } from "react";
import { useFieldRow } from "../form/fieldRowContext";
import "./Segmented.css";

export interface SegmentedOption<V extends string | number> {
  value: V;
  label: string;
}

export interface SegmentedProps<V extends string | number> {
  value: V;
  options: readonly SegmentedOption<V>[];
  /** Called on every press, including the chosen segment (a view preset re-applies). */
  onChange: (value: V) => void;
  disabled?: boolean;
  /** Required outside a form row; inside one the row's label cell names the group. */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  className?: string;
}

/**
 * One choice of a few, all visible: a 22px `layer-1` trough whose chosen
 * segment is pressed `layer-3` + `ink` (never mint). A radio group: Tab
 * enters on the chosen segment, arrows move and choose.
 */
export function Segmented<V extends string | number>({
  value,
  options,
  onChange,
  disabled = false,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  className = "",
}: SegmentedProps<V>) {
  const row = useFieldRow();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.findIndex((option) => option.value === value);
  const focusable = chosen < 0 ? 0 : chosen;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || options.length === 0) return;
    const last = options.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = focusable >= last ? 0 : focusable + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = focusable <= 0 ? last : focusable - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div
      className={`segmented ${className}`.trim()}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy ?? row?.labelledBy}
      aria-describedby={ariaDescribedBy ?? row?.describedBy}
      aria-disabled={disabled || undefined}
      onKeyDown={onKeyDown}
    >
      {options.map((option, index) => (
        <button
          key={String(option.value)}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          role="radio"
          className="segmented__option"
          aria-checked={index === chosen}
          tabIndex={index === focusable ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
