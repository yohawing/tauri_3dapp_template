import {
  timelineId,
  type ClipId,
  type RowId,
  type TimeRange,
  type TimelineClip,
  type TimelineItem,
  type TimelineRow,
} from "../core/contracts";
import type { TimelineCommand } from "./commands";

/** Replacement timing for one base item: `range` for clips, `time` for point items. */
export interface TimelineItemPatch {
  readonly range?: TimeRange;
  readonly time?: number;
}

/**
 * Keys carried by a clip move: keys on `rowId` (and the rows under it) whose
 * time lies in `range` (half-open, the clip's range before the move) shift
 * by `delta`. Shifts apply in order, each to the times the earlier ones
 * produced, so a second move of the same clip catches the keys the first
 * one carried.
 */
export interface TimelineKeyShift {
  readonly rowId: RowId;
  readonly range: TimeRange;
  readonly delta: number;
}

export interface TimelineTrackFlags {
  readonly muted?: boolean;
  readonly solo?: boolean;
}

/**
 * Local edits laid over a read-only projection. Nothing here copies the base:
 * base items are patched or hidden by id, and host-created tracks and clips
 * live in their own lists. Every field is replaced, never mutated, so a state
 * object doubles as an undo snapshot.
 */
export interface TimelineEditState {
  readonly itemPatches: Readonly<Record<string, TimelineItemPatch>>;
  readonly deletedItemIds: readonly string[];
  readonly addedTracks: readonly TimelineRow[];
  readonly addedClips: readonly TimelineClip[];
  /** Base or added rows hidden by removeTrack (descendants follow their parent). */
  readonly removedRowIds: readonly string[];
  readonly rowLabels: Readonly<Record<string, string>>;
  /** Key moves recorded by clip moves, oldest first. */
  readonly keyShifts: readonly TimelineKeyShift[];
  /** Monitoring flags; the session keeps them out of undo history. */
  readonly trackFlags: Readonly<Record<string, TimelineTrackFlags>>;
}

export const EMPTY_TIMELINE_EDIT_STATE: TimelineEditState = Object.freeze({
  itemPatches: Object.freeze({}),
  deletedItemIds: Object.freeze([]),
  addedTracks: Object.freeze([]),
  addedClips: Object.freeze([]),
  removedRowIds: Object.freeze([]),
  rowLabels: Object.freeze({}),
  keyShifts: Object.freeze([]),
  trackFlags: Object.freeze({}),
}) as TimelineEditState;

/** What a command may read from the projection under the overlay. */
export interface TimelineEditBase {
  /** A base item by id, before any patch. */
  item(id: string): TimelineItem | undefined;
  /** Whether a base row with this id exists. */
  hasRow(id: string): boolean;
}

function isTimeRange(range: TimeRange): boolean {
  return Number.isFinite(range.start) && Number.isFinite(range.end) && range.start < range.end;
}

/** The base item with its patch applied, or undefined when deleted / unknown. */
export function patchedBaseItem(state: TimelineEditState, base: TimelineEditBase, id: string): TimelineItem | undefined {
  if (state.deletedItemIds.includes(id)) return undefined;
  const item = base.item(id);
  if (!item) return undefined;
  const patch = state.itemPatches[id];
  if (!patch) return item;
  if (item.kind === "clip") return patch.range ? { ...item, range: patch.range } : item;
  return patch.time === undefined ? item : { ...item, time: patch.time };
}

function rowExists(state: TimelineEditState, base: TimelineEditBase, id: string): boolean {
  if (state.removedRowIds.includes(id)) return false;
  return base.hasRow(id) || state.addedTracks.some((track) => track.id === id);
}

function shiftItem(item: TimelineItem, delta: number): TimelineItemPatch {
  return item.kind === "clip"
    ? { range: { start: item.range.start + delta, end: item.range.end + delta } }
    : { time: item.time + delta };
}

/**
 * Apply one command and return the next state. Pure: the input is not
 * touched, and a command that changes nothing (unknown id, invalid range,
 * duplicate id) returns the same `state` object, so callers can tell a no-op
 * by identity and keep it out of history.
 */
