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

async function renderModal(locale: "en" | "ja", onChange = vi.fn(), onClose = vi.fn()) {
  await act(async () => root.render(
    <I18nProvider locale={locale}>
      <SettingsModal open settings={DEFAULT_SETTINGS} onChange={onChange} onClose={onClose} />
    </I18nProvider>,
  ));
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  return { onChange, onClose };
}

describe("SettingsModal view", () => {
  it("renders a dialog with the language row and localized strings", async () => {
    await renderModal("ja");
    const dialog = document.querySelector<HTMLElement>("[role='dialog']");
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("設定");
    expect(dialog?.textContent).toContain("言語");
    expect(dialog?.textContent).toContain("外観");
    expect(document.querySelector("[aria-label='設定を閉じる']")).not.toBeNull();
    const language = document.querySelector<HTMLElement>("[aria-label='言語']");
    expect(language?.textContent).toContain("システム");
    // Console level names come from the console namespace.
    expect(document.querySelector("[aria-label='最小レベル']")?.textContent).toContain("情報");
  });

  it("commits toggles immediately and closes from the close button", async () => {
    const { onChange, onClose } = await renderModal("en");
    const checkboxes = Array.from(document.querySelectorAll<HTMLInputElement>("[role='dialog'] input[type='checkbox']"));
    expect(checkboxes).toHaveLength(2);
    await act(async () => checkboxes[0].click());
    expect((onChange.mock.calls.at(-1)?.[0] as Settings).viewport.debugOverlay).toBe(true);
    await act(async () => document.querySelector<HTMLElement>("[aria-label='Close Settings']")?.click());
    expect(onClose).toHaveBeenCalled();
  });
});
