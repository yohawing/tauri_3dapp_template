// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { SceneNodeSummary } from "../scene/core/projection";
import { OutlinerView, type OutlinerOpenState } from "./OutlinerView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  // Report a laid-out body so OutlinerView mounts its tree.
  globalThis.ResizeObserver = class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      this.callback(
        [{ target, contentRect: { width: 240, height: 400 } } as unknown as ResizeObserverEntry],
        this as unknown as ResizeObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const NODES: SceneNodeSummary[] = [
  { id: "scene", parent: null, label: "Scene", kind: "scene", visible: true },
  { id: "key-light", parent: "scene", label: "Key Light", kind: "light", visible: true },
  { id: "cube", parent: "scene", label: "Cube", kind: "mesh", visible: true },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(selectedNodeId: string | null, openState: OutlinerOpenState = { scene: true }) {
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <OutlinerView
          nodes={NODES}
          selectedNodeId={selectedNodeId}
          query=""
          onQueryChange={() => undefined}
          onSelect={() => undefined}
          onToggleVisibility={() => undefined}
          openState={openState}
        />
      </I18nProvider>,
    );
  });
}

function selectedLabels(): string[] {
  return [...container.querySelectorAll(".outliner-row--selected .outliner-row__label")]
    .map((label) => label.textContent ?? "");
}

describe("OutlinerView selection highlight", () => {
  it("highlights the store's selected node on first mount", () => {
    render("cube");
    expect(selectedLabels()).toEqual(["Cube"]);
  });

  it("follows the store when the selection changes from outside the Outliner", () => {
    render("cube");
    render("key-light");
    expect(selectedLabels()).toEqual(["Key Light"]);
    render(null);
    expect(selectedLabels()).toEqual([]);
  });

  it("highlights a node selected while its parent was collapsed", () => {
    // The app's first mount: the Outliner opens with nothing expanded and the
    // store already selecting Cube. react-arborist reveals Cube (scrollTo
    // opens its parents) but its own select() skipped the then-hidden node.
    render("cube", {});
    expect(selectedLabels()).toEqual(["Cube"]);
  });
});
