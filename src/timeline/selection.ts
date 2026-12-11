import type { TimelineItem, TimelineKey } from "./core/contracts";

/**
 * Host-owned Timeline selection: one item or one key.
 *
 * timeline-editor (main 5a97966) draws the item named by `selectedItem` and
 * the keys named by `selectedKeyIds` in the mint selection colour. It reports
 * a press on a clip / cue / marker / event cue through `editing.onSelect` and a
 * key click through `onSelectKey` (no seek; `null` on Escape). It never
 * reports "nothing hit", so clearing on an empty press is decided here.
 *
 * One shared selection, not an item slot plus a key slot: selecting a key
 * clears the item and vice versa. The editor's item selection is single
 * (`selectedItem` is one `{ id, kind }`), the Inspector shows one thing, and
 * nothing in the template acts on "an item and a key at once", so keeping two
 * would only leave two mint highlights that disagree about what is selected.
 * `selectedKeyIds` accepts several keys, but `additive` (Ctrl/Cmd/Shift) is
 * not used: the selection stays single like the item selection and the scene
 * store.
 */
export interface TimelineItemRef {
  id: string;
  kind: TimelineItem["kind"];
}

export interface TimelineKeyRef {
  id: string;
  kind: "key";
}

export type TimelineSelectionRef = TimelineItemRef | TimelineKeyRef;

export type TimelineSelection = TimelineSelectionRef | null;

export type TimelineSelectionAction =
  | { type: "select"; item: TimelineSelectionRef }
  | { type: "clear" };

export function timelineItemRef(item: TimelineItem): TimelineItemRef {
  return { id: item.id, kind: item.kind };
}

export function timelineKeyRef(key: TimelineKey): TimelineKeyRef {
  return { id: key.id, kind: "key" };
}

function isKeyRef(ref: TimelineSelectionRef): ref is TimelineKeyRef {
  return ref.kind === "key";
}

export function timelineSelectionReducer(
  state: TimelineSelection,
  action: TimelineSelectionAction,
): TimelineSelection {
  switch (action.type) {
    case "select":
      // Keep the previous object for a repeat press so React skips the render.
      if (state && state.id === action.item.id && state.kind === action.item.kind) return state;
      return isKeyRef(action.item)
        ? { id: action.item.id, kind: "key" }
        : { id: action.item.id, kind: action.item.kind };
    case "clear":
      return null;
  }
}

/** The editor's `selectedItem`: the selection when it is an item. */
export function selectedTimelineItem(selection: TimelineSelection): TimelineItemRef | undefined {
  return selection && !isKeyRef(selection) ? selection : undefined;
}

const NO_KEYS: readonly string[] = Object.freeze([]);

/** The editor's `selectedKeyIds`: the selected key, or one shared empty list. */
export function selectedTimelineKeyIds(selection: TimelineSelection): readonly string[] {
  return selection && isKeyRef(selection) ? [selection.id] : NO_KEYS;
}

/**
 * Pointer bookkeeping for a select-only press, independent of the DOM.
 *
 * The host wraps the editor and calls, in React event order:
 *   1. `pointerDownCapture` before the editor sees the press,
 *   2. `select` if the editor's hit test reported an item (`editing.onSelect`)
 *      or a key (`onSelectKey`),
 *   3. `pointerDownBubble` after the editor: a press that hit nothing clears.
 * While an item press is held, `blocksMove` is true so the host can stop the
 * move from reaching the editor (a key press is not held: the editor neither
 * drags nor scrubs from a key) (no drag preview: the data sources here are
 * read-only, see `TIMELINE_ITEM_SELECT_ONLY`). `pointerEnd` ends the press.
 */
export interface TimelineSelectionGesture {
  pointerDownCapture(pointerId: number, onCanvas: boolean): void;
  select(item: TimelineSelectionRef): void;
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
      if (!isKeyRef(item)) heldItemPointer = pressPointer;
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
