import { describe, expect, it } from "vitest";
import {
  createTimelineSelectionGesture,
  selectedTimelineItem,
  selectedTimelineKeyIds,
  timelineItemRef,
  timelineKeyRef,
  timelineSelectionReducer,
  type TimelineSelection,
  type TimelineSelectionAction,
} from "./selection";
import { timelineId, type TimelineItem, type TimelineKey } from "./core/contracts";

const clip: TimelineItem = {
  kind: "clip",
  id: timelineId<"clip">("clip-a"),
  rowId: timelineId<"row">("row-a"),
  label: "A",
  range: { start: 0, end: 1 },
  color: "#000",
};
const marker: TimelineItem = {
  kind: "marker",
  id: timelineId<"marker">("marker-a"),
  rowId: timelineId<"row">("row-b"),
  label: "Beat",
  time: 2,
  color: "#000",
};
const key: TimelineKey = {
  kind: "key",
  id: timelineId<"key">("key-a"),
  rowId: timelineId<"row">("row-a"),
  channelId: timelineId<"channel">("channel-a"),
  time: 1.5,
};

describe("timeline selection reducer", () => {
  it("selects one item and replaces it on the next select", () => {
    const first = timelineSelectionReducer(null, { type: "select", item: timelineItemRef(clip) });
    expect(first).toEqual({ id: "clip-a", kind: "clip" });
    const second = timelineSelectionReducer(first, { type: "select", item: timelineItemRef(marker) });
    expect(second).toEqual({ id: "marker-a", kind: "marker" });
  });

  it("keeps the same object when the selected item is selected again", () => {
    const first = timelineSelectionReducer(null, { type: "select", item: timelineItemRef(clip) });
    expect(timelineSelectionReducer(first, { type: "select", item: { id: "clip-a", kind: "clip" } })).toBe(first);
  });

  it("distinguishes items that share an id but not a kind", () => {
    const cue = timelineSelectionReducer(null, { type: "select", item: { id: "x", kind: "cue" } });
    expect(timelineSelectionReducer(cue, { type: "select", item: { id: "x", kind: "event-cue" } }))
      .toEqual({ id: "x", kind: "event-cue" });
  });

  it("clears", () => {
    const selected = timelineSelectionReducer(null, { type: "select", item: timelineItemRef(clip) });
    expect(timelineSelectionReducer(selected, { type: "clear" })).toBeNull();
    expect(timelineSelectionReducer(null, { type: "clear" })).toBeNull();
  });

  it("copies only id and kind from an editor item", () => {
    expect(timelineItemRef(clip)).toEqual({ id: "clip-a", kind: "clip" });
  });
});

describe("timeline selection reducer: keys", () => {
  it("copies only the id from an editor key", () => {
    expect(timelineKeyRef(key)).toEqual({ id: "key-a", kind: "key" });
  });

  it("selects a key and replaces it on the next key", () => {
    const first = timelineSelectionReducer(null, { type: "select", item: timelineKeyRef(key) });
    expect(first).toEqual({ id: "key-a", kind: "key" });
    const second = timelineSelectionReducer(first, { type: "select", item: { id: "key-b", kind: "key" } });
    expect(second).toEqual({ id: "key-b", kind: "key" });
  });

  it("keeps the same object when the selected key is selected again", () => {
    const first = timelineSelectionReducer(null, { type: "select", item: timelineKeyRef(key) });
    expect(timelineSelectionReducer(first, { type: "select", item: { id: "key-a", kind: "key" } })).toBe(first);
  });

  it("shares one selection: a key replaces an item and an item replaces a key", () => {
    const item = timelineSelectionReducer(null, { type: "select", item: timelineItemRef(clip) });
    const keySelected = timelineSelectionReducer(item, { type: "select", item: timelineKeyRef(key) });
    expect(keySelected).toEqual({ id: "key-a", kind: "key" });
    expect(selectedTimelineItem(keySelected)).toBeUndefined();
    const itemAgain = timelineSelectionReducer(keySelected, { type: "select", item: timelineItemRef(marker) });
    expect(itemAgain).toEqual({ id: "marker-a", kind: "marker" });
    expect(selectedTimelineKeyIds(itemAgain)).toEqual([]);
  });

  it("does not confuse a key with an item of the same id", () => {
    const item = timelineSelectionReducer(null, { type: "select", item: { id: "x", kind: "clip" } });
    expect(timelineSelectionReducer(item, { type: "select", item: { id: "x", kind: "key" } }))
      .toEqual({ id: "x", kind: "key" });
  });

  it("clears a key", () => {
    const selected = timelineSelectionReducer(null, { type: "select", item: timelineKeyRef(key) });
    expect(timelineSelectionReducer(selected, { type: "clear" })).toBeNull();
  });

  it("splits the selection into the editor's selectedItem and selectedKeyIds", () => {
    expect(selectedTimelineItem(null)).toBeUndefined();
    expect(selectedTimelineKeyIds(null)).toEqual([]);
    expect(selectedTimelineKeyIds(null)).toBe(selectedTimelineKeyIds({ id: "clip-a", kind: "clip" }));
    expect(selectedTimelineItem({ id: "clip-a", kind: "clip" })).toEqual({ id: "clip-a", kind: "clip" });
    expect(selectedTimelineItem({ id: "key-a", kind: "key" })).toBeUndefined();
    expect(selectedTimelineKeyIds({ id: "key-a", kind: "key" })).toEqual(["key-a"]);
  });
});

