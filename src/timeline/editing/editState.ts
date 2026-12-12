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
  /** Ids of the base items on a row (deleted or not). */
  rowItemIds(rowId: string): readonly string[];
  /** A base row's id and the ids of the base rows under it. */
  subtreeRowIds(rowId: string): readonly string[];
}

/**
 * Edited times are rounded to 1e-9 s, so float sums (0.1 + 0.2, a drag's
 * pixel-to-second conversion) do not show up as 8.758333333333335.
 */
const TIME_STEPS_PER_SECOND = 1e9;

function roundTime(time: number): number {
  const rounded = Math.round(time * TIME_STEPS_PER_SECOND) / TIME_STEPS_PER_SECOND;
  return rounded === 0 ? 0 : rounded;
}

function roundRange(range: TimeRange): TimeRange {
  return { start: roundTime(range.start), end: roundTime(range.end) };
}

function isTimeRange(range: TimeRange): boolean {
  return Number.isFinite(range.start) && Number.isFinite(range.end) && range.start < range.end;
}

/** Half-open overlap: clips that only touch (end == start) do not overlap. */
function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

function itemStart(item: TimelineItem): number {
  return item.kind === "clip" ? item.range.start : item.time;
}

/** The clips on a row as the overlay has them: patched base clips plus added ones. */
function rowClips(state: TimelineEditState, base: TimelineEditBase, rowId: string): TimelineClip[] {
  const clips: TimelineClip[] = [];
  for (const id of base.rowItemIds(rowId)) {
    const item = patchedBaseItem(state, base, id);
    if (item?.kind === "clip") clips.push(item);
  }
  return [...clips, ...state.addedClips.filter((clip) => clip.rowId === rowId)];
}

/** A clip's range before and after a command (`before` is null for a new clip). */
interface ClipChange {
  readonly id: string;
  readonly rowId: string;
  readonly before: TimeRange | null;
  readonly after: TimeRange;
}

/**
 * Whether the changes make a clip overlap another clip on its row that is
 * not itself changing. Overlaps the clip already had are left alone: only a
 * new one counts, so a projection that ships overlapping clips stays editable.
 */
