// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { PropertySeams } from "./PropertySeams";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PropertySeams", () => {
  it("renders the state matrix, picker and both sample panels", async () => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<PropertySeams />));

    const titles = [...host.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titles).toEqual(["Field states", "Colour picker", "Sample sections", "Row hints", "Inspector at 360px"]);
    // Row hints: en and ja, two of three rows carry one.
    expect([...host.querySelectorAll("[data-field-hint]")].map((hint) => hint.textContent?.slice(0, 6))).toEqual([
      "Averag",
      "Swaps ",
      "直近のフレー",
      "鏡のように左",
    ]);
    // The 360px story: en and ja, worst-case values in every axis.
    const narrow = [...host.querySelectorAll(".prop-seams__narrow")];
    expect(narrow).toHaveLength(2);
    for (const panel of narrow) {
      const values = [...panel.querySelectorAll<HTMLInputElement>(".scrub-field__input")].map((input) => input.value);
      expect(values.filter((value) => value === "-12.345")).toHaveLength(3);
    }
    // Header row + one row per field kind.
    expect(host.querySelectorAll(".prop-seams__matrix-row")).toHaveLength(10);
    expect(host.querySelectorAll(".scrub-field.is-scrubbing").length).toBeGreaterThan(0);
    expect(host.querySelectorAll(".scalar-field.is-editing")).toHaveLength(1);
    expect(host.querySelectorAll(".property-row__error").length).toBeGreaterThan(0);

    const sectionTitles = [...host.querySelectorAll(".property-section__title")].map((t) => t.textContent);
    expect(sectionTitles).toEqual(expect.arrayContaining(["Transform", "Material", "トランスフォーム", "マテリアル"]));
    const labels = [...host.querySelectorAll(".property-row__label")].map((l) => l.textContent);
    expect(labels).toEqual(expect.arrayContaining(["位置", "回転", "スケール", "ラフネス"]));

    await act(async () => root.unmount());
    host.remove();
  });
});
