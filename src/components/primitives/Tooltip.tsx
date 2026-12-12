import type { ReactElement, ReactNode } from "react";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { FloatingSide } from "./shared";
import "./floating.css";
import "./Tooltip.css";

/**
 * The one hover delay for every tooltip in the shell (user decision
 * 2026-12-10: 0.33s, down from 0.5s). Hosted tooltips (timeline-editor) use it too, and the
 * native `title` attribute is not used for UI hints because its OS delay
 * cannot be set.
 */
export const TOOLTIP_DELAY_MS = 330;

export interface TooltipProps {
  content: ReactNode;
  /** Display text of the shortcut, shown in mono ink-3. */
  shortcut?: string;
  /** The element that shows the tooltip on hover / focus. */
  children: ReactElement;
  /** Hover delay in ms. Defaults to TOOLTIP_DELAY_MS; override only in catalog specimens. */
  delay?: number;
  side?: FloatingSide;
  /** Show nothing (e.g. a truncation hint while the text fits). */
  disabled?: boolean;
  /**
   * Let a sentence wrap (a field row's hint) instead of the one-line label
   * plane; capped at a readable width. Off by default.
   */
  multiline?: boolean;
}

/** A small label plane shown on hover or keyboard focus of `children`. */
export function Tooltip({
  content,
  shortcut,
  children,
  delay = TOOLTIP_DELAY_MS,
  side = "bottom",
  disabled = false,
  multiline = false,
}: TooltipProps) {
  return (
    <BaseTooltip.Root disabled={disabled}>
      <BaseTooltip.Trigger render={children} delay={delay} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner className="prim-positioner" side={side} sideOffset={6} collisionPadding={8}>
          <BaseTooltip.Popup className={multiline ? "prim-tooltip prim-tooltip--multiline" : "prim-tooltip"}>
            <span>{content}</span>
            {shortcut && <span className="prim-kbd prim-tooltip__kbd">{shortcut}</span>}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
