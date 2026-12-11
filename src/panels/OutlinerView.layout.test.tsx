// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { SceneNodeSummary } from "../scene/core/projection";
import { OutlinerView } from "./OutlinerView";

/*
 * Layout contract for long and deep rows. jsdom has no layout, so this pins
 * the pieces that make a row fit its panel: the row wrapper drops
 * react-arborist's `min-width: max-content` (which grew a 120-character row to
 * 811px inside a 218px tree), the fixed columns never shrink, the label is
 * the one column that shrinks and ellipsizes, and the tree never scrolls
 * sideways. The browser check measures the real widths.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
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

const LONG_LABEL = "Extremely long ".repeat(8).trim();

const NODES: SceneNodeSummary[] = [
  { id: "scene", parent: null, label: "Scene", kind: "scene", visible: true },
  { id: "group", parent: "scene", label: "Group", kind: "mesh", visible: true },
  { id: "long", parent: "group", label: LONG_LABEL, kind: "mesh", visible: true },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <OutlinerView
          nodes={NODES}
          selectedNodeId={null}
          query=""
          onQueryChange={() => undefined}
          onSelect={() => undefined}
          onToggleVisibility={() => undefined}
          openState={{ scene: true, group: true }}
        />
      </I18nProvider>,
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function rowFor(label: string): HTMLElement {
  const row = [...container.querySelectorAll<HTMLElement>(".outliner-row")]
    .find((candidate) => candidate.querySelector(".outliner-row__label")?.textContent === label);
  if (!row) throw new Error(`row ${label} not rendered`);
  return row;
}

// Read from disk: vitest does not hand CSS text to `?raw` imports. Tests run
// from the repo root.
const SRC = join(process.cwd(), "src");
const outlinerCss = readFileSync(join(SRC, "panels", "Outliner.css"), "utf8");
const arboristCss = readFileSync(join(SRC, "styles", "adapters", "arborist.css"), "utf8");

/** Declarations of the first rule whose selector is exactly `selector`. */
function declarations(css: string, selector: string): Map<string, string> {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(text);
  if (!block) throw new Error(`rule ${selector} not found`);
  return new Map(
    [...block[1].matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]),
  );
}

describe("OutlinerView row layout", () => {
  it("keeps every row wrapper at the tree's width instead of growing with its content", () => {
    const wrapper = rowFor(LONG_LABEL).closest<HTMLElement>(".t3-arborist-row");
    expect(wrapper).not.toBeNull();
    expect(wrapper!.style.minWidth).not.toBe("max-content");
  });

  it("indents 12px per level", () => {
    expect(rowFor("Scene").style.paddingLeft).toBe("0px");
    expect(rowFor("Group").style.paddingLeft).toBe("12px");
    expect(rowFor(LONG_LABEL).style.paddingLeft).toBe("24px");
  });

  it("lets only the label shrink; caret, kind icon and eye stay fixed", () => {
    const row = declarations(outlinerCss, ".outliner-row");
    expect(row.get("min-width")).toBe("0");
    expect(row.get("overflow")).toBe("hidden");
    const label = declarations(outlinerCss, ".outliner-row__label");
    expect(label.get("min-width")).toBe("0");
    expect(label.get("text-overflow")).toBe("ellipsis");
    expect(declarations(outlinerCss, ".outliner-row__caret").get("flex")).toMatch(/^0 0 /);
    expect(declarations(outlinerCss, ".outliner-row__kind").get("flex")).toMatch(/^0 0 /);
    expect(declarations(outlinerCss, ".outliner-row__visibility").get("flex")).toMatch(/^0 0 /);
  });

  it("never scrolls the tree sideways", () => {
    expect(declarations(arboristCss, ".t3-arborist").get("overflow-x")).toBe("hidden !important");
  });
});
