// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Dialog, Menubar, Popover, Select, type MenubarMenu } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  // jsdom lacks these; Base UI's positioning only needs them to exist.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  if (!("PointerEvent" in globalThis)) {
    (globalThis as { PointerEvent?: unknown }).PointerEvent = class extends MouseEvent {};
  }
  Element.prototype.scrollIntoView ??= () => {};
});

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(node));
}

/** Let Base UI's effects and microtask-scheduled focus moves settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  // Base UI moves focus on the next animation frame; wait for one so a
  // loaded runner can't deliver it after the assertions run.
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
}

async function key(target: Element, keyName: string): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
  });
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

function byText(selector: string, text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find(
    (element) => element.textContent?.trim() === text,
  );
  if (!found) throw new Error(`no ${selector} with text "${text}"`);
  return found;
}

describe("Popover", () => {
  it("opens from its trigger, closes on Esc, and marks viewport UI", async () => {
    const onOpenChange = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <Popover
          trigger={<button type="button">Camera</button>}
          open={open}
          onOpenChange={(next) => {
            onOpenChange(next);
            setOpen(next);
          }}
          viewportUi
          ariaLabel="Camera settings"
        >
          <p>FOV</p>
        </Popover>
      );
    }
    await render(<Harness />);
    expect(document.querySelector('[aria-label="Camera settings"]')).toBeNull();

    await click(byText("button", "Camera"));
    const popup = document.querySelector('[aria-label="Camera settings"]');
    expect(popup).not.toBeNull();
    expect(popup?.hasAttribute("data-viewport-ui")).toBe(true);
    // Portalled out of the host into document.body.
    expect(host.contains(popup)).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await key(popup!, "Escape");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.querySelector('[aria-label="Camera settings"]')).toBeNull();
  });
});

describe("Select", () => {
  it("shows the current label and reports a new value", async () => {
    const onValueChange = vi.fn();
    function Harness() {
      const [value, setValue] = useState("aces");
      return (
        <Select
          ariaLabel="Tonemap"
          value={value}
          onValueChange={(next) => {
            onValueChange(next);
            setValue(next);
          }}
          options={[
            { value: "aces", label: "ACES" },
            { value: "agx", label: "AgX" },
            { value: "none", label: "None", disabled: true },
          ]}
        />
      );
    }
    await render(<Harness />);
    const trigger = document.querySelector<HTMLElement>('[aria-label="Tonemap"]')!;
    expect(trigger.textContent).toContain("ACES");

    await click(trigger);
    const option = byText('[role="option"]', "AgX");
    await click(option);

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith("agx");
    expect(trigger.textContent).toContain("AgX");
  });

  it("marks its list data-viewport-ui only when viewportUi is set", async () => {
    const options = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ];
    await render(
      <>
        <Select ariaLabel="Plain" value="a" onValueChange={() => undefined} options={options} />
        <Select ariaLabel="Viewport" value="a" onValueChange={() => undefined} options={options} viewportUi />
      </>,
    );

    await click(document.querySelector<HTMLElement>('[aria-label="Plain"]')!);
    const plainList = document.querySelector('[role="listbox"][aria-label="Plain"]');
    expect(plainList).not.toBeNull();
    expect(plainList!.hasAttribute("data-viewport-ui")).toBe(false);
    await key(plainList!, "Escape");

    await click(document.querySelector<HTMLElement>('[aria-label="Viewport"]')!);
    const viewportList = document.querySelector('[role="listbox"][aria-label="Viewport"]');
    expect(viewportList).not.toBeNull();
    expect(viewportList!.hasAttribute("data-viewport-ui")).toBe(true);
    // Portalled: the attribute is what lets the viewport treat it as its own UI.
    expect(host.contains(viewportList)).toBe(false);
  });
});

describe("Dialog", () => {
  it("reports onOpenChange(false) on Escape", async () => {
    const onOpenChange = vi.fn();
    await render(
      <Dialog open onOpenChange={onOpenChange} title="Settings" closeLabel="Close settings">
        <button type="button">Inside</button>
      </Dialog>,
    );
    await settle();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(document.querySelector('[aria-label="Close settings"]')).not.toBeNull();

    await key(document.activeElement ?? dialog!, "Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false, "escape-key");
  });

  it("reports onOpenChange(false) from the close button", async () => {
    const onOpenChange = vi.fn();
    await render(
      <Dialog open onOpenChange={onOpenChange} title="Settings" closeLabel="Close settings">
        <p>Body</p>
      </Dialog>,
    );
    await settle();
    await click(document.querySelector('[aria-label="Close settings"]')!);
    expect(onOpenChange).toHaveBeenCalledWith(false, "close-press");
  });

  it("is md (no size class) by default and takes sm / lg size classes", async () => {
    const dialog = async (size?: "sm" | "md" | "lg") => {
      await render(
        <Dialog open onOpenChange={() => {}} title="Consent" closeLabel="Close" size={size}>
          <p>Body</p>
        </Dialog>,
      );
      await settle();
      return document.querySelector('[role="dialog"]')!;
    };
    expect((await dialog()).className).not.toMatch(/prim-dialog--(?:sm|md|lg)/);
    expect((await dialog("md")).className).not.toMatch(/prim-dialog--(?:sm|md|lg)/);
    expect((await dialog("sm")).classList).toContain("prim-dialog--sm");
    expect((await dialog("lg")).classList).toContain("prim-dialog--lg");
  });
});

describe("Menubar", () => {
  const runs: string[] = [];
  const action = (id: string, label: string, extra: Partial<{ enabled: boolean; checked: boolean; shortcut: string }> = {}) => ({
    id,
    label,
    enabled: true,
    ...extra,
    run: () => {
      runs.push(id);
    },
  });
  const menus: MenubarMenu[] = [
    {
      id: "file",
      label: "File",
      items: [
        action("file.new", "New Scene", { shortcut: "Ctrl+N" }),
        action("file.open", "Open…", { enabled: false }),
        { kind: "separator" },
        action("file.save", "Save", { shortcut: "Ctrl+S" }),
      ],
    },
    {
      id: "view",
      label: "View",
      items: [action("view.console", "Console", { checked: true })],
    },
  ];

  beforeEach(() => {
    runs.length = 0;
  });

  it("moves between triggers with arrows, opens with ArrowDown and returns focus on Esc", async () => {
    await render(<Menubar menus={menus} ariaLabel="Application menu" />);
    expect(document.querySelector('[role="menubar"]')?.getAttribute("aria-label")).toBe("Application menu");
    const file = byText("button", "File");
    const view = byText("button", "View");

    await act(async () => file.focus());
    await key(file, "ArrowRight");
    expect(document.activeElement).toBe(view);
    await key(view, "ArrowLeft");
    expect(document.activeElement).toBe(file);

    await key(file, "ArrowDown");
    expect(file.getAttribute("aria-expanded")).toBe("true");
    expect(file.hasAttribute("data-popup-open")).toBe(true);
    const first = byText('[role="menuitem"]', "New SceneCtrl+N");
    expect(document.activeElement).toBe(first);

    // Disabled rows stay focusable (WAI-ARIA menu pattern) but inert.
    await key(document.activeElement!, "ArrowDown");
    expect(document.activeElement?.textContent).toBe("Open…");
    expect(document.activeElement?.getAttribute("aria-disabled")).toBe("true");
    await key(document.activeElement!, "Enter");
    expect(runs).toEqual([]);
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    await key(document.activeElement!, "ArrowDown");
    expect(document.activeElement?.textContent).toBe("SaveCtrl+S");

    await key(document.activeElement!, "Escape");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(file);
    expect(file.getAttribute("aria-expanded")).toBe("false");
  });

  it("runs an item on Enter and closes", async () => {
    await render(<Menubar menus={menus} ariaLabel="Application menu" />);
    const file = byText("button", "File");
    await act(async () => file.focus());
    await key(file, "ArrowDown");
    await key(document.activeElement!, "Enter");
    expect(runs).toEqual(["file.new"]);
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it("renders checkable items as menuitemcheckbox with their state", async () => {
    await render(<Menubar menus={menus} ariaLabel="Application menu" />);
    await click(byText("button", "View"));
    const item = document.querySelector('[role="menuitemcheckbox"]');
    expect(item?.getAttribute("aria-checked")).toBe("true");
    expect(item?.querySelector('[data-icon="check"]')).not.toBeNull();
  });

  it("formats non-string shortcuts and reports action errors", async () => {
    const onActionError = vi.fn();
    const spec = { code: "KeyS", primary: true as const };
    await render(
      <Menubar
        ariaLabel="Application menu"
        menus={[{
          id: "file",
          label: "File",
          items: [{ id: "file.save", label: "Save", enabled: true, shortcut: spec, run: () => { throw new Error("boom"); } }],
        }]}
        formatShortcut={(shortcut) => `Ctrl+${shortcut.code.replace(/^Key/, "")}`}
        onActionError={onActionError}
      />,
    );
    const file = byText("button", "File");
    await act(async () => file.focus());
    await key(file, "ArrowDown");
    expect(document.activeElement?.textContent).toBe("SaveCtrl+S");
    await key(document.activeElement!, "Enter");
    expect(onActionError).toHaveBeenCalledWith("file.save", expect.any(Error));
  });
});
