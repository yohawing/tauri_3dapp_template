import type { TimeRange, TimeValue } from "../core/contracts";

/**
 * Serialisable Timeline edit commands: plain data, no closures, ids as
 * strings, time in seconds.
 *
 * This union is the seam between the Timeline UI and whoever owns the
 * timeline document. Today the browser-local edit session
 * (`editSession.ts`) applies them over a read-only projection; later each
 * variant maps 1:1 onto the Rust `TimelineCommand`s planned in TIMELINE_PLAN
 * §5.2 ("Command と Transaction": moveItems / trimClip / deleteItems are
 * named there verbatim), so the UI keeps dispatching the same objects when
 * Rust owns history and undo.
 *
 * `setTrackMuted` / `setTrackSolo` are monitoring state rather than document
 * edits: the session applies them but does not record them in undo history.
 */
export type TimelineCommand =
  | { type: "moveItems"; itemIds: readonly string[]; delta: TimeValue }
  | { type: "trimClip"; clipId: string; edge: "start" | "end"; time: TimeValue }
  | { type: "deleteItems"; itemIds: readonly string[] }
  | { type: "addTrack"; track: { id: string; label: string; color?: string } }
  | { type: "removeTrack"; trackId: string }
  | { type: "renameTrack"; trackId: string; label: string }
  | { type: "addClip"; clip: { id: string; rowId: string; label: string; range: TimeRange } }
  | { type: "setTrackMuted"; trackId: string; muted: boolean }
  | { type: "setTrackSolo"; trackId: string; solo: boolean };

/** Commands that change monitoring state only and stay out of undo history. */
export function isTimelineMonitoringCommand(command: TimelineCommand): boolean {
  return command.type === "setTrackMuted" || command.type === "setTrackSolo";
}
