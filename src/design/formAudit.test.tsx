// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { InspectorView } from "../panels/InspectorView";
import { SceneNodeInspector } from "../panels/SceneNodeInspector";
import { ThreeObjectInspector } from "../panels/ThreeObjectInspector";
import type { SelectedSceneNode } from "../scene/core/projection";
import { DEFAULT_SETTINGS } from "../settings/model";
import { SettingsModal } from "../settings/SettingsModal";
import { ViewportHost } from "../viewport/ViewportHost";
import { auditForm, type FormViolation } from "./formAudit";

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
  await act(async () => root.render(<I18nProvider locale={locale}>{node}</I18nProvider>));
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

/** Readable form of the violations, so a failure names the rule and control. */
const report = (violations: FormViolation[]) => violations.map((violation) => `${violation.rule}: ${violation.message}`);

/** The audit must have something to check: at least one surface and row. */
function expectCleanSurface(scope: ParentNode = document): void {
  expect(scope.querySelector("[data-form-surface]")).not.toBeNull();
  expect(scope.querySelector("[data-field-row]")).not.toBeNull();
  expect(report(auditForm(scope))).toEqual([]);
}

const CUBE: SelectedSceneNode = {
  id: "cube",
  transform: { translation: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  transformEditable: true,
  material: { color: [0.5, 0.5, 0.5, 1], metallic: 0, roughness: 0.5 },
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

describe("form audit over the shell's form surfaces", () => {
  const popovers = [
    ["camera", "Camera settings: ", "Camera settings"],
    ["lighting", "Lighting settings: ", "Lighting settings"],
    ["environment", "Environment settings: ", "Environment settings"],
    ["display", "Display options", "Display options"],
  ] as const;

  it.each(popovers)("passes in the %s popover", async (_name, trigger, popupLabel) => {
    await render(<ViewportHost mode="native" />);
    const button = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find(
      (element) => element.getAttribute("aria-label")!.startsWith(trigger),
    );
    await click(button!);
    const popup = document.querySelector(`[aria-label="${popupLabel}"][data-viewport-ui]`);
    expect(popup).not.toBeNull();
    expectCleanSurface(popup!);
  });

  it("passes with the lighting and camera panels torn off", async () => {
    await render(<ViewportHost mode="native" />);
    const open = async (prefix: string, detach: string) => {
      const button = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find(
        (element) => element.getAttribute("aria-label")!.startsWith(prefix),
      );
      await click(button!);
      await click(document.querySelector(`[aria-label="${detach}"]`)!);
    };
    await open("Lighting settings: ", "Detach Lighting");
    await open("Camera settings: ", "Detach Camera");
    const panels = [...document.querySelectorAll("[data-tear-off-panel]")];
    expect(panels.map((panel) => panel.getAttribute("aria-label"))).toEqual(["Lighting settings", "Camera settings"]);
    for (const panel of panels) expectCleanSurface(panel);
    await click(document.querySelector('[aria-label="Close Lighting"]')!);
    await click(document.querySelector('[aria-label="Close Camera"]')!);
    expect(document.querySelector("[data-tear-off-panel]")).toBeNull();
  });

  it("passes in the lighting popover in Japanese with every row enabled", async () => {
    await render(
      <ViewportHost
        mode="native"
        lighting={{
          exposure: 1,
          tonemap: "aces",
          ambientIntensity: 0.3,
          ambientColor: "#ffffff",
          shadowsEnabled: true,
          shadowResolution: 2048,
          shadowSoftness: 1,
          backgroundMode: "solid",
          backgroundColor: "#202020",
        }}
      />,
      "ja",
    );
    const button = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find(
      (element) => element.getAttribute("aria-label")!.startsWith("ライティングの設定"),
    );
    await click(button!);
    const popup = document.querySelector('[aria-label="ライティングの設定"][data-viewport-ui]');
    expect(popup).not.toBeNull();
    expectCleanSurface(popup!);
  });

  it("passes in the Inspector for a mesh with a material, a light and the scene root", async () => {
    await render(
      <InspectorView summary={{ id: "cube", parent: null, label: "Cube", kind: "mesh", visible: true }}>
        <SceneNodeInspector selected={CUBE} materialError="Material is shared" onCommand={vi.fn()} />
      </InspectorView>,
    );
    expectCleanSurface(container);

    await render(<SceneNodeInspector selected={SUN} onCommand={vi.fn()} />);
    expectCleanSurface(container);

    const material = new THREE.MeshStandardMaterial();
    await render(<ThreeObjectInspector object={new THREE.Mesh(new THREE.BufferGeometry(), material)} />);
    expectCleanSurface(container);

    await render(<ThreeObjectInspector object={new THREE.DirectionalLight()} />);
    expectCleanSurface(container);

    await render(<ThreeObjectInspector object={new THREE.Scene()} />);
    expectCleanSurface(container);
  });

  it.each(["en", "ja"] as const)("passes in every settings category (%s)", async (locale) => {
    await render(<SettingsModal open settings={DEFAULT_SETTINGS} onChange={vi.fn()} onClose={vi.fn()} />, locale);
    const tabs = [...document.querySelectorAll<HTMLElement>("[role='tab']")];
    expect(tabs.length).toBeGreaterThan(1);
    for (const tab of tabs) {
      await click(tab);
      expectCleanSurface(document.querySelector("[role='dialog']")!);
    }
  });
});

describe("auditForm rules", () => {
  function dom(html: string): HTMLElement {
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);
    return host;
  }

  const row = (control: string, label = "Exposure", reset = 'data-field-reset-none="fixture"') =>
    `<div data-field-row ${reset} role="group" aria-labelledby="l"><span id="l" data-field-label>${label}</span><div data-field-value>${control}</div></div>`;

  it("accepts a row whose control is named by the label cell", () => {
    const host = dom(`<div data-form-surface>${row('<input aria-labelledby="l">')}</div>`);
    expect(auditForm(host)).toEqual([]);
  });

  it("accepts <label for> as the label cell", () => {
    const host = dom(
      `<div data-form-surface><div data-field-row data-field-reset><label id="l" for="i" data-field-label>Exposure</label><input id="i"></div></div>`,
    );
    expect(auditForm(host)).toEqual([]);
  });

  it("(a) flags a control outside a field row", () => {
    const host = dom(`<div data-form-surface><input aria-label="Exposure"></div>`);
    expect(auditForm(host).map((violation) => violation.rule)).toEqual(["outside-row"]);
  });

  it("(b) flags a row with two controls", () => {
    const host = dom(
      `<div data-form-surface>${row('<input aria-labelledby="l"><input type="checkbox" role="switch" aria-labelledby="l">')}</div>`,
    );
    expect(auditForm(host).map((violation) => violation.rule)).toEqual(["multiple-controls"]);
  });

  it("(b) counts a composite's parts as one control", () => {
    const host = dom(
      `<div data-form-surface>${row('<div class="color-field" role="group" aria-labelledby="l"><button>swatch</button><input class="color-field__hex"></div>')}</div>`,
    );
    expect(auditForm(host)).toEqual([]);
  });

  it("(c) flags a control named by aria-label alone", () => {
    const host = dom(`<div data-form-surface>${row('<input aria-label="Exposure">')}</div>`);
    expect(auditForm(host).map((violation) => violation.rule)).toEqual(["unlabelled"]);
  });

  it("(d) flags a control that draws its own caption", () => {
    const host = dom(
      `<div data-form-surface>${row('<label class="toggle"><input type="checkbox" role="switch" aria-labelledby="l"><span class="toggle__label">Shadows</span></label>', "Shadows")}</div>`,
    );
    expect(auditForm(host).map((violation) => violation.rule)).toEqual(["caption"]);
  });

  it("(d) allows units and axis letters", () => {
    const host = dom(
      `<div data-form-surface>${row('<div class="axis-field" role="group" aria-labelledby="l"><div class="scrub-field"><span class="scrub-field__key">X</span><input><span class="scrub-field__unit">m</span></div></div>', "Position")}</div>`,
    );
    expect(auditForm(host)).toEqual([]);
  });

  it("skips an exempt subtree with a reason and flags one without", () => {
    const exempt = dom(`<div data-form-surface><div data-form-exempt="search box"><input aria-label="Search"></div></div>`);
    expect(auditForm(exempt)).toEqual([]);
    const bare = dom(`<div data-form-surface><div data-form-exempt=""><input aria-label="Search"></div></div>`);
    expect(auditForm(bare).map((violation) => violation.rule)).toEqual(["exempt-without-reason"]);
  });

  const ARROW = '<button type="button" data-field-reset-button aria-label="Reset Exposure to default"></button>';
  const arrowRow = (attributes: string, arrow: boolean) =>
    `<div data-field-row ${attributes}><span class="property-row__head"><span id="l" data-field-label>Exposure</span>${arrow ? ARROW : ""}</span><div data-field-value><input aria-labelledby="l"></div></div>`;
  const rules = (html: string) => auditForm(dom(`<div data-form-surface>${html}</div>`)).map((violation) => violation.rule);

  it("(e) flags a row that declares no default and no reason", () => {
    expect(rules(row('<input aria-labelledby="l">', "Exposure", ""))).toEqual(["reset-undeclared"]);
    expect(rules(row('<input aria-labelledby="l">', "Exposure", 'data-field-reset-none=" "'))).toEqual(["reset-undeclared"]);
  });

  it("(f) flags a dirty row without its reset arrow, unless it is disabled", () => {
    expect(rules(arrowRow("data-field-reset data-field-dirty", false))).toEqual(["reset-missing"]);
    expect(rules(arrowRow("data-field-reset data-field-dirty", true))).toEqual([]);
    expect(rules(arrowRow("data-field-reset data-field-dirty data-disabled", false))).toEqual([]);
  });

  it("(g) flags an arrow on a row at its default, without a default, or disabled", () => {
    expect(rules(arrowRow("data-field-reset", false))).toEqual([]);
    expect(rules(arrowRow("data-field-reset", true))).toEqual(["reset-stale"]);
    expect(rules(arrowRow('data-field-reset-none="read-only" data-field-dirty', true))).toEqual(["reset-stale"]);
    expect(rules(arrowRow("data-field-reset data-field-dirty data-disabled", true))).toEqual(["reset-stale"]);
  });

  it("ignores controls outside form surfaces", () => {
    const host = dom(`<div><input aria-label="Search"></div>`);
    expect(auditForm(host)).toEqual([]);
  });
});
