// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, messagesFor } from "../i18n";
import { fixtureTimelineDataSource } from "../timeline/adapters/fixtureDataSource";
import { TimelineTrackActions } from "../timeline/TimelineTrackActions";
import { timelineId } from "../timeline/core/contracts";
import { newClipRange, Timeline, timelineHistoryShortcut } from "./Timeline";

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

const rowElement = (id: string) =>
  container.querySelector<HTMLElement>(`.timeline-editor__row[data-row-id="${id}"]`)!;
/** Accessible names of the row buttons (en), built from the row's label. */
const ROW_BUTTON_NAMES = {
  Mute: (label: string) => `Mute ${label}`,
  Solo: (label: string) => `Solo ${label}`,
  "Add clip": (label: string) => `Add clip to ${label}`,
  "Track options": (label: string) => `Track options for ${label}`,
};
const rowButton = (id: string, action: keyof typeof ROW_BUTTON_NAMES) => {
  const label = rowElement(id).querySelector(".timeline-editor__row-label")?.textContent ?? "";
  return rowElement(id).querySelector<HTMLButtonElement>(`button[aria-label="${ROW_BUTTON_NAMES[action](label)}"]`)!;
};
const click = (element: HTMLElement) => act(() => element.click());

const ROW_BUTTON_NAMES_LABELS = {
  muteRow: ROW_BUTTON_NAMES.Mute,
  soloRow: ROW_BUTTON_NAMES.Solo,
  addClipToRow: ROW_BUTTON_NAMES["Add clip"],
  rowOptions: ROW_BUTTON_NAMES["Track options"],
};

