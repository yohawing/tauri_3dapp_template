import type { ReactElement, ReactNode } from "react";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { FloatingSide } from "./shared";
import "./floating.css";
import "./Tooltip.css";

export interface TooltipProps {
  content: ReactNode;
  /** Display text of the shortcut, shown in mono ink-3. */
  shortcut?: string;
  /** The element that shows the tooltip on hover / focus. */
  children: ReactElement;
  /** Hover delay in ms. Defaults to 500. */
  delay?: number;
  side?: FloatingSide;
}

/** A small label plane shown on hover or keyboard focus of `children`. */
export function Tooltip({ content, shortcut, children, delay = 500, side = "bottom" }: TooltipProps) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} delay={delay} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner className="prim-positioner" side={side} sideOffset={6} collisionPadding={8}>
          <BaseTooltip.Popup className="prim-tooltip">
            <span>{content}</span>
            {shortcut && <span className="prim-kbd prim-tooltip__kbd">{shortcut}</span>}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