function createsOverlap(state: TimelineEditState, base: TimelineEditBase, changes: readonly ClipChange[]): boolean {
  const changing = new Set(changes.map((change) => change.id));
  const clipsByRow = new Map<string, TimelineClip[]>();
  return changes.some((change) => {
    let clips = clipsByRow.get(change.rowId);
    if (!clips) {
      clips = rowClips(state, base, change.rowId);
      clipsByRow.set(change.rowId, clips);
    }
    return clips.some((other) =>
      !changing.has(other.id) &&
      rangesOverlap(change.after, other.range) &&
      !(change.before && rangesOverlap(change.before, other.range)));
  });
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

function shiftRange(range: TimeRange, delta: number): TimeRange {
  return roundRange({ start: range.start + delta, end: range.end + delta });
}

function shiftItem(item: TimelineItem, delta: number): TimelineItemPatch {
  return item.kind === "clip"
    ? { range: shiftRange(item.range, delta) }
    : { time: roundTime(item.time + delta) };
}

/**
 * Apply one command and return the next state. Pure: the input is not
 * touched, and a command that changes nothing (unknown id, invalid range,
 * duplicate id) or is refused returns the same `state` object, so callers can
 * tell a no-op by identity and keep it out of history.
 *
 * Edits keep time at or after 0 and never make two clips on a row overlap
 * (touching is fine): a move is clamped at 0, and a move, trim or add that
 * would create an overlap is refused as a whole.
 */
export function applyTimelineCommand(
  state: TimelineEditState,
  command: TimelineCommand,
  base: TimelineEditBase,
): TimelineEditState {
  switch (command.type) {
    case "moveItems": {
      if (!Number.isFinite(command.delta) || command.delta === 0) return state;
      const moved: { item: TimelineItem; added: boolean }[] = [];
      for (const id of new Set(command.itemIds)) {
        const added = state.addedClips.find((clip) => clip.id === id);
        const item = added ?? patchedBaseItem(state, base, id);
        if (item) moved.push({ item, added: added !== undefined });
      }
      if (moved.length === 0) return state;
      // Every item moves by the same delta, stopped where the earliest one
      // reaches 0; an item already before 0 may only move right.
      const earliest = Math.min(...moved.map(({ item }) => itemStart(item)));
      const delta = roundTime(Math.max(command.delta, Math.min(0, -earliest)));
      if (delta === 0) return state;
      const clipChanges: ClipChange[] = moved.flatMap(({ item }) => item.kind === "clip"
        ? [{ id: item.id, rowId: item.rowId, before: item.range, after: shiftRange(item.range, delta) }]
        : []);
      if (createsOverlap(state, base, clipChanges)) return state;
      let itemPatches = state.itemPatches;
      let addedClips = state.addedClips;
      for (const { item, added } of moved) {
        if (added && item.kind === "clip") {
          addedClips = addedClips.map((clip) => clip.id === item.id ? { ...clip, range: shiftRange(clip.range, delta) } : clip);
        } else {
          itemPatches = { ...itemPatches, [item.id]: shiftItem(item, delta) };
        }
      }
      const keyShifts = moved.flatMap(({ item }): TimelineKeyShift[] =>
        item.kind === "clip" ? [{ rowId: item.rowId, range: item.range, delta }] : []);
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
        // A start trim stops at 0 (or where the clip already starts, if earlier).
        const next = roundRange(command.edge === "start"
          ? { start: Math.max(command.time, Math.min(0, range.start)), end: range.end }
          : { start: range.start, end: command.time });
        if (!isTimeRange(next)) return null;
        return next.start === range.start && next.end === range.end ? null : next;
      };
      const added = state.addedClips.find((clip) => clip.id === command.clipId);
      const item = added ?? patchedBaseItem(state, base, command.clipId);
      if (!item || item.kind !== "clip") return state;
      const range = trim(item.range);
      if (!range) return state;
      if (createsOverlap(state, base, [{ id: item.id, rowId: item.rowId, before: item.range, after: range }])) {
        return state;
      }
      if (added) {
        return {
          ...state,
          addedClips: state.addedClips.map((clip) => clip.id === command.clipId ? { ...clip, range } : clip),
        };
      }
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
      const isAdded = state.addedTracks.some((track) => track.id === command.trackId);
      // Mute / solo go with the rows: an undo brings the track back unflagged.
      // (Added tracks are top-level rows with nothing under them.)
      const goneRowIds = new Set(isAdded ? [command.trackId] : base.subtreeRowIds(command.trackId));
      const flagged = Object.keys(state.trackFlags);
      const trackFlags = flagged.some((id) => goneRowIds.has(id))
        ? Object.fromEntries(flagged.filter((id) => !goneRowIds.has(id)).map((id) => [id, state.trackFlags[id]]))
        : state.trackFlags;
      // A host-created track is simply dropped (with its clips); a base row is hidden.
      if (isAdded) {
        return {
          ...state,
          addedTracks: state.addedTracks.filter((track) => track.id !== command.trackId),
          addedClips: state.addedClips.filter((clip) => clip.rowId !== command.trackId),
          trackFlags,
        };
      }
      return {
        ...state,
        removedRowIds: [...state.removedRowIds, command.trackId],
        addedClips: state.addedClips.filter((clip) => clip.rowId !== command.trackId),
        trackFlags,
      };
    }
    case "renameTrack": {
      const label = command.label.trim();
      if (!label || !rowExists(state, base, command.trackId)) return state;
      if (state.rowLabels[command.trackId] === label) return state;
      return { ...state, rowLabels: { ...state.rowLabels, [command.trackId]: label } };
    }
    case "addClip": {
      const { id, rowId, label } = command.clip;
      const range = roundRange(command.clip.range);
      if (!id || !isTimeRange(range) || !rowExists(state, base, rowId)) return state;
      if (base.item(id) || state.addedClips.some((clip) => clip.id === id)) return state;
      if (createsOverlap(state, base, [{ id, rowId, before: null, after: range }])) return state;
      const clip: TimelineClip = {
        kind: "clip",
        id: timelineId<"clip">(id) as ClipId,
        rowId: timelineId<"row">(rowId) as RowId,
        label,
        range,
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
