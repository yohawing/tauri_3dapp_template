import { describe, expect, it, vi } from "vitest";
import {
  timelineId,
  type TimelineDataSource,
  type TimelineItem,
  type TimelineKey,
  type TimelineRow,
} from "../core/contracts";
import { createLocalTimelineEditSession, TIMELINE_EDIT_HISTORY_LIMIT, timelineEditSessionFor } from "./editSession";
import { applyTimelineCommand, EMPTY_TIMELINE_EDIT_STATE, type TimelineEditBase } from "./editState";

const row = (id: string, kind: TimelineRow["kind"], depth: number, extra: Partial<TimelineRow> = {}): TimelineRow => ({
  id: timelineId<"row">(id),
  label: id,
  kind,
  depth,
  ...extra,
});

const clip = (id: string, rowId: string, start: number, end: number): TimelineItem => ({
  kind: "clip",
  id: timelineId<"clip">(id),
  rowId: timelineId<"row">(rowId),
  label: id,
  range: { start, end },
  color: "#123456",
});

const marker = (id: string, rowId: string, time: number): TimelineItem => ({
  kind: "marker",
  id: timelineId<"marker">(id),
  rowId: timelineId<"row">(rowId),
  label: id,
  time,
  color: "#123456",
});

const key = (id: string, rowId: string, time: number): TimelineKey => ({
  kind: "key",
  id: timelineId<"key">(id),
  rowId: timelineId<"row">(rowId),
  channelId: timelineId<"channel">(`${rowId}-channel`),
  time,
});

/** group (a, b), c, events: a small tree with clips on a, b, c and a marker. */
function createBase() {
  let revision = 1;
  let rows: TimelineRow[] = [
    row("group", "group", 0),
    row("a", "track", 1, { color: "#aa0000" }),
    row("b", "track", 1),
    row("c", "track", 0),
    row("events", "track", 0),
  ];
  let items: TimelineItem[] = [
    clip("clip-a", "a", 0, 2),
    clip("clip-b", "b", 1, 3),
    clip("clip-c", "c", 2, 4),
    marker("marker", "events", 1.5),
  ];
  // Keys on a inside (0.5, 1.5) and after (2.5) clip-a; one on c.
  const keys: TimelineKey[] = [
    key("ka-0", "a", 0.5),
    key("ka-1", "a", 1.5),
    key("ka-2", "a", 2.5),
    key("kc-0", "c", 2.5),
  ];
  const listeners = new Set<() => void>();
  const source: TimelineDataSource = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getRevision: () => revision,
    getDomain: () => ({ kind: "seconds" }),
    getRange: () => ({ start: 0, end: 10 }),
    getGroups: () => [],
    getBindings: () => [],
    getRowCount: () => rows.length,
    getRows: ({ start, count }) => rows.slice(start, start + count),
    getItems: (query) => items.filter((item) => query.rowIds.includes(item.rowId)),
    getKeys: (query) => keys.filter((entry) =>
      query.rowIds.includes(entry.rowId) && entry.time >= query.range.start && entry.time < query.range.end),
  };
  return {
    source,
    listeners,
    reload(nextRows: TimelineRow[], nextItems: TimelineItem[]) {
      rows = nextRows;
      items = nextItems;
      revision += 1;
      listeners.forEach((listener) => listener());
    },
  };
}

function allItems(source: TimelineDataSource): readonly TimelineItem[] {
  const rows = source.getRows({ start: 0, count: source.getRowCount() });
  return source.getItems({ rowIds: rows.map((entry) => entry.id), range: { start: -100, end: 100 } });
}

function itemById(source: TimelineDataSource, id: string): TimelineItem | undefined {
  return allItems(source).find((item) => item.id === id);
}

function rowIds(source: TimelineDataSource): string[] {
  return source.getRows({ start: 0, count: source.getRowCount() }).map((entry) => entry.id);
}

