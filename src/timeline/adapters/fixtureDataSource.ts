import {
  timelineId,
  type TimelineBinding,
  type TimelineChannel,
  type TimelineDataSource,
  type TimelineGroup,
  type TimelineItem,
  type TimelineKey,
  type TimelineRow,
  type VisibleTimeQuery,
} from "../core/contracts";
import { DEMO_NODE_IDS } from "../../scene/fixtures/demoScene";
import { sceneNodeBindingId } from "../sceneNodeRows";

// Rows bind to nodes of the browser demo scene (scene/fixtures/demoScene.ts)
// through `scene-node:<id>` bindings, so a row press selects the node and a
// node selected in the Outliner or Canvas highlights its rows.
const robotGroup = timelineId<"group">("group-robot");
const audioGroup = timelineId<"group">("group-audio");
const robotBinding = sceneNodeBindingId(DEMO_NODE_IDS.robot);
const spineBinding = sceneNodeBindingId(DEMO_NODE_IDS.bones[1]);
const headBinding = sceneNodeBindingId(DEMO_NODE_IDS.bones[4]);
const cubeBinding = sceneNodeBindingId(DEMO_NODE_IDS.cube);
const keyLightBinding = sceneNodeBindingId(DEMO_NODE_IDS.keyLight);
const crateBinding = sceneNodeBindingId(DEMO_NODE_IDS.crates[3]);
const masterAudioBinding = timelineId<"binding">("binding-master-audio");

const rootRow = timelineId<"row">("row-root-motion");
const spineRow = timelineId<"row">("row-spine");
const headRow = timelineId<"row">("row-head");
const eventsRow = timelineId<"row">("row-events");
const cubeRow = timelineId<"row">("row-cube");
const keyLightRow = timelineId<"row">("row-key-light");
const crateRow = timelineId<"row">("row-crate-3");
const audioRow = timelineId<"row">("row-audio");

const groups: TimelineGroup[] = [
  { id: robotGroup, label: "Robot", color: "#7c8cff" },
  { id: audioGroup, label: "Audio", color: "#55c7a5" },
];

const bindings: TimelineBinding[] = [
  { id: robotBinding, label: "Robot", targetKind: "actor" },
  { id: spineBinding, label: "Spine", targetKind: "actor" },
  { id: headBinding, label: "Head", targetKind: "actor" },
  { id: cubeBinding, label: "Cube", targetKind: "actor" },
  { id: keyLightBinding, label: "Key Light", targetKind: "actor" },
  { id: crateBinding, label: "Crate 3", targetKind: "actor" },
  { id: masterAudioBinding, label: "Master", targetKind: "audio-output" },
];

const rows: TimelineRow[] = [
  {
    id: timelineId<"row">("row-robot-group"),
    label: "ROBOT",
    kind: "group",
    depth: 0,
    groupId: robotGroup,
    color: "#7c8cff",
    expanded: true,
  },
  {
    id: rootRow,
    label: "Root Motion",
    kind: "track",
    depth: 1,
    groupId: robotGroup,
    bindingId: robotBinding,
    color: "#7c8cff",
  },
  {
    id: spineRow,
    label: "Spine",
    kind: "track",
    depth: 1,
    groupId: robotGroup,
    bindingId: spineBinding,
    color: "#9b8cff",
  },
  {
    id: headRow,
    label: "Head",
    kind: "track",
    depth: 1,
    groupId: robotGroup,
    bindingId: headBinding,
    color: "#d47cff",
    muted: true,
  },
  {
    id: eventsRow,
    label: "Events & Markers",
    kind: "track",
    depth: 0,
    color: "#ffb454",
  },
  {
    id: cubeRow,
    label: "Cube",
    kind: "track",
    depth: 0,
    bindingId: cubeBinding,
    color: "#57a6ff",
    locked: true,
  },
  {
    id: keyLightRow,
    label: "Key Light",
    kind: "track",
    depth: 0,
    bindingId: keyLightBinding,
    color: "#ffd166",
  },
  {
    id: crateRow,
    label: "Crate 3",
    kind: "track",
    depth: 0,
    bindingId: crateBinding,
    color: "#5fb3a1",
  },
  {
    id: timelineId<"row">("row-audio-group"),
    label: "AUDIO",
    kind: "group",
    depth: 0,
    groupId: audioGroup,
    color: "#55c7a5",
    expanded: true,
  },
  {
    id: audioRow,
    label: "Music",
    kind: "track",
    depth: 1,
    groupId: audioGroup,
    bindingId: masterAudioBinding,
    color: "#55c7a5",
  },
];

