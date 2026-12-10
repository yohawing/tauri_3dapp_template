import { describe, expect, it } from "vitest";
import {
  EMPTY_ASSET_SELECTION,
  assetSelectionReducer,
  type AssetSelection,
} from "./assetSelection";

const ITEMS = ["a", "b", "c", "d", "e"];

function run(state: AssetSelection, ...actions: Parameters<typeof assetSelectionReducer>[1][]): AssetSelection {
  return actions.reduce(assetSelectionReducer, state);
}

describe("assetSelectionReducer", () => {
  it("a plain click selects one item and sets anchor and focus", () => {
    const next = run(EMPTY_ASSET_SELECTION, { type: "click", path: "c", items: ITEMS, mode: "replace" });
    expect(next).toEqual({ selected: ["c"], anchor: "c", focus: "c" });
  });

  it("a toggle click adds and removes without touching the rest", () => {
    const added = run(
      EMPTY_ASSET_SELECTION,
      { type: "click", path: "b", items: ITEMS, mode: "replace" },
      { type: "click", path: "d", items: ITEMS, mode: "toggle" },
    );
    expect(added.selected).toEqual(["b", "d"]);
    expect(added.anchor).toBe("d");
    const removed = run(added, { type: "click", path: "b", items: ITEMS, mode: "toggle" });
    expect(removed.selected).toEqual(["d"]);
    expect(removed.focus).toBe("b");
  });

  it("a range click selects anchor..target in list order, both directions, and keeps the anchor", () => {
    const down = run(
      EMPTY_ASSET_SELECTION,
      { type: "click", path: "b", items: ITEMS, mode: "replace" },
      { type: "click", path: "d", items: ITEMS, mode: "range" },
    );
    expect(down).toEqual({ selected: ["b", "c", "d"], anchor: "b", focus: "d" });
    const up = run(down, { type: "click", path: "a", items: ITEMS, mode: "range" });
    expect(up).toEqual({ selected: ["a", "b"], anchor: "b", focus: "a" });
  });

  it("a range click with no anchor selects just the target", () => {
    const next = run(EMPTY_ASSET_SELECTION, { type: "click", path: "c", items: ITEMS, mode: "range" });
    expect(next).toEqual({ selected: ["c"], anchor: "c", focus: "c" });
  });

  it("toggle then range extends from the toggled item", () => {
    const next = run(
      EMPTY_ASSET_SELECTION,
      { type: "click", path: "a", items: ITEMS, mode: "replace" },
      { type: "click", path: "c", items: ITEMS, mode: "toggle" },
      { type: "click", path: "e", items: ITEMS, mode: "range" },
    );
    expect(next.selected).toEqual(["c", "d", "e"]);
  });

  it("arrow moves select the next item; with extend they grow a range from the anchor", () => {
    const start = run(EMPTY_ASSET_SELECTION, { type: "click", path: "b", items: ITEMS, mode: "replace" });
    expect(run(start, { type: "move", items: ITEMS, delta: 1, extend: false })).toEqual({
      selected: ["c"],
      anchor: "c",
      focus: "c",
    });
    const extended = run(
      start,
      { type: "move", items: ITEMS, delta: 1, extend: true },
      { type: "move", items: ITEMS, delta: 1, extend: true },
    );
    expect(extended).toEqual({ selected: ["b", "c", "d"], anchor: "b", focus: "d" });
  });

  it("moves clamp at both ends and with no focus start at the first or last item", () => {
    expect(run(EMPTY_ASSET_SELECTION, { type: "move", items: ITEMS, delta: 1, extend: false }).focus).toBe("a");
    expect(run(EMPTY_ASSET_SELECTION, { type: "move", items: ITEMS, delta: -1, extend: false }).focus).toBe("e");
    const atEnd = run(EMPTY_ASSET_SELECTION, { type: "click", path: "e", items: ITEMS, mode: "replace" });
    expect(run(atEnd, { type: "move", items: ITEMS, delta: 4, extend: false }).focus).toBe("e");
    const atStart = run(EMPTY_ASSET_SELECTION, { type: "click", path: "a", items: ITEMS, mode: "replace" });
    expect(run(atStart, { type: "move", items: ITEMS, delta: -4, extend: false }).focus).toBe("a");
  });

  it("Home and End jump to the ends, and extend from the anchor", () => {
    const start = run(EMPTY_ASSET_SELECTION, { type: "click", path: "c", items: ITEMS, mode: "replace" });
    expect(run(start, { type: "move", items: ITEMS, to: "first", extend: false }).selected).toEqual(["a"]);
    expect(run(start, { type: "move", items: ITEMS, to: "last", extend: true })).toEqual({
      selected: ["c", "d", "e"],
      anchor: "c",
      focus: "e",
    });
  });

  it("select all keeps focus; clear drops everything", () => {
    const start = run(EMPTY_ASSET_SELECTION, { type: "click", path: "b", items: ITEMS, mode: "replace" });
    const all = run(start, { type: "selectAll", items: ITEMS });
    expect(all.selected).toEqual(ITEMS);
    expect(all.focus).toBe("b");
    expect(run(all, { type: "clear" })).toEqual(EMPTY_ASSET_SELECTION);
  });

  it("prune drops paths no longer listed (a search narrowed the folder)", () => {
    const all = run(EMPTY_ASSET_SELECTION, { type: "selectAll", items: ITEMS });
    const pruned = run(all, { type: "prune", items: ["b", "d"] });
    expect(pruned.selected).toEqual(["b", "d"]);
    expect(pruned.anchor).toBeNull();
    expect(pruned.focus).toBeNull();
  });

  it("set replaces the selection with one path (returning to a folder's parent)", () => {
    expect(run(EMPTY_ASSET_SELECTION, { type: "set", path: "d" })).toEqual({ selected: ["d"], anchor: "d", focus: "d" });
  });

  it("ignores clicks on paths that are not listed and moves over an empty list", () => {
    expect(run(EMPTY_ASSET_SELECTION, { type: "click", path: "zz", items: ITEMS, mode: "replace" })).toEqual(EMPTY_ASSET_SELECTION);
    expect(run(EMPTY_ASSET_SELECTION, { type: "move", items: [], delta: 1, extend: false })).toEqual(EMPTY_ASSET_SELECTION);
  });
});
