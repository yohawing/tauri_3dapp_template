import { describe, expect, it } from "vitest";
import { DEMO_NODE_IDS } from "../scene/fixtures/demoScene";
import { fixtureTimelineDataSource } from "./adapters/fixtureDataSource";
import { createGltfTimelineDataSource } from "./adapters/gltfProjectionDataSource";
import {
  indexTimelineSceneNodes,
  sceneNodeBindingId,
  sceneNodeForTimelineRow,
  timelineRowIdsForNode,
} from "./sceneNodeRows";

function rowIdByLabel(label: string): string {
  const rows = fixtureTimelineDataSource.getRows({ start: 0, count: fixtureTimelineDataSource.getRowCount() });
  const row = rows.find((candidate) => candidate.label === label);
  if (!row) throw new Error(`no fixture row ${label}`);
  return row.id;
}

describe("timeline rows <-> scene nodes", () => {
  const index = indexTimelineSceneNodes(fixtureTimelineDataSource);

  it("binds the browser fixture rows to demo scene nodes", () => {
    const bound = [...index.nodeToRows.keys()].sort();
    expect(bound).toEqual([
      DEMO_NODE_IDS.cube,
      DEMO_NODE_IDS.crates[3],
      DEMO_NODE_IDS.keyLight,
      DEMO_NODE_IDS.robot,
      DEMO_NODE_IDS.bones[1],
      DEMO_NODE_IDS.bones[4],
    ].sort());
  });

  it("maps a row to its node (timeline -> scene)", () => {
    expect(sceneNodeForTimelineRow(index, rowIdByLabel("Cube"))).toBe("cube");
    expect(sceneNodeForTimelineRow(index, rowIdByLabel("Crate 3"))).toBe("crate-3");
    expect(sceneNodeForTimelineRow(index, rowIdByLabel("Root Motion"))).toBe("robot");
  });

  it("maps rows without a scene node, unknown rows and null to no node", () => {
    expect(sceneNodeForTimelineRow(index, rowIdByLabel("Events & Markers"))).toBeNull();
    expect(sceneNodeForTimelineRow(index, rowIdByLabel("Music"))).toBeNull();
    expect(sceneNodeForTimelineRow(index, rowIdByLabel("Robot"))).toBeNull();
    expect(sceneNodeForTimelineRow(index, "no-such-row")).toBeNull();
    expect(sceneNodeForTimelineRow(index, null)).toBeNull();
  });

  it("maps a node to every row that targets it (scene -> timeline)", () => {
    expect(timelineRowIdsForNode(index, "cube")).toEqual([rowIdByLabel("Cube")]);
    expect(timelineRowIdsForNode(index, "crate-3")).toEqual([rowIdByLabel("Crate 3")]);
    expect(timelineRowIdsForNode(index, "robot")).toEqual([rowIdByLabel("Root Motion")]);
  });

  it("returns one shared empty list for unbound nodes and no selection", () => {
    const none = timelineRowIdsForNode(index, "crate-0");
    expect(none).toEqual([]);
    expect(timelineRowIdsForNode(index, null)).toBe(none);
    expect(timelineRowIdsForNode(index, "ground")).toBe(none);
  });

  it("round-trips: every bound row's node highlights that row", () => {
    for (const [rowId, nodeId] of index.rowToNode) {
      expect(timelineRowIdsForNode(index, nodeId)).toContain(rowId);
    }
  });

  it("leaves native glTF projection rows unbound (their ids are not scene node ids)", () => {
    const native = createGltfTimelineDataSource({
      revision: 1,
      clips: [{
        instanceId: "character",
        clipIndex: 0,
        label: "Walk",
        duration: 1,
        channels: [{
          id: "c0", nodeIndex: 4, nodeLabel: "Hips", property: "rotation", interpolation: "linear", keyTimes: [0, 1],
        }],
      }],
    });
    expect(indexTimelineSceneNodes(native).rowToNode.size).toBe(0);
  });

  it("encodes a scene node in a binding id", () => {
    expect(sceneNodeBindingId("cube")).toBe("scene-node:cube");
  });
});
