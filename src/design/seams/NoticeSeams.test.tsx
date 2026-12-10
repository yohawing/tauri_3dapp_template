// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NoticeSeams } from "./NoticeSeams";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<NoticeSeams />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("NoticeSeams", () => {
  it("renders every section with its tones, states and one Japanese specimen each", () => {
    const titles = [...host.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titles).toEqual(["Banner", "ErrorBlock", "TextField and TextArea", "Disclosure", "EmptyState"]);

    for (const tone of ["info", "ok", "warn", "error"]) {
      expect(host.querySelector(`.banner--${tone}`), tone).not.toBeNull();
    }
    expect(host.querySelectorAll(".error-block").length).toBeGreaterThanOrEqual(3);
    expect(host.querySelector(".error-block .disclosure.is-open")).not.toBeNull();

    const controls = [...host.querySelectorAll(".text-field__control")];
    for (const state of ["is-invalid", "is-readonly", "is-disabled"]) {
      expect(controls.some((control) => control.classList.contains(state)), state).toBe(true);
    }
    expect(host.querySelector(".text-field__input--md")).not.toBeNull();
    expect(host.querySelector(".text-field__input--sm")).not.toBeNull();
    expect(host.querySelector(".text-field__input--area.is-auto-grow")).not.toBeNull();
    expect(host.querySelector(".property-section .text-field__input--sm")).not.toBeNull();

    expect(host.querySelectorAll(".disclosure").length).toBeGreaterThanOrEqual(4);
    expect(host.querySelector(".empty-state--compact")).not.toBeNull();
    expect(host.querySelectorAll(".empty-state .button--primary").length).toBeLessThanOrEqual(2);
    for (const box of host.querySelectorAll(".empty-state")) {
      expect(box.querySelectorAll(".button--primary").length).toBeLessThanOrEqual(1);
    }

    const ja = [...host.querySelectorAll("[lang=ja]")];
    for (const part of [".banner", ".error-block", ".text-field", ".disclosure", ".empty-state"]) {
      expect(ja.some((element) => element.querySelector(part) ?? element.matches(part)), part).toBe(true);
    }
  });

  it("dismisses banners and restores them", async () => {
    const before = host.querySelectorAll(".banner").length;
    await act(async () => host.querySelector<HTMLButtonElement>("button[aria-label='Dismiss']")!.click());
    expect(host.querySelectorAll(".banner")).toHaveLength(before - 1);
    const restore = [...host.querySelectorAll("button")].find((button) => button.textContent === "Restore dismissed banners")!;
    await act(async () => restore.click());
    expect(host.querySelectorAll(".banner")).toHaveLength(before);
  });

  it("clears the search field", async () => {
    const clear = host.querySelector<HTMLButtonElement>("button[aria-label='Clear search']")!;
    await act(async () => clear.click());
    expect(host.querySelector("button[aria-label='Clear search']")).toBeNull();
  });
});
