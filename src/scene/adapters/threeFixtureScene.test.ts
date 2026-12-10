import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { DEMO_FIXTURE, DEMO_NODE_RECORDS } from "../fixtures/demoScene";
import type { SceneCommand, SceneProjection } from "../core/projection";
import { buildFixtureScene, createFixtureCanvasContent, effectivelyVisible } from "./threeFixtureScene";

const projection = DEMO_FIXTURE.projection;

function build() {
  return buildFixtureScene(projection.nodes, DEMO_NODE_RECORDS);
}

function selecting(base: SceneProjection, nodeId: string): SceneProjection {
  return { ...base, selectedNodeId: nodeId, selected: DEMO_FIXTURE.details(nodeId) };
}

describe("buildFixtureScene", () => {
  it("creates one Object3D per projection node", () => {
    const scene = build();
    expect(scene.objects.size).toBe(projection.nodes.length);
    for (const node of projection.nodes) expect(scene.objects.get(node.id)?.userData.nodeId).toBe(node.id);
    let tagged = 0;
    scene.root.traverse((object) => {
      if (typeof object.userData.nodeId === "string") tagged += 1;
    });
    expect(tagged).toBe(projection.nodes.length);
  });

  it("preserves the parent/child hierarchy", () => {
    const scene = build();
    for (const node of projection.nodes) {
      const object = scene.objects.get(node.id)!;
      if (node.parent === null) expect(object).toBe(scene.root);
      else expect(object.parent).toBe(scene.objects.get(node.parent));
    }
  });

  it("builds a mesh per shape and a light per light record", () => {
    const scene = build();
    const meshOf = (id: string) => scene.objects.get(id)!.children.find((child) => child instanceof THREE.Mesh) as THREE.Mesh;
    expect(meshOf("cube").geometry).toBeInstanceOf(THREE.BoxGeometry);
    expect(meshOf("sphere-0").geometry).toBeInstanceOf(THREE.SphereGeometry);
    expect(meshOf("ground").geometry).toBeInstanceOf(THREE.PlaneGeometry);
    expect(meshOf("barrel").geometry).toBeInstanceOf(THREE.CylinderGeometry);
    const lightOf = (id: string) => scene.objects.get(id)!.children.find((child) => child instanceof THREE.Light);
    expect(lightOf("key-light")).toBeInstanceOf(THREE.DirectionalLight);
    expect(lightOf("fill-light")).toBeInstanceOf(THREE.PointLight);
    expect(lightOf("rim-spot")).toBeInstanceOf(THREE.SpotLight);
    // "native 3 ~ three pi": the key light keeps the Canvas default key intensity.
    expect((lightOf("key-light") as THREE.Light).intensity).toBeCloseTo(Math.PI);
    expect(lightOf("disabled-light")!.visible).toBe(false);
  });

  it("hides the subtree of a hidden parent, as the projection's visible flags compose", () => {
    const scene = build();
    scene.apply(projection);
    expect(scene.objects.get("group-hidden")!.visible).toBe(false);
    // The child's own flag stays true; three.js composes it with the parent's.
    expect(scene.objects.get("hidden-child-a")!.visible).toBe(true);
    expect(effectivelyVisible(scene.objects.get("hidden-child-a")!)).toBe(false);
    expect(effectivelyVisible(scene.objects.get("crate-3")!)).toBe(true);

    const propsHidden: SceneProjection = {
      ...projection,
      nodes: projection.nodes.map((node) => (node.id === "group-props" ? { ...node, visible: false } : node)),
    };
    scene.apply(propsHidden);
    expect(effectivelyVisible(scene.objects.get("crate-3")!)).toBe(false);
    expect(effectivelyVisible(scene.objects.get("sphere-0")!)).toBe(true);
    scene.apply(projection);
    expect(effectivelyVisible(scene.objects.get("crate-3")!)).toBe(true);
  });

  it("apply writes the selected node's transform and material", () => {
    const scene = build();
    const base = selecting(projection, "sphere-2");
    const selected = base.selected!;
    scene.apply({
      ...base,
      selected: {
        ...selected,
        transform: { translation: [1, 2, 3], rotation: [0, 0, 0, 1], scale: [2, 2, 2] },
        material: { color: [0.25, 0.5, 0.75, 0.4], metallic: 0.3, roughness: 0.6 },
      },
    });
    const object = scene.objects.get("sphere-2")!;
    expect(object.position.toArray()).toEqual([1, 2, 3]);
    expect(object.scale.toArray()).toEqual([2, 2, 2]);
    const material = (object.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(material.color.r).toBeCloseTo(0.25);
    expect(material.color.g).toBeCloseTo(0.5);
    expect(material.color.b).toBeCloseTo(0.75);
    expect(material.metalness).toBeCloseTo(0.3);
    expect(material.roughness).toBeCloseTo(0.6);
    expect(material.opacity).toBeCloseTo(0.4);
    expect(material.transparent).toBe(true);
  });

  it("apply writes the selected light's colour, intensity and enabled flag", () => {
    const scene = build();
    const base = selecting(projection, "fill-light");
    scene.apply({
      ...base,
      selected: { ...base.selected!, light: { ...base.selected!.light!, color: [1, 0, 0, 1], intensity: 6, enabled: false } },
    });
    const light = scene.objects.get("fill-light")!.children.find((child) => child instanceof THREE.PointLight) as THREE.PointLight;
    expect(light.color.r).toBeCloseTo(1);
    expect(light.color.g).toBeCloseTo(0);
    expect(light.intensity).toBeCloseTo(2 * Math.PI);
    expect(light.visible).toBe(false);
  });

  it("targets the gizmo at an editable selection only", () => {
    const scene = build();
    expect(scene.gizmoTarget(selecting(projection, "crate-3"))).toBe(scene.objects.get("crate-3"));
    expect(scene.gizmoTarget(selecting(projection, "ground"))).toBeNull();
    expect(scene.gizmoTarget(selecting(projection, "robot::bone::0"))).toBeNull();
    expect(scene.gizmoTarget({ ...projection, selectedNodeId: null, selected: null })).toBeNull();
  });
});

describe("createFixtureCanvasContent", () => {
  function fakeSource(initial: SceneProjection) {
    let snapshot = initial;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      select: vi.fn(async (_nodeId: string) => {}),
      dispatch: vi.fn(async (_command: SceneCommand) => {}),
      set(next: SceneProjection) {
        snapshot = next;
        listeners.forEach((listener) => listener());
      },
      listenerCount: () => listeners.size,
    };
  }

  it("follows the source, dispatches gizmo moves as setTransform and selects picked meshes", () => {
    const source = fakeSource(selecting(projection, "crate-3"));
    const content = createFixtureCanvasContent(source, DEMO_NODE_RECORDS);
    const crate = content.root.getObjectByProperty("name", "crate-3")!;
    expect(content.gizmoTarget()).toBe(crate);

    const changed = vi.fn();
    content.subscribe(changed);
    source.set(selecting(projection, "ground"));
    expect(changed).toHaveBeenCalled();
    expect(content.gizmoTarget()).toBeNull();

    source.set(selecting(projection, "crate-3"));
    crate.position.set(4, 5, 6);
    content.commitGizmoTransform(crate);
    expect(source.dispatch).toHaveBeenCalledWith({
      type: "setTransform",
      nodeId: "crate-3",
      transform: { translation: [4, 5, 6], rotation: crate.quaternion.toArray(), scale: crate.scale.toArray() },
    });

    const sphereMesh = content.root.getObjectByProperty("name", "sphere-1")!.children[0];
    expect(content.pick([sphereMesh])).toBe(true);
    expect(source.select).toHaveBeenCalledWith("sphere-1");

    content.dispose();
    expect(source.listenerCount()).toBe(0);
  });
});
