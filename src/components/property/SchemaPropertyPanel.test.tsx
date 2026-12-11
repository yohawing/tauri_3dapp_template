// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SchemaPropertyPanel } from "./SchemaPropertyPanel";
import type { PropertyField, PropertyGroup } from "./schema";

// ---------- the type layer: every field declares its reset ----------
// Checked by `tsc -b` (tests are part of the build).
function typeLevelCases(): PropertyField[] {
  return [
    // @ts-expect-error a field without a default (or { none }) does not compile
    { kind: "scalar", key: "k", label: "K", value: 0, min: 0, max: 1, onChange: () => {} },
    // @ts-expect-error the default has the field's value type
    { kind: "boolean", key: "k", label: "K", value: true, reset: { default: 1 } },
    // @ts-expect-error a read-only text row has no default to restore, only a reason
    { kind: "text", key: "k", label: "K", value: "v", reset: { default: "v" } },
    // @ts-expect-error a custom row says why it has no reset
    { kind: "custom", key: "k", label: "K", render: () => null },
  ];
}
void typeLevelCases;
import { useEditBuffer } from "./useEditBuffer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // jsdom has no PointerEvent; Base UI menus open on pointer events.
  if (!("PointerEvent" in globalThis)) {
    (globalThis as { PointerEvent?: unknown }).PointerEvent = class extends MouseEvent {};
  }
});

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
  vi.useRealTimers();
});

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
}

const HEX_WHITE = ["#", "f".repeat(6)].join("");

function sampleGroups(onPosition = vi.fn()): PropertyGroup[] {
  return [
    {
      id: "transform",
      title: "Transform",
      fields: [
        { kind: "vector3", key: "position", label: "Position", value: [1, 2, 3], reset: { default: [0, 0, 0] }, onChange: onPosition, unit: "m" },
        { kind: "euler", key: "rotation", label: "Rotation", value: [0, 0, 0, 1], reset: { default: [0, 0, 0, 1] }, onChange: vi.fn() },
        { kind: "vector3", key: "scale", label: "Scale", value: [1, 1, 1], reset: { default: [1, 1, 1] } },
      ],
    },
    {
      id: "material",
      title: "Material",
      error: "Material is shared",
      fields: [
        { kind: "color", key: "color", label: "Color", value: HEX_WHITE, reset: { default: HEX_WHITE.toUpperCase() }, onChange: vi.fn() },
        { kind: "scalar", key: "roughness", label: "Roughness", value: 0.5, reset: { default: 1 }, min: 0, max: 1, onChange: vi.fn() },
        { kind: "number", key: "ior", label: "IOR", value: 1.45, reset: { none: "no reflector default" }, onChange: vi.fn() },
        { kind: "boolean", key: "shadows", label: "Cast shadows", value: true, reset: { default: true }, onChange: vi.fn() },
        { kind: "select", key: "type", label: "Type", value: "a", reset: { default: "a" }, options: [{ value: "a", label: "Alpha" }], onChange: vi.fn() },
        { kind: "text", key: "id", label: "Id", value: "node-7", reset: { none: "read-only" } },
        { kind: "custom", key: "custom", label: "Custom", render: () => <em data-testid="custom">custom</em>, reset: { none: "custom control" } },
      ],
    },
  ];
}

async function clickMenuTrigger(target: Element) {
  await act(async () => {
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  });
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function menuItem(label: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === label);
  if (!found) throw new Error(`no menu item "${label}"`);
  return found;
}

