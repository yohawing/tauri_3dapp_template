import * as THREE from "three";
import type { CanvasSceneContent } from "../../viewport/canvasBackend";
import type {
  SceneCommand,
  SceneLight,
  SceneMaterial,
  SceneNodeSummary,
  SceneProjection,
  SceneTransform,
} from "../core/projection";
import type { DemoNodeRecord, DemoShape } from "../fixtures/demoScene";

/*
 * Browser Canvas content for the demo fixture (slice S2): builds a three.js
 * tree from the projection nodes plus the fixture's per-node records, and
 * keeps it in sync with later projections. Browser-only; the Tauri Canvas
 * fallback keeps its own clay cube.
 *
 * Each node is a Group carrying the node's local transform; a mesh or light
 * built from the record hangs under it as an untagged child, so hiding a node
 * (Group.visible) hides its subtree exactly as the projection's `visible`
 * flags compose (parent && own, like renderer.rs).
 */

/** Native light units to three.js: the Canvas key light is native 3 at three pi. */
export const NATIVE_TO_THREE_LIGHT = Math.PI / 3;

/** Distance from the node at which a directional light sits, along -direction. */
const DIRECTIONAL_DISTANCE = 10;

/**
 * Unit primitives. The box is the native 1 m cube; the sphere and cylinder
 * use radius 1 (height 2) so the fixture's scales rest on the ground.
 */
function createGeometry(shape: DemoShape): THREE.BufferGeometry {
  switch (shape) {
    case "box":
      return new THREE.BoxGeometry(1, 1, 1);
    case "sphere":
      return new THREE.SphereGeometry(1, 48, 24);
    case "cylinder":
      return new THREE.CylinderGeometry(1, 1, 2, 40);
    case "plane":
      return new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }
}

function applyMaterial(target: THREE.MeshStandardMaterial, material: SceneMaterial): void {
  // Scene colours are linear (see SceneNodeInspector), three's working space.
  target.color.setRGB(material.color[0], material.color[1], material.color[2], THREE.LinearSRGBColorSpace);
  target.metalness = material.metallic;
  target.roughness = material.roughness;
  const alpha = material.color[3];
  const transparent = alpha < 1;
  if (target.transparent !== transparent) target.needsUpdate = true;
  target.transparent = transparent;
  target.opacity = alpha;
  target.depthWrite = !transparent;
}

function createMesh(shape: DemoShape, material: SceneMaterial | undefined): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const target = new THREE.MeshStandardMaterial();
  if (material) applyMaterial(target, material);
  if (shape === "plane") {
    // The ground sits on the reference grid's plane; push it back so the
    // grid lines draw over it instead of z-fighting.
    target.polygonOffset = true;
    target.polygonOffsetFactor = 1;
    target.polygonOffsetUnits = 1;
  }
  return new THREE.Mesh(createGeometry(shape), target);
}

function applyLight(target: THREE.Light, light: SceneLight): void {
  target.color.setRGB(light.color[0], light.color[1], light.color[2], THREE.LinearSRGBColorSpace);
  target.intensity = light.intensity * NATIVE_TO_THREE_LIGHT;
  target.visible = light.enabled;
  if (target instanceof THREE.DirectionalLight && light.direction) {
    const direction = new THREE.Vector3(...light.direction).normalize();
    target.position.copy(direction.multiplyScalar(-DIRECTIONAL_DISTANCE));
  }
  if (target instanceof THREE.PointLight || target instanceof THREE.SpotLight) {
    target.distance = light.attenuationRadius ?? 0;
  }
  if (target instanceof THREE.SpotLight) {
    const outer = light.outerConeAngle ?? Math.PI / 4;
    const inner = Math.min(light.innerConeAngle ?? outer, outer);
    target.angle = outer;
    target.penumbra = outer > 0 ? 1 - inner / outer : 0;
  }
}

function createLight(node: THREE.Object3D, light: SceneLight): THREE.Light {
  let target: THREE.Light;
  if (light.lightType === "directional") {
    const directional = new THREE.DirectionalLight();
    // The target stays at the node's origin, so the light shines along `direction`.
    node.add(directional.target);
    target = directional;
  } else if (light.lightType === "spot") {
    // The fixture gives spots no direction: buildFixtureScene parents the
    // target to the scene root, so they aim at the world origin (the props).
    target = new THREE.SpotLight();
  } else {
    target = new THREE.PointLight();
  }
  applyLight(target, light);
  return target;
}

function applyTransform(object: THREE.Object3D, transform: SceneTransform): void {
  object.position.fromArray(transform.translation);
  object.quaternion.fromArray(transform.rotation);
  object.scale.fromArray(transform.scale);
}

/** `true` when `object` and every ancestor are visible. */
export function effectivelyVisible(object: THREE.Object3D): boolean {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (!current.visible) return false;
  }
  return true;
}

function nodeIdOf(object: THREE.Object3D): string | null {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (typeof current.userData.nodeId === "string") return current.userData.nodeId;
  }
  return null;
}

