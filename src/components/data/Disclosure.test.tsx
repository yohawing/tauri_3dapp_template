// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Disclosure } from "./Disclosure";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(node));
}

function css(): string {
  const path = fileURLToPath(import.meta.url).replace(/Disclosure\.test\.tsx$/, "Disclosure.css");
  return readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

const summary = () => host.querySelector<HTMLButtonElement>(".disclosure__summary")!;
const body = () => host.querySelector<HTMLElement>(".disclosure__body")!;

describe("Disclosure", () => {
  it("starts closed, wires aria-expanded / aria-controls and toggles uncontrolled", async () => {
    const onOpenChange = vi.fn();
    await render(<Disclosure summary="Raw error" onOpenChange={onOpenChange}>stack</Disclosure>);
    const button = summary();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(body().id);
    expect(body().hidden).toBe(true);
    expect(button.textContent).toBe("Raw error");
    expect(host.querySelector(".disclosure-chevron")!.hasAttribute("data-open")).toBe(false);

    await act(async () => button.click());
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(body().hidden).toBe(false);
    expect(host.querySelector(".disclosure")!.classList).toContain("is-open");
    expect(host.querySelector(".disclosure-chevron")!.hasAttribute("data-open")).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    await act(async () => button.click());
    expect(body().hidden).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("honours defaultOpen", async () => {
    await render(<Disclosure summary="Details" defaultOpen>body</Disclosure>);
    expect(summary().getAttribute("aria-expanded")).toBe("true");
    expect(body().hidden).toBe(false);
  });

  it("follows the open prop when controlled and only reports changes", async () => {
    const onOpenChange = vi.fn();
    await render(<Disclosure summary="Details" open={false} onOpenChange={onOpenChange}>body</Disclosure>);
    await act(async () => summary().click());
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(summary().getAttribute("aria-expanded")).toBe("false");
    expect(body().hidden).toBe(true);

    function Controlled() {
      const [open, setOpen] = useState(true);
      return <Disclosure summary={open ? "Hide" : "Show"} open={open} onOpenChange={setOpen}>body</Disclosure>;
    }
    await render(<Controlled />);
    expect(summary().textContent).toBe("Hide");
    await act(async () => summary().click());
    expect(summary().textContent).toBe("Show");
    expect(body().hidden).toBe(true);
  });

  it("renders actions beside the toggle, not inside it", async () => {
    const onCopy = vi.fn();
    await render(
      <Disclosure summary="Details" actions={<button type="button" onClick={onCopy}>Copy</button>}>body</Disclosure>,
    );
    const copy = host.querySelector<HTMLButtonElement>(".disclosure__actions button")!;
    expect(summary().contains(copy)).toBe(false);
    await act(async () => copy.click());
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(summary().getAttribute("aria-expanded")).toBe("false");
  });

  it("is a row-height summary whose chevron stops turning under reduced motion", () => {
    const text = css();
    expect(text).toMatch(/\.disclosure__summary\s*\{[^}]*height:\s*var\(--row-height\)/);
    expect(text).toMatch(/\.disclosure-chevron\s*\{[^}]*transition:\s*transform/);
    const reduced = text.slice(text.indexOf("prefers-reduced-motion"));
    expect(reduced).toMatch(/\.disclosure-chevron[^{]*\{[^}]*transition:\s*none/);
    expect(text).not.toMatch(/--mint/);
  });
});
