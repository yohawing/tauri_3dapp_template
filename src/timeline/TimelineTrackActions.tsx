import type { ReactNode } from "react";
import { Button } from "../components/controls/Button";
import { Tooltip } from "../components/primitives";
import type { TimelineRow } from "./core/contracts";
import type { TimelineTrackState } from "./editing/editSession";

export interface TimelineTrackActionLabels {
  mute: string;
  solo: string;
}

export interface TimelineTrackActionsProps {
  row: TimelineRow;
  state: TimelineTrackState;
  labels: TimelineTrackActionLabels;
  onToggleMute(rowId: string): void;
  onToggleSolo(rowId: string): void;
  /** Extra controls after Mute / Solo (track rows only). */
  children?: ReactNode;
}

/**
 * Mute / Solo for a track or group row, rendered through the editor's
 * `slots.rowActions`. Channel rows get none. The buttons are the template's
 * 22px ghost icon-only Button; the on state is `aria-pressed` (layer-3 +
 * ink, never tinted), and the label stays fixed ("Mute", not "Unmute") so
 * the pressed state carries the meaning.
 */
export function TimelineTrackActions({
  row,
  state,
  labels,
  onToggleMute,
  onToggleSolo,
  children,
}: TimelineTrackActionsProps) {
  if (row.kind === "channel") return null;
  return (
    <span className="timeline-track-actions">
      <Tooltip content={labels.mute}>
        <Button
          size="sm"
          iconOnly
          icon="volume-x"
          aria-label={labels.mute}
          aria-pressed={state.muted}
          onClick={() => onToggleMute(row.id)}
        />
      </Tooltip>
      <Tooltip content={labels.solo}>
        <Button
          size="sm"
          iconOnly
          icon="headphones"
          aria-label={labels.solo}
          aria-pressed={state.solo}
          onClick={() => onToggleSolo(row.id)}
        />
      </Tooltip>
      {children}
    </span>
  );
}