export interface FixtureScene {
  /** The root node's Group (the projection root). */
  readonly root: THREE.Object3D;
  /** Node id -> its Group. */
  readonly objects: ReadonlyMap<string, THREE.Object3D>;
  /** Every built mesh, for wireframe and picking. */
  readonly meshes: readonly THREE.Mesh[];
  /** Visibility of every node, plus the selected node's transform / material / light. */
  apply(projection: SceneProjection): void;
  /** The Group the gizmo attaches to, or null (nothing selected, or not transform-editable). */
  gizmoTarget(projection: SceneProjection): THREE.Object3D | null;
  dispose(): void;
}

export function buildFixtureScene(
  nodes: readonly SceneNodeSummary[],
  records: ReadonlyMap<string, DemoNodeRecord>,
): FixtureScene {
  const objects = new Map<string, THREE.Object3D>();
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  const lights = new Map<string, THREE.Light>();
  const materials = new Map<string, THREE.MeshStandardMaterial>();

  for (const node of nodes) {
    const object = new THREE.Group();
    object.name = node.id;
    object.userData.nodeId = node.id;
    object.visible = node.visible;
    const record = records.get(node.id);
    if (record) {
      applyTransform(object, record.transform);
      if (record.shape) {
        const mesh = createMesh(record.shape, record.material);
        object.add(mesh);
        meshes.push(mesh);
        materials.set(node.id, mesh.material);
      }
      if (record.light) {
        const light = createLight(object, record.light);
        object.add(light);
        lights.set(node.id, light);
      }
    }
    objects.set(node.id, object);
  }

  let root: THREE.Object3D | null = null;
  for (const node of nodes) {
    const object = objects.get(node.id)!;
    const parent = node.parent === null ? undefined : objects.get(node.parent);
    if (parent) parent.add(object);
    else root ??= object;
  }
  const sceneRoot = root ?? new THREE.Group();

  // Spots aim at the world origin; their target lives at the scene root.
  for (const light of lights.values()) {
    if (light instanceof THREE.SpotLight) sceneRoot.add(light.target);
  }

  function apply(projection: SceneProjection): void {
    for (const node of projection.nodes) {
      const object = objects.get(node.id);
      if (object) object.visible = node.visible;
    }
    const selected = projection.selected;
    if (!selected) return;
    const object = objects.get(selected.id);
    if (!object) return;
    applyTransform(object, selected.transform);
    const material = materials.get(selected.id);
    if (material && selected.material) applyMaterial(material, selected.material);
    const light = lights.get(selected.id);
    if (light && selected.light) applyLight(light, selected.light);
  }

  function gizmoTarget(projection: SceneProjection): THREE.Object3D | null {
    const selected = projection.selected;
    if (!selected || !selected.transformEditable) return null;
    return objects.get(selected.id) ?? null;
  }

  function dispose(): void {
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const light of lights.values()) light.dispose();
  }

  return { root: sceneRoot, objects, meshes, apply, gizmoTarget, dispose };
}

/** The data-source surface the Canvas content needs (SceneProjectionDataSource fits). */
export interface FixtureSceneSource {
  getSnapshot(): SceneProjection;
  subscribe(listener: () => void): () => void;
  select(nodeId: string): Promise<void>;
  dispatch(command: SceneCommand): Promise<void>;
}

/**
 * Canvas content bound to a projection source: follows its snapshots,
 * dispatches gizmo moves as `setTransform` (the Inspector's command path) and
 * selects clicked meshes through `select` (the Outliner's path).
 */
export function createFixtureCanvasContent(
  source: FixtureSceneSource,
  records: ReadonlyMap<string, DemoNodeRecord>,
): CanvasSceneContent {
  const initial = source.getSnapshot();
  const scene = buildFixtureScene(initial.nodes, records);
  let projection = initial;
  scene.apply(projection);
  const listeners = new Set<() => void>();
  const unsubscribe = source.subscribe(() => {
    const next = source.getSnapshot();
    if (next === projection) return;
    projection = next;
    scene.apply(projection);
    listeners.forEach((listener) => listener());
  });

  return {
    root: scene.root,
    meshes: scene.meshes,
    gizmoTarget: () => {
      const target = scene.gizmoTarget(projection);
      return target && effectivelyVisible(target) ? target : null;
    },
    commitGizmoTransform: (object) => {
      const nodeId = nodeIdOf(object);
      if (nodeId === null || nodeId !== projection.selectedNodeId) return;
      void source.dispatch({
        type: "setTransform",
        nodeId,
        transform: {
          translation: object.position.toArray() as SceneTransform["translation"],
          rotation: object.quaternion.toArray() as SceneTransform["rotation"],
          scale: object.scale.toArray() as SceneTransform["scale"],
        },
      });
    },
    pick: (hits) => {
      for (const hit of hits) {
        if (!effectivelyVisible(hit)) continue;
        const nodeId = nodeIdOf(hit);
        if (nodeId === null) continue;
        if (nodeId !== projection.selectedNodeId) void source.select(nodeId);
        return true;
      }
      return false;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose: () => {
      unsubscribe();
      listeners.clear();
      scene.dispose();
    },
  };
}
