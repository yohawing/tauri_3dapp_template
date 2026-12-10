import type { TimelineItem } from "./core/contracts";

/**
 * Host-owned Timeline item selection.
 *
 * timeline-editor (main 95aadf8) draws the item named by `selectedItem` in the
 * mint selection colour and reports a press on a clip / cue / marker / event
 * cue through `editing.onSelect`. It never reports "nothing hit", so clearing
 * on an empty press and on Escape is decided here. The editor supports one
 * selected item (`selectedItem` is a single `{ id, kind }`; its README lists
 * multi-selection as not implemented), so this state is single too.
 *
 * Keys are not covered: the editor has no hit test or callback for keys and
 * draws `TimelineKey.selected` straight from the data source.
 */
export interface TimelineItemRef {
  id: string;
  kind: TimelineItem["kind"];
}

export type TimelineSelection = TimelineItemRef | null;

export type TimelineSelectionAction =
  | { type: "select"; item: TimelineItemRef }
  | { type: "clear" };

export function timelineItemRef(item: TimelineItem): TimelineItemRef {
  return { id: item.id, kind: item.kind };
}

export function timelineSelectionReducer(
  state: TimelineSelection,
  action: TimelineSelectionAction,
): TimelineSelection {
  switch (action.type) {
    case "select":
      // Keep the previous object for a repeat press so React skips the render.
      if (state && state.id === action.item.id && state.kind === action.item.kind) return state;
      return { id: action.item.id, kind: action.item.kind };
    case "clear":
      return null;
  }
}

/**
 * Pointer bookkeeping for a select-only press, independent of the DOM.
 *
 * The host wraps the editor and calls, in React event order:
 *   1. `pointerDownCapture` before the editor sees the press,
 *   2. `select` if the editor's hit test reported an item (`editing.onSelect`),
 *   3. `pointerDownBubble` after the editor: a press that hit nothing clears.
 * While an item press is held, `blocksMove` is true so the host can stop the
 * move from reaching the editor (no drag preview: the data sources here are
 * read-only, see `TIMELINE_ITEM_SELECT_ONLY`). `pointerEnd` ends the press.
 */
export interface TimelineSelectionGesture {
  pointerDownCapture(pointerId: number, onCanvas: boolean): void;
  select(item: TimelineItemRef): void;
  pointerDownBubble(pointerId: number): void;
  blocksMove(pointerId: number): boolean;
  pointerEnd(pointerId: number): void;
}

export function createTimelineSelectionGesture(
  dispatch: (action: TimelineSelectionAction) => void,
): TimelineSelectionGesture {
  let pressPointer: number | null = null;
  let pressHitItem = false;
  let heldItemPointer: number | null = null;
  return {
    pointerDownCapture(pointerId, onCanvas) {
      pressPointer = onCanvas ? pointerId : null;
      pressHitItem = false;
    },
    select(item) {
      dispatch({ type: "select", item });
      if (pressPointer === null) return;
      pressHitItem = true;
      heldItemPointer = pressPointer;
    },
    pointerDownBubble(pointerId) {
      if (pressPointer === pointerId && !pressHitItem) dispatch({ type: "clear" });
      pressPointer = null;
      pressHitItem = false;
    },
    blocksMove(pointerId) {
      return heldItemPointer === pointerId;
    },
    pointerEnd(pointerId) {
      if (heldItemPointer === pointerId) heldItemPointer = null;
    },
  };
}
