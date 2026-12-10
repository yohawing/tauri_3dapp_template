// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileDropSlot, type FileDropSlotProps, type FileDropSlotState } from "./FileDropSlot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABELS = { browse: "Browse", clear: "Clear source", dropHere: "Drop a file here" };

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function render(state: FileDropSlotState, props: Partial<FileDropSlotProps> = {}): Promise<HTMLElement> {
  await act(async () =>
    root.render(
      <FileDropSlot label="Source" hint="FBX, glTF" accept=".fbx,.glb" state={state} onFiles={() => {}} labels={LABELS} {...props} />,
    ),
  );
  return host.querySelector<HTMLElement>(".file-drop-slot")!;
}

/** jsdom has no DataTransfer: a drag event carrying a plain stand-in. */
async function drag(target: HTMLElement, type: string, files: File[]): Promise<Event> {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files, dropEffect: "none" } });
  await act(async () => {
    target.dispatchEvent(event);
  });
  return event;
}

async function key(target: HTMLElement, name: string): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

describe("FileDropSlot", () => {
  it("names the slot group by its label and draws the empty drop zone", async () => {
    const slot = await render({ kind: "empty" });
    expect(slot.getAttribute("role")).toBe("group");
    expect(document.getElementById(slot.getAttribute("aria-labelledby")!)?.textContent).toBe("Source");
    expect(slot.classList).toContain("file-drop-slot--empty");
    const zone = slot.querySelector<HTMLElement>("[role=button]")!;
    expect(zone.tabIndex).toBe(0);
    // The empty zone holds only the drop text and the formats: no visible
    // label row, no icon, no header actions.
    expect(zone.querySelector(".file-drop-slot__drop-text")?.textContent).toBe(LABELS.dropHere);
    expect(zone.querySelector(".file-drop-slot__formats")?.textContent).toBe("FBX, glTF");
    expect(zone.textContent).toBe(LABELS.dropHere + "FBX, glTF");
    expect(zone.querySelector("svg")).toBeNull();
    expect(slot.querySelector(".file-drop-slot__head")).toBeNull();
    expect(slot.querySelector(".file-drop-slot__label")?.classList).toContain("file-drop-slot__label--hidden");
    expect(document.getElementById(zone.getAttribute("aria-describedby")!)?.textContent).toBe("FBX, glTF");
    const input = slot.querySelector<HTMLInputElement>("input[type=file]")!;
    expect(input.accept).toBe(".fbx,.glb");
    expect(input.hidden).toBe(true);
  });

  it("passes dropped files and shows the drag-over state while dragging", async () => {
    const onFiles = vi.fn();
    const slot = await render({ kind: "empty" }, { onFiles });
    const file = new File(["x"], "walk.fbx");
    const enter = await drag(slot, "dragenter", [file]);
    expect(enter.defaultPrevented).toBe(true);
    expect(slot.classList).toContain("is-dragover");
    const drop = await drag(slot, "drop", [file, new File(["y"], "run.fbx")]);
    expect(drop.defaultPrevented).toBe(true);
    expect(onFiles).toHaveBeenCalledWith([file]);
    expect(slot.classList).not.toContain("is-dragover");
  });

  it("passes every dropped file when multiple", async () => {
    const onFiles = vi.fn();
    const slot = await render({ kind: "empty" }, { onFiles, multiple: true });
    const files = [new File(["x"], "a.fbx"), new File(["y"], "b.fbx")];
    await drag(slot, "drop", files);
    expect(onFiles).toHaveBeenCalledWith(files);
  });

  it("opens the file input on Enter, Space and click when empty", async () => {
    const slot = await render({ kind: "empty" });
    const input = slot.querySelector<HTMLInputElement>("input[type=file]")!;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    const zone = slot.querySelector<HTMLElement>("[role=button]")!;
    await key(zone, "Enter");
    await key(zone, " ");
    await key(zone, "a");
    expect(click).toHaveBeenCalledTimes(2);
    await act(async () => slot.querySelector<HTMLElement>(".file-drop-slot__label")!.click());
    expect(click).toHaveBeenCalledTimes(3);
  });

  it("reports files picked through the input", async () => {
    const onFiles = vi.fn();
    const slot = await render({ kind: "empty" }, { onFiles });
    const input = slot.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["x"], "walk.fbx");
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it("calls onBrowse instead of the file input when given", async () => {
    const onBrowse = vi.fn();
    const slot = await render({ kind: "empty" }, { onBrowse });
    const click = vi.spyOn(slot.querySelector<HTMLInputElement>("input[type=file]")!, "click");
    await key(slot.querySelector<HTMLElement>("[role=button]")!, "Enter");
    expect(onBrowse).toHaveBeenCalledTimes(1);
    expect(click).not.toHaveBeenCalled();

    const error = await render({ kind: "error", message: "Not an FBX file" }, { onBrowse });
    const browse = [...error.querySelectorAll("button")].find((button) => button.textContent === "Browse")!;
    await act(async () => browse.click());
    expect(onBrowse).toHaveBeenCalledTimes(2);
  });

  it("shows the label and formats as a header once a file is in", async () => {
    const slot = await render({ kind: "loaded", fileName: "walk.fbx" });
    expect(slot.querySelector(".file-drop-slot__head .file-drop-slot__label")?.textContent).toBe("Source");
    expect(slot.querySelector(".file-drop-slot__head .file-drop-slot__hint")?.textContent).toBe("FBX, glTF");
    expect(slot.querySelector(".file-drop-slot__label--hidden")).toBeNull();
  });

  it("shows a progress bar while loading and ignores drops", async () => {
    const onFiles = vi.fn();
    const slot = await render({ kind: "loading", progress: 0.5, stage: "Parsing" }, { onFiles });
    const bar = slot.querySelector("[role=progressbar]")!;
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(slot.getAttribute("aria-busy")).toBe("true");
    expect(slot.querySelector("[role=button]")).toBeNull();
    const drop = await drag(slot, "drop", [new File(["x"], "walk.fbx")]);
    expect(drop.defaultPrevented).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("shows the loaded file with a clear button", async () => {
    const onClear = vi.fn();
    const slot = await render({ kind: "loaded", fileName: "walk.fbx", detail: "52 bones · 300 f" }, { onClear });
    expect(slot.querySelector(".file-drop-slot__file-name")?.textContent).toBe("walk.fbx");
    expect(slot.querySelector(".file-drop-slot__file-detail")?.textContent).toBe("52 bones · 300 f");
    const clear = slot.querySelector<HTMLButtonElement>("button[aria-label='Clear source']")!;
    expect(clear.classList).toContain("button--ghost");
    await act(async () => clear.click());
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("shows the error message as an alert with Browse still available", async () => {
    const slot = await render({ kind: "error", message: "Not an FBX file" });
    expect(slot.querySelector("[role=alert]")?.textContent).toBe("Not an FBX file");
    const input = slot.querySelector<HTMLInputElement>("input[type=file]")!;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    const browse = [...slot.querySelectorAll("button")].find((button) => button.textContent === "Browse")!;
    await act(async () => browse.click());
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("draws the drag-over state for catalog specimens", async () => {
    const slot = await render({ kind: "empty" }, { previewState: "dragover" });
    expect(slot.classList).toContain("is-dragover");
  });
});
