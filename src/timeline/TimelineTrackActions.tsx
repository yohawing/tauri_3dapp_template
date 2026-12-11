import { Button } from "../components/controls/Button";
import { Menu, Tooltip, type MenuEntry } from "../components/primitives";
import type { TimelineRow } from "./core/contracts";
import type { TimelineTrackState } from "./editing/editSession";

export interface TimelineTrackActionLabels {
  mute: string;
  solo: string;
  addClip: string;
  trackOptions: string;
  rename: string;
  deleteTrack: string;
}

export interface TimelineTrackActionsProps {
  row: TimelineRow;
  state: TimelineTrackState;
  labels: TimelineTrackActionLabels;
  onToggleMute(rowId: string): void;
  onToggleSolo(rowId: string): void;
  /** Track rows: add a clip on this row (at the playhead). */
  onAddClip?(rowId: string): void;
  /** Track rows: start renaming this row. */
  onRename?(rowId: string): void;
  /** Track rows: remove this row. */
  onDelete?(rowId: string): void;
}

/**
 * Row actions rendered through the editor's `slots.rowActions`.
 *
 * - Track rows: Mute, Solo, Add clip and a "..." menu (Rename, Delete track).
 * - Group rows: Mute, Solo.
 * - Channel rows: none.
 *
 * Buttons are the template's 22px ghost icon-only Button. Mute / Solo show
 * their on state with `aria-pressed` (layer-3 + ink, never tinted) and keep a
 * fixed label ("Mute", not "Unmute") so the pressed state carries the meaning.
 */
export function TimelineTrackActions({
  row,
  state,
  labels,
  onToggleMute,
  onToggleSolo,
  onAddClip,
  onRename,
  onDelete,
}: TimelineTrackActionsProps) {
  if (row.kind === "channel") return null;
  const track = row.kind === "track";
  const menu: MenuEntry[] = [];
  if (track && onRename) {
    menu.push({ id: "rename", label: labels.rename, enabled: !row.locked, run: () => onRename(row.id) });
  }
  if (track && onDelete) {
    menu.push({ id: "delete", label: labels.deleteTrack, run: () => onDelete(row.id) });
  }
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
      {track && onAddClip && (
        <Tooltip content={labels.addClip}>
          <Button
            size="sm"
            iconOnly
            icon="plus"
            aria-label={labels.addClip}
            onClick={() => onAddClip(row.id)}
          />
        </Tooltip>
      )}
      {menu.length > 0 && (
        <Menu
          items={menu}
          align="end"
          ariaLabel={labels.trackOptions}
          trigger={
            <Button size="sm" iconOnly icon="ellipsis" aria-label={labels.trackOptions} />
          }
        />
      )}
    </span>
  );
}