const items: TimelineItem[] = [
  {
    kind: "clip",
    id: timelineId<"clip">("clip-root-intro"),
    rowId: rootRow,
    label: "Walk In",
    range: { start: 0.45, end: 4.2 },
    color: "#6677df",
  },
  {
    kind: "clip",
    id: timelineId<"clip">("clip-root-turn"),
    rowId: rootRow,
    label: "Turn",
    range: { start: 4.55, end: 7.1 },
    color: "#7b6ee6",
  },
  {
    kind: "clip",
    id: timelineId<"clip">("clip-spine-main"),
    rowId: spineRow,
    label: "Performance_A",
    range: { start: 0.8, end: 8.8 },
    color: "#8b69d2",
  },
  {
    kind: "clip",
    id: timelineId<"clip">("clip-head"),
    rowId: headRow,
    label: "Look Around",
    range: { start: 1.15, end: 9.35 },
    color: "#b964c5",
  },
  {
    kind: "clip",
    id: timelineId<"clip">("clip-cube"),
    rowId: cubeRow,
    label: "Spin",
    range: { start: 0, end: 11.1 },
    color: "#397ebc",
  },
  {
    kind: "clip",
    id: timelineId<"clip">("clip-crate"),
    rowId: crateRow,
    label: "Drop",
    range: { start: 6, end: 8.4 },
    color: "#3f8f80",
  },
  {
    kind: "marker",
    id: timelineId<"marker">("marker-beat"),
    rowId: eventsRow,
    label: "Beat",
    time: 2.5,
    color: "#ffd166",
  },
  {
    kind: "event-cue",
    id: timelineId<"cue">("event-light"),
    rowId: eventsRow,
    label: "Light Hit",
    eventType: "lighting.trigger",
    time: 5.25,
    color: "#ff7a69",
  },
  {
    kind: "cue",
    id: timelineId<"cue">("cue-note"),
    rowId: eventsRow,
    label: "Review",
    time: 8.15,
    color: "#70d6ff",
  },
  {
    kind: "clip",
    id: timelineId<"clip">("clip-audio"),
    rowId: audioRow,
    label: "song_master.wav",
    range: { start: 0.2, end: 11.7 },
    color: "#3f9f88",
  },
];

const channels: TimelineChannel[] = [
  { id: timelineId<"channel">("channel-root"), rowId: rootRow, label: "Root", valueType: "vector3" },
  { id: timelineId<"channel">("channel-spine"), rowId: spineRow, label: "Spine", valueType: "quaternion" },
  { id: timelineId<"channel">("channel-head"), rowId: headRow, label: "Head", valueType: "quaternion" },
  { id: timelineId<"channel">("channel-key-light"), rowId: keyLightRow, label: "Intensity", valueType: "number" },
];

const keys: TimelineKey[] = [
  ...[0.45, 1.25, 2.1, 3.15, 4.2, 4.55, 5.4, 6.2, 7.1].map((time, index) => ({
    kind: "key" as const,
    id: timelineId<"key">(`key-root-${index}`),
    rowId: rootRow,
    channelId: channels[0].id,
    time,
  })),
  ...[0.8, 1.7, 2.8, 4.1, 5.5, 7.2, 8.8].map((time, index) => ({
    kind: "key" as const,
    id: timelineId<"key">(`key-spine-${index}`),
    rowId: spineRow,
    channelId: channels[1].id,
    time,
  })),
  ...[1.15, 2.35, 3.6, 5.8, 7.4, 9.35].map((time, index) => ({
    kind: "key" as const,
    id: timelineId<"key">(`key-head-${index}`),
    rowId: headRow,
    channelId: channels[2].id,
    time,
  })),
  ...[0.5, 3, 5.25, 9].map((time, index) => ({
    kind: "key" as const,
    id: timelineId<"key">(`key-key-light-${index}`),
    rowId: keyLightRow,
    channelId: channels[3].id,
    time,
  })),
];

function isVisible(query: VisibleTimeQuery, rowId: TimelineRow["id"], time: number): boolean {
  return query.rowIds.includes(rowId) && time >= query.range.start && time < query.range.end;
}

export const fixtureTimelineDataSource: TimelineDataSource = {
  subscribe: () => () => undefined,
  getRevision: () => 1,
  getDomain: () => ({ kind: "seconds" }),
  getRange: () => ({ start: 0, end: 12 }),
  getGroups: () => groups,
  getBindings: () => bindings,
  getRowCount: () => rows.length,
  getRows: ({ start, count }) => rows.slice(start, start + count),
  getItems: (query) =>
    items.filter((item) => {
      if (item.kind === "clip") {
        return (
          query.rowIds.includes(item.rowId) &&
          item.range.start < query.range.end &&
          query.range.start < item.range.end
        );
      }
      return isVisible(query, item.rowId, item.time);
    }),
  getKeys: (query) => keys.filter((key) => isVisible(query, key.rowId, key.time)),
};
