/**
 * Selection of the asset browser's contents pane, as a pure reducer.
 *
 * File-browser semantics (Explorer / Finder): a plain click selects one item
 * and becomes the anchor; Ctrl/Cmd toggles one item and moves the anchor to
 * it; Shift selects the run between the anchor and the target in list order,
 * replacing the rest. Arrow keys move the focus; with Shift they grow the run
 * from the anchor. `items` is always the visible order (sorted and filtered),
 * so a range follows what the user sees.
 */
export interface AssetSelection {
  /** Selected paths, in list order. */
  selected: string[];
  /** Fixed end of a Shift range. */
  anchor: string | null;
  /** Keyboard cursor (the active option). */
  focus: string | null;
}

export type AssetSelectionAction =
  | { type: "click"; path: string; items: readonly string[]; mode: "replace" | "toggle" | "range" }
  /** `delta` moves by rows (or by tiles in the grid); `to` jumps to an end. */
  | { type: "move"; items: readonly string[]; delta?: number; to?: "first" | "last"; extend: boolean }
  | { type: "selectAll"; items: readonly string[] }
  /** Drops paths that are no longer listed (search, reload). */
  | { type: "prune"; items: readonly string[] }
  /** Selects one path without checking the list (e.g. the folder just left). */
  | { type: "set"; path: string }
  | { type: "clear" };

export const EMPTY_ASSET_SELECTION: AssetSelection = { selected: [], anchor: null, focus: null };

function single(path: string): AssetSelection {
  return { selected: [path], anchor: path, focus: path };
}

function range(items: readonly string[], from: string, to: string): string[] {
  const a = items.indexOf(from);
  const b = items.indexOf(to);
  if (a < 0 || b < 0) return [to];
  return items.slice(Math.min(a, b), Math.max(a, b) + 1);
}

function inListOrder(items: readonly string[], paths: ReadonlySet<string>): string[] {
  return items.filter((item) => paths.has(item));
}

export function assetSelectionReducer(state: AssetSelection, action: AssetSelectionAction): AssetSelection {
  switch (action.type) {
    case "click": {
      const { items, path } = action;
      if (!items.includes(path)) return state;
      if (action.mode === "toggle") {
        const next = new Set(state.selected);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return { selected: inListOrder(items, next), anchor: path, focus: path };
      }
      if (action.mode === "range") {
        const anchor = state.anchor !== null && items.includes(state.anchor) ? state.anchor : null;
        if (anchor === null) return single(path);
        return { selected: range(items, anchor, path), anchor, focus: path };
      }
      return single(path);
    }
    case "move": {
      const { items } = action;
      if (items.length === 0) return state;
      const last = items.length - 1;
      const current = state.focus === null ? -1 : items.indexOf(state.focus);
      let index: number;
      if (action.to === "first") index = 0;
      else if (action.to === "last") index = last;
      else if (current < 0) index = (action.delta ?? 1) < 0 ? last : 0;
      else index = Math.min(last, Math.max(0, current + (action.delta ?? 0)));
      const target = items[index];
      if (!action.extend) return single(target);
      const anchor = state.anchor !== null && items.includes(state.anchor) ? state.anchor : target;
      return { selected: range(items, anchor, target), anchor, focus: target };
    }
    case "selectAll":
      return { selected: [...action.items], anchor: state.anchor, focus: state.focus };
    case "prune": {
      const listed = new Set(action.items);
      const keep = (path: string | null) => (path !== null && listed.has(path) ? path : null);
      const selected = state.selected.filter((path) => listed.has(path));
      const anchor = keep(state.anchor);
      const focus = keep(state.focus);
      if (selected.length === state.selected.length && anchor === state.anchor && focus === state.focus) return state;
      return { selected, anchor, focus };
    }
    case "set":
      return single(action.path);
    case "clear":
      return EMPTY_ASSET_SELECTION;
  }
}
