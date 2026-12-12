import {
  overlapsHalfOpen,
  type TimelineDataSource,
  type TimelineItem,
  type TimelineKey,
  type TimelineKeyColumn,
  type TimelineRow,
  type VisibleTimeQuery,
} from "../core/contracts";
import { isTimelineMonitoringCommand, type TimelineCommand } from "./commands";
import {
  applyTimelineCommand,
  EMPTY_TIMELINE_EDIT_STATE,
  patchedBaseItem,
  type TimelineEditBase,
  type TimelineEditState,
} from "./editState";

export const TIMELINE_EDIT_HISTORY_LIMIT = 100;

/** Monitoring state of one row, as the row actions show it. */
export interface TimelineTrackState {
  /** The row's own mute (a host toggle, else the projection's `muted`). */
  muted: boolean;
  solo: boolean;
  /** Not silenced by its own / an ancestor's mute, nor by a solo elsewhere. */
  audible: boolean;
}

export interface LocalTimelineEditSession {
  /** Base projection plus the local overlay; pass this to the editor. */
  readonly dataSource: TimelineDataSource;
  /** Apply a command. Returns false when it changed nothing. */
  dispatch(command: TimelineCommand): boolean;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /**
   * A fresh `prefix-N` id for a track or clip the host creates. N only grows
   * within the session, so a new track never picks up the id (and with it
   * anything keyed by it) of one deleted earlier.
   */
  nextLocalId(prefix: string): string;
  trackState(rowId: string): TimelineTrackState;
  /** The current overlay (read-only; for tests and diagnostics). */
  getState(): TimelineEditState;
  subscribe(listener: () => void): () => void;
  getRevision(): number;
}

interface BaseIndex {
  revision: number;
  rows: readonly TimelineRow[];
  rowIds: ReadonlySet<string>;
  items: readonly TimelineItem[];
  itemsById: ReadonlyMap<string, TimelineItem>;
  itemIdsByRow: ReadonlyMap<string, readonly string[]>;
}

/** A key shift resolved to the rows it covers (the clip's row and its subtree). */
interface KeyShiftRule {
  rowIds: ReadonlySet<string>;
  start: number;
  end: number;
  delta: number;
}

interface Projection {
  keyShifts: readonly KeyShiftRule[];
  /** Sum of |delta| over keyShifts: how far a key can have travelled. */
  keyReach: number;
  rows: readonly TimelineRow[];
  rowIndex: ReadonlyMap<string, TimelineRow>;
  trackStates: ReadonlyMap<string, TimelineTrackState>;
  items: readonly TimelineItem[];
}

const ALL_TIME = { start: -Number.MAX_VALUE, end: Number.MAX_VALUE };
const SILENT: TimelineTrackState = Object.freeze({ muted: false, solo: false, audible: true });

function indexBase(base: TimelineDataSource): BaseIndex {
  const revision = base.getRevision();
  const rows = base.getRows({ start: 0, count: base.getRowCount() });
  const items = base.getItems({ rowIds: rows.map((row) => row.id), range: ALL_TIME });
  const itemIdsByRow = new Map<string, string[]>();
  for (const item of items) {
    const ids = itemIdsByRow.get(item.rowId);
    if (ids) ids.push(item.id);
    else itemIdsByRow.set(item.rowId, [item.id]);
  }
  return {
    revision,
    rows,
    rowIds: new Set(rows.map((row) => row.id)),
    items,
    itemsById: new Map(items.map((item) => [item.id, item])),
    itemIdsByRow,
  };
}

/** The base as the edit commands read it. */
function editBaseOf(index: BaseIndex): TimelineEditBase {
  return {
    item: (id) => index.itemsById.get(id),
    hasRow: (id) => index.rowIds.has(id),
    rowItemIds: (rowId) => index.itemIdsByRow.get(rowId) ?? [],
    subtreeRowIds: (rowId) => [...subtreeIds(index.rows, rowId)],
  };
}

