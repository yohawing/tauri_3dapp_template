// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { groupKey, summarizeSamples, tokenFor, type ScaleStep } from "./sizeAudit";

const SCALE: ScaleStep[] = [
  { token: "--control-height-sm", px: 22 },
  { token: "--row-height", px: 26 },
  { token: "--control-height", px: 28 },
  { token: "--panel-header-height", px: 32 },
  { token: "--toolbar-height", px: 40 },
];

describe("size audit", () => {
  it("matches heights to the scale within half a pixel", () => {
    expect(tokenFor(22, SCALE)).toBe("--control-height-sm");
    expect(tokenFor(31.6, SCALE)).toBe("--panel-header-height");
    expect(tokenFor(24, SCALE)).toBeNull();
  });

  it("groups samples by component and flags off-scale and inconsistent groups", () => {
    const report = summarizeSamples([
      { group: "scrub-field", height: 22 },
      { group: "scrub-field", height: 22.2 },
      { group: "inspector-panel__tab", height: 24 },
      { group: "prim-select prim-select--sm", height: 22 },
      { group: "prim-select prim-select--sm", height: 28 },
      { group: "outliner-row__caret", height: 16 },
    ], SCALE);

    const byGroup = Object.fromEntries(report.groups.map((group) => [group.group, group]));
    expect(byGroup["scrub-field"]).toMatchObject({ count: 2, heights: [22], tokens: ["--control-height-sm"], flags: [] });
    expect(byGroup["inspector-panel__tab"].flags).toEqual(["off-scale"]);
    expect(byGroup["prim-select prim-select--sm"]).toMatchObject({ heights: [22, 28], flags: ["inconsistent"] });
    expect(byGroup["outliner-row__caret"].flags).toEqual([]);
    expect(byGroup["outliner-row__caret"].exempt).toBeTruthy();
    expect(report.offScale).toEqual(["inspector-panel__tab"]);
    expect(report.inconsistent).toEqual(["prim-select prim-select--sm"]);
  });

  it("keys elements by component class, size modifier and classed ancestor", () => {
    document.body.innerHTML = `
      <div class="prim-select prim-select--sm is-open"></div>
      <div class="outliner-panel__search"><input id="plain"></div>
      <div class="components-page__locale"><button id="locale"></button></div>
      <div class="property-section__head property-section__head--static"></div>`;
    expect(groupKey(document.querySelector(".prim-select")!)).toBe("prim-select prim-select--sm");
    expect(groupKey(document.getElementById("plain")!)).toBe("outliner-panel__search input");
    expect(groupKey(document.getElementById("locale")!)).toBe("components-page__locale button");
    expect(groupKey(document.querySelector(".property-section__head")!)).toBe(
      "property-section__head property-section__head--static",
    );
  });
});
