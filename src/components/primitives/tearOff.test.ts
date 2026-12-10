import { describe, expect, it } from "vitest";
import { EMPTY_TEAR_OFF_STATE, clampPosition, createTearOffStore, panelOf, tearOffReducer, type TearOffEvent } from "./tearOff";

const BOUNDS = { left: 0, top: 0, width: 1000, height: 600 };
const SIZE = { width: 300, height: 200 };

function run(...events: TearOffEvent[]) {
  return events.reduce(tearOffReducer, EMPTY_TEAR_OFF_STATE);
}

const detach = (id: string, x = 100, y = 100): TearOffEvent => ({ type: "detach", id, position: { x, y }, size: SIZE, bounds: BOUNDS });
const move = (id: string, x: number, y: number): TearOffEvent => ({ type: "move", id, position: { x, y }, size: SIZE, bounds: BOUNDS });

describe("tear-off state machine", () => {
  it("goes attached -> detached -> closed and remembers the position", () => {
    let state = run({ type: "open", id: "lighting" });
    expect(panelOf(state, "lighting").status).toBe("attached");
    state = tearOffReducer(state, detach("lighting", 120, 80));
    expect(panelOf(state, "lighting")).toEqual({ status: "detached", position: { x: 120, y: 80 } });
    expect(state.focus).toEqual({ id: "lighting", seq: 1 });
    state = tearOffReducer(state, { type: "close", id: "lighting" });
    expect(panelOf(state, "lighting")).toEqual({ status: "closed", position: { x: 120, y: 80 } });
    expect(state.order).toEqual([]);
  });

  it("ignores outside dismissal while detached; only close closes it", () => {
    let state = run({ type: "open", id: "lighting" }, detach("lighting"));
    state = tearOffReducer(state, { type: "dismiss", id: "lighting" });
    expect(panelOf(state, "lighting").status).toBe("detached");
    expect(panelOf(run({ type: "open", id: "camera" }, { type: "dismiss", id: "camera" }), "camera").status).toBe("closed");
  });

  it("focuses and raises the detached panel when its toolbar button is pressed (no second copy)", () => {
    let state = run({ type: "open", id: "lighting" }, detach("lighting"), { type: "open", id: "camera" }, detach("camera", 400, 100));
    expect(state.order).toEqual(["lighting", "camera"]);
    const before = state.focus!.seq;
    state = tearOffReducer(state, { type: "open", id: "lighting" });
    expect(panelOf(state, "lighting").status).toBe("detached");
    expect(state.order).toEqual(["camera", "lighting"]);
    expect(state.focus).toEqual({ id: "lighting", seq: before + 1 });
  });

  it("keeps one attached popover at a time but any number detached", () => {
    let state = run({ type: "open", id: "lighting" }, detach("lighting"), { type: "open", id: "camera" });
    expect(panelOf(state, "camera").status).toBe("attached");
    state = tearOffReducer(state, { type: "open", id: "show" });
    expect(panelOf(state, "camera").status).toBe("closed");
    expect(panelOf(state, "show").status).toBe("attached");
    expect(panelOf(state, "lighting").status).toBe("detached");
    state = tearOffReducer(state, detach("show", 500, 50));
    expect(state.order).toEqual(["lighting", "show"]);
    state = tearOffReducer(state, { type: "raise", id: "lighting" });
    expect(state.order).toEqual(["show", "lighting"]);
  });

  it("clamps detach and move inside the bounds", () => {
    let state = run({ type: "open", id: "lighting" }, detach("lighting", -50, 900));
    expect(panelOf(state, "lighting").position).toEqual({ x: 0, y: 400 });
    state = tearOffReducer(state, move("lighting", 950, -20));
    expect(panelOf(state, "lighting").position).toEqual({ x: 700, y: 0 });
    expect(clampPosition({ x: 50, y: 50 }, { width: 2000, height: 50 }, BOUNDS)).toEqual({ x: 0, y: 50 });
  });

  it("does not move a panel that is not detached", () => {
    const state = run({ type: "open", id: "lighting" });
    expect(tearOffReducer(state, move("lighting", 10, 10))).toBe(state);
  });

  it("notifies store subscribers only on change", () => {
    const store = createTearOffStore();
    let calls = 0;
    store.subscribe(() => (calls += 1));
    store.dispatch({ type: "dismiss", id: "lighting" });
    store.dispatch({ type: "open", id: "lighting" });
    store.dispatch({ type: "open", id: "lighting" });
    expect(calls).toBe(1);
  });
});