describe("applyTimelineCommand", () => {
  const base: TimelineEditBase = {
    item: (id) => (id === "clip-a" ? clip("clip-a", "a", 0, 2) : undefined),
    hasRow: (id) => id === "a",
    rowItemIds: (rowId) => (rowId === "a" ? ["clip-a"] : []),
    subtreeRowIds: (rowId) => [rowId],
  };

  it("returns the same state object for a no-op", () => {
    const state = EMPTY_TIMELINE_EDIT_STATE;
    expect(applyTimelineCommand(state, { type: "moveItems", itemIds: ["missing"], delta: 1 }, base)).toBe(state);
    expect(applyTimelineCommand(state, { type: "moveItems", itemIds: ["clip-a"], delta: Number.NaN }, base)).toBe(state);
    expect(applyTimelineCommand(state, { type: "trimClip", clipId: "clip-a", edge: "start", time: 2 }, base)).toBe(state);
    expect(applyTimelineCommand(state, { type: "renameTrack", trackId: "a", label: "  " }, base)).toBe(state);
    expect(applyTimelineCommand(state, { type: "addTrack", track: { id: "a", label: "dup" } }, base)).toBe(state);
    expect(applyTimelineCommand(state, {
      type: "addClip",
      clip: { id: "x", rowId: "nope", label: "x", range: { start: 0, end: 1 } },
    }, base)).toBe(state);
  });

  it("does not mutate its input", () => {
    const state = EMPTY_TIMELINE_EDIT_STATE;
    const next = applyTimelineCommand(state, { type: "moveItems", itemIds: ["clip-a"], delta: 1 }, base);
    expect(next).not.toBe(state);
    expect(state.itemPatches).toEqual({});
    expect(next.itemPatches["clip-a"]).toEqual({ range: { start: 1, end: 3 } });
  });
});

