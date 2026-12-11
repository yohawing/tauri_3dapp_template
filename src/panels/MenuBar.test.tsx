// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorAction, EditorActionId } from "../actions/editorActions";
import { I18nProvider } from "../i18n";
import { MenuBar, runEditorActionSafely } from "./MenuBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const action = (run: EditorAction["run"]): EditorAction => ({
  id: "view.console.toggle",
  label: "Console",
  enabled: true,
  run,
});

describe("MenuBar action runner", () => {
  it("absorbs synchronous throws and Promise rejections", async () => {
    await expect(runEditorActionSafely(action(() => {
      throw new Error("sync failure");
    }))).resolves.toBeUndefined();
    await expect(runEditorActionSafely(action(() => Promise.reject(new Error("async failure"))))).resolves.toBeUndefined();
  });
});

const ALL_IDS: EditorActionId[] = [
  "file.new",
  "file.open",
  "file.import",
  "file.save",
  "file.saveAs",
  "edit.undoTransform",
  "edit.redoTransform",
  "renderer.native",
  "renderer.canvas",
  "view.inspector.toggle",
  "view.console.toggle",
  "view.settings.open",
  "view.layout.reset",
];

function makeActions(runs: string[], overrides: Partial<Record<EditorActionId, Partial<EditorAction>>> = {}) {
  return ALL_IDS.map<EditorAction>((id) => ({
    id,
    label: id,
    enabled: true,
    ...(id.startsWith("renderer.") ? { checked: id === "renderer.native" } : null),
    ...(id === "file.new" ? { shortcut: { code: "KeyN", primary: true } as const } : null),
    run: () => { runs.push(id); },
    ...overrides[id],
  }));
}

