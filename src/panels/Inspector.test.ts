import { describe, expect, it } from "vitest";
import { latestMaterialErrors, latestRejections } from "./Inspector";

describe("Inspector material command errors", () => {
  it("chooses latest sequence when Native results arrive out of order", () => {
    expect(latestMaterialErrors([
      { sequence: 10, nodeId: "cube", property: "metallic", applied: false, error: "old" },
      { sequence: 12, nodeId: "cube", property: "metallic", applied: true, error: null },
      { sequence: 11, nodeId: "cube", property: "roughness", applied: false, error: "roughness" },
      { sequence: 9, nodeId: "cube", property: "visibility", applied: false, error: "not material" },
    ], "cube")).toBe("roughness");
  });

  it("reports the latest refused sequence per inspector group", () => {
    expect(latestRejections([
      { sequence: 3, nodeId: "cube", property: "roughness", applied: false, error: "locked" },
      { sequence: 8, nodeId: "cube", property: "metallic", applied: false, error: "locked" },
      { sequence: 9, nodeId: "cube", property: "roughness", applied: true, error: null },
      { sequence: 5, nodeId: "cube", property: "transform", applied: false, error: "locked" },
      { sequence: 6, nodeId: "cube", property: "lightIntensity", applied: false, error: "locked" },
      { sequence: 7, nodeId: "cube", property: "visibility", applied: false, error: "locked" },
      { sequence: 10, nodeId: "other", property: "roughness", applied: false, error: "locked" },
    ], "cube")).toEqual({ material: 8, transform: 5, light: 6 });
    expect(latestRejections([], "cube")).toEqual({});
  });
});
