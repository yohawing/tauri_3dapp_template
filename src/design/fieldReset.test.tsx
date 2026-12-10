// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { SceneNodeInspector } from "../panels/SceneNodeInspector";
import { ThreeObjectInspector } from "../panels/ThreeObjectInspector";
import type { SceneCommand, SelectedSceneNode } from "../scene/core/projection";
import { DEFAULT_SETTINGS, type Settings, type ViewportLightingSettings } from "../settings/model";
import { SettingsModal } from "../settings/SettingsModal";
import { FieldResetTextProvider } from "../shell/FieldResetTextProvider";
import { ViewportHost } from "../viewport/ViewportHost";
import { auditForm } from "./formAudit";

/*
 * The reset arrow on every form surface: edit a field away from its default
 * through its control, see the arrow (named "Reset {label} to default"),
 * click it, and the value is the default again, the arrow is gone, focus is
 * on the control, and the form audit stays clean throughout.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  if (!("PointerEvent" in globalThis)) {
    (globalThis as { PointerEvent?: unknown }).PointerEvent = class extends MouseEvent {};
  }
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function render(node: ReactNode, locale: "en" | "ja" = "en"): Promise<void> {
  await act(async () =>
    root.render(
      <I18nProvider locale={locale}>
        <FieldResetTextProvider>{node}</FieldResetTextProvider>
      </I18nProvider>,
    ),
  );
  await settle();
}

async function click(target: Element): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
  await settle();
}

function rowOf(scope: ParentNode, label: string): HTMLElement {
  const row = [...scope.querySelectorAll<HTMLElement>("[data-field-row]")].find(
    (candidate) => candidate.querySelector("[data-field-label]")?.textContent === label,
  );
  if (!row) throw new Error(`no row "${label}"`);
  return row;
}

const arrowOf = (row: HTMLElement) => row.querySelector<HTMLButtonElement>("[data-field-reset-button]");
const switchOf = (row: HTMLElement) => row.querySelector<HTMLInputElement>("[role='switch']")!;
const audit = (scope: ParentNode) => auditForm(scope).map((violation) => `${violation.rule}: ${violation.message}`);

/**
 * The round trip on one toggle row: it starts at its default (no arrow),
 * a click moves it off, the arrow appears, the arrow restores it.
 */
async function roundTrip(scope: () => ParentNode, label: string, read: () => boolean, defaultValue: boolean, resetName: string) {
  expect(read()).toBe(defaultValue);
  expect(arrowOf(rowOf(scope(), label))).toBeNull();
  expect(rowOf(scope(), label).hasAttribute("data-field-reset")).toBe(true);

  await click(switchOf(rowOf(scope(), label)));
  expect(read()).toBe(!defaultValue);
  const arrow = arrowOf(rowOf(scope(), label));
  expect(arrow?.getAttribute("aria-label")).toBe(resetName);
  expect(audit(scope())).toEqual([]);

  await click(arrow!);
  expect(read()).toBe(defaultValue);
  expect(arrowOf(rowOf(scope(), label))).toBeNull();
  expect(document.activeElement).toBe(switchOf(rowOf(scope(), label)));
  expect(audit(scope())).toEqual([]);
}