function itemInQuery(item: TimelineItem, query: VisibleTimeQuery, rowIds: ReadonlySet<string>): boolean {
  if (!rowIds.has(item.rowId)) return false;
  return item.kind === "clip"
    ? overlapsHalfOpen(item.range, query.range)
    : item.time >= query.range.start && item.time < query.range.end;
}

/**
 * Project base rows + overlay. Rows are a depth-ordered tree, so a stack of
 * the rows above gives each row its ancestors: a removed row hides its
 * subtree, and mute / solo inherit down the subtree.
 *
 * Audibility: audible = !muted(self or ancestor) && (no solo anywhere ||
 * solo(self or ancestor) || an unmuted soloed descendant). Mute beats
 * solo; a soloed group covers its children; a group holding a soloed row
 * stays lit (it is the path to what is playing) while its other children
 * dim. Non-audible rows come out `muted: true` and their items
 * `disabled: true`, which the editor dims.
 */
function project(index: BaseIndex, state: TimelineEditState): Projection {
  const visible: TimelineRow[] = [];
  let hiddenDepth: number | null = null;
  for (const row of [...index.rows, ...state.addedTracks]) {
    if (hiddenDepth !== null && row.depth > hiddenDepth) continue;
    hiddenDepth = null;
    if (state.removedRowIds.includes(row.id)) {
      hiddenDepth = row.depth;
      continue;
    }
    visible.push(row);
  }

  const ownMuted = (row: TimelineRow) => state.trackFlags[row.id]?.muted ?? row.muted ?? false;
  const ownSolo = (row: TimelineRow) => state.trackFlags[row.id]?.solo ?? false;
  const anySolo = visible.some(ownSolo);
  // Rows above a soloed (and not itself muted) row.
  const soloAncestors = new Set<string>();
  if (anySolo) {
    const path: TimelineRow[] = [];
    for (const row of visible) {
      while (path.length && path[path.length - 1].depth >= row.depth) path.pop();
      if (ownSolo(row) && !ownMuted(row)) path.forEach((ancestor) => soloAncestors.add(ancestor.id));
      path.push(row);
    }
  }
  const trackStates = new Map<string, TimelineTrackState>();
  const stack: { depth: number; muted: boolean; solo: boolean }[] = [];
  const rows = visible.map((row) => {
    while (stack.length && stack[stack.length - 1].depth >= row.depth) stack.pop();
    const parent = stack[stack.length - 1];
    const muted = ownMuted(row);
    const solo = ownSolo(row);
    const chainMuted = muted || (parent?.muted ?? false);
    const chainSolo = solo || (parent?.solo ?? false);
    stack.push({ depth: row.depth, muted: chainMuted, solo: chainSolo });
    const audible = !chainMuted && (!anySolo || chainSolo || soloAncestors.has(row.id));
    trackStates.set(row.id, { muted, solo, audible });
    const label = state.rowLabels[row.id] ?? row.label;
    return label === row.label && (row.muted ?? false) === !audible
      ? row
      : { ...row, label, muted: !audible };
  });
  const rowIndex = new Map(rows.map((row) => [row.id as string, row]));

  const items: TimelineItem[] = [];
  const disable = (item: TimelineItem): TimelineItem =>
    trackStates.get(item.rowId)?.audible === false && !item.disabled ? { ...item, disabled: true } : item;
  const base = editBaseOf(index);
  for (const item of index.items) {
    if (!rowIndex.has(item.rowId)) continue;
    const patched = patchedBaseItem(state, base, item.id);
    if (patched) items.push(disable(patched));
  }
  for (const clip of state.addedClips) {
    const row = rowIndex.get(clip.rowId);
    if (!row) continue;
    items.push(disable(row.color ? { ...clip, color: row.color } : clip));
  }
  const allRows = [...index.rows, ...state.addedTracks];
  const keyShifts = state.keyShifts.map((shift): KeyShiftRule => ({
    rowIds: subtreeIds(allRows, shift.rowId),
    start: shift.range.start,
    end: shift.range.end,
    delta: shift.delta,
  }));
  const keyReach = keyShifts.reduce((sum, rule) => sum + Math.abs(rule.delta), 0);
  return { keyShifts, keyReach, rows, rowIndex, trackStates, items };
}

