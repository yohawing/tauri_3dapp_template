import { useContext, useId, useState, type PointerEvent, type ReactNode } from "react";
import { FieldRowContext, FieldSectionContext } from "../form/fieldRowContext";
import { Icon } from "../icons";
import "./PropertyPanel.css";

/*
 * The parts every form surface is drawn from (FormSurface, SchemaPropertyPanel,
 * the settings dialog): a panel, sections with an optional heading, and the
 * one field row. The row rule is "Label | Control": a label cell of fixed
 * width (`--property-label-width`) on the left, left-aligned `ink-3`, one line
 * with an ellipsis; the control cell fills the rest; the row is as tall as
 * its control. A heading groups two or more rows, never a single control.
 * `src/design/formAudit.ts` checks the rendered result.
 */

export interface PropertyPanelProps {
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
}

/** Vertical stack of property sections; a form surface (`data-form-surface`). */
export function PropertyPanel({ children, className = "", "aria-label": ariaLabel }: PropertyPanelProps) {
  return (
    <div className={`property-panel ${className}`.trim()} role="group" aria-label={ariaLabel} data-form-surface="">
      {children}
    </div>
  );
}

export interface PropertySectionProps {
  /** Sentence case, supplied by the caller (already translated). Omit only for the single section of a surface. */
  title?: ReactNode;
  /** Optional item count shown at the right of the header. */
  count?: number;
  defaultOpen?: boolean;
  /** Static heading instead of a disclosure button (popovers). */
  collapsible?: boolean;
  /** Section-level problem shown above the rows in the error colour. */
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Section, flush on `panel` (no card): a full-width header (chevron, title and
 * count when collapsible; a quiet heading when not), then rows.
 */
export function PropertySection({
  title,
  count,
  defaultOpen = true,
  collapsible = true,
  error,
  children,
  className = "",
}: PropertySectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const headingId = useId();
  const hasTitle = title !== undefined && title !== null;
  const shown = open || !collapsible || !hasTitle;
  const classes = ["property-section", collapsible ? "" : "property-section--static", className].filter(Boolean).join(" ");
  return (
    <section className={classes} data-collapsed={shown ? undefined : ""}>
      {hasTitle && collapsible && (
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
          <span className="property-section__title" id={headingId}>{title}</span>
          {count !== undefined && <span className="property-section__count">{count}</span>}
        </button>
      )}
      {hasTitle && !collapsible && (
        <div className="property-section__head property-section__head--static" role="heading" aria-level={3}>
          <span className="property-section__title" id={headingId}>{title}</span>
          {count !== undefined && <span className="property-section__count">{count}</span>}
        </div>
      )}
      <div className="property-section__body" id={bodyId} hidden={!shown}>
        {error !== undefined && error !== null && (
          <p className="property-section__error" role="alert">{error}</p>
        )}
        <FieldSectionContext.Provider value={hasTitle ? headingId : null}>{children}</FieldSectionContext.Provider>
      </div>
    </section>
  );
}

export interface PropertyRowProps {
  /** Label cell, `ink-3`; it names the control (`aria-labelledby`). */
  label: ReactNode;
  /** Settings rows: a description under the label, which also describes the control. */
  description?: ReactNode;
  /** Shown in the error colour below the value. */
  error?: ReactNode;
  /** Stable id of the field, rendered as `data-field-id`. */
  fieldId?: string;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

/** Shows the full label as a tooltip only when the cell cuts it off. */
function titleWhenTruncated(event: PointerEvent<HTMLElement>) {
  const cell = event.currentTarget;
  if (cell.scrollWidth > cell.clientWidth) cell.title = cell.textContent ?? "";
  else cell.removeAttribute("title");
}

/**
 * The one field row: label cell on the left, control cell on the right
 * (`data-field-row`, `data-field-label`). Its control is named by the label
 * cell (prefixed by the section heading) through `FieldRowContext`.
 */
export function PropertyRow({ label, description, error, fieldId, disabled, children, className = "" }: PropertyRowProps) {
  const labelId = useId();
  const descriptionId = useId();
  const headingId = useContext(FieldSectionContext);
  const hasError = error !== undefined && error !== null && error !== false;
  const hasDescription = description !== undefined && description !== null;
  const labelling = {
    labelId,
    labelledBy: headingId ? `${headingId} ${labelId}` : labelId,
    describedBy: hasDescription ? descriptionId : undefined,
  };
  const labelCell = (
    <span className="property-row__label" id={labelId} data-field-label="" onPointerEnter={titleWhenTruncated}>
      {label}
    </span>
  );
  const classes = ["property-row", hasDescription ? "property-row--described" : "", className].filter(Boolean).join(" ");
  return (
    <div
      className={classes}
      role="group"
      aria-labelledby={labelId}
      data-field-row=""
      data-field-id={fieldId}
      data-invalid={hasError || undefined}
      data-disabled={disabled || undefined}
    >
      {hasDescription ? (
        <div className="property-row__text">
          {labelCell}
          <p className="property-row__description" id={descriptionId}>{description}</p>
        </div>
      ) : labelCell}
      <div className="property-row__value" data-field-value="">
        <FieldRowContext.Provider value={labelling}>{children}</FieldRowContext.Provider>
      </div>
      {hasError && <p className="property-row__error" role="alert">{error}</p>}
    </div>
  );
}
