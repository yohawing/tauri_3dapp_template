// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOOLTIP_DELAY_MS } from "../primitives";
import { TextValue } from "./TextValue";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.useFakeTimers();
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** Pretends every `.property-text` is `scroll` wide inside a 100px cell. */
function widths(scroll: number) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scroll);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
}

async function hover(target: Element) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("pointerenter", { bubbles: false }));
    target.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
    target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS + 50);
  });
}

describe("TextValue", () => {
  it("has no native title, and shows the full text in a Tooltip only while truncated", async () => {
    widths(300);
    await act(async () => root.render(<TextValue>a/very/long/path/to/an/asset.glb</TextValue>));
    const text = container.querySelector(".property-text")!;
    expect(text.hasAttribute("title")).toBe(false);
    await hover(text);
    expect(document.querySelector(".prim-tooltip")?.textContent).toBe("a/very/long/path/to/an/asset.glb");
  });

  it("shows no Tooltip while the text fits", async () => {
    widths(80);
    await act(async () => root.render(<TextValue>short</TextValue>));
    await hover(container.querySelector(".property-text")!);
    expect(document.querySelector(".prim-tooltip")).toBeNull();
  });
});
