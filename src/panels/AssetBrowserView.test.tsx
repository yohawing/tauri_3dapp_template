// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createFixtureAssetSource } from "../assetBrowser/adapters/fixtureAssetSource";
import type { AssetDataSource } from "../assetBrowser/core/assetSource";
import { I18nProvider } from "../i18n";
import { AssetBrowserView, assetColumnsForWidth, formatAssetSize } from "./AssetBrowserView";
import { OutlinerView, type OutlinerTab } from "./OutlinerView";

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

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

function renderPanel(source: AssetDataSource | null, activeTab?: OutlinerTab) {
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <OutlinerView
          nodes={[{ id: "scene", parent: null, label: "Scene", kind: "scene", visible: true }]}
          selectedNodeId={null}
          query=""
          onQueryChange={() => undefined}
          onSelect={() => undefined}
          onToggleVisibility={() => undefined}
          activeTab={activeTab}
          assets={<AssetBrowserView source={source} />}
        />
      </I18nProvider>,
    );
  });
}

const tabs = () => Array.from(container.querySelectorAll<HTMLButtonElement>("[role='tab']"));
const optionNames = () =>
  Array.from(container.querySelectorAll("[role='option']")).map((option) => option.textContent ?? "");

describe("Outliner panel tabs", () => {
  it("switches between Outliner and Assets by click and arrow keys", async () => {
    renderPanel(createFixtureAssetSource(undefined, 0));
    const [outliner, assets] = tabs();
    expect(container.querySelector("[role='tablist']")).not.toBeNull();
    expect(outliner.getAttribute("aria-selected")).toBe("true");
    expect(assets.disabled).toBe(false);
    expect(container.querySelector(".asset-browser")).toBeNull();

    act(() => assets.click());
    await settle();
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    const panel = container.querySelector("[role='tabpanel']:not([hidden]) .asset-browser");
    expect(panel).not.toBeNull();
    // The fixture root lists, folders first.
    expect(optionNames().slice(0, 3)).toEqual(["Audio", "HDRI", "Materials"]);
    expect(optionNames()).toContain("notes.md");
    expect(container.querySelector(".asset-browser__footer")?.textContent).toMatch(/^\d+ items$/);

    act(() => {
      tabs()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector(".asset-browser")).toBeNull();
  });

  it("follows a controlled tab and keeps Assets disabled without content", () => {
    renderPanel(null, "assets");
    expect(container.querySelector(".asset-browser__message")?.textContent).toBe("No asset folder yet");
    act(() => {
      root.render(
        <OutlinerView
          nodes={[]}
          selectedNodeId={null}
          query=""
          onQueryChange={() => undefined}
          onSelect={() => undefined}
          onToggleVisibility={() => undefined}
        />,
      );
    });
    expect(tabs()[1].disabled).toBe(true);
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
  });
});

describe("AssetBrowserView", () => {
  it("navigates into folders, back and up, and selects with modifiers", async () => {
    renderPanel(createFixtureAssetSource(undefined, 0), "assets");
    await settle();
    const option = (name: string) =>
      Array.from(container.querySelectorAll<HTMLElement>("[role='option']")).find((item) => item.textContent === name)!;

    act(() => {
      option("Models").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await settle();
    expect(optionNames()).toEqual(["Archive", "Characters", "Environment", "Props"]);
    expect(container.querySelector(".asset-breadcrumb")?.textContent).toContain("Models");

    const list = container.querySelector<HTMLElement>("[role='listbox']")!;
    act(() => option("Props").click());
    act(() => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settle();
    expect(optionNames()).toContain("crate.glb");

    // Range and toggle selection, reflected in the footer.
    act(() => option("barrel.fbx").click());
    act(() => option("crate.glb").dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })));
    const selectedNames = () =>
      Array.from(container.querySelectorAll("[role='option'][aria-selected='true']")).map((item) => item.textContent);
    expect(selectedNames()).toEqual(["barrel.fbx", "bench.obj", "crate.glb"]);
    act(() => option("README.txt").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true })));
    expect(container.querySelector(".asset-browser__footer")?.textContent).toBe("7 items · 4 selected");
    act(() => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector(".asset-browser__footer")?.textContent).toBe("7 items");

    // Back returns to Models with Props selected; Alt+Up goes to the root.
    act(() => container.querySelector<HTMLButtonElement>("button[aria-label='Back']")!.click());
    await settle();
    expect(optionNames()).toEqual(["Archive", "Characters", "Environment", "Props"]);
    expect(option("Props").getAttribute("aria-selected")).toBe("true");
    act(() => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true }));
    });
    await settle();
    expect(optionNames()).toContain("notes.md");
    expect(container.querySelector<HTMLButtonElement>("button[aria-label='Up one folder']")!.disabled).toBe(true);
  });

  it("shows the empty, failing and no-match states", async () => {
    renderPanel(createFixtureAssetSource(undefined, 0), "assets");
    await settle();
    const open = async (name: string) => {
      const target = Array.from(container.querySelectorAll<HTMLElement>("[role='option']")).find((item) => item.textContent === name)!;
      act(() => target.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
      await settle();
    };
    await open("Network Share");
    expect(container.querySelector("[role='alert']")?.textContent).toMatch(/Could not read this folder: .*offline/);
    act(() => container.querySelector<HTMLButtonElement>("button[aria-label='Back']")!.click());
    await settle();
    await open("Models");
    await open("Archive");
    expect(container.querySelector(".asset-browser__message")?.textContent).toBe("This folder is empty");
  });
});

