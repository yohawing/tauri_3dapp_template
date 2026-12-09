// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { PrimitivesSeams } from "./PrimitivesSeams";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PrimitivesSeams", () => {
  it("renders every primitive section", async () => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<PrimitivesSeams />));
    const titles = [...host.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titles).toEqual(["Menubar", "Menu and ContextMenu", "Select", "Tooltip", "Popover", "Dialog"]);
    expect(host.querySelector('[role="menubar"]')).not.toBeNull();
    await act(async () => root.unmount());
    host.remove();
  });
});
