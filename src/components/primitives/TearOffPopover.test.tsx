// @vitest-environment jsdom
import { act } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTearOffStore, panelOf, type TearOffStore } from "./tearOff";
import { TearOffPopover } from "./TearOffPopover";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

beforeAll(() => {
  (globalThis as { PointerEvent?: unknown }).PointerEvent = TestPointerEvent;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
});

let container: HTMLDivElement;
let root: Root;
let store: TearOffStore;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  store = createTearOffStore();
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

async function fire(target: EventTarget, event: Event) {
  await act(async () => {
    target.dispatchEvent(event);
  });
}

const pointer = (type: string, x: number, y: number) =>
  new TestPointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });

const key = (name: string, shiftKey = false) => new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true });

async function click(target: Element) {
  await fire(target, pointer("pointerdown", 0, 0));
  await fire(target, new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  await fire(target, pointer("pointerup", 0, 0));
  await fire(target, new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
  await fire(target, new MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();
}

function panelElement(title: string) {
  return (
    <TearOffPopover
      key={title}
      id={title}
      title={title}
      ariaLabel={`${title} settings`}
      labels={{ detach: `Detach ${title}`, move: `Move ${title}`, close: `Close ${title}` }}
      trigger={<button type="button">{title}</button>}
      viewportUi
      store={store}
    >
      <p>{title} body</p>
    </TearOffPopover>
  );
}

async function renderPanels(...titles: string[]) {
  await act(async () => root.render(<>{titles.map(panelElement)}</>));
  await settle();
}

const trigger = (index = 0) => container.querySelectorAll("button")[index];
const panels = () => [...document.querySelectorAll<HTMLElement>("[data-tear-off-panel]")];
const detachedPanel = () => panels()[0] ?? null;
const byLabel = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const gripOf = (panel: Element) => panel.querySelector<HTMLElement>(".prim-tear-off__grip")!;

async function openAndDetach(title = "Lighting", index = 0) {
  await click(trigger(index));
  await click(byLabel(`Detach ${title}`)!);
}

describe("TearOffPopover", () => {
  it("draws the attached bar: grip, title, x (Tooltips, no native title)", async () => {
    await renderPanels("Lighting");
    await click(trigger());
    const popup = byLabel("Lighting settings")!;
    expect(popup.hasAttribute("data-viewport-ui")).toBe(true);
    const bar = popup.querySelector(".prim-tear-off__bar")!;
    expect(gripOf(bar).getAttribute("aria-label")).toBe("Detach Lighting");
    expect(bar.querySelector(".prim-tear-off__title")?.textContent).toBe("Lighting");
    expect(bar.querySelector(".prim-tear-off__close")?.getAttribute("aria-label")).toBe("Close Lighting");
    expect(bar.querySelector("[title]")).toBeNull();
    await click(bar.querySelector(".prim-tear-off__close")!);
    expect(panelOf(store.getState(), "Lighting").status).toBe("closed");
  });

  it("detaches with the grip (Enter / Space / click) into a non-modal dialog", async () => {
    await renderPanels("Lighting");
    await openAndDetach();
    const panel = detachedPanel()!;
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-modal")).toBe("false");
    expect(panel.getAttribute("aria-label")).toBe("Lighting settings");
    expect(panel.hasAttribute("data-viewport-ui")).toBe(true);
    expect(panel.parentElement?.className).toBe("prim-tear-off-layer");
    expect(gripOf(panel).getAttribute("aria-label")).toBe("Move Lighting");
    expect(trigger().hasAttribute("data-detached")).toBe(true);
    expect(document.activeElement).toBe(gripOf(panel));
    expect(document.querySelectorAll("[aria-label='Lighting settings']")).toHaveLength(1);
  });

  it("stays open on outside press and Escape; Escape returns focus to the trigger", async () => {
    await renderPanels("Lighting");
    await openAndDetach();
    await click(document.body);
    expect(detachedPanel()).not.toBeNull();
    await fire(gripOf(detachedPanel()!), key("Escape"));
    await settle();
    expect(detachedPanel()).not.toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("returns focus on Escape even when a tooltip also handled it, but not from a portalled child", async () => {
    await act(async () =>
      root.render(
        <TearOffPopover
          id="Lighting"
          title="Lighting"
          labels={{ detach: "Detach Lighting", move: "Move Lighting", close: "Close Lighting" }}
          trigger={<button type="button">Lighting</button>}
          store={store}
        >
          {createPortal(<input aria-label="list" />, document.body)}
        </TearOffPopover>,
      ),
    );
    await settle();
    await openAndDetach();
    const list = byLabel("list")!;
    list.focus();
    await fire(list, key("Escape"));
    expect(document.activeElement).toBe(list);
    const grip = gripOf(detachedPanel()!);
    grip.addEventListener("keydown", (event) => event.preventDefault());
    grip.focus();
    await fire(grip, key("Escape"));
    expect(document.activeElement).toBe(trigger());
  });

  it("focuses the detached panel when its trigger is pressed, without a second copy", async () => {
    await renderPanels("Lighting");
    await openAndDetach();
    trigger().focus();
    await click(trigger());
    expect(document.querySelectorAll("[aria-label='Lighting settings']")).toHaveLength(1);
    expect(document.activeElement).toBe(gripOf(detachedPanel()!));
  });

  it("moves 8px per arrow key and 40px with Shift, clamped to the window", async () => {
    await renderPanels("Lighting");
    await openAndDetach();
    const bounds = { left: 0, top: 0, width: 1000, height: 600 };
    await act(async () =>
      store.dispatch({ type: "move", id: "Lighting", position: { x: 100, y: 100 }, size: { width: 0, height: 0 }, bounds }),
    );
    const grip = gripOf(detachedPanel()!);
    await fire(grip, key("ArrowRight"));
    await fire(grip, key("ArrowDown", true));
    expect(panelOf(store.getState(), "Lighting").position).toEqual({ x: 108, y: 140 });
    for (let i = 0; i < 30; i += 1) await fire(grip, key("ArrowLeft", true));
    expect(panelOf(store.getState(), "Lighting").position).toEqual({ x: 0, y: 140 });
    expect(detachedPanel()!.style.left).toBe("0px");
  });

  it("tears off by dragging the bar past the threshold, and the viewport never sees the drag", async () => {
    const viewport = document.createElement("div");
    document.body.append(viewport);
    const seen: string[] = [];
    viewport.addEventListener("pointermove", () => seen.push("move"));
    viewport.addEventListener("pointerup", () => seen.push("up"));

    await renderPanels("Lighting");
    await click(trigger());
    const bar = byLabel("Lighting settings")!.querySelector(".prim-tear-off__bar")!;
    await fire(bar, pointer("pointerdown", 50, 50));
    await fire(viewport, pointer("pointermove", 52, 51));
    expect(panelOf(store.getState(), "Lighting").status).toBe("attached");
    await fire(viewport, pointer("pointermove", 80, 90));
    expect(panelOf(store.getState(), "Lighting").status).toBe("detached");
    expect(panelOf(store.getState(), "Lighting").position).toEqual({ x: 30, y: 40 });
    await fire(viewport, pointer("pointermove", 90, 100));
    expect(panelOf(store.getState(), "Lighting").position).toEqual({ x: 40, y: 50 });
    await fire(viewport, pointer("pointerup", 90, 100));
    expect(seen).toEqual([]);
    // After the drag the viewport gets its input again.
    await fire(viewport, pointer("pointermove", 95, 100));
    expect(seen).toEqual(["move"]);
    await settle();
  });

  it("stacks several detached panels, last touched on top, and closes each with its x", async () => {
    await renderPanels("Lighting", "Camera");
    await openAndDetach("Lighting", 0);
    await openAndDetach("Camera", 1);
    expect(panels()).toHaveLength(2);
    const panelFor = (id: string) => panels().find((panel) => panel.dataset.tearOffPanel === id)!;
    const z = (id: string) => Number(panelFor(id).style.zIndex);
    expect(z("Camera")).toBeGreaterThan(z("Lighting"));
    await fire(panelFor("Lighting"), pointer("pointerdown", 0, 0));
    expect(z("Lighting")).toBeGreaterThan(z("Camera"));
    await click(byLabel("Close Lighting")!);
    expect(panels().map((panel) => panel.dataset.tearOffPanel)).toEqual(["Camera"]);
    expect(document.activeElement).toBe(trigger(0));
    await click(byLabel("Close Camera")!);
    expect(panels()).toHaveLength(0);
  });
});
