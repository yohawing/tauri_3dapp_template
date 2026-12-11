import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { scalarBarPercent } from "../controls/ScalarBar";
import {
  SCRUB_THRESHOLD_PX,
  clampScrubValue,
  formatScrubValue,
  parseScrubInput,
  roundScrubValue,
} from "../controls/ScrubField";
import { useFieldRow } from "../form/fieldRowContext";
import "./ScalarField.css";

export type FieldPreviewState = "hover" | "scrubbing" | "editing";

/** Decimal places implied by a step (0.01 -> 2, 0.5 -> 1, 1 -> 0). */
export function decimalsForStep(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 2;
  const text = String(step);
  const exponent = /e-(\d+)$/.exec(text);
  if (exponent) return Number(exponent[1]);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** The bounded value at `fraction` (0..1) of the bar, snapped to `step` from `min`. */
export function scalarValueAt(fraction: number, min: number, max: number, step: number, decimals: number): number {
  const t = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  const raw = min + t * (max - min);
  const snapped = step > 0 ? min + Math.round((raw - min) / step) * step : raw;
  return roundScrubValue(clampScrubValue(snapped, min, max), decimals);
}

export interface ScalarFieldProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  decimals?: number;
  unit?: string;
  /**
   * No caption prop: a field never carries its name inside the pill. The
   * name is the form row's label cell (read from the row as
   * `aria-labelledby`); outside a row pass `aria-label`.
   */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  /** Id of the element that describes the field (a settings row description). */
  "aria-describedby"?: string;
  disabled?: boolean;
  /** sm = 22px (property rows, default), md = 28px (settings rows beside an md Select). */
  size?: "sm" | "md";
  className?: string;
  /** Design-catalog specimens only: draw a pointer state without a pointer. */
  previewState?: FieldPreviewState;
}

interface PointerSession {
  pointerId: number;
  startX: number;
  moved: boolean;
}

/**
 * A bounded number where the whole pill is the bar (`layer-3` fill over
 * `layer-1`), the value printed inside on the right. Drag anywhere to set it
 * (the fill steps up to `ink-wash` with an `ink-3` rim while live), click without moving to type,
 * arrow keys nudge by `step` (Shift x10).
 */
export function ScalarField({
  value,
  onChange,
  min,
  max,
  step = 0.01,
  decimals,
  unit,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  disabled = false,
  size = "sm",
  className = "",
  previewState,
}: ScalarFieldProps) {
  const places = decimals ?? decimalsForStep(step);
  const row = useFieldRow();
  const labelledBy = ariaLabelledBy ?? row?.labelledBy;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<PointerSession | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  useLayoutEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  const emit = (next: number) => {
    if (next !== value) onChange(next);
  };

  const valueAtPointer = (clientX: number) => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return value;
    return scalarValueAt((clientX - rect.left) / rect.width, min, max, step, places);
  };

  const startEditing = () => {
    if (disabled) return;
    setDraft(formatScrubValue(value, places));
    setEditing(true);
  };

  const endSession = (element: HTMLElement, pointerId: number) => {
    sessionRef.current = null;
    setScrubbing(false);
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    sessionRef.current = { pointerId: event.pointerId, startX: event.clientX, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    if (!session.moved && Math.abs(event.clientX - session.startX) < SCRUB_THRESHOLD_PX) return;
    if (!session.moved) {
      session.moved = true;
      setScrubbing(true);
    }
    emit(valueAtPointer(event.clientX));
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    endSession(event.currentTarget, event.pointerId);
    if (!session.moved) startEditing();
  };

  const handlePointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    endSession(event.currentTarget, event.pointerId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || editing) return;
    const nudge = step * (event.shiftKey ? 10 : 1);
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = value + nudge;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = value - nudge;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    else if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEditing();
      return;
    }
    if (next === null) return;
    event.preventDefault();
    emit(roundScrubValue(clampScrubValue(next, min, max), places));
  };

  const commit = () => {
    if (!editing) return;
    setEditing(false);
    emit(parseScrubInput(draft, places, min, max));
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  const shownScrubbing = scrubbing || previewState === "scrubbing";
  const shownEditing = editing || previewState === "editing";
  const classes = [
    "scalar-field",
    size === "md" ? "scalar-field--md" : "",
    shownScrubbing ? "is-scrubbing" : "",
    shownEditing ? "is-editing" : "",
    className,
  ].filter(Boolean).join(" ");
  const style = { "--scalar-progress": `${scalarBarPercent(value, min, max)}%` } as CSSProperties;
  const text = formatScrubValue(value, places);

  return (
    <div
      ref={rootRef}
      className={classes}
      style={style}
      role="slider"
      tabIndex={disabled || editing ? -1 : 0}
      aria-label={ariaLabel}
      aria-labelledby={labelledBy}
      aria-describedby={ariaDescribedBy ?? row?.describedBy}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={unit ? `${text} ${unit}` : text}
      aria-disabled={disabled || undefined}
      data-preview={previewState}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onKeyDown={handleKeyDown}
    >
      <span className="scalar-field__fill" aria-hidden="true" />
      {editing ? (
        <input
          ref={inputRef}
          className="scalar-field__input"
          type="text"
          inputMode="decimal"
          aria-label={labelledBy ? undefined : (ariaLabel ?? "Value")}
          aria-labelledby={labelledBy}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={handleInputKeyDown}
          onPointerDown={(event) => event.stopPropagation()}
        />
      ) : (
        <span className="scalar-field__value" aria-hidden="true">{text}</span>
      )}
      {unit && <span className="scalar-field__unit" aria-hidden="true">{unit}</span>}
    </div>
  );
}
