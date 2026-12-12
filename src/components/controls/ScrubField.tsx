import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
} from "react";
import { useFieldRow } from "../form/fieldRowContext";
import "./ScrubField.css";

/** Pixels the pointer must travel before a press becomes a scrub. */
export const SCRUB_THRESHOLD_PX = 3;

const MAX_DECIMALS = 10;

function normalizeDecimals(decimals: number): number {
  if (!Number.isFinite(decimals)) return 0;
  return Math.min(MAX_DECIMALS, Math.max(0, Math.round(decimals)));
}

/** Shift scrubs ×10, Alt ×0.1, otherwise ×1 (Shift wins if both are held). */
export function scrubModifier(keys: { shiftKey: boolean; altKey: boolean }): number {
  if (keys.shiftKey) return 10;
  if (keys.altKey) return 0.1;
  return 1;
}

/** Clamps to the optional bounds; a non-finite value fails closed to 0. */
export function clampScrubValue(value: number, min?: number, max?: number): number {
  let next = Number.isFinite(value) ? value : 0;
  if (min !== undefined && Number.isFinite(min)) next = Math.max(min, next);
  if (max !== undefined && Number.isFinite(max)) next = Math.min(max, next);
  return next;
}

/** Rounds to the fixed number of decimals so emitted values carry no float noise. */
export function roundScrubValue(value: number, decimals: number): number {
  const rounded = Number(value.toFixed(normalizeDecimals(decimals)));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** The value after dragging `dx` pixels from `start`: start + dx * step * modifier, clamped and rounded. */
export function scrubValue(
  start: number,
  dx: number,
  step: number,
  modifier: number,
  decimals: number,
  min?: number,
  max?: number,
): number {
  const base = Number.isFinite(start) ? start : 0;
  const delta = [dx, step, modifier].every(Number.isFinite) ? dx * step * modifier : 0;
  return roundScrubValue(clampScrubValue(base + delta, min, max), decimals);
}

/** Fixed-decimal text so columns do not jitter; never shows "-0.000". */
export function formatScrubValue(value: number, decimals: number): string {
  const places = normalizeDecimals(decimals);
  const text = (Number.isFinite(value) ? value : 0).toFixed(places);
  return Number(text) === 0 ? (0).toFixed(places) : text;
}

/** Parses typed text; anything that is not a number commits as 0, then clamps and rounds. */
export function parseScrubInput(text: string, decimals: number, min?: number, max?: number): number {
  const parsed = Number.parseFloat(text);
  return roundScrubValue(clampScrubValue(Number.isNaN(parsed) ? 0 : parsed, min, max), decimals);
}

type Axis = "x" | "y" | "z";

/** Design-catalog specimens only: draw a pointer state without a pointer. */
export type ScrubPreviewState = "hover" | "scrubbing" | "editing";

/** What a group of cells (AxisField) can ask of one cell. */
interface ScrubCellHandle {
  startEditing: () => void;
}

interface ScrubCellProps {
  value: number;
  onChange: (value: number) => void;
  step: number;
  decimals: number;
  unit?: string;
  axis?: Axis;
  min?: number;
  max?: number;
  disabled?: boolean;
  selected?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  className?: string;
  previewState?: ScrubPreviewState;
  handle?: Ref<ScrubCellHandle>;
  /**
   * Tab (Shift+Tab when `backward`) while typing: returns how to start
   * editing the neighbouring cell, or nothing to let focus leave normally.
   */
  onTabOut?: (backward: boolean) => (() => void) | undefined;
}

interface PointerSession {
  pointerId: number;
  startX: number;
  startValue: number;
  moved: boolean;
}

function ScrubCell({
  value,
  onChange,
  step,
  decimals,
  unit,
  axis,
  min,
  max,
  disabled = false,
  selected = false,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  className = "",
  previewState,
  handle,
  onTabOut,
}: ScrubCellProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<PointerSession | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  useLayoutEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    input?.focus();
    input?.select();
  }, [editing]);

  const startEditing = () => {
    if (disabled) return;
    setDraft(formatScrubValue(value, decimals));
    setEditing(true);
  };

  useImperativeHandle(handle, () => ({ startEditing }));

  const endSession = (element: HTMLElement, pointerId: number) => {
    sessionRef.current = null;
    setScrubbing(false);
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || event.button !== 0) return;
    event.preventDefault();
    sessionRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startValue: value,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const dx = event.clientX - session.startX;
    if (!session.moved && Math.abs(dx) < SCRUB_THRESHOLD_PX) return;
    if (!session.moved) {
      session.moved = true;
      setScrubbing(true);
    }
    const next = scrubValue(session.startValue, dx, step, scrubModifier(event), decimals, min, max);
    if (next !== value) onChange(next);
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

  const commit = () => {
    if (!editing) return;
    setEditing(false);
    const next = parseScrubInput(draft, decimals, min, max);
    if (next !== value) onChange(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (editing) {
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        event.currentTarget.blur();
      } else if (event.key === "Tab") {
        // Commit through the same blur path, then type straight into the neighbour.
        const editNext = onTabOut?.(event.shiftKey);
        if (editNext) {
          event.preventDefault();
          event.currentTarget.blur();
          editNext();
        }
      }
      return;
    }
    // Keyboard route into typing, since dragging needs a pointer.
    if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEditing();
    }
  };

  const classes = [
    "scrub-field",
    scrubbing || previewState === "scrubbing" ? "is-scrubbing" : "",
    editing || previewState === "editing" ? "is-editing" : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <div
      className={classes}
      aria-disabled={disabled || undefined}
      data-selected={selected || undefined}
      data-preview={previewState}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
    >
      {axis && <span className={`scrub-field__key scrub-field__key--${axis}`} aria-hidden="true">{axis.toUpperCase()}</span>}
      <input
        ref={inputRef}
        className="scrub-field__input"
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        readOnly={!editing}
        disabled={disabled}
        value={editing ? draft : formatScrubValue(value, decimals)}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
      />
      {unit && <span className="scrub-field__unit" aria-hidden="true">{unit}</span>}
    </div>
  );
}

