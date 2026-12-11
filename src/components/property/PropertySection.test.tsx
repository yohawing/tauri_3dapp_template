// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuEntry } from "../primitives";
import { PropertyPanel, PropertyRow, PropertySection } from "./PropertyPanel";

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
  document.body.innerHTML = "";
});

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
}

/** Let Base UI's effects and microtask-scheduled focus moves settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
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

function section(menu?: readonly MenuEntry[], options: { collapsible?: boolean; menuLabel?: string } = {}) {
  return (
    <PropertyPanel>
      <PropertySection title="Transform" menu={menu} menuLabel={options.menuLabel} collapsible={options.collapsible}>
        <PropertyRow label="Position" reset={{ none: "test" }}>
          <span>value</span>
        </PropertyRow>
      </PropertySection>
    </PropertyPanel>
  );
}

const trigger = () => container.querySelector<HTMLButtonElement>("[data-section-menu]");
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]')];

describe("PropertySection header", () => {
  it("has no count and no options trigger without a menu", async () => {
    await render(section());
    expect(container.querySelector(".property-section__count")).toBeNull();
    expect(trigger()).toBeNull();
    await render(section([]));
    expect(trigger()).toBeNull();
  });

  it("puts the options trigger after the disclosure button, as its sibling in one header row", async () => {
    await render(section([{ id: "a", label: "Alpha", run: () => {} }]));
    const header = container.querySelector(".property-section__header")!;
    const head = header.querySelector<HTMLButtonElement>(".property-section__head")!;
    const button = trigger()!;
    expect(button.parentElement).toBe(header);
    expect(head.contains(button)).toBe(false);
    // DOM order is Tab order: the disclosure first, then the trigger.
    expect(head.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.getAttribute("aria-label")).toBe("Transform options");
    expect(button.querySelector('[data-icon="ellipsis"]')).not.toBeNull();
  });

  it("opens the menu from the trigger and runs an item without toggling the section", async () => {
    const run = vi.fn();
    await render(section([{ id: "a", label: "Alpha", run }], { menuLabel: "Transform menu" }));
    const head = container.querySelector<HTMLButtonElement>(".property-section__head")!;
    await click(trigger()!);
    expect(trigger()!.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[role="menu"]')?.getAttribute("aria-label")).toBe("Transform menu");
    expect(head.getAttribute("aria-expanded")).toBe("true");
    await click(menuItems().find((item) => item.textContent === "Alpha")!);
    expect(run).toHaveBeenCalledTimes(1);
    expect(head.getAttribute("aria-expanded")).toBe("true");
  });

  it("still toggles from a header click when there is a menu", async () => {
    await render(section([{ id: "a", label: "Alpha", run: () => {} }]));
    const head = container.querySelector<HTMLButtonElement>(".property-section__head")!;
    await act(async () => head.click());
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".property-section")!.hasAttribute("data-collapsed")).toBe(true);
    await act(async () => head.click());
    expect(head.getAttribute("aria-expanded")).toBe("true");
  });

  it("opens the same items on a right-click of the header", async () => {
    await render(section([{ id: "a", label: "Alpha", run: () => {} }, { kind: "separator" }, { id: "b", label: "Beta", run: () => {} }]));
    const header = container.querySelector(".property-section__header")!;
    await act(async () => {
      header.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 10 }));
    });
    await settle();
    expect(menuItems().map((item) => item.textContent)).toEqual(["Alpha", "Beta"]);
  });

  it("gives a static heading the same trigger", async () => {
    await render(section([{ id: "a", label: "Alpha", run: () => {} }], { collapsible: false }));
    expect(container.querySelector('[role="heading"]')?.parentElement).toBe(container.querySelector(".property-section__header"));
    expect(trigger()).not.toBeNull();
  });
});