/** `rowId` and the rows under it in the depth-ordered list. */
function subtreeIds(rows: readonly TimelineRow[], rowId: string): ReadonlySet<string> {
  const ids = new Set<string>();
  const at = rows.findIndex((row) => row.id === rowId);
  if (at < 0) return ids;
  ids.add(rowId);
  for (let index = at + 1; index < rows.length && rows[index].depth > rows[at].depth; index += 1) {
    ids.add(rows[index].id);
  }
  return ids;
}

function shiftKeyTime(rules: readonly KeyShiftRule[], rowId: string, time: number): number {
  let shifted = time;
  for (const rule of rules) {
    if (rule.rowIds.has(rowId) && shifted >= rule.start && shifted < rule.end) shifted += rule.delta;
  }
  return shifted;
}

/**
 * Keys (or key columns) after the clip moves: ask the base for the query
 * widened by how far any key can have travelled, shift, and keep what lands
 * in the query range.
 */
function shiftedKeys<T extends TimelineKey | TimelineKeyColumn>(
  projection: Projection,
  query: VisibleTimeQuery,
  read: (query: VisibleTimeQuery) => readonly T[],
): T[] {
  if (projection.keyShifts.length === 0) return [...read(query)];
  const wide = {
    rowIds: query.rowIds,
    range: { start: query.range.start - projection.keyReach, end: query.range.end + projection.keyReach },
  };
  const result: T[] = [];
  for (const key of read(wide)) {
    const time = shiftKeyTime(projection.keyShifts, key.rowId, key.time);
    if (time < query.range.start || time >= query.range.end) continue;
    result.push(time === key.time ? key : { ...key, time });
  }
  return result;
}

/**
 * A browser-local edit session over a read-only projection (the native glTF
 * projection or the catalog fixture). Commands build an overlay; the returned
 * `dataSource` serves base + overlay to the editor and bumps its revision on
 * every change.
 *
 * - History: one snapshot per recorded command, capped at
 *   TIMELINE_EDIT_HISTORY_LIMIT. Mute / solo apply immediately but are not
 *   recorded, and undo / redo leave them as they are.
 * - Base changes: when the base revision moves (projection reload), the
 *   overlay and history are discarded, since their ids may no longer exist.
 *   The check runs on every read, so no dispose is needed.
 * - Lifetime: the session outlives any one panel mount. The Timeline panel
 *   takes it from `timelineEditSessionFor`, so hiding the panel's dock tab
 *   (which unmounts it) keeps the edits and their history.
 */
