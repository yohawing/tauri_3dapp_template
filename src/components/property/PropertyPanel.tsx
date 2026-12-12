import { useContext, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "../controls/Button";
import { DisclosureChevron } from "../data/Disclosure";
import { FieldRowContext, FieldSectionContext, useFieldResetText } from "../form/fieldRowContext";
import { Icon } from "../icons";
import { ContextMenu, Menu, Tooltip, type MenuEntry } from "../primitives";
import { useTruncated } from "./useTruncated";
import "./PropertyPanel.css";

/*
 * The parts every form surface is drawn from (FormSurface, SchemaPropertyPanel,
 * the settings dialog): a panel, sections with an optional heading, and the
 * one field row. The row rule is "Label | Control": a label cell of fixed
 * width (`--property-label-width`) on the left, left-aligned `ink-3`, one line
 * with an ellipsis; the control cell fills the rest; the row is as tall as
 * its control. A heading groups two or more rows, never a single control.
 * Every row declares its reset: a default (the label cell then carries a
 * reset arrow while the value differs from it) or `{ none: reason }`.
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
  /**
   * The section's options (Unity's component menu: Reset, ...). Non-empty, it
   * puts an icon-only "..." trigger at the right end of the header and opens
   * the same items on a right-click of the header.
   */
  menu?: readonly MenuEntry[];
  /** Accessible name of the "..." trigger. Defaults to "<title> options" when the title is a string. */
  menuLabel?: string;
  defaultOpen?: boolean;
  /** Static heading instead of a disclosure button (popovers). */
  collapsible?: boolean;
  /** Section-level problem shown above the rows in the error colour. */
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Section, flush on `panel` (no card): a full-width header row (a disclosure
 * button with chevron and title when collapsible, a quiet heading when not,
 * then the options trigger when there is a menu), then rows. The trigger is
 * a sibling of the disclosure button, laid over its right end, so the whole
 * row still toggles and Tab reaches the disclosure, then the trigger.
 */
export function PropertySection({
  title,
  menu,
  menuLabel,
  defaultOpen = true,
  collapsible = true,
  error,
  children,
  className = "",
}: PropertySectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const headingId = useId();
  const text = useFieldResetText();
  const hasTitle = title !== undefined && title !== null;
  const hasMenu = menu !== undefined && menu.length > 0;
  const shown = open || !collapsible || !hasTitle;
  const classes = ["property-section", collapsible ? "" : "property-section--static", className].filter(Boolean).join(" ");
  const triggerLabel = menuLabel ?? text.sectionOptions(typeof title === "string" ? title : "");
  const headClasses = [
    "property-section__head",
    collapsible ? "" : "property-section__head--static",
    hasMenu ? "property-section__head--menu" : "",
  ].filter(Boolean).join(" ");
  const head = collapsible ? (
    <button
      type="button"
      className={headClasses}
      aria-expanded={open}
      aria-controls={bodyId}
      onClick={() => setOpen((value) => !value)}
    >
      <DisclosureChevron open={open} className="property-section__chevron" />
      <span className="property-section__title" id={headingId}>{title}</span>
    </button>
  ) : (
    <div className={headClasses} role="heading" aria-level={3}>
      <span className="property-section__title" id={headingId}>{title}</span>
    </div>
  );
  const header = hasMenu ? (
    <ContextMenu items={menu} ariaLabel={triggerLabel}>
      <div className="property-section__header">
        {head}
        <Menu
          items={menu}
          align="end"
          ariaLabel={triggerLabel}
          trigger={
            <Button
              iconOnly
              icon="ellipsis"
              size="sm"
              className="property-section__menu"
              aria-label={triggerLabel}
              data-section-menu=""
            />
          }
        />
      </div>
    </ContextMenu>
  ) : (
    <div className="property-section__header">{head}</div>
  );
  return (
    <section className={classes} data-collapsed={shown ? undefined : ""}>
      {hasTitle && header}
      <div className="property-section__body" id={bodyId} hidden={!shown}>
        {error !== undefined && error !== null && (
          <p className="property-section__error" role="alert">{error}</p>
        )}
        <FieldSectionContext.Provider value={hasTitle ? headingId : null}>{children}</FieldSectionContext.Provider>
      </div>
    </section>
  );
}

/**
 * A row's reset-to-default. Either the row knows its default (`isDefault`
 * says whether the value equals it, `onReset` restores it through the same
 * commit path as an edit, `defaultText` is the default formatted like the
 * field), or it says why it has none (read-only or custom rows).
 */
export type FieldReset =
  | { isDefault: boolean; defaultText: string; onReset: () => void }
  | { none: string };

export interface PropertyRowProps {
  /** Label cell, `ink-3`; it names the control (`aria-labelledby`). */
  label: ReactNode;
  /** Required: the reset arrow's default, or why the row has none. */
  reset: FieldReset;
  /** Settings rows: a description under the label, which also describes the control. */
  description?: ReactNode;
  /**
   * Compact rows: what the field does, in one or two sentences. Shown in a
   * Tooltip over the label cell (the usual delay) and read with the control
   * through `aria-describedby` on a visually hidden copy. Draws nothing in
   * the row itself.
   */
  hint?: ReactNode;
  /** Shown in the error colour below the value. */
  error?: ReactNode;
  /** Stable id of the field, rendered as `data-field-id`. */
  fieldId?: string;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * The label text. Without a hint, the full label shows in a Tooltip only
 * while the cell cuts it off; with one, the Tooltip always shows the hint
 * (under the full label while that is cut off).
 */
function RowLabel({ id, hint, children }: { id: string; hint?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const truncated = useTruncated(ref, children);
  const hasHint = hint !== undefined && hint !== null;
  const content = !hasHint ? children : truncated ? (
    <>
      <span className="property-row__tip-label">{children}</span>
      {hint}
    </>
  ) : hint;
  return (
    <Tooltip content={content} disabled={!truncated && !hasHint} multiline={hasHint}>
      <span ref={ref} className="property-row__label" id={id} data-field-label="">
        {children}
      </span>
    </Tooltip>
  );
}

const FOCUSABLE = ["input", "button", "select", "[tabindex]"]
  .map((selector) => `${selector}:not([disabled]):not([tabindex='-1'])`)
  .join(", ");

/**
 * After a reset the arrow disappears, so focus moves to the row's control:
 * its first tab stop (for a segmented control, the now-checked segment), so
 * looked up once React has rendered the default.
 */
function focusRowControl(event: MouseEvent<HTMLElement>) {
  const cell = event.currentTarget.closest("[data-field-row]")?.querySelector("[data-field-value]");
  if (!cell) return;
  // Committed synchronously for a discrete event, so the DOM shows the default by now.
  queueMicrotask(() => cell.querySelector<HTMLElement>(FOCUSABLE)?.focus());
}

/** The reset arrow after the label text: an icon-only ghost button, shown only while the value is not the default. */
function ResetButton({ label, defaultText, onReset }: { label: string; defaultText: string; onReset: () => void }) {
  const text = useFieldResetText();
  return (
    <Tooltip content={text.defaultValue(defaultText)}>
      <button
        type="button"
        className="property-row__reset"
        aria-label={text.resetToDefault(label)}
        data-field-reset-button=""
        onClick={(event) => {
          onReset();
          focusRowControl(event);
        }}
      >
        <Icon name="undo-2" size={14} />
      </button>
    </Tooltip>
  );
}

/**
 * The one field row: label cell on the left, control cell on the right
 * (`data-field-row`, `data-field-label`). Its control is named by the label
 * cell (prefixed by the section heading) through `FieldRowContext`. The label
 * cell ends with the reset arrow while the value differs from its default
 * (`data-field-reset`), or the row says why it has none
 * (`data-field-reset-none`).
 */
export function PropertyRow({ label, reset, description, hint, error, fieldId, disabled, children, className = "" }: PropertyRowProps) {
  const labelId = useId();
  const descriptionId = useId();
  const hintId = useId();
  const headingId = useContext(FieldSectionContext);
  const hasError = error !== undefined && error !== null && error !== false;
  const hasDescription = description !== undefined && description !== null;
  const hasHint = hint !== undefined && hint !== null;
  const describedBy = [hasDescription ? descriptionId : "", hasHint ? hintId : ""].filter(Boolean).join(" ");
  const labelling = {
    labelId,
    labelledBy: headingId ? `${headingId} ${labelId}` : labelId,
    describedBy: describedBy || undefined,
  };
  const declared = "isDefault" in reset;
  const dirty = declared && !reset.isDefault;
  // Not rendered at the default: the label column has a fixed width (and a
  // settings title line is as tall as the arrow), so its arrival shifts
  // nothing; a hidden button would only cost the label its room.
  const showReset = declared && dirty && !disabled;
  const labelCell = (
    <span className="property-row__head">
      <RowLabel id={labelId} hint={hint}>{label}</RowLabel>
      {showReset && (
        <ResetButton label={typeof label === "string" ? label : ""} defaultText={reset.defaultText} onReset={reset.onReset} />
      )}
      {/* Out of flow (absolute), so the label cell's layout is unchanged. */}
      {hasHint && <span className="property-row__hint" id={hintId} data-field-hint="">{hint}</span>}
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
      data-field-reset={declared ? "" : undefined}
      data-field-reset-none={declared ? undefined : reset.none}
      data-field-dirty={dirty || undefined}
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
