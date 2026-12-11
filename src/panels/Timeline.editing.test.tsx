// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { fixtureTimelineDataSource } from "../timeline/adapters/fixtureDataSource";
import { Timeline, timelineHistoryShortcut } from "./Timeline";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const restores: (() => void)[] = [];

beforeEach(() => {
  // A laid-out viewport so the editor queries visible rows and clips.
  const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  const height = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  // jsdom has no Canvas; the editor skips painting without a context.
  const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  restores.push(() => width.mockRestore(), () => height.mockRestore(), () => context.mockRestore());
  for (const name of ["setPointerCapture", "releasePointerCapture"] as const) {
    if (!HTMLElement.prototype[name]) {
      Object.defineProperty(HTMLElement.prototype, name, { value: () => undefined, configurable: true, writable: true });
      restores.push(() => delete (HTMLElement.prototype as Partial<HTMLElement>)[name]);
    }
  }
  if (!HTMLElement.prototype.hasPointerCapture) {
    Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", { value: () => false, configurable: true, writable: true });
    restores.push(() => delete (HTMLElement.prototype as Partial<HTMLElement>).hasPointerCapture);
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <Timeline dataSource={fixtureTimelineDataSource} variant="full" />
      </I18nProvider>,
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  restores.splice(0).reverse().forEach((restore) => restore());
});

function clipElement(label: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`.timeline-editor__editable-clip[aria-label="Clip ${label}"]`);
}

function pointer(target: Element, type: string, clientX: number, clientY = 0) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY });
  Object.defineProperty(event, "pointerId", { value: 1 });
  act(() => {
    target.dispatchEvent(event);
  });
}

function key(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

const viewport = () => container.querySelector<HTMLElement>(".timeline-editor__viewport")!;

describe("Timeline clip editing", () => {
  it("renders the fixture clips as editable DOM clips with trim handles", () => {
    const clip = clipElement("Walk In")!;
    expect(clip).not.toBeNull();
    expect(clip.querySelector(".timeline-editor__trim--start")).not.toBeNull();
    expect(clip.querySelector(".timeline-editor__trim--end")).not.toBeNull();
  });

  it("moves a dragged clip and selects it", () => {
    const clip = clipElement("Walk In")!;
    const before = Number(clip.dataset.start);
    pointer(clip, "pointerdown", 100);
    pointer(clip, "pointermove", 300);
    pointer(clip, "pointerup", 300);
    const moved = clipElement("Walk In")!;
    expect(Number(moved.dataset.start)).toBeGreaterThan(before);
    expect(moved.getAttribute("aria-pressed")).toBe("true");
  });

  it("deletes the selected clip and undoes it from the timeline, not the scene", () => {
    const sceneShortcut = vi.fn();
    window.addEventListener("keydown", sceneShortcut);
    try {
      pointer(clipElement("Walk In")!, "pointerdown", 100);
      pointer(clipElement("Walk In")!, "pointerup", 100);
      key(viewport(), { key: "Delete" });
      expect(clipElement("Walk In")).toBeNull();

      const undo = key(viewport(), { key: "z", ctrlKey: true });
      expect(clipElement("Walk In")).not.toBeNull();
      expect(undo.defaultPrevented).toBe(true);

      // Focus on a track row (not the Canvas) still undoes the timeline.
      const redo = key(container.querySelector(".timeline-editor__row")!, { key: "z", ctrlKey: true, shiftKey: true });
      expect(clipElement("Walk In")).toBeNull();
      expect(redo.defaultPrevented).toBe(true);
      key(viewport(), { key: "y", ctrlKey: true });
      expect(sceneShortcut).not.toHaveBeenCalled();

      // Outside the timeline the window listener (scene-transform undo) runs.
      key(document.body, { key: "z", ctrlKey: true });
      expect(sceneShortcut).toHaveBeenCalledTimes(1);
      expect(clipElement("Walk In")).toBeNull();
    } finally {
      window.removeEventListener("keydown", sceneShortcut);
    }
  });

  it("leaves undo keys in a text field alone", () => {
    const sceneShortcut = vi.fn();
    window.addEventListener("keydown", sceneShortcut);
    const input = document.createElement("input");
    container.querySelector(".timeline-host")!.append(input);
    try {
      const event = key(input, { key: "z", ctrlKey: true });
      expect(event.defaultPrevented).toBe(false);
      expect(sceneShortcut).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener("keydown", sceneShortcut);
      input.remove();
    }
  });
});

describe("timelineHistoryShortcut", () => {
  const press = (init: Partial<KeyboardEvent>) =>
    timelineHistoryShortcut({ key: "z", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init });

  it("maps Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y", () => {
    expect(press({ ctrlKey: true })).toBe("undo");
    expect(press({ metaKey: true })).toBe("undo");
    expect(press({ ctrlKey: true, shiftKey: true, key: "Z" })).toBe("redo");
    expect(press({ ctrlKey: true, key: "y" })).toBe("redo");
    expect(press({})).toBeNull();
    expect(press({ ctrlKey: true, altKey: true })).toBeNull();
    expect(press({ ctrlKey: true, key: "s" })).toBeNull();
  });
});
