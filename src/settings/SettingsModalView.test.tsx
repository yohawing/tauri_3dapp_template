// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { DEFAULT_SETTINGS, type Settings } from "./model";
import { SettingsModal } from "./SettingsModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function settle() {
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

/** Renders the modal as a controlled component that keeps the latest settings. */
async function renderModal(locale: "en" | "ja", initial: Settings = DEFAULT_SETTINGS, onClose = vi.fn()) {
  const onChange = vi.fn();
  let current = initial;
  const draw = () => root.render(
    <I18nProvider locale={locale}>
      <SettingsModal
        open
        settings={current}
        onChange={(next) => {
          current = next;
          onChange(next);
          draw();
        }}
        onClose={onClose}
      />
    </I18nProvider>,
  );
  await act(async () => draw());
  await settle();
  return { onChange, onClose, latest: () => current };
}

const dialog = () => document.querySelector<HTMLElement>("[role='dialog']")!;
const tabs = () => Array.from(document.querySelectorAll<HTMLElement>("[role='tab']"));
const rowIds = () => Array.from(document.querySelectorAll<HTMLElement>("[data-field-id]")).map((row) => row.dataset.fieldId);
const search = () => document.querySelector<HTMLInputElement>("[role='searchbox']")!;

async function keyDown(target: Element, key: string) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  await settle();
}

async function typeSearch(value: string) {
  const input = search();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("SettingsModal view", () => {
  it("renders the localized sidebar, breadcrumb and grouped rows", async () => {
    await renderModal("ja");
    expect(dialog().textContent).toContain("設定");
    expect(tabs().map((tab) => tab.textContent)).toEqual(["一般", "ビューポート", "コンソール", "タイムライン"]);
    expect(dialog().textContent).toContain("アプリケーション");
    expect(document.querySelector(".settings-modal__crumbs")?.textContent).toBe("設定 / 一般");
    expect(dialog().textContent).toContain("外観");
    expect(document.querySelector("[aria-label='設定を閉じる']")).not.toBeNull();
    expect(dialog().textContent).toContain("デフォルトに戻す");
    const language = document.querySelector<HTMLElement>("[aria-label='言語']");
    expect(language?.textContent).toContain("システム");
    // The control is described by its row description.
    const description = document.getElementById(language!.getAttribute("aria-describedby")!);
    expect(description?.textContent).toContain("OS の言語");
  });

  it("focuses the search on open", async () => {
    await renderModal("en");
    expect(document.activeElement).toBe(search());
  });

  it("switches categories by click and by arrow keys", async () => {
    await renderModal("en");
    expect(rowIds()).toEqual(["ui.language", "ui.scale"]);
    await act(async () => tabs()[2].click());
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
    expect(rowIds()).toEqual(["console.minimumLevel", "console.autoScroll"]);
    expect(document.querySelector(".settings-modal__crumbs")?.textContent).toBe("Settings / Console");
    // Level names are localized option labels.
    expect(document.querySelector("[aria-label='Minimum level']")?.textContent).toContain("Info");

    await keyDown(tabs()[2], "ArrowUp");
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs()[1]);
    expect(rowIds()).toContain("viewport.debugOverlay");
    await keyDown(tabs()[1], "End");
    expect(tabs()[3].getAttribute("aria-selected")).toBe("true");
    expect(rowIds()).toEqual(["timeline.frameRate"]);
    await keyDown(tabs()[3], "ArrowDown");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
  });

  it("commits toggles immediately and closes from the close button", async () => {
    const { onChange, onClose } = await renderModal("en");
    await act(async () => tabs()[1].click());
    const overlay = document.querySelector<HTMLInputElement>("[aria-label='Debug overlay']")!;
    expect(overlay.getAttribute("role")).toBe("switch");
    await act(async () => overlay.click());
    expect((onChange.mock.calls.at(-1)?.[0] as Settings).viewport.debugOverlay).toBe(true);
    await act(async () => document.querySelector<HTMLElement>("[aria-label='Close Settings']")?.click());
    expect(onClose).toHaveBeenCalled();
  });

  it("restores the current category in two steps", async () => {
    const changed: Settings = {
      ...DEFAULT_SETTINGS,
      ui: { ...DEFAULT_SETTINGS.ui, scale: 1.5 },
      console: { ...DEFAULT_SETTINGS.console, autoScroll: false },
    };
    const { onChange, latest } = await renderModal("en", changed);
    await act(async () => tabs()[2].click());
    const restore = () => document.querySelector<HTMLButtonElement>(".settings-modal__restore")!;
    expect(restore().getAttribute("aria-disabled")).toBeNull();
    await act(async () => restore().click());
    expect(onChange).not.toHaveBeenCalled();
    expect(restore().textContent).toBe("Click again to restore");
    await act(async () => restore().click());
    expect(latest().console.autoScroll).toBe(true);
    // Other categories keep their values.
    expect(latest().ui.scale).toBe(1.5);
    expect(restore().getAttribute("aria-disabled")).toBe("true");
    // A press at the defaults does nothing.
    const calls = onChange.mock.calls.length;
    await act(async () => restore().click());
    expect(onChange.mock.calls.length).toBe(calls);
    expect(restore().textContent).toBe("Restore defaults");
    expect(restore().textContent).toBe("Restore defaults");
  });

  it("filters across categories, shows an empty state, and clears on the first Esc", async () => {
    const { onClose } = await renderModal("en");
    await typeSearch("scroll");
    expect(rowIds()).toEqual(["console.autoScroll"]);
    expect(document.querySelector(".form-surface__title")?.textContent).toBe("Console");
    expect(document.querySelector(".settings-modal__restore")).toBeNull();

    await typeSearch("shadow");
    expect(rowIds()).toEqual([
      "viewport.lighting.shadowsEnabled",
      "viewport.lighting.shadowResolution",
      "viewport.lighting.shadowSoftness",
    ]);

    await typeSearch("no-such-setting");
    expect(rowIds()).toEqual([]);
    expect(document.querySelector(".settings-modal__empty")?.textContent).toBe("No settings match your search.");

    await keyDown(search(), "Escape");
    expect(search().value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
    expect(rowIds()).toEqual(["ui.language", "ui.scale"]);

    await keyDown(search(), "Escape");
    expect(onClose).toHaveBeenCalled();
  });

  it("focuses the search with /", async () => {
    await renderModal("en");
    await act(async () => tabs()[1].focus());
    await keyDown(tabs()[1], "/");
    expect(document.activeElement).toBe(search());
  });
});