describe("SchemaPropertyPanel", () => {
  it("renders every built-in kind in labelled rows inside sections", async () => {
    await render(<SchemaPropertyPanel groups={sampleGroups()} aria-label="Inspector" />);

    const sections = container.querySelectorAll(".property-section");
    expect(sections).toHaveLength(2);
    expect(sections[0].querySelector(".property-section__title")?.textContent).toBe("Transform");

    const labels = [...container.querySelectorAll(".property-row__label")].map((label) => label.textContent);
    expect(labels).toEqual(["Position", "Rotation", "Scale", "Color", "Roughness", "IOR", "Cast shadows", "Type", "Id", "Custom"]);

    expect(container.querySelector('[aria-label="Position X"]')).not.toBeNull();
    expect((container.querySelector('[aria-label="Rotation Y"]') as HTMLInputElement).value).toBe("0.0");
    expect((container.querySelector('[aria-label="Scale Z"]') as HTMLInputElement).disabled).toBe(true);
    expect(container.querySelector('[role="slider"][aria-label="Roughness"]')?.getAttribute("aria-valuenow")).toBe("0.5");
    expect(container.querySelector('[role="switch"]')).not.toBeNull();
    expect(container.querySelector(".color-field__swatch")).not.toBeNull();
    expect(container.querySelector(".property-text")?.textContent).toBe("node-7");
    expect(container.querySelector('[data-testid="custom"]')).not.toBeNull();
    expect(container.querySelector(".property-section__error")?.textContent).toBe("Material is shared");
  });

  it("collapses a section from its header and honours defaultOpen", async () => {
    const groups = sampleGroups();
    groups[1] = { ...groups[1], defaultOpen: false };
    await render(<SchemaPropertyPanel groups={groups} />);
    const [transform, material] = [...container.querySelectorAll<HTMLElement>(".property-section")];
    expect(material.querySelector<HTMLElement>(".property-section__body")?.hidden).toBe(true);

    const head = transform.querySelector<HTMLButtonElement>(".property-section__head")!;
    expect(head.getAttribute("aria-expanded")).toBe("true");
    await act(async () => head.click());
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(transform.hasAttribute("data-collapsed")).toBe(true);
  });

  it("renders extra kinds through fieldRenderers and skips unknown kinds", async () => {
    type Gradient = { kind: "gradient"; key: string; label: string; stops: number; reset: { none: string } };
    const groups: PropertyGroup<PropertyField | Gradient>[] = [
      { id: "g", title: "Ramp", fields: [{ kind: "gradient", key: "ramp", label: "Ramp", stops: 3, reset: { none: "custom control" } }] },
    ];
    await render(
      <SchemaPropertyPanel<Gradient>
        groups={groups}
        fieldRenderers={{ gradient: ({ field }) => <span className="ramp">{field.stops} stops</span> }}
      />,
    );
    expect(container.querySelector(".ramp")?.textContent).toBe("3 stops");

    const unknown = [{ id: "u", title: "U", fields: [{ kind: "mystery", key: "m", label: "M" }] }] as unknown as PropertyGroup[];
    await render(<SchemaPropertyPanel groups={unknown} />);
    expect(container.querySelectorAll(".property-row")).toHaveLength(0);
  });

  it("shows the reset arrow only on rows away from their default and restores through onChange", async () => {
    const onPosition = vi.fn();
    await render(<SchemaPropertyPanel groups={sampleGroups(onPosition)} />);
    const row = (label: string) =>
      [...container.querySelectorAll<HTMLElement>("[data-field-row]")].find((candidate) => candidate.querySelector("[data-field-label]")?.textContent === label)!;
    const arrow = (label: string) => row(label).querySelector<HTMLButtonElement>("[data-field-reset-button]");

    // Dirty and editable: Position [1,2,3] vs 0, Roughness 0.5 vs 1.
    expect(arrow("Position")?.getAttribute("aria-label")).toBe("Reset Position to default");
    expect(arrow("Roughness")).not.toBeNull();
    // At the default (colour compared case-insensitively, rotation as a rotation).
    expect(arrow("Rotation")).toBeNull();
    expect(arrow("Color")).toBeNull();
    expect(arrow("Cast shadows")).toBeNull();
    expect(row("Color").hasAttribute("data-field-reset")).toBe(true);
    // Read-only (no onChange) and explicit exemptions say why.
    expect(row("Scale").getAttribute("data-field-reset-none")).toBe("read-only");
    expect(row("IOR").getAttribute("data-field-reset-none")).toBe("no reflector default");
    expect(row("Id").getAttribute("data-field-reset-none")).toBe("read-only");

    await act(async () => arrow("Position")!.click());
    expect(onPosition).toHaveBeenCalledWith([0, 0, 0]);
    expect(document.activeElement).toBe(row("Position").querySelector('[aria-label="Position X"]'));
  });

  it("commits a typed vector3 edit and keeps showing it until the projection catches up", async () => {
    vi.useFakeTimers();
    const onPosition = vi.fn();
    await render(<SchemaPropertyPanel groups={sampleGroups(onPosition)} />);
    const input = container.querySelector<HTMLInputElement>('[aria-label="Position X"]')!;

    // Enter is ScrubField's keyboard route into typing.
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(input.readOnly).toBe(false);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(input, "4");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.blur());

    expect(onPosition).toHaveBeenCalledWith([4, 2, 3]);
    // External value is still the stale [1, 2, 3]; the field keeps the edit.
    expect(input.value).toBe("4.000");
    await act(async () => vi.advanceTimersByTime(1000));
    expect(input.value).toBe("1.000");
  });

  function roughnessGroups(onRoughness: (value: number) => void, rejectedSequence?: number): PropertyGroup[] {
    return [{
      id: "material",
      title: "Material",
      rejectedSequence,
      fields: [{
        kind: "scalar",
        key: "roughness",
        label: "Roughness",
        value: 0.4,
        reset: { default: 0.5 },
        min: 0,
        max: 1,
        step: 0.01,
        onChange: onRoughness,
      }],
    }];
  }

  it("drops a held edit at once when the host reports the group's command rejected", async () => {
    vi.useFakeTimers();
    const onRoughness = vi.fn();
    await render(<SchemaPropertyPanel groups={roughnessGroups(onRoughness, 3)} />);
    const slider = container.querySelector<HTMLElement>('[role="slider"]')!;
    await act(async () => {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const input = slider.querySelector("input")!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(input, "0.9");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.blur());
    expect(onRoughness).toHaveBeenCalledWith(0.9);
    expect(slider.textContent).toBe("0.90");

    // The host refuses: the value stays 0.4 and only the group's rejection
    // marker moves. No timer is advanced.
    await render(<SchemaPropertyPanel groups={roughnessGroups(onRoughness, 4)} />);
    expect(slider.textContent).toBe("0.40");
    expect(slider.getAttribute("aria-valuenow")).toBe("0.4");
  });

  it("offers Reset in each titled group's menu, restoring the dirty rows through onChange", async () => {
    const onPosition = vi.fn();
    const groups = sampleGroups(onPosition);
    await render(<SchemaPropertyPanel groups={groups} />);
    const [transform] = [...container.querySelectorAll<HTMLElement>(".property-section")];
    const trigger = transform.querySelector<HTMLButtonElement>("[data-section-menu]")!;
    expect(trigger.getAttribute("aria-label")).toBe("Transform options");
    expect(container.querySelector(".property-section__count")).toBeNull();

    await clickMenuTrigger(trigger);
    const reset = menuItem("Reset");
    expect(reset.getAttribute("aria-disabled")).not.toBe("true");
    await clickMenuTrigger(reset);
    // Position is away from its default; rotation is at it; scale is read-only.
    expect(onPosition).toHaveBeenCalledWith([0, 0, 0]);
    expect(groups[0].fields[1].kind === "euler" && groups[0].fields[1].onChange).not.toHaveBeenCalled();
  });

  it("disables Reset when every row of the group is at its default or has none, and appends the group's own entries", async () => {
    const extra = vi.fn();
    const groups: PropertyGroup[] = [
      {
        id: "light",
        title: "Light",
        menu: [{ id: "solo", label: "Solo", run: extra }],
        fields: [
          { kind: "boolean", key: "on", label: "On", value: true, reset: { default: true }, onChange: vi.fn() },
          { kind: "number", key: "ior", label: "IOR", value: 2, reset: { none: "no default" }, onChange: vi.fn() },
          { kind: "scalar", key: "k", label: "K", value: 0.2, reset: { default: 0 }, min: 0, max: 1 },
        ],
      },
    ];
    await render(<SchemaPropertyPanel groups={groups} />);
    await clickMenuTrigger(container.querySelector("[data-section-menu]")!);
    expect(menuItem("Reset").getAttribute("aria-disabled")).toBe("true");
    expect(document.querySelector('[role="menu"] [role="separator"]')).not.toBeNull();
    await clickMenuTrigger(menuItem("Solo"));
    expect(extra).toHaveBeenCalledTimes(1);
  });

  it("keeps a held edit while the rejection marker stays put", async () => {
    vi.useFakeTimers();
    const onRoughness = vi.fn();
    await render(<SchemaPropertyPanel groups={roughnessGroups(onRoughness, 3)} />);
    const slider = container.querySelector<HTMLElement>('[role="slider"]')!;
    await act(async () => {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(onRoughness).toHaveBeenCalledWith(0.41);
    expect(slider.textContent).toBe("0.41");
    await render(<SchemaPropertyPanel groups={roughnessGroups(onRoughness, 3)} />);
    expect(slider.textContent).toBe("0.41");
  });
});

describe("useEditBuffer (hook)", () => {
  function Probe({ external, commit }: { external: number; commit: (value: number) => void }) {
    const buffer = useEditBuffer(external, commit, { releaseMs: 300 });
    return (
      <button type="button" data-editing={buffer.editing} onClick={() => buffer.edit(buffer.value + 1)}>
        {buffer.value}
      </button>
    );
  }

  it("shows local edits over a lagging external value and releases on match or timeout", async () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    let setExternal: (value: number) => void = () => {};
    function Host() {
      const [external, set] = useState(0);
      setExternal = set;
      return <Probe external={external} commit={commit} />;
    }
    await render(<Host />);
    const button = container.querySelector("button")!;

    await act(async () => button.click());
    await act(async () => button.click());
    expect(commit).toHaveBeenLastCalledWith(2);
    expect(button.textContent).toBe("2");
    expect(button.dataset.editing).toBe("true");

    await act(async () => setExternal(1)); // stale poll
    expect(button.textContent).toBe("2");

    await act(async () => setExternal(2)); // caught up
    expect(button.dataset.editing).toBe("false");
    expect(button.textContent).toBe("2");

    await act(async () => button.click()); // host rejects: external stays 2
    expect(button.textContent).toBe("3");
    await act(async () => vi.advanceTimersByTime(299));
    expect(button.textContent).toBe("3");
    await act(async () => vi.advanceTimersByTime(1));
    expect(button.textContent).toBe("2");
    expect(button.dataset.editing).toBe("false");
  });
});