describe("local timeline edit session", () => {
  it("moves clips and point items by a delta", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-a", "marker"], delta: 0.5 })).toBe(true);
    expect(itemById(session.dataSource, "clip-a")).toMatchObject({ range: { start: 0.5, end: 2.5 } });
    expect(itemById(session.dataSource, "marker")).toMatchObject({ time: 2 });
    // Moves accumulate on the patched position.
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 1 });
    expect(itemById(session.dataSource, "clip-a")).toMatchObject({ range: { start: 1.5, end: 3.5 } });
  });

  it("trims either edge and rejects an inverted range", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "trimClip", clipId: "clip-b", edge: "start", time: 1.5 });
    session.dispatch({ type: "trimClip", clipId: "clip-b", edge: "end", time: 2.5 });
    expect(itemById(session.dataSource, "clip-b")).toMatchObject({ range: { start: 1.5, end: 2.5 } });
    expect(session.dispatch({ type: "trimClip", clipId: "clip-b", edge: "end", time: 1 })).toBe(false);
    expect(session.dispatch({ type: "trimClip", clipId: "marker", edge: "end", time: 3 })).toBe(false);
  });

  it("deletes base and added items", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "addClip", clip: { id: "new", rowId: "c", label: "New", range: { start: 5, end: 6 } } });
    session.dispatch({ type: "deleteItems", itemIds: ["clip-a", "new", "marker"] });
    const ids = allItems(session.dataSource).map((item) => item.id);
    expect(ids).toEqual(["clip-b", "clip-c"]);
    expect(session.dispatch({ type: "deleteItems", itemIds: ["clip-a"] })).toBe(false);
  });

  it("adds a track at the end and a clip on it with the row's colour", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "addTrack", track: { id: "t1", label: "Track 1" } });
    expect(rowIds(session.dataSource)).toEqual(["group", "a", "b", "c", "events", "t1"]);
    expect(session.dataSource.getRows({ start: 5, count: 1 })[0]).toMatchObject({ kind: "track", depth: 0, label: "Track 1" });
    session.dispatch({ type: "addClip", clip: { id: "n1", rowId: "t1", label: "Clip", range: { start: 1, end: 2 } } });
    session.dispatch({ type: "addClip", clip: { id: "n2", rowId: "a", label: "Clip", range: { start: 3, end: 4 } } });
    expect(itemById(session.dataSource, "n1")).toMatchObject({ kind: "clip", rowId: "t1", color: "" });
    expect(itemById(session.dataSource, "n2")).toMatchObject({ color: "#aa0000" });
    // The query's range and rows still filter added clips.
    expect(session.dataSource.getItems({ rowIds: [timelineId<"row">("t1")], range: { start: 2, end: 3 } })).toEqual([]);
  });

  it("removes a track with its subtree and its items", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "removeTrack", trackId: "group" });
    expect(rowIds(session.dataSource)).toEqual(["c", "events"]);
    expect(allItems(session.dataSource).map((item) => item.id)).toEqual(["clip-c", "marker"]);
    session.dispatch({ type: "addTrack", track: { id: "t1", label: "Track 1" } });
    session.dispatch({ type: "removeTrack", trackId: "t1" });
    expect(rowIds(session.dataSource)).toEqual(["c", "events"]);
  });

  it("renames a track", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "renameTrack", trackId: "c", label: " Camera " });
    expect(session.dataSource.getRows({ start: 3, count: 1 })[0].label).toBe("Camera");
  });

  it("undoes and redoes edits, and a new edit clears redo", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    const listener = vi.fn();
    session.subscribe(listener);
    const before = session.getRevision();
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 1 });
    session.dispatch({ type: "renameTrack", trackId: "a", label: "Arm" });
    expect(session.getRevision()).toBeGreaterThan(before);
    expect(listener).toHaveBeenCalledTimes(2);

    expect(session.undo()).toBe(true);
    expect(session.dataSource.getRows({ start: 1, count: 1 })[0].label).toBe("a");
    expect(session.undo()).toBe(true);
    expect(itemById(session.dataSource, "clip-a")).toMatchObject({ range: { start: 0, end: 2 } });
    expect(session.canUndo()).toBe(false);
    expect(session.undo()).toBe(false);

    expect(session.redo()).toBe(true);
    expect(itemById(session.dataSource, "clip-a")).toMatchObject({ range: { start: 1, end: 3 } });
    expect(session.canRedo()).toBe(true);
    session.dispatch({ type: "deleteItems", itemIds: ["clip-c"] });
    expect(session.canRedo()).toBe(false);
  });

  it("does not record no-ops or mute / solo in history", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "moveItems", itemIds: ["missing"], delta: 1 });
    session.dispatch({ type: "setTrackMuted", trackId: "a", muted: true });
    session.dispatch({ type: "setTrackSolo", trackId: "c", solo: true });
    expect(session.canUndo()).toBe(false);

    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 1 });
    session.dispatch({ type: "setTrackMuted", trackId: "a", muted: false });
    session.undo();
    // Undo reverts the move but leaves the monitoring flags as they are now.
    expect(session.trackState("a")).toMatchObject({ muted: false });
    expect(session.trackState("c")).toMatchObject({ solo: true });
  });

  it("caps history at the limit", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    for (let step = 0; step < TIMELINE_EDIT_HISTORY_LIMIT + 20; step += 1) {
      session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 0.01 });
    }
    let undone = 0;
    while (session.undo()) undone += 1;
    expect(undone).toBe(TIMELINE_EDIT_HISTORY_LIMIT);
    expect((itemById(session.dataSource, "clip-a") as { range: { start: number } }).range.start).toBeCloseTo(0.2);
  });

  it("discards the overlay and history when the base revision changes", () => {
    const base = createBase();
    const session = createLocalTimelineEditSession(base.source);
    const listener = vi.fn();
    session.subscribe(listener);
    session.dispatch({ type: "deleteItems", itemIds: ["clip-a"] });
    session.dispatch({ type: "setTrackMuted", trackId: "c", muted: true });
    const revision = session.getRevision();

    base.reload([row("a", "track", 0)], [clip("clip-a", "a", 0, 2)]);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(session.getRevision()).toBeGreaterThan(revision);
    expect(allItems(session.dataSource).map((item) => item.id)).toEqual(["clip-a"]);
    expect(session.canUndo()).toBe(false);
    expect(session.getState().trackFlags).toEqual({});
  });

  it("also resets when the base changed without a notification", () => {
    const base = createBase();
    const session = createLocalTimelineEditSession(base.source);
    session.dispatch({ type: "deleteItems", itemIds: ["clip-a"] });
    base.listeners.clear();
    base.reload([row("a", "track", 0)], [clip("clip-a", "a", 0, 2)]);
    expect(session.canUndo()).toBe(false);
    expect(rowIds(session.dataSource)).toEqual(["a"]);
  });
});

