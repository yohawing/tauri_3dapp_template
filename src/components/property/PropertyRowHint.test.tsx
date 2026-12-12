// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AxisField, ScrubField } from "../controls/ScrubField";
import { Toggle } from "../controls/Toggle";
import { defineForm } from "../form/defineForm";
import { FormSurface } from "../form/FormSurface";
import { TOOLTIP_DELAY_MS } from "../primitives";
import { ColorField } from "./ColorField";
import { PropertyPanel, PropertyRow, PropertySection } from "./PropertyPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.useFakeTimers();
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
}

async function hover(target: Element) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("pointerenter", { bubbles: false }));
    target.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
    target.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS + 50);
  });
}

const RESET = { isDefault: true, defaultText: "Off", onReset: () => {} };
const HINT = "Smooths jitter; higher values lag behind fast motion.";

function describedText(element: Element): string {
  return (element.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" | ");
}

describe("PropertyRow hint", () => {
  it("shows the hint in the label's Tooltip and describes the control with a hidden copy", async () => {
    await render(
      <PropertyPanel>
        <PropertySection>
          <PropertyRow label="Smoothing" hint={HINT} reset={RESET}>
            <Toggle checked={false} onChange={() => {}} />
          </PropertyRow>
        </PropertySection>
      </PropertyPanel>,
    );
    const control = container.querySelector("[role='switch'], input[type='checkbox']")!;
    expect(describedText(control)).toBe(HINT);
    const copy = container.querySelector("[data-field-hint]")!;
    expect(copy.classList.contains("property-row__hint")).toBe(true);
    expect(copy.closest("[data-field-value]")).toBeNull();

    // Not before the usual delay.
    expect(document.querySelector(".prim-tooltip")).toBeNull();
    await hover(container.querySelector("[data-field-label]")!);
    const tip = document.querySelector(".prim-tooltip");
    expect(tip?.textContent).toBe(HINT);
    expect(tip?.classList.contains("prim-tooltip--multiline")).toBe(true);
  });

  it("adds nothing without a hint", async () => {
    await render(
      <PropertyPanel>
        <PropertySection>
          <PropertyRow label="Smoothing" reset={RESET}>
            <Toggle checked={false} onChange={() => {}} />
          </PropertyRow>
        </PropertySection>
      </PropertyPanel>,
    );
    expect(container.querySelector("[data-field-hint]")).toBeNull();
    expect(container.querySelector("[aria-describedby]")).toBeNull();
    await hover(container.querySelector("[data-field-label]")!);
    expect(document.querySelector(".prim-tooltip")).toBeNull();
  });

  it("shows the full label over the hint while the label is cut off", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    await render(
      <PropertyPanel>
        <PropertySection>
          <PropertyRow label="Temporal smoothing strength" hint={HINT} reset={RESET}>
            <Toggle checked={false} onChange={() => {}} />
          </PropertyRow>
        </PropertySection>
      </PropertyPanel>,
    );
    await hover(container.querySelector("[data-field-label]")!);
    const tip = document.querySelector(".prim-tooltip")!;
    expect(tip.querySelector(".property-row__tip-label")?.textContent).toBe("Temporal smoothing strength");
    expect(tip.textContent).toBe(`Temporal smoothing strength${HINT}`);
  });

  it("describes every field kind's control, after a description when there is one", async () => {
    await render(
      <PropertyPanel>
        <PropertySection>
          <PropertyRow label="Strength" hint="Scrub hint" reset={RESET}>
            <ScrubField value={1} onChange={() => {}} />
          </PropertyRow>
          <PropertyRow label="Offset" hint="Axis hint" reset={RESET}>
            <AxisField value={[0, 0, 0]} onChange={() => {}} label="Offset" />
          </PropertyRow>
          <PropertyRow label="Tint" hint="Colour hint" reset={RESET}>
            <ColorField value="#808080" onChange={() => {}} />
          </PropertyRow>
          <PropertyRow label="Mirror" description="Under the label" hint="Toggle hint" reset={RESET}>
            <Toggle checked={false} onChange={() => {}} />
          </PropertyRow>
        </PropertySection>
      </PropertyPanel>,
    );
    expect(describedText(container.querySelector(".scrub-field__input")!)).toBe("Scrub hint");
    expect(describedText(container.querySelector(".axis-field")!)).toBe("Axis hint");
    expect(describedText(container.querySelector(".color-field")!)).toBe("Colour hint");
    expect(describedText(container.querySelector("[role='switch'], input[type='checkbox']")!)).toBe("Under the label | Toggle hint");
  });
});

interface Tracking {
  smoothing: number;
  mirror: boolean;
}

type Key = "tracking" | "smoothing" | "smoothingHint" | "mirror";
const MESSAGES: Record<Key, string> = {
  tracking: "Tracking",
  smoothing: "Smoothing",
  smoothingHint: HINT,
  mirror: "Mirror",
};

const FORM = defineForm<Tracking, Key>({
  defaults: { smoothing: 0.5, mirror: false },
  sections: [
    {
      id: "tracking",
      title: "tracking",
      fields: [
        { key: "smoothing", kind: "scalar", label: "smoothing", description: "smoothingHint", min: 0, max: 1, step: 0.01 },
        { key: "mirror", kind: "toggle", label: "mirror" },
      ],
    },
  ],
});

describe("FormSurface hints", () => {
  const surface = (props: { variant?: "panel" | "popover" | "settings"; hints?: "tooltip" }) => (
    <FormSurface form={FORM} value={{ smoothing: 0.5, mirror: false }} onChange={() => {}} text={(key) => MESSAGES[key]} {...props} />
  );

  it("keeps descriptions off panel and popover rows by default", async () => {
    for (const variant of ["panel", "popover"] as const) {
      await render(surface({ variant }));
      expect(container.querySelector("[data-field-hint]")).toBeNull();
      expect(container.querySelector(".property-row__description")).toBeNull();
      expect(container.querySelector("[aria-describedby]")).toBeNull();
    }
  });

  it("routes a field's description to the row hint with hints=\"tooltip\"", async () => {
    for (const variant of ["panel", "popover"] as const) {
      await render(surface({ variant, hints: "tooltip" }));
      const hints = [...container.querySelectorAll("[data-field-hint]")];
      // Only the field that has a description gets one.
      expect(hints.map((hint) => hint.textContent)).toEqual([HINT]);
      const row = container.querySelector("[data-field-id='smoothing']")!;
      expect(describedText(row.querySelector("[aria-describedby]")!)).toBe(HINT);
      expect(container.querySelector(".property-row__description")).toBeNull();
    }
  });

  it("leaves settings rows as they were: the description under the label, no hint", async () => {
    await render(surface({ variant: "settings", hints: "tooltip" }));
    expect(container.querySelector("[data-field-hint]")).toBeNull();
    expect(container.querySelector(".property-row__description")?.textContent).toBe(HINT);
  });
});
