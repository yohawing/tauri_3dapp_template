import type {
  SceneCommand,
  SceneLight,
  SceneMaterial,
  SceneNodeKind,
  SceneNodeSummary,
  SceneProjection,
  SceneTransform,
  SelectedSceneNode,
} from "../core/projection";
import type { SceneFixture } from "./sceneFixture";

/*
 * Rich browser demo scene (`http://localhost:1421/` without Tauri). It exists
 * so design-system and interaction checks meet real complexity: a deep tree,
 * long / Japanese / emoji / empty / duplicate labels, a hidden parent with
 * visible children, every light type, read-only transforms, a bone tree, and
 * commands the scene rejects. Pure data: it does not import three.js. Group
 * nodes use kind `scene`, the only non-leaf kind the projection accepts.
 */

/** Geometry hint for the browser Canvas (S2). Not part of the projection schema. */
export type DemoShape = "box" | "sphere" | "plane" | "cylinder";

export interface DemoNodeRecord {
  transform: SceneTransform;
  transformEditable: boolean;
  material?: SceneMaterial;
  light?: SceneLight;
  shape?: DemoShape;
}

const BONE_COUNT = 12;

/** IDs other slices (timeline, Canvas) may rely on. */
export const DEMO_NODE_IDS = {
  cube: "cube",
  keyLight: "key-light",
  fillLight: "fill-light",
  rimSpot: "rim-spot",
  robot: "robot",
  bones: Array.from({ length: BONE_COUNT }, (_, index) => `robot::bone::${index}`),
  crates: Array.from({ length: 8 }, (_, index) => `crate-${index}`),
  ground: "ground",
  materialReject: "locked-material",
  visibilityReject: "locked-visibility",
} as const;

export const DEMO_MATERIAL_REJECT_ERROR = "Material is locked by the imported asset";
export const DEMO_VISIBILITY_REJECT_ERROR = "Visibility is driven by the rig and cannot be toggled";

/** 120 characters, for truncation checks. */
export const DEMO_LONG_LABEL =
  "Extremely long imported mesh name from a deeply nested DCC export, kept to check truncation in every panel".padEnd(120, ".");

const IDENTITY: [number, number, number, number] = [0, 0, 0, 1];
/** 45 degrees about +Y. */
const YAW_45: [number, number, number, number] = [0, 0.38268343, 0, 0.92387953];

function at(
  translation: [number, number, number],
  rotation: [number, number, number, number] = IDENTITY,
  scale: [number, number, number] = [1, 1, 1],
): SceneTransform {
  return { translation, rotation, scale };
}

function material(
  color: [number, number, number, number],
  metallic: number,
  roughness: number,
): SceneMaterial {
  return { color, metallic, roughness };
}

const nodes: SceneNodeSummary[] = [];
const records = new Map<string, DemoNodeRecord>();

function add(
  id: string,
  parent: string | null,
  label: string,
  kind: SceneNodeKind,
  record: DemoNodeRecord,
  visible = true,
): void {
  nodes.push({ id, parent, label, kind, visible });
  records.set(id, record);
}

function group(id: string, parent: string, label: string, visible = true): void {
  add(id, parent, label, "scene", { transform: at([0, 0, 0]), transformEditable: true }, visible);
}

// Root
add("scene", null, "Scene", "scene", { transform: at([0, 0, 0]), transformEditable: false });

// Environment: every light type, a disabled + hidden light, a read-only ground.
group("group-environment", "scene", "Environment");
add("key-light", "group-environment", "Key Light", "light", {
  transform: at([0, 0, 0]),
  transformEditable: false,
  light: {
    lightType: "directional",
    direction: [-0.45, -1, -0.35],
    color: [1, 1, 1, 1],
    intensity: 3,
    radius: 0,
    enabled: true,
    castsShadows: true,
    attenuationRadius: null,
    innerConeAngle: null,
    outerConeAngle: null,
  },
});
add("fill-light", "group-environment", "Fill Light", "light", {
  transform: at([3, 2.5, 2]),
  transformEditable: true,
  light: {
    lightType: "point",
    direction: null,
    color: [0.55, 0.7, 1, 1],
    intensity: 12,
    radius: 0.1,
    enabled: true,
    castsShadows: false,
    attenuationRadius: 12,
    innerConeAngle: null,
    outerConeAngle: null,
  },
});
add("rim-spot", "group-environment", "Rim Spot", "light", {
  transform: at([-2.5, 4, -3], YAW_45),
  transformEditable: true,
  light: {
    lightType: "spot",
    direction: null,
    color: [1, 0.85, 0.6, 1],
    intensity: 40,
    radius: 0.05,
    enabled: true,
    castsShadows: true,
    attenuationRadius: 20,
    innerConeAngle: 0.35,
    outerConeAngle: 0.6,
  },
});
add("disabled-light", "group-environment", "Disabled Light", "light", {
  transform: at([0, 5, 0]),
  transformEditable: true,
  light: {
    lightType: "point",
    direction: null,
    color: [1, 0.2, 0.2, 1],
    intensity: 10,
    radius: 0,
    enabled: false,
    castsShadows: false,
    attenuationRadius: null,
    innerConeAngle: null,
    outerConeAngle: null,
  },
}, false);
add("ground", "group-environment", "Ground", "mesh", {
  transform: at([0, 0, 0], IDENTITY, [20, 1, 20]),
  transformEditable: false,
  material: material([0.035, 0.035, 0.035, 1], 0, 0.9), // dark neutral: the UI is zero-chroma and near-black
  shape: "plane",
});