describe("keys follow clip moves", () => {
  const keyTimes = (source: TimelineDataSource, range = { start: -100, end: 100 }) =>
    Object.fromEntries(
      source.getKeys({ rowIds: rowIds(source) as never, range }).map((entry) => [entry.id, entry.time]),
    );

  it("shifts keys inside the clip's pre-move range on its row, and undo brings them back", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 3 });
    // 0.5 and 1.5 were inside [0, 2); 2.5 was not; row c is untouched.
    expect(keyTimes(session.dataSource)).toEqual({ "ka-0": 3.5, "ka-1": 4.5, "ka-2": 2.5, "kc-0": 2.5 });
    session.undo();
    expect(keyTimes(session.dataSource)).toEqual({ "ka-0": 0.5, "ka-1": 1.5, "ka-2": 2.5, "kc-0": 2.5 });
    session.redo();
    expect(keyTimes(session.dataSource)["ka-1"]).toBe(4.5);
  });

  it("a second move carries the same keys from the clip's new range", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 3 });
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: -1 });
    expect(keyTimes(session.dataSource)).toMatchObject({ "ka-0": 2.5, "ka-1": 3.5, "ka-2": 2.5 });
  });

  it("serves moved keys to range queries they moved into, and not the ones they left", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 3 });
    expect(Object.keys(keyTimes(session.dataSource, { start: 3, end: 5 })).sort()).toEqual(["ka-0", "ka-1"]);
    expect(keyTimes(session.dataSource, { start: 0, end: 2 })).toEqual({});
  });

  it("leaves keys alone on trims and on point-item moves", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    session.dispatch({ type: "trimClip", clipId: "clip-a", edge: "start", time: 1 });
    session.dispatch({ type: "moveItems", itemIds: ["marker"], delta: 1 });
    expect(keyTimes(session.dataSource)).toEqual({ "ka-0": 0.5, "ka-1": 1.5, "ka-2": 2.5, "kc-0": 2.5 });
    expect(session.getState().keyShifts).toEqual([]);
  });

  it("carries keys on the rows under the clip's row", () => {
    const base = createBase();
    base.reload(
      [row("t", "track", 0), row("t-x", "channel", 1), row("u", "track", 0)],
      [clip("clip-t", "t", 0, 2)],
    );
    const source: TimelineDataSource = {
      ...base.source,
      getKeys: (query) => [key("kt", "t", 1), key("ktx", "t-x", 1), key("ku", "u", 1)]
        .filter((entry) => query.rowIds.includes(entry.rowId) && entry.time >= query.range.start && entry.time < query.range.end),
    };
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "moveItems", itemIds: ["clip-t"], delta: 2 });
    expect(keyTimes(session.dataSource)).toEqual({ kt: 3, ktx: 3, ku: 1 });
  });

  it("shifts key columns the same way", () => {
    const base = createBase().source;
    const source: TimelineDataSource = {
      ...base,
      getKeyColumns: (query) => base.getKeys(query).map((entry) => ({
        rowId: entry.rowId, channelId: entry.channelId, time: entry.time, count: 1,
      })),
    };
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 3 });
    const columns = session.dataSource.getKeyColumns!({ rowIds: rowIds(session.dataSource) as never, range: { start: 0, end: 10 } }, 100);
    expect(columns.filter((column) => column.rowId === "a").map((column) => column.time).sort()).toEqual([2.5, 3.5, 4.5]);
  });
});

