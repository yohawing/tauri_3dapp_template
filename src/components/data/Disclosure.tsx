import { useId, useState, type ReactNode } from "react";
import { Icon } from "../icons";
import "./Disclosure.css";

export interface DisclosureChevronProps {
  open: boolean;
  className?: string;
}

/**
 * The 12px disclosure chevron: points down while open, right while closed
 * (a 140ms turn, none under reduced motion). Shared by Disclosure and the
 * PropertySection header so both turn the same way.
 */
export function DisclosureChevron({ open, className }: DisclosureChevronProps) {
  const classes = ["disclosure-chevron", className].filter(Boolean).join(" ");
  return (
    <span className={classes} data-open={open || undefined} aria-hidden="true">
      <Icon name="chevron-down" size={12} />
    </span>
  );
}

export interface DisclosureProps {
  /** Text of the summary row (the toggle button's name). */
  summary: ReactNode;
  children: ReactNode;
  /** Controlled open state; leave undefined for an uncontrolled disclosure. */
  open?: boolean;
  /** Initial state when uncontrolled. Defaults to closed. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Controls at the right of the summary row, outside the toggle (e.g. a Copy button). */
  actions?: ReactNode;
  className?: string;
}

/**
 * A 26px summary row (chevron + summary text, an `aria-expanded` button)
 * over a collapsible body. Controlled (`open` + `onOpenChange`) or
 * uncontrolled (`defaultOpen`). The closed body stays mounted but `hidden`,
 * so `aria-controls` always resolves. Hover is a layer-1 face, focus the
 * 1px ring; no mint.
 */
export function Disclosure({
  summary,
  children,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  actions,
  className,
}: DisclosureProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const bodyId = useId();
  const toggle = () => {
    const next = !open;
    if (!controlled) setOpenState(next);
    onOpenChange?.(next);
  };
  const classes = ["disclosure", open && "is-open", className].filter(Boolean).join(" ");
  return (
    <div className={classes}>
      <div className="disclosure__row">
        <button
          type="button"
          className="disclosure__summary"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggle}
        >
          <DisclosureChevron open={open} />
          <span className="disclosure__summary-text">{summary}</span>
        </button>
        {actions !== undefined && <div className="disclosure__actions">{actions}</div>}
      </div>
      <div className="disclosure__body" id={bodyId} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