function recordingGesture() {
  let state: TimelineSelection = null;
  const actions: TimelineSelectionAction[] = [];
  const gesture = createTimelineSelectionGesture((action) => {
    actions.push(action);
    state = timelineSelectionReducer(state, action);
  });
  return { gesture, actions, state: () => state };
}

describe("timeline selection gesture", () => {
  it("a press the editor reports as an item hit selects it", () => {
    const { gesture, state } = recordingGesture();
    gesture.pointerDownCapture(1, true);
    gesture.select(timelineItemRef(clip));
    gesture.pointerDownBubble(1);
    expect(state()).toEqual({ id: "clip-a", kind: "clip" });
  });

  it("a canvas press that hits nothing clears the selection", () => {
    const { gesture, state } = recordingGesture();
    gesture.pointerDownCapture(1, true);
    gesture.select(timelineItemRef(clip));
    gesture.pointerDownBubble(1);
    gesture.pointerEnd(1);

    gesture.pointerDownCapture(2, true);
    gesture.pointerDownBubble(2);
    expect(state()).toBeNull();
  });

  it("a press outside the canvas (toolbar, track list) leaves the selection", () => {
    const { gesture, state, actions } = recordingGesture();
    gesture.pointerDownCapture(1, true);
    gesture.select(timelineItemRef(clip));
    gesture.pointerDownBubble(1);
    gesture.pointerEnd(1);

    gesture.pointerDownCapture(2, false);
    gesture.pointerDownBubble(2);
    expect(state()).toEqual({ id: "clip-a", kind: "clip" });
    expect(actions.filter((action) => action.type === "clear")).toHaveLength(0);
  });

  it("blocks moves only while an item press is held", () => {
    const { gesture } = recordingGesture();
    gesture.pointerDownCapture(7, true);
    gesture.select(timelineItemRef(clip));
    gesture.pointerDownBubble(7);
    expect(gesture.blocksMove(7)).toBe(true);
    expect(gesture.blocksMove(8)).toBe(false);
    gesture.pointerEnd(7);
    expect(gesture.blocksMove(7)).toBe(false);
  });

  it("an empty press (a scrub) never blocks moves", () => {
    const { gesture } = recordingGesture();
    gesture.pointerDownCapture(3, true);
    gesture.pointerDownBubble(3);
    expect(gesture.blocksMove(3)).toBe(false);
  });

  it("a select outside a tracked press (double-click inspector path) only selects", () => {
    const { gesture, state } = recordingGesture();
    gesture.select(timelineItemRef(marker));
    expect(state()).toEqual({ id: "marker-a", kind: "marker" });
    expect(gesture.blocksMove(1)).toBe(false);
  });

  it("a key press keeps the key: the bubble does not clear it, and nothing is held", () => {
    const { gesture, state } = recordingGesture();
    gesture.pointerDownCapture(1, true);
    gesture.select(timelineItemRef(clip));
    gesture.pointerDownBubble(1);
    gesture.pointerEnd(1);

    gesture.pointerDownCapture(2, true);
    gesture.select(timelineKeyRef(key));
    gesture.pointerDownBubble(2);
    expect(state()).toEqual({ id: "key-a", kind: "key" });
    expect(gesture.blocksMove(2)).toBe(false);
  });

  it("an empty canvas press after a key clears it", () => {
    const { gesture, state } = recordingGesture();
    gesture.pointerDownCapture(1, true);
    gesture.select(timelineKeyRef(key));
    gesture.pointerDownBubble(1);
    gesture.pointerDownCapture(2, true);
    gesture.pointerDownBubble(2);
    expect(state()).toBeNull();
  });
});