describe("asset folder choice", () => {
  function renderBrowser(source: AssetDataSource | null, onChooseRoot?: () => void) {
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <AssetBrowserView source={source} onChooseRoot={onChooseRoot} />
        </I18nProvider>,
      );
    });
  }
  const menuButton = () => container.querySelector<HTMLButtonElement>("button[aria-label='More options']");
  const changeItem = () =>
    Array.from(document.querySelectorAll<HTMLElement>("[role='menuitem']")).find((item) => item.textContent?.includes("Change asset folder…"));
  async function openMenu() {
    if (!("PointerEvent" in globalThis)) {
      (globalThis as { PointerEvent?: unknown }).PointerEvent = class extends MouseEvent {};
    }
    const target = menuButton()!;
    await act(async () => {
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
      target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
      target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0 }));
      target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await settle();
  }
  const chooseButton = () =>
    Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((button) => button.textContent === "Choose folder…");

  it("offers Choose folder… with an explanation when no folder is set", () => {
    let chosen = 0;
    renderBrowser(null, () => { chosen += 1; });
    expect(container.querySelector(".asset-browser__message")?.textContent).toBe("No asset folder yet");
    expect(container.querySelector(".asset-browser__hint")?.textContent).toMatch(/^Choose a folder on disk/);
    act(() => chooseButton()!.click());
    expect(chosen).toBe(1);
  });

  it("keeps the fixture without folder controls", async () => {
    renderBrowser(createFixtureAssetSource(undefined, 0));
    await settle();
    await openMenu();
    expect(changeItem()).toBeUndefined();
    expect(chooseButton()).toBeUndefined();
    renderBrowser(null);
    expect(container.querySelector(".asset-browser__hint")).toBeNull();
    expect(chooseButton()).toBeUndefined();
  });

  it("puts Change asset folder… at the end of the More options menu", async () => {
    let chosen = 0;
    renderBrowser(createFixtureAssetSource(undefined, 0), () => { chosen += 1; });
    await settle();
    const toolbar = container.querySelector(".asset-browser__toolbar")!;
    expect(Array.from(toolbar.querySelectorAll("button")).at(-1)).toBe(menuButton());
    await openMenu();
    const items = Array.from(document.querySelectorAll<HTMLElement>("[role='menuitem'],[role='menuitemcheckbox']"));
    expect(items.at(-1)).toBe(changeItem());
    act(() => changeItem()!.click());
    await settle();
    expect(chosen).toBe(1);
  });

  it("offers Choose folder… only when the root itself cannot be read", async () => {
    const failing: AssetDataSource = {
      rootLabel: "Gone",
      list: (path) => (path === "" ? Promise.reject(new Error("the folder does not exist")) : Promise.resolve([])),
    };
    renderBrowser(failing, () => undefined);
    await settle();
    expect(container.querySelector("[role='alert']")?.textContent).toBe("Could not read this folder: the folder does not exist");
    expect(chooseButton()).toBeDefined();

    // A failing subfolder of a readable root keeps the plain error. Fresh
    // mount, as the Outliner keys the view by root.
    act(() => root.unmount());
    root = createRoot(container);
    renderBrowser(createFixtureAssetSource(undefined, 0), () => undefined);
    await settle();
    const share = Array.from(container.querySelectorAll<HTMLElement>("[role='option']")).find((item) => item.textContent === "Network Share")!;
    act(() => share.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    await settle();
    expect(container.querySelector("[role='alert']")).not.toBeNull();
    expect(chooseButton()).toBeUndefined();
  });
});

describe("asset browser helpers", () => {
  it("formats sizes in binary units", () => {
    expect(formatAssetSize(900, "en")).toBe("900 B");
    expect(formatAssetSize(512 * 1024, "en")).toBe("512 KB");
    expect(formatAssetSize(4.2 * 1024 * 1024, "en")).toBe("4.2 MB");
  });

  it("drops detail columns as the contents pane narrows", () => {
    expect(assetColumnsForWidth(380)).toEqual(["kind", "size", "modified"]);
    expect(assetColumnsForWidth(300)).toEqual(["size"]);
    expect(assetColumnsForWidth(200)).toEqual([]);
  });
});