// Props: Scene > Props > Shelf > Row A > Crate is the deepest prop branch.
group("group-props", "scene", "Props");
add("cube", "group-props", "Cube", "mesh", {
  transform: at([0, 0, 0]),
  transformEditable: true,
  material: material([1, 0.45, 0.1, 1], 0, 0.5),
  shape: "box",
});
group("shelf", "group-props", "Shelf");
group("shelf-row-a", "shelf", "Row A");
for (let index = 0; index < 8; index += 1) {
  add(`crate-${index}`, "shelf-row-a", `Crate ${index}`, "mesh", {
    transform: at([-1.75 + index * 0.5, 1.2, -2], index % 2 === 0 ? IDENTITY : YAW_45, [0.4, 0.4, 0.4]),
    transformEditable: true,
    material: material([0.55, 0.38 + index * 0.02, 0.2, 1], 0, 0.75),
    shape: "box",
  });
}
group("shelf-row-b", "shelf", "Row B");
for (let index = 0; index < 3; index += 1) {
  add(`bottle-${index}`, "shelf-row-b", `Bottle ${index}`, "mesh", {
    transform: at([-0.5 + index * 0.5, 0.6, -2], IDENTITY, [0.15, 0.4, 0.15]),
    transformEditable: true,
    material: material([0.2, 0.5 + index * 0.1, 0.3, 0.6], 0, 0.1),
    shape: "cylinder",
  });
}
add("barrel", "group-props", "Barrel", "mesh", {
  transform: at([2, 0.5, -1], IDENTITY, [0.5, 0.5, 0.5]),
  transformEditable: true,
  material: material([0.4, 0.25, 0.12, 1], 0.2, 0.6),
  shape: "cylinder",
});
add("table", "group-props", "Table", "mesh", {
  transform: at([1, 0.4, 1], YAW_45, [1.2, 0.05, 0.8]),
  transformEditable: true,
  material: material([0.6, 0.45, 0.3, 1], 0, 0.55),
  shape: "box",
});

// Materials: metallic x roughness extremes plus one translucent sphere.
group("group-materials", "scene", "Materials");
const SPHERES: { label: string; metallic: number; roughness: number; alpha: number }[] = [
  { label: "Sphere M0 R0", metallic: 0, roughness: 0, alpha: 1 },
  { label: "Sphere M0 R1", metallic: 0, roughness: 1, alpha: 1 },
  { label: "Sphere M1 R0", metallic: 1, roughness: 0, alpha: 1 },
  { label: "Sphere M1 R1", metallic: 1, roughness: 1, alpha: 1 },
  { label: "Sphere M0.5 R0.35", metallic: 0.5, roughness: 0.35, alpha: 1 },
  { label: "Glass Sphere", metallic: 0, roughness: 0.05, alpha: 0.35 },
];
SPHERES.forEach((sphere, index) => {
  add(`sphere-${index}`, "group-materials", sphere.label, "mesh", {
    transform: at([-2.5 + index, 0.5, 2], IDENTITY, [0.45, 0.45, 0.45]),
    transformEditable: true,
    material: material([0.85, 0.82, 0.78, sphere.alpha], sphere.metallic, sphere.roughness),
    shape: "sphere",
  });
});

// Characters: a mesh with a read-only humanoid bone tree.
group("group-characters", "scene", "Characters");
add("robot", "group-characters", "Robot", "mesh", {
  transform: at([-3, 0, 0]),
  transformEditable: true,
  material: material([0.7, 0.72, 0.75, 1], 0.8, 0.3),
  shape: "box",
});
/** Parent bone index (-1 = the robot mesh) and label, in bone-index order. */
const BONES: [number, string][] = [
  [-1, "Hips"],
  [0, "Spine"],
  [1, "Chest"],
  [2, "Neck"],
  [3, "Head"],
  [2, "Upper Arm L"],
  [5, "Forearm L"],
  [2, "Upper Arm R"],
  [7, "Forearm R"],
  [0, "Thigh L"],
  [0, "Thigh R"],
  [4, "Head Top"],
];
BONES.forEach(([parent, label], index) => {
  const parentId = parent < 0 ? "robot" : `robot::bone::${parent}`;
  add(`robot::bone::${index}`, parentId, label, "bone", {
    transform: at([0, parent < 0 ? 1 : 0.25, 0]),
    transformEditable: false,
  });
});

