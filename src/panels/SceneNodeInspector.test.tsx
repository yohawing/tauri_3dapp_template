// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, messagesFor } from "../i18n";
import type { SceneCommand, SelectedSceneNode } from "../scene/core/projection";
import { InspectorView } from "./InspectorView";
import { SceneNodeInspector, hexToSceneColor, sceneColorToHex, sceneNodeGroups } from "./SceneNodeInspector";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

// The renderer's default cube: DEFAULT_CUBE_HEX (clay) decoded by `ds_color`
// in src-tauri/src/renderer.rs, i.e. each 8-bit channel / 255, then powf(2.2),
// stored as f32 on the wire.
const CLAY_BYTES = [0xb9, 0xc2, 0xbd] as const;
const CLAY_HEX = ["#", ...CLAY_BYTES.map((byte) => byte.toString(16))].join("");
const dsColor = (bytes: readonly number[], alpha: number): [number, number, number, number] => [
  Math.fround(Math.pow(bytes[0] / 255, 2.2)),
  Math.fround(Math.pow(bytes[1] / 255, 2.2)),
  Math.fround(Math.pow(bytes[2] / 255, 2.2)),
  alpha,
];

const CUBE: SelectedSceneNode = {
  id: "cube",
  transform: { translation: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  transformEditable: true,
  material: { color: dsColor(CLAY_BYTES, 1), metallic: 0, roughness: 0.5 },
  light: null,
};

const SUN: SelectedSceneNode = {
  id: "sun",
  transform: { translation: [0, 4, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  transformEditable: false,
  material: null,
  light: {
    lightType: "directional",
    direction: [0, -1, 0],
    color: [1, 1, 1, 1],
    intensity: 2,
    radius: 0,
    enabled: true,
    castsShadows: true,
    attenuationRadius: null,
    innerConeAngle: null,
    outerConeAngle: null,
  },
};

const en = messagesFor("inspector", "en");
const ja = messagesFor("inspector", "ja");

describe("scene colour boundary (gamma 2.2, Native/kiss3d)", () => {
  it("shows the default clay cube as its design hex", () => {
    expect(sceneColorToHex(CUBE.material!.color)).toBe(CLAY_HEX);
  });

  it("sends linear channels that the tonemap encodes back to the same hex", () => {
    const linear = hexToSceneColor(CLAY_HEX, 0.5);
    expect(linear[3]).toBe(0.5);
    linear.slice(0, 3).forEach((channel, index) => {
      expect(channel).toBeCloseTo(Math.pow(CLAY_BYTES[index] / 255, 2.2), 6);
    });
    expect(sceneColorToHex(linear.map(Math.fround))).toBe(CLAY_HEX);
  });

  it("is the plain 2.2 curve, not piecewise sRGB", () => {
    // renderer.rs asserts ds_color(0x808080).r ~= 0.2195; the sRGB curve gives ~0.2159.
    expect(hexToSceneColor(["#", "80".repeat(3)].join(""), 1)[0]).toBeCloseTo(0.2195, 3);
  });
});

describe("sceneNodeGroups", () => {
  it("maps a mesh to Transform and Material with metres, Euler and scalar fields", () => {
    const groups = sceneNodeGroups(CUBE, en, vi.fn(), "Material is shared");
    expect(groups.map((group) => group.title)).toEqual(["Transform", "Material"]);
    expect(groups[0].fields.map((field) => [field.key, field.kind])).toEqual([
      ["position", "vector3"],
      ["rotation", "euler"],
      ["scale", "vector3"],
    ]);
    expect(groups[0].fields[0]).toMatchObject({ unit: "m" });
    expect(groups[1].error).toBe("Material is shared");
    expect(groups[1].fields.map((field) => [field.key, field.kind])).toEqual([
      ["color", "color"],
      ["metallic", "scalar"],
      ["roughness", "scalar"],
    ]);
  });

  it("hands each group its latest refused sequence so held edits snap back on refusal", () => {
    const groups = sceneNodeGroups(CUBE, en, vi.fn(), undefined, { transform: 7, material: 9 });
    expect(groups.map((group) => [group.id, group.rejectedSequence])).toEqual([
      ["transform", 7],
      ["material", 9],
    ]);
  });

  it("maps a light's type, colour, intensity, direction and toggles; a locked transform is read-only", () => {
    const groups = sceneNodeGroups(SUN, en, vi.fn());
    expect(groups.map((group) => group.id)).toEqual(["transform", "light"]);
    expect(groups[1].fields.map((field) => [field.key, field.kind])).toEqual([
      ["type", "text"],
      ["color", "color"],
      ["intensity", "scalar"],
      ["direction", "vector3"],
      ["enabled", "boolean"],
      ["castShadows", "boolean"],
    ]);
    expect(groups[1].fields[0]).toMatchObject({ value: "Directional" });
    groups[0].fields.forEach((field) => expect("onChange" in field ? field.onChange : undefined).toBeUndefined());
  });

  it("turns edits into scene commands and drops ones Native would refuse", () => {
    const dispatch = vi.fn<(command: SceneCommand) => void>();
    const [transform, material] = sceneNodeGroups(CUBE, en, dispatch);
    const onChange = (group: typeof transform, key: string) =>
      (group.fields.find((field) => field.key === key) as { onChange: (value: unknown) => void }).onChange;

    onChange(transform, "position")([1, 2, 3]);
    onChange(transform, "scale")([1, 0, 1]);
    onChange(material, "color")(CLAY_HEX);
    onChange(material, "roughness")(0.25);

    expect(dispatch.mock.calls.map(([command]) => command.type)).toEqual(["setTransform", "setBaseColor", "setRoughness"]);
    expect(dispatch.mock.calls[0][0]).toMatchObject({
      transform: { translation: [1, 2, 3], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    });
    const color = (dispatch.mock.calls[1][0] as Extract<SceneCommand, { type: "setBaseColor" }>).color;
    expect(sceneColorToHex(color)).toBe(CLAY_HEX);
  });
});

describe("Inspector render (no Tweakpane)", () => {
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

  const titles = () => [...container.querySelectorAll(".property-section__title")].map((node) => node.textContent);

  it("renders property sections for a fixture selection", async () => {
    await act(async () => root.render(
      <InspectorView summary={{ id: "cube", parent: null, label: "Cube", kind: "mesh", visible: true }}>
        <SceneNodeInspector selected={CUBE} materialError="Material is shared" onCommand={vi.fn()} />
      </InspectorView>,
    ));
    expect(titles()).toEqual(["Transform", "Material"]);
    expect(container.querySelector("[class*='tp-']")).toBeNull();
    expect((container.querySelector(".color-field__hex") as HTMLInputElement).value).toBe(CLAY_HEX);
    expect(container.querySelector(".property-section__error")?.textContent).toBe("Material is shared");
    expect(container.querySelector(".inspector-selection__label")?.textContent).toBe("Cube");
  });

  it("uses the Japanese dictionary and the empty state", async () => {
    await act(async () => root.render(
      <I18nProvider locale="ja">
        <InspectorView summary={undefined} />
      </I18nProvider>,
    ));
    expect(container.querySelector(".inspector-empty")?.textContent).toBe(ja.noSelection);

    await act(async () => root.render(
      <I18nProvider locale="ja">
        <SceneNodeInspector selected={SUN} onCommand={vi.fn()} />
      </I18nProvider>,
    ));
    expect(titles()).toEqual([ja.transform, ja.light]);
  });
});
