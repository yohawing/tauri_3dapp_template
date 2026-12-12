// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";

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

async function render(node: React.ReactNode): Promise<HTMLButtonElement> {
  await act(async () => root.render(node));
  return host.querySelector("button")!;
}

describe("Button", () => {
  it("defaults to a ghost md button with type=button", async () => {
    const button = await render(<Button>Browse</Button>);
    expect(button.type).toBe("button");
    expect(button.className).toBe("button button--ghost button--md");
    expect(button.textContent).toBe("Browse");
  });

  it("keeps an explicit type and forwards native props and ref", async () => {
    const ref = createRef<HTMLButtonElement>();
    const onClick = vi.fn();
    const button = await render(
      <Button ref={ref} type="submit" variant="primary" size="sm" aria-pressed onClick={onClick} data-x="1">
        Continue
      </Button>,
    );
    expect(button.type).toBe("submit");
    expect(ref.current).toBe(button);
    expect(button.classList).toContain("button--primary");
    expect(button.classList).toContain("button--sm");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.dataset.x).toBe("1");
    await act(async () => button.click());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("draws a 14px icon in sm and 16px in md", async () => {
    let button = await render(<Button icon="folder" size="sm">Open</Button>);
    expect(button.querySelector("svg")?.getAttribute("width")).toBe("14");
    button = await render(<Button icon="folder">Open</Button>);
    expect(button.querySelector("svg")?.getAttribute("width")).toBe("16");
    expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws lg at --control-height-lg with a 16px icon, square when icon-only", async () => {
    let button = await render(<Button icon="folder" size="lg">Open</Button>);
    expect(button.className).toBe("button button--ghost button--lg");
    expect(button.querySelector("svg")?.getAttribute("width")).toBe("16");
    button = await render(<Button iconOnly icon="rest-pose" aria-label="Rest pose" size="lg" />);
    expect(button.classList).toContain("button--icon");
    expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe("rest-pose");

    const css = readFileSync(fileURLToPath(import.meta.url).replace(/Button\.test\.tsx$/, "Button.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toMatch(/\.button--lg\s*\{[^}]*height:\s*var\(--control-height-lg\)/);
    expect(css).toMatch(/\.button--icon\.button--lg\s*\{[^}]*width:\s*var\(--control-height-lg\)/);
    const tokens = readFileSync(fileURLToPath(import.meta.url).replace(/components[\\/]controls[\\/]Button\.test\.tsx$/, "styles/tokens.css"), "utf8");
    expect(tokens).toMatch(/--control-height-lg:\s*2rem;/);
  });

  it("names an icon-only button by its aria-label and drops the label span", async () => {
    const button = await render(<Button iconOnly icon="x" aria-label="Clear" size="sm" />);
    expect(button.getAttribute("aria-label")).toBe("Clear");
    expect(button.classList).toContain("button--icon");
    expect(button.querySelector(".button__label")).toBeNull();
    // @ts-expect-error iconOnly requires aria-label
    void (<Button iconOnly icon="x" />);
  });

  it("disables with the native attribute", async () => {
    const onClick = vi.fn();
    const button = await render(<Button disabled onClick={onClick}>Save</Button>);
    expect(button.disabled).toBe(true);
    await act(async () => button.click());
    expect(onClick).not.toHaveBeenCalled();
  });

  it("never uses mint and draws focus on :focus-visible", () => {
    const css = readFileSync(fileURLToPath(import.meta.url).replace(/Button\.test\.tsx$/, "Button.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/--mint|--on-mint/);
    expect(css).toMatch(/\.button:focus-visible\s*\{[^}]*var\(--focus-ring\)/);
    expect(css).toMatch(/\.button:disabled\s*\{[^}]*opacity:\s*0\.4;[^}]*not-allowed/);
  });
});
