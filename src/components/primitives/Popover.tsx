import type { ReactElement, ReactNode } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { cx, isNativeButton, type FloatingAlign, type FloatingSide } from "./shared";
import "./floating.css";
import "./Popover.css";

export interface PopoverProps {
  /** The element that toggles the popover; it receives the trigger props. */
  trigger: ReactElement;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: FloatingSide;
  align?: FloatingAlign;
  sideOffset?: number;
  /**
   * Edges the popup flips / shifts against (e.g. the viewport host).
   * Defaults to the clipping ancestors.
   */
  collisionBoundary?: Element | null;
  /** Marks the popup `data-viewport-ui` (viewport outside-click handling). */
  viewportUi?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Where focus goes when the popup closes; `false` leaves it alone. Defaults to the trigger. */
  finalFocus?: boolean | (() => boolean);
}

/** A floating popover plane anchored to `trigger`, portalled to `document.body`. */
export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  side = "bottom",
  align = "center",
  sideOffset = 6,
  collisionBoundary,
  viewportUi = false,
  className,
  ariaLabel,
  finalFocus,
}: PopoverProps) {
  return (
    <BasePopover.Root open={open} onOpenChange={onOpenChange && ((next) => onOpenChange(next))}>
      <BasePopover.Trigger render={trigger} nativeButton={isNativeButton(trigger)} />
      <BasePopover.Portal>
        <BasePopover.Positioner
          className="prim-positioner"
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionBoundary={collisionBoundary ?? undefined}
          collisionPadding={8}
        >
          <BasePopover.Popup
            className={cx("prim-plane", "prim-popover", className)}
            aria-label={ariaLabel}
            finalFocus={finalFocus}
            data-viewport-ui={viewportUi ? "" : undefined}
          >
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