describe("reset to default on every form surface", () => {
  it("viewport popover (lighting, en): shadows off, then reset", async () => {
    let lighting: ViewportLightingSettings = DEFAULT_SETTINGS.viewport.lighting;
    function Host() {
      const [value, setValue] = useState(lighting);
      lighting = value;
      return <ViewportHost mode="native" lighting={value} onLightingSettingsChange={(patch) => setValue((current) => ({ ...current, ...patch }))} />;
    }
    await render(<Host />);
    const trigger = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find((element) =>
      element.getAttribute("aria-label")!.startsWith("Lighting settings: "),
    );
    await click(trigger!);
    const popup = () => document.querySelector('[aria-label="Lighting settings"][data-viewport-ui]')!;
    await roundTrip(popup, "Enabled", () => lighting.shadowsEnabled, true, "Reset Enabled to default");
  });

  it("viewport popover (camera): FOV 60, reset lands focus on the checked 45 degree segment", async () => {
    let fov = DEFAULT_SETTINGS.viewport.fov;
    function Host() {
      const [value, setValue] = useState(fov);
      fov = value;
      return <ViewportHost mode="native" fov={value} onCameraSettingsChange={(patch) => patch.fov !== undefined && setValue(patch.fov)} />;
    }
    await render(<Host />);
    const trigger = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find((element) =>
      element.getAttribute("aria-label")!.startsWith("Camera settings: "),
    );
    await click(trigger!);
    const popup = () => document.querySelector('[aria-label="Camera settings"][data-viewport-ui]')!;
    const segment = (text: string) => [...rowOf(popup(), "FOV").querySelectorAll<HTMLElement>("[role='radio']")].find((radio) => radio.textContent === text)!;
    await click(segment("60°"));
    expect(fov).toBe(60);
    await click(arrowOf(rowOf(popup(), "FOV"))!);
    expect(fov).toBe(DEFAULT_SETTINGS.viewport.fov);
    expect(arrowOf(rowOf(popup(), "FOV"))).toBeNull();
    expect(document.activeElement).toBe(segment("45°"));
    expect(audit(popup())).toEqual([]);
  });

  it("viewport popover (display, ja): grid off, then reset", async () => {
    let showGrid = DEFAULT_SETTINGS.viewport.showGrid;
    function Host() {
      const [value, setValue] = useState(showGrid);
      showGrid = value;
      return <ViewportHost mode="native" showGrid={value} onDisplaySettingsChange={(patch) => patch.showGrid !== undefined && setValue(patch.showGrid)} />;
    }
    await render(<Host />, "ja");
    const trigger = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find((element) =>
      element.getAttribute("aria-label") === "表示オプション",
    );
    await click(trigger!);
    const popup = () => document.querySelector('[aria-label="表示オプション"][data-viewport-ui]')!;
    await roundTrip(popup, "グリッド", () => showGrid, true, "グリッドをデフォルトに戻す");
  });

  it("settings dialog: show grid off, then reset (per row, beside Restore defaults)", async () => {
    let settings: Settings = DEFAULT_SETTINGS;
    function Host() {
      const [value, setValue] = useState(settings);
      settings = value;
      return <SettingsModal open settings={value} onChange={setValue} onClose={vi.fn()} />;
    }
    await render(<Host />);
    const viewportTab = [...document.querySelectorAll<HTMLElement>("[role='tab']")].find((tab) => tab.textContent?.includes("Viewport"));
    await click(viewportTab!);
    const dialog = () => document.querySelector("[role='dialog']")!;
    await roundTrip(dialog, "Grid", () => settings.viewport.showGrid, true, "Reset Grid to default");
    expect(dialog().textContent).toContain("Restore defaults");
  });

  it("Inspector (three.js reflector): visible off, then reset to Object3D's own default", async () => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    await render(<ThreeObjectInspector object={mesh} />);
    await roundTrip(() => container, "Visible", () => mesh.visible, true, "Reset Visible to default");
  });

  it("Inspector (Native): key light disabled, then reset through a SceneCommand", async () => {
    const commands: SceneCommand[] = [];
    let enabled = true;
    function Host() {
      const [selected, setSelected] = useState<SelectedSceneNode>({
        id: "key-light",
        transform: { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        transformEditable: false,
        material: null,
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
      enabled = selected.light!.enabled;
      return (
        <SceneNodeInspector
          selected={selected}
          onCommand={(command) => {
            commands.push(command);
            if (command.type === "setLightEnabled") {
              setSelected((current) => ({ ...current, light: { ...current.light!, enabled: command.enabled } }));
            }
          }}
        />
      );
    }
    await render(<Host />);
    await roundTrip(() => container, "Enabled", () => enabled, true, "Reset Enabled to default");
    expect(commands.map((command) => command.type === "setLightEnabled" && command.enabled)).toEqual([false, true]);
    // The key light's other rows are at their renderer defaults: no arrows.
    expect(container.querySelectorAll("[data-field-reset-button]")).toHaveLength(0);
  });
});
