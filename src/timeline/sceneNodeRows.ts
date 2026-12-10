import { timelineId, type BindingId, type TimelineDataSource } from "./core/contracts";

/**
 * Timeline rows <-> scene nodes.
 *
 * A row targets a scene node through its binding: a binding whose id is
 * `scene-node:<node id>` (see `sceneNodeBindingId`) stands for that node of the
 * scene projection, the same id the Outliner, Inspector and Canvas select.
 * Rows without such a binding (events, audio, groups) target no node.
 *
 * The native glTF projection's bindings are `node-binding:<instance>:<glTF
 * node index>`; a glTF node index is not a scene projection node id, so those
 * rows stay unbound here (and keep the editor's own playback-target
 * highlight, see Timeline.tsx).
 *
 * The scene selection store is the single source of truth: the Timeline
 * derives `selectedRowIds` from `selectedNodeId` through this index and turns a
 * row press into `selectSceneNode`; it keeps no row selection of its own.
 */
const SCENE_NODE_BINDING_PREFIX = "scene-node:";

const NO_ROWS: readonly string[] = Object.freeze([]);

export function sceneNodeBindingId(nodeId: string): BindingId {
  return timelineId<"binding">(`${SCENE_NODE_BINDING_PREFIX}${nodeId}`);
}

function sceneNodeOfBinding(bindingId: string | undefined): string | null {
  if (!bindingId?.startsWith(SCENE_NODE_BINDING_PREFIX)) return null;
  const nodeId = bindingId.slice(SCENE_NODE_BINDING_PREFIX.length);
  return nodeId === "" ? null : nodeId;
}

export interface TimelineSceneNodeIndex {
  rowToNode: ReadonlyMap<string, string>;
  /** Rows per node, in row order. */
  nodeToRows: ReadonlyMap<string, readonly string[]>;
}

/** Index every row of `dataSource` that targets a scene node. Rebuild on a new revision. */
export function indexTimelineSceneNodes(dataSource: TimelineDataSource): TimelineSceneNodeIndex {
  const rowToNode = new Map<string, string>();
  const nodeToRows = new Map<string, string[]>();
  const rows = dataSource.getRows({ start: 0, count: dataSource.getRowCount() });
  for (const row of rows) {
    const nodeId = sceneNodeOfBinding(row.bindingId);
    if (nodeId === null) continue;
    rowToNode.set(row.id, nodeId);
    const list = nodeToRows.get(nodeId);
    if (list) list.push(row.id);
    else nodeToRows.set(nodeId, [row.id]);
  }
  return { rowToNode, nodeToRows };
}

/** Timeline -> scene: the node a pressed row selects, or null. */
export function sceneNodeForTimelineRow(index: TimelineSceneNodeIndex, rowId: string | null): string | null {
  return rowId === null ? null : index.rowToNode.get(rowId) ?? null;
}

/**
 * Scene -> timeline: the rows to highlight for the selected node. Returns the
 * index's own array (or one shared empty array), so the result is stable
 * between renders while the selection and the index are unchanged.
 */
export function timelineRowIdsForNode(index: TimelineSceneNodeIndex, nodeId: string | null): readonly string[] {
  return nodeId === null ? NO_ROWS : index.nodeToRows.get(nodeId) ?? NO_ROWS;
}