// Names: truncation, scripts, emoji, empty and duplicate labels.
group("group-names", "scene", "Names");
const NAMED_MESH = { transform: at([0, 0, 4]), transformEditable: true, material: material([0.5, 0.5, 0.9, 1], 0, 0.5), shape: "box" } as const;
add("name-long", "group-names", DEMO_LONG_LABEL, "mesh", { ...NAMED_MESH });
add("name-japanese", "group-names", "日本語の名前のメッシュ（左腕用プロップ）", "mesh", { ...NAMED_MESH });
add("name-emoji", "group-names", "🚀 Rocket 🌟✨ Launch Pad", "mesh", { ...NAMED_MESH });
add("name-empty", "group-names", "", "mesh", { ...NAMED_MESH });
for (let index = 0; index < 3; index += 1) {
  add(`name-duplicate-${index}`, "group-names", "Duplicate", "mesh", { ...NAMED_MESH });
}

// Hidden: a hidden parent whose children are themselves visible.
group("group-hidden", "scene", "Hidden", false);
add("hidden-child-a", "group-hidden", "Visible Child A", "mesh", { ...NAMED_MESH, transform: at([2, 0.5, 4]) });
add("hidden-child-b", "group-hidden", "Visible Child B", "mesh", { ...NAMED_MESH, transform: at([3, 0.5, 4]) });
add("hidden-child-c", "group-hidden", "Hidden Child", "mesh", { ...NAMED_MESH, transform: at([4, 0.5, 4]) }, false);

// Locked: nodes the scene refuses to edit.
group("group-locked", "scene", "Locked");
add("locked-material", "group-locked", "Locked Material", "mesh", {
  transform: at([-2, 0.5, -4]),
  transformEditable: true,
  material: material([0.9, 0.3, 0.3, 1], 0, 0.4),
  shape: "sphere",
});
add("locked-visibility", "group-locked", "Locked Visibility", "mesh", {
  transform: at([0, 0.5, -4]),
  transformEditable: true,
  material: material([0.3, 0.3, 0.9, 1], 0, 0.4),
  shape: "box",
});
add("locked-transform", "group-locked", "Locked Transform", "mesh", {
  transform: at([2, 0.5, -4], YAW_45),
  transformEditable: false,
  material: material([0.3, 0.9, 0.3, 1], 0, 0.4),
  shape: "cylinder",
});

/** Per-node records, including the S2 shape hint. */
export const DEMO_NODE_RECORDS: ReadonlyMap<string, DemoNodeRecord> = records;

function demoDetails(nodeId: string): SelectedSceneNode | null {
  const record = records.get(nodeId);
  if (!record) return null;
  return {
    id: nodeId,
    transform: record.transform,
    transformEditable: record.transformEditable,
    material: record.material ?? null,
    light: record.light ?? null,
  };
}

function demoReject(command: SceneCommand): string | null {
  if (
    command.nodeId === DEMO_NODE_IDS.materialReject &&
    (command.type === "setBaseColor" || command.type === "setMetallic" || command.type === "setRoughness")
  ) return DEMO_MATERIAL_REJECT_ERROR;
  if (command.nodeId === DEMO_NODE_IDS.visibilityReject && command.type === "setVisibility") {
    return DEMO_VISIBILITY_REJECT_ERROR;
  }
  return null;
}

const projection: SceneProjection = {
  epoch: 1,
  revision: 1,
  selectedNodeId: DEMO_NODE_IDS.cube,
  nodes,
  selected: demoDetails(DEMO_NODE_IDS.cube),
  lastProcessedSequence: 0,
  commandResults: [],
};

export const DEMO_FIXTURE: SceneFixture = {
  projection,
  details: demoDetails,
  reject: demoReject,
};

/**
 * Opening orbit camera for the demo scene in the browser Canvas. The app's
 * default (distance 4) frames the 1m built-in cube; the demo spreads props,
 * spheres and a robot over the 20m ground, so it opens further out.
 * Same shape as the viewport's CameraState (target, yaw, pitch in radians).
 */
export const DEMO_CAMERA = {
  target: [0, 0.6, 0] as [number, number, number],
  yaw: -0.6,
  pitch: 0.42,
  distance: 13,
};