describe("Timeline mute / solo", () => {
  it("shows Mute and Solo on track and group rows, reflecting the projection's mute", () => {
    expect(rowButton("row-robot-group", "Mute")).not.toBeNull();
    expect(rowButton("row-robot-group", "Solo")).not.toBeNull();
    expect(rowButton("row-spine", "Mute").getAttribute("aria-pressed")).toBe("false");
    // The fixture's Head row is muted in the projection itself.
    expect(rowButton("row-head", "Mute").getAttribute("aria-pressed")).toBe("true");
    expect(rowElement("row-head").classList.contains("is-muted")).toBe(true);
  });

  it("toggles mute: pressed state, dimmed row, disabled clips, and back", () => {
    click(rowButton("row-spine", "Mute"));
    expect(rowButton("row-spine", "Mute").getAttribute("aria-pressed")).toBe("true");
    expect(rowElement("row-spine").classList.contains("is-muted")).toBe(true);
    expect(clipElement("Performance_A")!.classList.contains("is-disabled")).toBe(true);
    click(rowButton("row-spine", "Mute"));
    expect(rowButton("row-spine", "Mute").getAttribute("aria-pressed")).toBe("false");
    expect(rowElement("row-spine").classList.contains("is-muted")).toBe(false);
    expect(clipElement("Performance_A")!.classList.contains("is-disabled")).toBe(false);
  });

  it("solo isolates the soloed row", () => {
    click(rowButton("row-cube", "Solo"));
    expect(rowButton("row-cube", "Solo").getAttribute("aria-pressed")).toBe("true");
    expect(rowElement("row-cube").classList.contains("is-muted")).toBe(false);
    expect(clipElement("Spin")!.classList.contains("is-disabled")).toBe(false);
    expect(rowElement("row-spine").classList.contains("is-muted")).toBe(true);
    expect(clipElement("Walk In")!.classList.contains("is-disabled")).toBe(true);
    // Mute / solo are not undo steps.
    key(viewport(), { key: "z", ctrlKey: true });
    expect(rowButton("row-cube", "Solo").getAttribute("aria-pressed")).toBe("true");
  });

  it("a soloed group keeps its children audible", () => {
    click(rowButton("row-robot-group", "Solo"));
    expect(rowElement("row-spine").classList.contains("is-muted")).toBe(false);
    expect(rowElement("row-cube").classList.contains("is-muted")).toBe(true);
  });

  it("names each row's buttons after the row, with short tooltips", () => {
    const spine = rowElement("row-spine");
    expect([...spine.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")))
      .toEqual(["Mute Spine", "Solo Spine", "Add clip to Spine", "Track options for Spine"]);
    const ja = messagesFor("timeline", "ja");
    expect([ja.muteRow("Spine"), ja.soloRow("Spine"), ja.addClipToRow("Spine"), ja.rowOptions("Spine")])
      .toEqual(["Spine をミュート", "Spine をソロ", "Spine にクリップを追加", "Spine のオプション"]);
    const en = messagesFor("timeline", "en");
    expect([en.trackMute, en.trackSolo, en.addClip, en.trackOptions]).toEqual(["Mute", "Solo", "Add clip", "Track options"]);
  });

  it("renders nothing for channel rows", () => {
    const host = document.createElement("div");
    const channelRoot = createRoot(host);
    act(() => channelRoot.render(
      <TimelineTrackActions
        row={{ id: timelineId<"row">("ch"), label: "X", kind: "channel", depth: 2 }}
        state={{ muted: false, solo: false, audible: true }}
        labels={{
          mute: "Mute",
          solo: "Solo",
          addClip: "Add clip",
          trackOptions: "Track options",
          rename: "Rename",
          deleteTrack: "Delete track",
          ...ROW_BUTTON_NAMES_LABELS,
        }}
        onToggleMute={() => undefined}
        onToggleSolo={() => undefined}
      />,
    ));
    expect(host.innerHTML).toBe("");
    act(() => channelRoot.unmount());
  });
});

const rowIdsInView = () =>
  [...container.querySelectorAll<HTMLElement>(".timeline-editor__row")].map((element) => element.dataset.rowId);

/** Let Base UI's effects, focus moves and the rename's two frames settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
  }
}

async function press(target: Element): Promise<void> {
  await act(async () => {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
    }
  });
  await settle();
}

function menuItem(label: string): HTMLElement {
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    .find((element) => element.textContent?.trim() === label)!;
}

describe("Timeline add track / add clip / track menu", () => {
  it("adds a numbered track at the end, undoably", () => {
    const add = container.querySelector<HTMLButtonElement>('.timeline-editor__tree-heading button[aria-label="Add track"]')!;
    click(add);
    click(add);
    const rows = [...container.querySelectorAll<HTMLElement>(".timeline-editor__row")];
    expect(rows.slice(-2).map((row) => row.querySelector(".timeline-editor__row-label")?.textContent))
      .toEqual(["Track 1", "Track 2"]);
    // A new track has Mute / Solo / Add clip / options like any track row.
    expect(rowButton("local-track-2", "Add clip")).not.toBeNull();
    key(viewport(), { key: "z", ctrlKey: true });
    expect(rowIdsInView()).not.toContain("local-track-2");
    expect(rowIdsInView()).toContain("local-track-1");
  });

  it("scrolls a short panel so the added track is rendered", () => {
    // A bottom panel only a few rows tall: the list is virtualised, so a row
    // appended below the fold is not in the DOM until the list scrolls.
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(80);
    act(() => root.unmount());
    root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <Timeline dataSource={fixtureTimelineDataSource} variant="full" />
        </I18nProvider>,
      );
    });
    expect(rowIdsInView()).not.toContain("row-audio");
    const view = viewport();
    // jsdom has no layout: the scroll height is the editor's content spacer.
    const scrollHeight = () =>
      Number.parseFloat(view.querySelector<HTMLElement>(".timeline-editor__content")!.style.height);
    let top = 0;
    Object.defineProperty(view, "scrollHeight", { configurable: true, get: scrollHeight });
    Object.defineProperty(view, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, scrollHeight() - 80));
      },
    });
    click(container.querySelector<HTMLButtonElement>('.timeline-editor__tree-heading button[aria-label="Add track"]')!);
    act(() => {
      view.dispatchEvent(new Event("scroll"));
    });
    expect(top).toBeGreaterThan(0);
    expect(rowIdsInView()).toContain("local-track-1");
  });

  it("adds a one-second clip at the playhead on that row, undoably", () => {
    click(rowButton("row-key-light", "Add clip"));
    const clip = clipElement("Clip")!;
    expect(clip.dataset.rowId).toBe("row-key-light");
    expect(Number(clip.dataset.start)).toBe(0);
    expect(Number(clip.dataset.end)).toBe(1);
    key(viewport(), { key: "z", ctrlKey: true });
    expect(clipElement("Clip")).toBeNull();
  });

  it("only track rows get Add clip and the options menu", () => {
    expect(rowButton("row-robot-group", "Add clip")).toBeNull();
    expect(rowButton("row-robot-group", "Track options")).toBeNull();
    expect(rowButton("row-spine", "Track options")).not.toBeNull();
  });

  it("deletes a track from the options menu, undoably", async () => {
    await press(rowButton("row-key-light", "Track options"));
    await press(menuItem("Delete track"));
    expect(rowIdsInView()).not.toContain("row-key-light");
    key(viewport(), { key: "z", ctrlKey: true });
    expect(rowIdsInView()).toContain("row-key-light");
  });

  it("renames a track inline from the options menu, undoably", async () => {
    await press(rowButton("row-key-light", "Track options"));
    await press(menuItem("Rename"));
    const input = rowElement("row-key-light").querySelector<HTMLInputElement>("input.timeline-editor__row-name-input")!;
    expect(input).not.toBeNull();
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setValue.call(input, "Fill Light");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    key(input, { key: "Enter" });
    const label = () => rowElement("row-key-light").querySelector(".timeline-editor__row-label")?.textContent;
    expect(label()).toBe("Fill Light");
    key(viewport(), { key: "z", ctrlKey: true });
    expect(label()).toBe("Key Light");
  });

  it("disables Rename on a locked track", async () => {
    await press(rowButton("row-cube", "Track options"));
    expect(menuItem("Rename").getAttribute("aria-disabled")).toBe("true");
  });
});

describe("Timeline frame rate", () => {
  const fpsSelect = () => container.querySelector<HTMLSelectElement>("select.timeline-editor__fps-select");

  it("shows the rate read-only without a change handler", () => {
    expect(fpsSelect()).toBeNull();
    expect(container.querySelector(".timeline-editor__settings-panel")?.textContent).toContain("24 fps");
  });

  it("feeds the editor's settings popover from the setting and reports picks", () => {
    const onFrameRateChange = vi.fn();
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <Timeline
            dataSource={fixtureTimelineDataSource}
            variant="full"
            frameRate={30}
            onFrameRateChange={onFrameRateChange}
          />
        </I18nProvider>,
      );
    });
    const select = fpsSelect()!;
    expect(select.value).toBe("30");
    expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
      ["24", "24 fps"], ["25", "25 fps"], ["30", "30 fps"], ["48", "48 fps"], ["50", "50 fps"], ["60", "60 fps"],
    ]);
    act(() => {
      select.value = "60";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onFrameRateChange).toHaveBeenCalledWith(60);
  });
});

describe("newClipRange", () => {
  it("starts at the playhead and stays inside the range", () => {
    expect(newClipRange(2, { start: 0, end: 10 })).toEqual({ start: 2, end: 3 });
    expect(newClipRange(9.6, { start: 0, end: 10 })).toEqual({ start: 9, end: 10 });
    expect(newClipRange(-1, { start: 0, end: 10 })).toEqual({ start: 0, end: 1 });
    expect(newClipRange(0.2, { start: 0, end: 0.5 })).toEqual({ start: 0, end: 0.5 });
    expect(newClipRange(Number.NaN, { start: 1, end: 10 })).toEqual({ start: 1, end: 2 });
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
