// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { messagesFor } from "../i18n";
import { reflectThreeObject } from "../scene/adapters/threeObjectReflector";
import { ThreeObjectInspector, threeObjectGroups } from "./ThreeObjectInspector";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const en = messagesFor("inspector", "en");
const HEX = ["#", "123456"].join("");

describe("threeObjectGroups", () => {
  it("maps reflected bindings to property fields with translated labels", () => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    mesh.rotation.set(0, Math.PI / 2, 0);
    const groups = threeObjectGroups(reflectThreeObject(mesh).groups, en, vi.fn());

    expect(groups.map((group) => group.title)).toEqual(["Object", "Transform", "Material"]);
    const transform = groups[1].fields;
    expect(transform.map((field) => field.label)).toEqual(["Position", "Rotation", "Scale"]);
    expect(transform[0]).toMatchObject({ kind: "vector3", unit: "m" });
    expect(transform[1]).toMatchObject({ kind: "vector3", unit: "°" });
    expect((transform[1] as { value: readonly number[] }).value[1]).toBeCloseTo(90, 9);
    expect(groups[2].fields.map((field) => [field.label, field.kind])).toEqual([
      ["Color", "color"],
      ["Opacity", "scalar"],
      ["Wireframe", "boolean"],
      ["Metallic", "scalar"],
      ["Roughness", "scalar"],
    ]);
  });

  it("writes rotation back in radians", () => {
    const object = new THREE.Object3D();
    const write = vi.fn();
    const groups = threeObjectGroups(reflectThreeObject(object).groups, en, write);
    const rotation = groups[1].fields[1] as { onChange: (value: [number, number, number]) => void };

    rotation.onChange([0, 180, 0]);

    expect(write.mock.calls[0][1]).toEqual({ x: 0, y: Math.PI, z: 0 });
  });
});

describe("ThreeObjectInspector", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("renders sections without Tweakpane and shows the colour as sRGB hex", async () => {
    const material = new THREE.MeshStandardMaterial();
    material.color.set(HEX);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);

    await act(async () => root.render(<ThreeObjectInspector object={mesh} />));

    const titles = [...container.querySelectorAll(".property-section__title")].map((node) => node.textContent);
    expect(titles).toEqual(["Object", "Transform", "Material"]);
    expect(container.querySelector("[class*='tp-']")).toBeNull();
    expect((container.querySelector(".color-field__hex") as HTMLInputElement).value).toBe(HEX);
  });

  it("writes an edited hex back to the object and notifies", async () => {
    const light = new THREE.PointLight();
    const onChange = vi.fn();
    await act(async () => root.render(<ThreeObjectInspector object={light} onChange={onChange} />));

    const hex = container.querySelector(".color-field__hex") as HTMLInputElement;
    await act(async () => {
      hex.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(hex, HEX);
      hex.dispatchEvent(new Event("input", { bubbles: true }));
      hex.blur();
    });

    expect(light.color.getHexString()).toBe(HEX.slice(1));
    expect(onChange).toHaveBeenCalledOnce();
  });
});