describe("track audibility", () => {
  function rowsById(source: TimelineDataSource) {
    return new Map(source.getRows({ start: 0, count: source.getRowCount() }).map((entry) => [entry.id as string, entry]));
  }

  it("mutes a track, dims its row and disables its items", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackMuted", trackId: "c", muted: true });
    expect(session.trackState("c")).toEqual({ muted: true, solo: false, audible: false });
    expect(rowsById(session.dataSource).get("c")?.muted).toBe(true);
    expect(itemById(session.dataSource, "clip-c")?.disabled).toBe(true);
    expect(itemById(session.dataSource, "clip-a")?.disabled).toBeUndefined();
  });

  it("a muted group silences its children", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackMuted", trackId: "group", muted: true });
    expect(session.trackState("a")).toEqual({ muted: false, solo: false, audible: false });
    expect(session.trackState("c").audible).toBe(true);
  });

  it("solo isolates: only soloed rows stay audible", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackSolo", trackId: "c", solo: true });
    const rows = rowsById(session.dataSource);
    expect(rows.get("c")?.muted ?? false).toBe(false);
    expect(rows.get("a")?.muted).toBe(true);
    expect(rows.get("events")?.muted).toBe(true);
    expect(itemById(session.dataSource, "marker")?.disabled).toBe(true);
    session.dispatch({ type: "setTrackSolo", trackId: "c", solo: false });
    expect(session.trackState("a").audible).toBe(true);
  });

  it("a group holding a soloed row stays lit while its other children dim", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackSolo", trackId: "a", solo: true });
    expect(session.trackState("group").audible).toBe(true);
    expect(session.trackState("group").solo).toBe(false);
    expect(rowsById(session.dataSource).get("group")?.muted ?? false).toBe(false);
    expect(session.trackState("a").audible).toBe(true);
    expect(session.trackState("b").audible).toBe(false);
    expect(session.trackState("c").audible).toBe(false);
    // A muted soloed row does not light its group.
    session.dispatch({ type: "setTrackMuted", trackId: "a", muted: true });
    expect(session.trackState("group").audible).toBe(false);
  });

  it("a soloed group covers its children", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackSolo", trackId: "group", solo: true });
    expect(session.trackState("a").audible).toBe(true);
    expect(session.trackState("b").audible).toBe(true);
    expect(session.trackState("c").audible).toBe(false);
  });

  it("mute beats solo, on the row and from an ancestor", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackSolo", trackId: "c", solo: true });
    session.dispatch({ type: "setTrackMuted", trackId: "c", muted: true });
    expect(session.trackState("c")).toEqual({ muted: true, solo: true, audible: false });
    session.dispatch({ type: "setTrackSolo", trackId: "a", solo: true });
    session.dispatch({ type: "setTrackMuted", trackId: "group", muted: true });
    expect(session.trackState("a").audible).toBe(false);
  });

  it("starts from the projection's own muted flag and lets a toggle override it", () => {
    const base = createBase();
    base.reload([row("a", "track", 0, { muted: true }), row("b", "track", 0)], [clip("clip-a", "a", 0, 2)]);
    const session = createLocalTimelineEditSession(base.source);
    expect(session.trackState("a")).toEqual({ muted: true, solo: false, audible: false });
    session.dispatch({ type: "setTrackMuted", trackId: "a", muted: false });
    expect(session.trackState("a").audible).toBe(true);
    expect(itemById(session.dataSource, "clip-a")?.disabled).toBeUndefined();
  });
});