describe("MenuBar", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    if (!("PointerEvent" in globalThis)) {
      (globalThis as { PointerEvent?: unknown }).PointerEvent = class extends MouseEvent {};
    }
    Element.prototype.scrollIntoView ??= () => {};
  });

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
  });

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    // Base UI moves focus on the next animation frame; wait for one so a
    // loaded runner can't deliver it after the assertions run.
    await act(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
  }

  async function keyDown(target: Element, key: string): Promise<void> {
    await act(async () => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    });
    await settle();
  }

  function trigger(text: string): HTMLElement {
    const found = [...host.querySelectorAll<HTMLElement>('[role="menubar"] button')]
      .find((element) => element.textContent === text);
    if (!found) throw new Error(`no menubar trigger "${text}"`);
    return found;
  }

  it("lays out the title bar with drag regions only on non-interactive parts", async () => {
    await act(async () => root.render(
      <MenuBar
        actions={makeActions([])}
        backendLabel="Native wgpu"
        documentLabel="Built-in Scene"
        isMac={false}
        windowControls={<div data-testid="window-controls" />}
      />,
    ));
    const bar = host.firstElementChild as HTMLElement;
    const children = [...bar.children];
    expect(children.map((element) => element.className || element.getAttribute("data-testid"))).toEqual([
      "menu-bar__title",
      "prim-menubar menu-bar__menus",
      "menu-bar__spacer",
      "menu-bar__document",
      "menu-bar__renderer-toggle",
      "sr-only",
      "window-controls",
    ]);
    expect(bar.hasAttribute("data-tauri-drag-region")).toBe(true);
    const dragRegions = [...bar.querySelectorAll("[data-tauri-drag-region]")].map((element) => element.className);
    expect(dragRegions).toEqual(["menu-bar__title", "menu-bar__spacer", "menu-bar__document"]);
    expect(bar.querySelectorAll("button[data-tauri-drag-region]")).toHaveLength(0);
    expect(bar.querySelector(".menu-bar__document")?.textContent).toBe("Built-in Scene");
    expect(bar.classList.contains("menu-bar--with-window-controls")).toBe(true);
  });

  it("translates its own chrome and shows action labels as given", async () => {
    await act(async () => root.render(
      <I18nProvider locale="ja">
        <MenuBar actions={makeActions([])} backendLabel="Native wgpu" documentLabel="scene" isMac={false} />
      </I18nProvider>,
    ));
    const menubar = host.querySelector('[role="menubar"]');
    expect(menubar?.getAttribute("aria-label")).toBe("アプリケーションメニュー");
    expect([...menubar!.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      "ファイル",
      "表示",
      "レンダラー",
    ]);
    expect(host.querySelector(".menu-bar__renderer-toggle")?.getAttribute("aria-label")).toBe("レンダラーバックエンド");
    expect(host.querySelector(".sr-only")?.textContent).toBe("バックエンド: Native wgpu");

    await act(async () => trigger("ファイル").focus());
    await keyDown(trigger("ファイル"), "ArrowDown");
    const first = document.querySelector('[role="menu"] [role="menuitem"]');
    expect(first?.textContent).toBe("file.newCtrl+N");
  });

  it("runs menu items and reports their failures as diagnostics", async () => {
    const runs: string[] = [];
    const diagnostics: string[] = [];
    const onDiagnostic = (event: Event) => {
      diagnostics.push((event as CustomEvent<{ message: string }>).detail.message);
    };
    window.addEventListener("tauri3d:diagnostic", onDiagnostic);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => root.render(
        <MenuBar
          actions={makeActions(runs, {
            "file.open": { run: () => { throw new Error("boom"); } },
          })}
          backendLabel="Native wgpu"
          documentLabel="scene"
          isMac={false}
        />,
      ));
      await act(async () => trigger("File").focus());
      await keyDown(trigger("File"), "ArrowDown");
      await keyDown(document.activeElement!, "Enter");
      expect(runs).toEqual(["file.new"]);

      await keyDown(trigger("File"), "ArrowDown");
      await keyDown(document.activeElement!, "ArrowDown");
      expect(document.activeElement?.textContent).toBe("file.open");
      await keyDown(document.activeElement!, "Enter");
      expect(diagnostics).toEqual(["Menu action file.open failed: Error: boom"]);
    } finally {
      window.removeEventListener("tauri3d:diagnostic", onDiagnostic);
      consoleError.mockRestore();
    }
  });

  it("marks the selected renderer segment pressed and runs the other one", async () => {
    const runs: string[] = [];
    await act(async () => root.render(
      <MenuBar actions={makeActions(runs)} backendLabel="Native wgpu" documentLabel="scene" isMac={false} />,
    ));
    const [native, canvas] = [...host.querySelectorAll<HTMLButtonElement>(".menu-bar__renderer-button")];
    expect(native.getAttribute("aria-pressed")).toBe("true");
    expect(native.classList.contains("is-active")).toBe(true);
    expect(canvas.getAttribute("aria-pressed")).toBe("false");
    await act(async () => canvas.click());
    expect(runs).toEqual(["renderer.canvas"]);
  });

  it("omits the brand span and the View menu when the host turns them off", async () => {
    const runs: string[] = [];
    const viewless = makeActions(runs).filter((a) => !a.id.startsWith("view."));
    await act(async () => root.render(
      <MenuBar actions={viewless} backendLabel="Native wgpu" documentLabel="scene" isMac={false} showBrand={false} showViewMenu={false} />,
    ));
    expect(host.querySelector(".menu-bar__title")).toBeNull();
    const triggers = [...host.querySelectorAll(".prim-menubar__trigger")].map((el) => el.textContent);
    expect(triggers).toHaveLength(2);
    expect(triggers).not.toContain("View");
  });

  it("draws the brand span and three menus by default", async () => {
    await act(async () => root.render(
      <MenuBar actions={makeActions([])} backendLabel="Native wgpu" documentLabel="scene" isMac={false} />,
    ));
    expect(host.querySelector(".menu-bar__title")?.textContent).toBe("Tauri3D");
    expect(host.querySelectorAll(".prim-menubar__trigger")).toHaveLength(3);
  });
});
