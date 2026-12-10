import { useId, type ReactNode } from "react";
import "./Progress.css";

export type ProgressTone = "default" | "error";

export interface ProgressBarProps {
  /** 0..1. Undefined draws the indeterminate sliding segment. */
  value?: number;
  /** Stage text above the track (sans, ink-2). Also names the progressbar. */
  label?: ReactNode;
  /** Right-hand detail, e.g. a frame count "120 / 300 f" (mono, tabular). */
  detail?: ReactNode;
  /** Elapsed time, e.g. "0:04" (mono, tabular). */
  elapsed?: ReactNode;
  tone?: ProgressTone;
  /** Accessible name when there is no visible `label`. */
  "aria-label"?: string;
  className?: string;
}

/**
 * A 4px track with an optional label row above it. The fill is ink-2 (the
 * ink fill is reserved for the region's primary action), error-tinted for
 * the error tone. Determinate bars report 0..100 through aria-valuenow;
 * indeterminate bars omit it and slide a segment (static under reduced
 * motion).
 */
export function ProgressBar({
  value,
  label,
  detail,
  elapsed,
  tone = "default",
  "aria-label": ariaLabel,
  className,
}: ProgressBarProps) {
  const labelId = useId();
  const determinate = value !== undefined && Number.isFinite(value);
  const fraction = determinate ? Math.min(1, Math.max(0, value)) : 0;
  const classes = [
    "progress",
    `progress--${tone}`,
    !determinate && "progress--indeterminate",
    className,
  ].filter(Boolean).join(" ");
  const hasMeta = label !== undefined || detail !== undefined || elapsed !== undefined;
  return (
    <div
      className={classes}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={determinate ? Math.round(fraction * 100) : undefined}
      aria-label={label === undefined ? ariaLabel : undefined}
      aria-labelledby={label !== undefined ? labelId : undefined}
    >
      {hasMeta && (
        <div className="progress__meta">
          <span className="progress__label" id={labelId}>{label}</span>
          {detail !== undefined && <span className="progress__detail">{detail}</span>}
          {elapsed !== undefined && <span className="progress__elapsed">{elapsed}</span>}
        </div>
      )}
      <div className="progress__track">
        <div
          className="progress__fill"
          style={determinate ? { width: `${fraction * 100}%` } : undefined}
        />
      </div>
    </div>
  );
}

export interface SpinnerProps {
  /** 14 (--icon-sm, default) or 16 (--icon-md). */
  size?: 14 | 16;
  /** Visually hidden status text, e.g. "Loading". */
  label: string;
  className?: string;
}

/** A thin rotating ring (ink-4 track, ink-2 arc); still under reduced motion. */
export function Spinner({ size = 14, label, className }: SpinnerProps) {
  const classes = ["spinner", `spinner--${size}`, className].filter(Boolean).join(" ");
  return (
    <span className={classes} role="status">
      <span className="spinner__ring" aria-hidden="true" />
      <span className="spinner__label">{label}</span>
    </span>
  );
}