describe("one session per data source", () => {
  it("hands a remounted panel the same session, edits and history included", () => {
    const { source } = createBase();
    const session = timelineEditSessionFor(source);
    session.dispatch({ type: "deleteItems", itemIds: ["clip-a"] });
    const again = timelineEditSessionFor(source);
    expect(again).toBe(session);
    expect(again.canUndo()).toBe(true);
    expect(timelineEditSessionFor(createBase().source)).not.toBe(session);
  });
});

describe("local ids", () => {
  it("never hands out the same id twice, even after the track is gone", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    const first = session.nextLocalId("local-track");
    expect(first).toBe("local-track-1");
    session.dispatch({ type: "addTrack", track: { id: first, label: "Track 1" } });
    session.dispatch({ type: "removeTrack", trackId: first });
    expect(session.nextLocalId("local-track")).toBe("local-track-2");
    session.undo();
    expect(session.nextLocalId("local-track")).toBe("local-track-3");
    // Counters are per prefix.
    expect(session.nextLocalId("local-clip")).toBe("local-clip-1");
  });

  it("skips ids the projection already uses", () => {
    const base = createBase();
    base.reload([row("local-track-1", "track", 0)], [clip("local-clip-1", "local-track-1", 0, 1)]);
    const session = createLocalTimelineEditSession(base.source);
    expect(session.nextLocalId("local-track")).toBe("local-track-2");
    expect(session.nextLocalId("local-clip")).toBe("local-clip-2");
  });
});

describe("removeTrack and monitoring flags", () => {
  it("drops the mute / solo of the removed row and the rows under it", () => {
    const { source } = createBase();
    const session = createLocalTimelineEditSession(source);
    session.dispatch({ type: "setTrackMuted", trackId: "a", muted: true });
    session.dispatch({ type: "setTrackSolo", trackId: "group", solo: true });
    session.dispatch({ type: "setTrackMuted", trackId: "c", muted: true });
    session.dispatch({ type: "removeTrack", trackId: "group" });
    expect(session.getState().trackFlags).toEqual({ c: { muted: true } });

    session.dispatch({ type: "addTrack", track: { id: "t1", label: "Track 1" } });
    session.dispatch({ type: "setTrackMuted", trackId: "t1", muted: true });
    session.dispatch({ type: "removeTrack", trackId: "t1" });
    expect(session.getState().trackFlags).toEqual({ c: { muted: true } });
  });
});

describe("no time before 0", () => {
  it("clamps a move so no moved item starts before 0, keeping offsets", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    // clip-b starts at 1 and the marker at 1.5: the move stops at -1.
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-b", "marker"], delta: -5 })).toBe(true);
    expect(itemById(session.dataSource, "clip-b")).toMatchObject({ range: { start: 0, end: 2 } });
    expect(itemById(session.dataSource, "marker")).toMatchObject({ time: 0.5 });
    // Already at 0: a further move left changes nothing.
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: -1 })).toBe(false);
    session.undo();
    expect(session.canUndo()).toBe(false);
  });

  it("carries keys by the clamped delta", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 3 });
    session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: -10 });
    expect(itemById(session.dataSource, "clip-a")).toMatchObject({ range: { start: 0, end: 2 } });
    const keys = session.dataSource.getKeys({ rowIds: [timelineId<"row">("a")], range: { start: -100, end: 100 } });
    expect(Object.fromEntries(keys.map((entry) => [entry.id, entry.time]))).toEqual({ "ka-0": 0.5, "ka-1": 1.5, "ka-2": 2.5 });
  });

  it("never trims a start below 0", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    expect(session.dispatch({ type: "trimClip", clipId: "clip-b", edge: "start", time: -2 })).toBe(true);
    expect(itemById(session.dataSource, "clip-b")).toMatchObject({ range: { start: 0, end: 3 } });
    expect(session.dispatch({ type: "trimClip", clipId: "clip-a", edge: "start", time: -1 })).toBe(false);
  });
});

