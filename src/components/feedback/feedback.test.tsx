// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Badge, ProgressBar, Spinner } from "./index";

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

function css(name: string): string {
  const path = fileURLToPath(import.meta.url).replace(/feedback\.test\.tsx$/, name);
  return readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("Badge", () => {
  it.each([
    ["neutral", null],
    ["info", null],
    ["ok", "check"],
    ["warn", "triangle-alert"],
    ["error", "circle-x"],
  ] as const)("draws the %s tone with icon %s", async (tone, icon) => {
    await render(<Badge tone={tone}>Label</Badge>);
    const badge = host.querySelector(".badge")!;
    expect(badge.classList).toContain(`badge--${tone}`);
    expect(badge.textContent).toBe("Label");
    const glyph = badge.querySelector("svg");
    expect(glyph?.getAttribute("data-icon") ?? null).toBe(icon);
    if (glyph) {
      expect(glyph.getAttribute("width")).toBe("12");
      expect(glyph.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("defaults to neutral and never uses mint", async () => {
    await render(<Badge>要確認</Badge>);
    expect(host.querySelector(".badge")!.classList).toContain("badge--neutral");
    expect(css("Badge.css")).not.toMatch(/--mint/);
  });
});

describe("ProgressBar", () => {
  it("reports a determinate value as 0..100 and is named by its label", async () => {
    await render(<ProgressBar value={0.4} label="Retargeting" detail="120 / 300 f" elapsed="0:04" />);
    const bar = host.querySelector<HTMLElement>("[role=progressbar]")!;
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    const labelId = bar.getAttribute("aria-labelledby")!;
    expect(document.getElementById(labelId)?.textContent).toBe("Retargeting");
    expect(host.querySelector(".progress__detail")?.textContent).toBe("120 / 300 f");
    expect(host.querySelector(".progress__elapsed")?.textContent).toBe("0:04");
    expect(host.querySelector<HTMLElement>(".progress__fill")!.style.width).toBe("40%");
    expect(bar.classList).not.toContain("progress--indeterminate");
  });

  it("omits aria-valuenow when indeterminate and takes an aria-label without a label", async () => {
    await render(<ProgressBar aria-label="Loading" />);
    const bar = host.querySelector("[role=progressbar]")!;
    expect(bar.hasAttribute("aria-valuenow")).toBe(false);
    expect(bar.getAttribute("aria-label")).toBe("Loading");
    expect(bar.classList).toContain("progress--indeterminate");
    expect(host.querySelector(".progress__meta")).toBeNull();
  });

  it("clamps the value and draws the error tone", async () => {
    await render(<ProgressBar value={1.7} tone="error" aria-label="Export" />);
    const bar = host.querySelector("[role=progressbar]")!;
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    expect(bar.classList).toContain("progress--error");
  });

  it("fills with ink-2 and stops the slide under reduced motion", () => {
    const text = css("Progress.css");
    expect(text).toMatch(/\.progress__fill\s*\{[^}]*background:\s*var\(--ink-2\)/);
    expect(text).not.toMatch(/background:\s*var\(--ink\)/);
    const reduced = text.slice(text.indexOf("prefers-reduced-motion"));
    expect(reduced).toMatch(/\.progress--indeterminate \.progress__track\s*\{[^}]*var\(--layer-3\)/);
    expect(reduced).toMatch(/\.spinner__ring\s*\{[^}]*animation:\s*none/);
  });
});

describe("Spinner", () => {
  it("is a status with a visually hidden label", async () => {
    await render(<Spinner label="Loading" size={16} />);
    const spinner = host.querySelector("[role=status]")!;
    expect(spinner.classList).toContain("spinner--16");
    expect(spinner.textContent).toBe("Loading");
    expect(spinner.querySelector(".spinner__ring")?.getAttribute("aria-hidden")).toBe("true");
  });
});
