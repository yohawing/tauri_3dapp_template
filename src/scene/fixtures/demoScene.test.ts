import { describe, expect, it } from "vitest";
import { normalizeSceneProjection, validNodeTree } from "../adapters/sceneProjectionDataSource";
import {
  DEMO_FIXTURE,
  DEMO_LONG_LABEL,
  DEMO_MATERIAL_REJECT_ERROR,
  DEMO_NODE_IDS,
  DEMO_NODE_RECORDS,
  DEMO_VISIBILITY_REJECT_ERROR,
} from "./demoScene";

const nodes = DEMO_FIXTURE.projection.nodes;
const byId = new Map(nodes.map((node) => [node.id, node]));

/** Number of nodes on the path from the root to `id`, the root counting as 1. */
function level(id: string): number {
  let count = 0;
  for (let current = byId.get(id); current; current = current.parent ? byId.get(current.parent) : undefined) {
    count += 1;
  }
  return count;
}

describe("demo scene fixture", () => {
  it("holds 60-70 nodes in a valid tree with unique IDs", () => {
    expect(nodes.length).toBeGreaterThanOrEqual(60);
    expect(nodes.length).toBeLessThanOrEqual(70);
    expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
    expect(validNodeTree(nodes)).toBe(true);
    expect(nodes.filter((node) => node.parent === null)).toHaveLength(1);
  });

  it("normalizes with every node selected", () => {
    for (const node of nodes) {
      const selected = DEMO_FIXTURE.details(node.id);
      const projection = { ...DEMO_FIXTURE.projection, selectedNodeId: node.id, selected };
      expect(normalizeSceneProjection(projection), node.id).toEqual(projection);
    }
  });

  it("starts with the cube selected and its details as the payload", () => {
    expect(normalizeSceneProjection(DEMO_FIXTURE.projection)).toEqual(DEMO_FIXTURE.projection);
    expect(DEMO_FIXTURE.projection.selected).toEqual(DEMO_FIXTURE.details("cube"));
  });

  it("contains every contract ID", () => {
    const ids = [
      DEMO_NODE_IDS.cube,
      DEMO_NODE_IDS.keyLight,
      DEMO_NODE_IDS.fillLight,
      DEMO_NODE_IDS.rimSpot,
      DEMO_NODE_IDS.robot,
      DEMO_NODE_IDS.ground,
      DEMO_NODE_IDS.materialReject,
      DEMO_NODE_IDS.visibilityReject,
      ...DEMO_NODE_IDS.bones,
      ...DEMO_NODE_IDS.crates,
    ];
    expect(DEMO_NODE_IDS.bones).toEqual(Array.from({ length: 12 }, (_, index) => `robot::bone::${index}`));
    expect(DEMO_NODE_IDS.crates).toEqual(Array.from({ length: 8 }, (_, index) => `crate-${index}`));
    for (const id of ids) expect(byId.has(id), id).toBe(true);
  });

  it("keeps the cube and key light values of the minimal fixture", () => {
    expect(DEMO_FIXTURE.details("cube")?.material).toEqual({ color: [1, 0.45, 0.1, 1], metallic: 0, roughness: 0.5 });
    const keyLight = DEMO_FIXTURE.details("key-light");
    expect(keyLight?.transformEditable).toBe(false);
    expect(keyLight?.light).toMatchObject({ lightType: "directional", direction: [-0.45, -1, -0.35], intensity: 3 });
  });

  it("reaches depth 5 through Props > Shelf > Row A > crates", () => {
    for (const id of DEMO_NODE_IDS.crates) {
      expect(level(id)).toBe(5);
      expect(byId.get(id)?.label.toLowerCase()).toContain("crate");
    }
    expect(nodes.filter((node) => node.label.toLowerCase().includes("crate"))).toHaveLength(8);
    expect(Math.max(...nodes.map((node) => level(node.id)))).toBeGreaterThanOrEqual(5);
  });

  it("covers the stress cases", () => {
    expect(DEMO_LONG_LABEL).toHaveLength(120);
    expect(nodes.some((node) => node.label === DEMO_LONG_LABEL)).toBe(true);
    expect(nodes.some((node) => node.label === "")).toBe(true);
    expect(nodes.some((node) => /[぀-ヿ一-鿿]/u.test(node.label))).toBe(true);
    expect(nodes.some((node) => /\p{Extended_Pictographic}/u.test(node.label))).toBe(true);
    expect(nodes.filter((node) => node.label === "Duplicate").length).toBeGreaterThan(1);

    const hiddenParents = nodes.filter((node) => !node.visible && nodes.some((child) => child.parent === node.id && child.visible));
    expect(hiddenParents.length).toBeGreaterThan(0);

    const ground = DEMO_FIXTURE.details(DEMO_NODE_IDS.ground);
    expect(ground?.transformEditable).toBe(false);
    expect(DEMO_FIXTURE.details(DEMO_NODE_IDS.fillLight)?.light?.lightType).toBe("point");
    expect(DEMO_FIXTURE.details(DEMO_NODE_IDS.fillLight)?.transformEditable).toBe(true);
    expect(DEMO_FIXTURE.details(DEMO_NODE_IDS.rimSpot)?.light?.outerConeAngle).toBeGreaterThan(0);
    expect(nodes.some((node) => node.kind === "light" && !node.visible && DEMO_FIXTURE.details(node.id)?.light?.enabled === false)).toBe(true);

    for (const id of DEMO_NODE_IDS.bones) {
      expect(byId.get(id)?.kind).toBe("bone");
      expect(DEMO_FIXTURE.details(id)?.transformEditable).toBe(false);
    }

    const spheres = [...DEMO_NODE_RECORDS.values()].filter((record) => record.shape === "sphere" && record.material);
    const materials = spheres.map((record) => record.material!);
    for (const metallic of [0, 1]) {
      for (const roughness of [0, 1]) {
        expect(materials.some((item) => item.metallic === metallic && item.roughness === roughness)).toBe(true);
      }
    }
    expect(materials.some((item) => item.color[3] < 1)).toBe(true);
  });

  it("rejects material commands on one node and visibility on another", () => {
    expect(DEMO_FIXTURE.reject({ type: "setRoughness", nodeId: DEMO_NODE_IDS.materialReject, value: 0.2 }))
      .toBe(DEMO_MATERIAL_REJECT_ERROR);
    expect(DEMO_FIXTURE.reject({ type: "setVisibility", nodeId: DEMO_NODE_IDS.materialReject, visible: false }))
      .toBeNull();
    expect(DEMO_FIXTURE.reject({ type: "setVisibility", nodeId: DEMO_NODE_IDS.visibilityReject, visible: false }))
      .toBe(DEMO_VISIBILITY_REJECT_ERROR);
    expect(DEMO_FIXTURE.reject({ type: "setRoughness", nodeId: "cube", value: 0.2 })).toBeNull();
  });
});