export function applyTimelineCommand(
  state: TimelineEditState,
  command: TimelineCommand,
  base: TimelineEditBase,
): TimelineEditState {
  switch (command.type) {
    case "moveItems": {
      if (!Number.isFinite(command.delta) || command.delta === 0) return state;
      let itemPatches = state.itemPatches;
      let addedClips = state.addedClips;
      const keyShifts: TimelineKeyShift[] = [];
      for (const id of command.itemIds) {
        const addedIndex = addedClips.findIndex((clip) => clip.id === id);
        if (addedIndex >= 0) {
          const clip = addedClips[addedIndex];
          addedClips = addedClips.map((entry, index) => index === addedIndex
            ? { ...clip, range: { start: clip.range.start + command.delta, end: clip.range.end + command.delta } }
            : entry);
          keyShifts.push({ rowId: clip.rowId, range: clip.range, delta: command.delta });
          continue;
        }
        const item = patchedBaseItem(state, base, id);
        if (!item) continue;
        itemPatches = { ...itemPatches, [id]: shiftItem(item, command.delta) };
        if (item.kind === "clip") keyShifts.push({ rowId: item.rowId, range: item.range, delta: command.delta });
      }
      if (itemPatches === state.itemPatches && addedClips === state.addedClips) return state;
      return {
        ...state,
        itemPatches,
        addedClips,
        keyShifts: keyShifts.length ? [...state.keyShifts, ...keyShifts] : state.keyShifts,
      };
    }
    case "trimClip": {
      if (!Number.isFinite(command.time)) return state;
      const trim = (range: TimeRange): TimeRange | null => {
        const next = command.edge === "start"
          ? { start: command.time, end: range.end }
          : { start: range.start, end: command.time };
        if (!isTimeRange(next)) return null;
        return next.start === range.start && next.end === range.end ? null : next;
      };
      const addedIndex = state.addedClips.findIndex((clip) => clip.id === command.clipId);
      if (addedIndex >= 0) {
        const clip = state.addedClips[addedIndex];
        const range = trim(clip.range);
        if (!range) return state;
        return {
          ...state,
          addedClips: state.addedClips.map((entry, index) => index === addedIndex ? { ...clip, range } : entry),
        };
      }
      const item = patchedBaseItem(state, base, command.clipId);
      if (!item || item.kind !== "clip") return state;
      const range = trim(item.range);
      if (!range) return state;
      return { ...state, itemPatches: { ...state.itemPatches, [command.clipId]: { range } } };
    }
    case "deleteItems": {
      const addedClips = state.addedClips.filter((clip) => !command.itemIds.includes(clip.id));
      const newlyDeleted = command.itemIds.filter((id, index) =>
        command.itemIds.indexOf(id) === index && patchedBaseItem(state, base, id) !== undefined);
      if (newlyDeleted.length === 0 && addedClips.length === state.addedClips.length) return state;
      return {
        ...state,
        addedClips,
        deletedItemIds: newlyDeleted.length ? [...state.deletedItemIds, ...newlyDeleted] : state.deletedItemIds,
      };
    }
    case "addTrack": {
      const { id, label, color } = command.track;
      if (!id || base.hasRow(id) || state.addedTracks.some((track) => track.id === id)) return state;
      const row: TimelineRow = {
        id: timelineId<"row">(id),
        label,
        kind: "track",
        depth: 0,
        ...(color ? { color } : {}),
      };
      return { ...state, addedTracks: [...state.addedTracks, row] };
    }
    case "removeTrack": {
      if (!rowExists(state, base, command.trackId)) return state;
      // A host-created track is simply dropped (with its clips); a base row is hidden.
      if (state.addedTracks.some((track) => track.id === command.trackId)) {
        return {
          ...state,
          addedTracks: state.addedTracks.filter((track) => track.id !== command.trackId),
          addedClips: state.addedClips.filter((clip) => clip.rowId !== command.trackId),
        };
      }
      return {
        ...state,
        removedRowIds: [...state.removedRowIds, command.trackId],
        addedClips: state.addedClips.filter((clip) => clip.rowId !== command.trackId),
      };
    }
    case "renameTrack": {
      const label = command.label.trim();
      if (!label || !rowExists(state, base, command.trackId)) return state;
      if (state.rowLabels[command.trackId] === label) return state;
      return { ...state, rowLabels: { ...state.rowLabels, [command.trackId]: label } };
    }
    case "addClip": {
      const { id, rowId, label, range } = command.clip;
      if (!id || !isTimeRange(range) || !rowExists(state, base, rowId)) return state;
      if (base.item(id) || state.addedClips.some((clip) => clip.id === id)) return state;
      const clip: TimelineClip = {
        kind: "clip",
        id: timelineId<"clip">(id) as ClipId,
        rowId: timelineId<"row">(rowId) as RowId,
        label,
        range: { start: range.start, end: range.end },
        // Filled with the row's colour when the overlay is projected.
        color: "",
      };
      return { ...state, addedClips: [...state.addedClips, clip] };
    }
    case "setTrackMuted":
    case "setTrackSolo": {
      if (!rowExists(state, base, command.trackId)) return state;
      const key = command.type === "setTrackMuted" ? "muted" : "solo";
      const value = command.type === "setTrackMuted" ? command.muted : command.solo;
      const current = state.trackFlags[command.trackId];
      if (current?.[key] === value) return state;
      return {
        ...state,
        trackFlags: { ...state.trackFlags, [command.trackId]: { ...current, [key]: value } },
      };
    }
  }
}
