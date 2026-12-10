// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { FeedbackSeams } from "./FeedbackSeams";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("FeedbackSeams", () => {
  it("renders every data and feedback section with its specimens", async () => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<FeedbackSeams />));

    const titles = [...host.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titles).toEqual(["Button", "Badge", "Progress", "DataTable", "FileDropSlot", "Consent dialog"]);

    for (const tone of ["neutral", "info", "ok", "warn", "error"]) {
      expect(host.querySelector(`.badge--${tone}`), tone).not.toBeNull();
    }
    expect([...host.querySelectorAll(".badge")].some((badge) => badge.textContent === "要確認")).toBe(true);
    expect(host.querySelectorAll("[role=progressbar]").length).toBeGreaterThanOrEqual(4);
    expect(host.querySelectorAll(".spinner")).toHaveLength(2);

    const table = host.querySelector(".data-table table")!;
    expect(table.querySelectorAll("tbody tr")).toHaveLength(12);
    expect(table.querySelectorAll("[aria-selected=true]")).toHaveLength(1);
    expect(table.querySelector(".data-table__row--dim")).not.toBeNull();
    expect(table.querySelector(".data-table__cell--warn")).not.toBeNull();
    expect(table.querySelector(".data-table__cell--error")).not.toBeNull();

    const slots = [...host.querySelectorAll(".file-drop-slot")];
    expect(slots.map((slot) => slot.className.match(/file-drop-slot--(\w+)/)?.[1])).toEqual([
      "empty",
      "empty",
      "loading",
      "loaded",
      "error",
    ]);
    expect(slots[1].classList).toContain("is-dragover");

    await act(async () => root.unmount());
    host.remove();
  });

  it("keeps Continue disabled until the consent box is checked", async () => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<FeedbackSeams />));

    const open = [...host.querySelectorAll("button")].find((button) => button.textContent === "Open consent dialog")!;
    await act(async () => open.click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.classList).toContain("prim-dialog--sm");
    const continueButton = () => [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Continue")!;
    expect(continueButton().disabled).toBe(true);
    expect(continueButton().classList).toContain("button--primary");
    await act(async () => dialog.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
    expect(continueButton().disabled).toBe(false);

    await act(async () => root.unmount());
    host.remove();
    document.body.innerHTML = "";
  });
});
