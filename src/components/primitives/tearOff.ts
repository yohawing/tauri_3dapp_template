/*
 * State of tear-off popovers, kept apart from React so it can be tested as
 * a plain state machine. A panel is closed, attached (an ordinary popover
 * under its toolbar button) or detached (a floating panel that stays until
 * its x is pressed). At most one panel is attached at a time; any number
 * are detached, stacked in `order` (last = on top). A detached position is
 * remembered for the session (in memory, per id) after the panel closes.
 */

export type TearOffStatus = "closed" | "attached" | "detached";

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TearOffPanel {
  status: TearOffStatus;
  /** Top-left of the detached panel; kept after it closes. */
  position: Point | null;
}

export interface TearOffState {
  panels: Readonly<Record<string, TearOffPanel>>;
  /** Detached panels, bottom to top. */
  order: readonly string[];
  /** Asks the panel `id` to take focus; `seq` changes on every request. */
  focus: { id: string; seq: number } | null;
}

export type TearOffEvent =
  /** The toolbar button asks to open: attaches, or focuses the detached panel. */
  | { type: "open"; id: string }
  /** Outside press or Escape on the attached popover. Detached panels ignore it. */
  | { type: "dismiss"; id: string }
  /** Tear off at `position` (clamped so `size` stays inside `bounds`). */
  | { type: "detach"; id: string; position: Point; size: Size; bounds: Bounds }
  | { type: "move"; id: string; position: Point; size: Size; bounds: Bounds }
  /** The x button: closes whatever state the panel is in. */
  | { type: "close"; id: string }
  /** Pointer down in a detached panel: brings it to the top. */
  | { type: "raise"; id: string };

export const EMPTY_TEAR_OFF_STATE: TearOffState = { panels: {}, order: [], focus: null };

const CLOSED: TearOffPanel = { status: "closed", position: null };

export function panelOf(state: TearOffState, id: string): TearOffPanel {
  return state.panels[id] ?? CLOSED;
}

/** `position` moved so a `size` box stays inside `bounds` (top-left wins when it cannot fit). */
export function clampPosition(position: Point, size: Size, bounds: Bounds): Point {
  const clamp = (value: number, start: number, room: number, extent: number) =>
    Math.max(start, Math.min(value, start + room - extent));
  return {
    x: Math.round(clamp(position.x, bounds.left, bounds.width, size.width)),
    y: Math.round(clamp(position.y, bounds.top, bounds.height, size.height)),
  };
}

function withPanel(state: TearOffState, id: string, panel: TearOffPanel): TearOffState {
  return { ...state, panels: { ...state.panels, [id]: panel } };
}

const raised = (order: readonly string[], id: string) => [...order.filter((entry) => entry !== id), id];
const lowered = (order: readonly string[], id: string) => order.filter((entry) => entry !== id);
const focusOf = (state: TearOffState, id: string) => ({ id, seq: (state.focus?.seq ?? 0) + 1 });

export function tearOffReducer(state: TearOffState, event: TearOffEvent): TearOffState {
  const panel = panelOf(state, event.id);
  switch (event.type) {
    case "open": {
      if (panel.status === "detached") {
        return { ...state, order: raised(state.order, event.id), focus: focusOf(state, event.id) };
      }
      if (panel.status === "attached") return state;
      // One attached popover at a time; detached panels stay.
      const panels: Record<string, TearOffPanel> = {};
      for (const [id, other] of Object.entries(state.panels)) {
        panels[id] = other.status === "attached" ? { ...other, status: "closed" } : other;
      }
      panels[event.id] = { ...panel, status: "attached" };
      return { ...state, panels };
    }
    case "dismiss":
      return panel.status === "attached" ? withPanel(state, event.id, { ...panel, status: "closed" }) : state;
    case "detach": {
      if (panel.status === "detached") return state;
      const position = clampPosition(event.position, event.size, event.bounds);
      return {
        ...withPanel(state, event.id, { status: "detached", position }),
        order: raised(state.order, event.id),
        focus: focusOf(state, event.id),
      };
    }
    case "move": {
      if (panel.status !== "detached") return state;
      const position = clampPosition(event.position, event.size, event.bounds);
      if (panel.position && panel.position.x === position.x && panel.position.y === position.y) return state;
      return withPanel(state, event.id, { ...panel, position });
    }
    case "close":
      if (panel.status === "closed") return state;
      return { ...withPanel(state, event.id, { ...panel, status: "closed" }), order: lowered(state.order, event.id) };
    case "raise":
      if (panel.status !== "detached" || state.order[state.order.length - 1] === event.id) return state;
      return { ...state, order: raised(state.order, event.id) };
  }
}

export interface TearOffStore {
  getState(): TearOffState;
  dispatch(event: TearOffEvent): void;
  subscribe(listener: () => void): () => void;
}

export function createTearOffStore(initial: TearOffState = EMPTY_TEAR_OFF_STATE): TearOffStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(event) {
      const next = tearOffReducer(state, event);
      if (next === state) return;
      state = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The app's tear-off panels share one store, so "one attached at a time" spans every toolbar. */
export const tearOffStore = createTearOffStore();