describe("no overlapping clips on a row", () => {
  /** clip-a (0..2) and an added clip n (3..4) on row a. */
  function withTwoClips() {
    const session = createLocalTimelineEditSession(createBase().source);
    session.dispatch({ type: "addClip", clip: { id: "n", rowId: "a", label: "n", range: { start: 3, end: 4 } } });
    return session;
  }

  it("rejects a move onto another clip, leaving state and history alone", () => {
    const session = withTwoClips();
    const state = session.getState();
    const revision = session.getRevision();
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 1.5 })).toBe(false);
    expect(session.dispatch({ type: "moveItems", itemIds: ["n"], delta: -2 })).toBe(false);
    expect(session.getState()).toBe(state);
    expect(session.getRevision()).toBe(revision);
    session.undo();
    expect(session.canUndo()).toBe(false);
  });

  it("allows touching clips, moves of the whole group and clips on other rows", () => {
    const session = withTwoClips();
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-a"], delta: 1 })).toBe(true);
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-a", "n"], delta: 0.5 })).toBe(true);
    // clip-b (1..3) is on row b.
    expect(session.dispatch({ type: "moveItems", itemIds: ["clip-b"], delta: 0.5 })).toBe(true);
    expect(itemById(session.dataSource, "clip-a")).toMatchObject({ range: { start: 1.5, end: 3.5 } });
    expect(itemById(session.dataSource, "n")).toMatchObject({ range: { start: 3.5, end: 4.5 } });
  });

  it("rejects a trim into another clip", () => {
    const session = withTwoClips();
    expect(session.dispatch({ type: "trimClip", clipId: "clip-a", edge: "end", time: 3.5 })).toBe(false);
    expect(session.dispatch({ type: "trimClip", clipId: "n", edge: "start", time: 1 })).toBe(false);
    expect(session.dispatch({ type: "trimClip", clipId: "clip-a", edge: "end", time: 3 })).toBe(true);
  });

  it("rejects adding a clip over another", () => {
    const session = withTwoClips();
    expect(session.dispatch({ type: "addClip", clip: { id: "m", rowId: "a", label: "m", range: { start: 1, end: 2 } } })).toBe(false);
    expect(session.dispatch({ type: "addClip", clip: { id: "m", rowId: "a", label: "m", range: { start: 2, end: 3 } } })).toBe(true);
  });

  it("keeps overlaps the projection already has, and rejects new ones", () => {
    const base = createBase();
    base.reload([row("r", "track", 0)], [clip("p", "r", 0, 2), clip("q", "r", 1, 3), clip("s", "r", 5, 6)]);
    const session = createLocalTimelineEditSession(base.source);
    expect(session.dispatch({ type: "moveItems", itemIds: ["q"], delta: 0.5 })).toBe(true);
    expect(session.dispatch({ type: "trimClip", clipId: "q", edge: "start", time: 1.2 })).toBe(true);
    // q (1.2..3.5) does not overlap s (5..6) yet: that one is new.
    expect(session.dispatch({ type: "trimClip", clipId: "q", edge: "end", time: 5.5 })).toBe(false);
  });
});

describe("time precision", () => {
  it("rounds move, trim and add results", () => {
    const session = createLocalTimelineEditSession(createBase().source);
    for (let step = 0; step < 3; step += 1) session.dispatch({ type: "moveItems", itemIds: ["clip-c"], delta: 0.1 });
    expect(itemById(session.dataSource, "clip-c")).toMatchObject({ range: { start: 2.3, end: 4.3 } });
    session.dispatch({ type: "trimClip", clipId: "clip-c", edge: "end", time: 3 + 1 / 3 });
    expect(itemById(session.dataSource, "clip-c")).toMatchObject({ range: { start: 2.3, end: 3.333333333 } });
    session.dispatch({ type: "addClip", clip: { id: "n", rowId: "b", label: "n", range: { start: 0.1 + 0.2 + 3, end: 4 } } });
    expect(itemById(session.dataSource, "n")).toMatchObject({ range: { start: 3.3, end: 4 } });
  });
});
