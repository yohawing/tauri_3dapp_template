import { useId, useState, type ReactNode } from "react";
import { Icon } from "../icons";
import "./PropertyPanel.css";

export interface PropertyPanelProps {
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
}

/** Vertical stack of property sections. */
export function PropertyPanel({ children, className = "", "aria-label": ariaLabel }: PropertyPanelProps) {
  return (
    <div className={`property-panel ${className}`.trim()} role="group" aria-label={ariaLabel}>
      {children}
    </div>
  );
}

export interface PropertySectionProps {
  /** Sentence case, supplied by the caller (already translated). */
  title: ReactNode;
  /** Optional item count shown at the right of the header. */
  count?: number;
  defaultOpen?: boolean;
  /** Section-level problem shown above the rows in the error colour. */
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Collapsible section, flush on `panel` (no card): full-width header with chevron, title and count, then rows. */
export function PropertySection({
  title,
  count,
  defaultOpen = true,
  error,
  children,
  className = "",
}: PropertySectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section className={`property-section ${className}`.trim()} data-collapsed={open ? undefined : ""}>
      <button
        type="button"
        className="property-section__head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="property-section__chevron" aria-hidden="true">
          <Icon name="chevron-down" size={12} />
        </span>
        <span className="property-section__title">{title}</span>
        {count !== undefined && <span className="property-section__count">{count}</span>}
      </button>
      <div className="property-section__body" id={bodyId} hidden={!open}>
        {error !== undefined && error !== null && (
          <p className="property-section__error" role="alert">{error}</p>
        )}
        {children}
      </div>
    </section>
  );
}

export interface PropertyRowProps {
  /** Label in the fixed label column, `ink-3`. */
  label: ReactNode;
  /** Shown in the error colour below the value. */
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** One labelled property: label column on the left, value on the right. */
export function PropertyRow({ label, error, children, className = "" }: PropertyRowProps) {
  const labelId = useId();
  const hasError = error !== undefined && error !== null && error !== false;
  return (
    <div
      className={`property-row ${className}`.trim()}
      role="group"
      aria-labelledby={labelId}
      data-invalid={hasError || undefined}
    >
      <span className="property-row__label" id={labelId} title={typeof label === "string" ? label : undefined}>
        {label}
      </span>
      <div className="property-row__value">{children}</div>
      {hasError && <p className="property-row__error" role="alert">{error}</p>}
    </div>
  );
}
