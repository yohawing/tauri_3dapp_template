// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { ViewportLightingSettings } from "../settings/model";
import { ViewportHost } from "./ViewportHost";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  // jsdom lacks these; the host and Base UI only need them to exist.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  if (!("PointerEvent" in globalThis)) {
    (globalThis as { PointerEvent?: unknown }).PointerEvent = class extends MouseEvent {};
  }
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function render(node: ReactNode): Promise<void> {
  await act(async () => root.render(node));
  await settle();
}

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function click(target: Element): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
  await settle();
}

function byLabel(label: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!found) throw new Error(`no element labelled "${label}"`);
  return found;
}

function byLabelPrefix(prefix: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find(
    (element) => element.getAttribute("aria-label")!.startsWith(prefix),
  );
  if (!found) throw new Error(`no element labelled "${prefix}…"`);
  return found;
}

describe("ViewportHost chrome", () => {
  it("splits the rails and drives the manipulator by segment and W/E/R", async () => {
    await render(<ViewportHost mode="native" />);
    expect(container.querySelector(".viewport-host__rail--left")).not.toBeNull();
    expect(container.querySelector(".viewport-host__rail--right")).not.toBeNull();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);

    const move = byLabel("Move");
    const rotate = byLabel("Rotate");
    expect(move.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelectorAll('.viewport-host__rail--left [data-icon="move"]')).toHaveLength(1);

    await click(rotate);
    expect(rotate.getAttribute("aria-pressed")).toBe("true");
    expect(move.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
    });
    expect(byLabel("Scale").getAttribute("aria-pressed")).toBe("true");
  });

  it("swaps the orientation glyph without a pressed state", async () => {
    await render(<ViewportHost mode="native" />);
    const world = byLabel("Orientation: World");
    expect(world.hasAttribute("aria-pressed")).toBe(false);
    expect(world.classList.contains("is-active")).toBe(false);
    expect(world.querySelector('[data-icon="globe"]')).not.toBeNull();

    await click(world);
    const local = byLabel("Orientation: Local");
    expect(local.hasAttribute("aria-pressed")).toBe(false);
    expect(local.classList.contains("is-active")).toBe(false);
    expect(local.querySelector('[data-icon="axis-3d"]')).not.toBeNull();
  });

  it("shows the HUD chip only with showDebugOverlay", async () => {
    await render(<ViewportHost mode="native" />);
    expect(container.querySelector(".viewport-host__hud")).toBeNull();

    await render(<ViewportHost mode="native" showDebugOverlay />);
    const hud = container.querySelector(".viewport-host__hud");
    expect(hud?.textContent).toMatch(/^native( · \d+×\d+ @[\d.]+x)?$/);
    expect(container.querySelector(".viewport-host__hint")).toBeNull();
  });

  it("keeps the lighting popover open while its Select picks a value", async () => {
    const onLightingSettingsChange = vi.fn();
    function Harness() {
      const [lighting, setLighting] = useState<ViewportLightingSettings>({
        exposure: 1,
        tonemap: "none",
        ambientIntensity: 0.2,
        ambientColor: "#ffffff",
        shadowsEnabled: true,
        shadowResolution: 2048,
        shadowSoftness: 1,
        backgroundMode: "transparent",
        backgroundColor: "#000000",
      });
      return (
        <ViewportHost
          mode="native"
          lighting={lighting}
          onLightingSettingsChange={(patch) => {
            onLightingSettingsChange(patch);
            setLighting((current) => ({ ...current, ...patch }));
          }}
        />
      );
    }
    await render(<Harness />);

    await click(byLabelPrefix("Lighting settings: "));
    const popup = document.querySelector('[aria-label="Lighting settings"][data-viewport-ui]');
    expect(popup).not.toBeNull();
    expect(container.contains(popup)).toBe(false);
    // The clear option is "Default" now.
    expect([...popup!.querySelectorAll("button")].some((button) => button.textContent === "Default")).toBe(true);

    await click(byLabel("Resolution"));
    const list = document.querySelector('[role="listbox"][aria-label="Resolution"]');
    expect(list?.hasAttribute("data-viewport-ui")).toBe(true);
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (element) => element.textContent?.trim() === "1024",
    );
    expect(option).toBeDefined();
    await click(option!);

    expect(onLightingSettingsChange).toHaveBeenCalledWith({ shadowResolution: 1024 });
    expect(document.querySelector('[aria-label="Lighting settings"][data-viewport-ui]')).not.toBeNull();
  });

  it("opens one popover at a time", async () => {
    await render(<ViewportHost mode="native" />);
    await click(byLabelPrefix("Camera settings: "));
    expect(document.querySelector('[aria-label="Camera settings"][data-viewport-ui]')).not.toBeNull();

    await click(byLabel("Display options"));
    expect(document.querySelector('[aria-label="Display options"][data-viewport-ui]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Camera settings"][data-viewport-ui]')).toBeNull();
  });

  it("reads every label from the active locale", async () => {
    await render(
      <I18nProvider locale="ja">
        <ViewportHost mode="native" showDebugOverlay />
      </I18nProvider>,
    );
    expect(byLabel("移動").getAttribute("aria-pressed")).toBe("true");
    expect(byLabel("トランスフォームツール")).not.toBeNull();
    await click(byLabelPrefix("ライティングの設定: "));
    const popup = document.querySelector('[aria-label="ライティングの設定"]');
    expect(popup?.textContent).toContain("既定");
    expect(popup?.textContent).toContain("露出");
  });
});