export function createLocalTimelineEditSession(base: TimelineDataSource): LocalTimelineEditSession {
  let index: BaseIndex | null = null;
  let state: TimelineEditState = EMPTY_TIMELINE_EDIT_STATE;
  let past: TimelineEditState[] = [];
  let future: TimelineEditState[] = [];
  let revision = 0;
  let projection: Projection | null = null;
  let projectedState: TimelineEditState | null = null;
  const listeners = new Set<() => void>();
  let unsubscribeBase: (() => void) | null = null;

  const sync = (): BaseIndex => {
    const baseRevision = base.getRevision();
    if (index && index.revision === baseRevision) return index;
    const first = index === null;
    index = indexBase(base);
    projection = null;
    if (!first) {
      state = EMPTY_TIMELINE_EDIT_STATE;
      past = [];
      future = [];
      revision += 1;
    }
    return index;
  };
  const current = (): Projection => {
    const baseIndex = sync();
    if (!projection || projectedState !== state) {
      projection = project(baseIndex, state);
      projectedState = state;
    }
    return projection;
  };
  const notify = () => {
    listeners.forEach((listener) => {
      try {
        listener();
      } catch (error) {
        console.error("[Timeline] edit session subscriber failed:", error);
      }
    });
  };
  const commit = (next: TimelineEditState) => {
    state = next;
    revision += 1;
    notify();
  };
  const editBase = (): TimelineEditBase => editBaseOf(sync());
  // Last number handed out per id prefix. It only grows, so an id is never
  // reused within the session, even after its track or clip is gone (and
  // could come back with undo).
  const localIdCounters = new Map<string, number>();
  const localIdTaken = (id: string): boolean => {
    const baseIndex = sync();
    return baseIndex.rowIds.has(id) || baseIndex.itemsById.has(id) ||
      state.addedTracks.some((track) => track.id === id) ||
      state.addedClips.some((clip) => clip.id === id);
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (!unsubscribeBase) {
      unsubscribeBase = base.subscribe(() => {
        const before = revision;
        const baseIndex = index;
        sync();
        // The base notified without a revision move: still repaint.
        if (before === revision && baseIndex === index) revision += 1;
        notify();
      });
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && unsubscribeBase) {
        unsubscribeBase();
        unsubscribeBase = null;
      }
    };
  };
  const getRevision = () => {
    sync();
    return revision;
  };

  const dataSource: TimelineDataSource = {
    subscribe,
    getRevision,
    getDomain: () => base.getDomain(),
    getRange: () => base.getRange(),
    getGroups: () => base.getGroups(),
    getBindings: () => base.getBindings(),
    getRowCount: () => current().rows.length,
    getRows: ({ start, count }) => current().rows.slice(start, start + count),
    getItems: (query) => {
      const rowIds = new Set<string>(query.rowIds);
      return current().items.filter((item) => itemInQuery(item, query, rowIds));
    },
    getKeys: (query) => shiftedKeys(current(), query, (wide) => base.getKeys(wide)),
    ...(base.getPlaybackTarget
      ? { getPlaybackTarget: (rowId) => base.getPlaybackTarget?.(rowId) ?? null }
      : {}),
    ...(base.getKeyColumns
      ? {
        getKeyColumns: (query, pixels) =>
          shiftedKeys(current(), query, (wide) => base.getKeyColumns?.(wide, pixels) ?? []),
      }
      : {}),
  };

  return {
    dataSource,
    dispatch(command) {
      const next = applyTimelineCommand(state, command, editBase());
      if (next === state) return false;
      if (!isTimelineMonitoringCommand(command)) {
        past = [...past, state].slice(-TIMELINE_EDIT_HISTORY_LIMIT);
        future = [];
      }
      commit(next);
      return true;
    },
    undo() {
      sync();
      const previous = past[past.length - 1];
      if (!previous) return false;
      past = past.slice(0, -1);
      future = [...future, state];
      commit({ ...previous, trackFlags: state.trackFlags });
      return true;
    },
    redo() {
      sync();
      const next = future[future.length - 1];
      if (!next) return false;
      future = future.slice(0, -1);
      past = [...past, state];
      commit({ ...next, trackFlags: state.trackFlags });
      return true;
    },
    canUndo: () => {
      sync();
      return past.length > 0;
    },
    canRedo: () => {
      sync();
      return future.length > 0;
    },
    nextLocalId(prefix) {
      let number = localIdCounters.get(prefix) ?? 0;
      let id: string;
      do {
        number += 1;
        id = `${prefix}-${number}`;
      } while (localIdTaken(id));
      localIdCounters.set(prefix, number);
      return id;
    },
    trackState: (rowId) => current().trackStates.get(rowId) ?? SILENT,
    getState: () => {
      sync();
      return state;
    },
    subscribe,
    getRevision,
  };
}

const sessionsByDataSource = new WeakMap<TimelineDataSource, LocalTimelineEditSession>();

/**
 * The edit session for a projection, created on first use. One per data
 * source for as long as the data source lives, so a remounted panel (a dock
 * tab switch) picks up the same edits and undo history.
 */
export function timelineEditSessionFor(base: TimelineDataSource): LocalTimelineEditSession {
  let session = sessionsByDataSource.get(base);
  if (!session) {
    session = createLocalTimelineEditSession(base);
    sessionsByDataSource.set(base, session);
  }
  return session;
}