interface ScrubSharedProps {
  step?: number;
  decimals?: number;
  unit?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  className?: string;
  /** Design-catalog specimens only (AxisField applies it to the X field). */
  previewState?: ScrubPreviewState;
}

export interface ScrubFieldProps extends ScrubSharedProps {
  value: number;
  onChange: (value: number) => void;
  /**
   * No caption prop: the name is the form row's label cell (read from the
   * row as `aria-labelledby`); outside a row pass `aria-label`.
   */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  selected?: boolean;
}

/** One number: drag sideways to scrub, click to type. */
export function ScrubField({
  value,
  onChange,
  step = 0.01,
  decimals = 3,
  unit,
  min,
  max,
  disabled,
  selected,
  className,
  previewState,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: ScrubFieldProps) {
  const row = useFieldRow();
  const labelledBy = ariaLabelledBy ?? row?.labelledBy;
  return (
    <ScrubCell
      value={value}
      onChange={onChange}
      step={step}
      decimals={decimals}
      unit={unit}
      min={min}
      max={max}
      disabled={disabled}
      selected={selected}
      ariaLabel={labelledBy ? ariaLabel : (ariaLabel ?? "Value")}
      ariaLabelledBy={labelledBy}
      ariaDescribedBy={row?.describedBy}
      className={className}
      previewState={previewState}
    />
  );
}

export type AxisFieldValue = readonly [number, number, number];

export interface AxisFieldProps extends ScrubSharedProps {
  value: AxisFieldValue;
  onChange: (value: [number, number, number]) => void;
  /** Prefix for each field's accessible name ("Position" → "Position X"); the axis letters stay the only text inside. */
  label?: string;
  "aria-label"?: string;
  /** Defaults to the enclosing form row's label cell. */
  "aria-labelledby"?: string;
  /** Axis that is the current target (e.g. the channel in the curve editor). */
  selectedAxis?: 0 | 1 | 2;
}

const AXES: readonly Axis[] = ["x", "y", "z"];

/**
 * An XYZ vector as three scrub fields, each led by its axis letter. Tab while
 * typing in one commits it and opens the next (Shift+Tab the previous) for
 * typing, text selected; from Z (or Shift+Tab from X) focus leaves as usual.
 */
export function AxisField({
  value,
  onChange,
  step = 0.01,
  decimals = 3,
  unit,
  label,
  min,
  max,
  disabled,
  selectedAxis,
  className = "",
  previewState,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: AxisFieldProps) {
  const row = useFieldRow();
  const prefix = ariaLabel ?? label;
  const cells = useRef<(ScrubCellHandle | null)[]>([]);
  return (
    <div
      className={`axis-field ${className}`.trim()}
      role="group"
      aria-label={prefix}
      aria-labelledby={ariaLabelledBy ?? row?.labelledBy}
      aria-describedby={row?.describedBy}
    >
      {AXES.map((axis, index) => (
        <ScrubCell
          key={axis}
          value={value[index]}
          onChange={(next) => {
            const updated: [number, number, number] = [value[0], value[1], value[2]];
            updated[index] = next;
            onChange(updated);
          }}
          step={step}
          decimals={decimals}
          unit={unit}
          axis={axis}
          min={min}
          max={max}
          disabled={disabled}
          selected={selectedAxis === index}
          ariaLabel={prefix ? `${prefix} ${axis.toUpperCase()}` : axis.toUpperCase()}
          previewState={index === 0 ? previewState : undefined}
          handle={(cell) => {
            cells.current[index] = cell;
          }}
          onTabOut={(backward) => {
            const next = cells.current[index + (backward ? -1 : 1)];
            return next ? next.startEditing : undefined;
          }}
        />
      ))}
    </div>
  );
}
