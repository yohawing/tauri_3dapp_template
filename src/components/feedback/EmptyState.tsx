import type { ReactNode } from "react";
import { Button } from "../controls/Button";
import { Icon, type IconName } from "../icons";
import "./EmptyState.css";

export interface EmptyStateAction {
  label: ReactNode;
  onClick: () => void;
  icon?: IconName;
  disabled?: boolean;
}

export interface EmptyStateProps {
  /** A quiet ink-4 glyph above the title. */
  icon?: IconName;
  title: ReactNode;
  description?: ReactNode;
  /** The one primary action (the region's ink fill). */
  primaryAction?: EmptyStateAction;
  /** A secondary action beside it. */
  secondaryAction?: EmptyStateAction;
  /** Smaller type, tighter spacing and sm buttons, for small panels and lists. */
  compact?: boolean;
  className?: string;
}

/**
 * A centred placeholder for an empty panel or list: optional ink-4 glyph,
 * title (ink-2), description (ink-3) and up to two actions. The action
 * props allow at most one primary, so the region keeps one ink fill.
 * Fills its container and centres in it.
 */
export function EmptyState({
  icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  compact = false,
  className,
}: EmptyStateProps) {
  const size = compact ? "sm" : "md";
  const classes = ["empty-state", compact && "empty-state--compact", className].filter(Boolean).join(" ");
  const button = (action: EmptyStateAction, variant: "primary" | "secondary") => (
    <Button variant={variant} size={size} icon={action.icon} disabled={action.disabled} onClick={action.onClick}>
      {action.label}
    </Button>
  );
  return (
    <div className={classes}>
      {icon && <Icon name={icon} size={compact ? 14 : 16} className="empty-state__icon" />}
      <p className="empty-state__title">{title}</p>
      {description !== undefined && <p className="empty-state__description">{description}</p>}
      {(primaryAction || secondaryAction) && (
        <div className="empty-state__actions">
          {secondaryAction && button(secondaryAction, "secondary")}
          {primaryAction && button(primaryAction, "primary")}
        </div>
      )}
    </div>
  );
}
