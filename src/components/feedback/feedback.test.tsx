// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Badge, Banner, COPIED_MS, EmptyState, ErrorBlock, ProgressBar, Spinner } from "./index";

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

describe("Banner", () => {
  it.each([
    ["info", "info", "status"],
    ["ok", "circle-check", "status"],
    ["warn", "triangle-alert", "status"],
    ["error", "circle-x", "alert"],
  ] as const)("draws the %s tone with icon %s as role %s", async (tone, icon, role) => {
    await render(<Banner tone={tone} title="Source">Characterize finished with 2 warnings.</Banner>);
    const banner = host.querySelector(".banner")!;
    expect(banner.classList).toContain(`banner--${tone}`);
    expect(banner.getAttribute("role")).toBe(role);
    const glyph = banner.querySelector(".banner__icon")!;
    expect(glyph.getAttribute("data-icon")).toBe(icon);
    expect(glyph.getAttribute("aria-hidden")).toBe("true");
    expect(banner.querySelector(".banner__title")?.textContent).toBe("Source");
    expect(banner.querySelector(".banner__message")?.textContent).toBe("Characterize finished with 2 warnings.");
  });

  it("defaults to info and has no dismiss, action or title unless given", async () => {
    await render(<Banner>PC recommended</Banner>);
    const banner = host.querySelector(".banner")!;
    expect(banner.classList).toContain("banner--info");
    expect(banner.querySelector("button")).toBeNull();
    expect(banner.querySelector(".banner__action")).toBeNull();
    expect(banner.querySelector(".banner__title")).toBeNull();
  });

  it("calls onDismiss from the named × button and renders the action slot", async () => {
    const onDismiss = vi.fn();
    const onRetry = vi.fn();
    await render(
      <Banner tone="warn" onDismiss={onDismiss} dismissLabel="Dismiss" action={<button type="button" onClick={onRetry}>Retry</button>}>
        Narrow window
      </Banner>,
    );
    const dismiss = host.querySelector<HTMLButtonElement>("button[aria-label='Dismiss']")!;
    expect(dismiss.classList).toContain("button--ghost");
    expect(dismiss.classList).toContain("button--sm");
    await act(async () => dismiss.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector<HTMLButtonElement>(".banner__action button")!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("marks the tone on the edge and icon only, never a wash or mint", () => {
    const text = css("Banner.css");
    expect(text).toMatch(/\.banner\s*\{[^}]*background:\s*var\(--layer-1\)/);
    expect(text).toMatch(/\.banner\s*\{[^}]*border-left:\s*2px solid var\(--banner-tone\)/);
    expect(text).toMatch(/\.banner__icon\s*\{[^}]*color:\s*var\(--banner-tone\)/);
    expect(text).not.toMatch(/-wash\)/);
    expect(text).not.toMatch(/--mint/);
  });
});

describe("ErrorBlock", () => {
  const LABELS = { detail: "Details", copy: "Copy", copied: "Copied" };
  const RAW = "characterize: required slot LeftUpperLeg unmatched\n  at solve (retarget.wasm)";

  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
    vi.useRealTimers();
  });

  function stubClipboard(writeText = vi.fn().mockResolvedValue(undefined)) {
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    return writeText;
  }

  it("names the group by its title and announces title and message as an alert", async () => {
    await render(<ErrorBlock title="Retarget failed" message="The source has no hips bone." />);
    const block = host.querySelector(".error-block")!;
    expect(block.getAttribute("role")).toBe("group");
    expect(document.getElementById(block.getAttribute("aria-labelledby")!)?.textContent).toBe("Retarget failed");
    const alert = block.querySelector("[role=alert]")!;
    expect(alert.textContent).toBe("Retarget failedThe source has no hips bone.");
    expect(block.querySelector(".error-block__icon")?.getAttribute("data-icon")).toBe("circle-x");
    expect(block.querySelector(".disclosure")).toBeNull();
    expect(block.querySelector(".error-block__actions")).toBeNull();
  });

  it("collapses the raw detail behind a disclosure and copies it", async () => {
    const writeText = stubClipboard();
    await render(<ErrorBlock title="Characterize failed" detail={RAW} labels={LABELS} />);
    const toggle = host.querySelector<HTMLButtonElement>(".disclosure__summary")!;
    expect(toggle.textContent).toBe("Details");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    const pre = host.querySelector<HTMLElement>(".error-block__pre")!;
    expect(pre.textContent).toBe(RAW);
    expect(pre.closest("[hidden]")).not.toBeNull();
    await act(async () => toggle.click());
    expect(pre.closest("[hidden]")).toBeNull();

    vi.useFakeTimers();
    const copy = host.querySelector<HTMLButtonElement>(".disclosure__actions button")!;
    // Icon-only: no visible text, the name rides on aria-label.
    expect(copy.textContent).toBe("");
    expect(copy.classList).toContain("button--icon");
    expect(copy.getAttribute("aria-label")).toBe("Copy");
    expect(copy.querySelector('[data-icon="copy"]')).not.toBeNull();
    await act(async () => copy.click());
    expect(writeText).toHaveBeenCalledWith(RAW);
    expect(copy.getAttribute("aria-label")).toBe("Copied");
    expect(copy.querySelector('[data-icon="check"]')).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(COPIED_MS));
    expect(copy.getAttribute("aria-label")).toBe("Copy");
  });

  it("leaves Copy out when the clipboard is unavailable and keeps the label on a refused copy", async () => {
    await render(<ErrorBlock title="Characterize failed" detail={RAW} labels={LABELS} defaultDetailOpen />);
    expect(host.querySelector(".disclosure__actions")).toBeNull();
    expect(host.querySelector(".disclosure__summary")!.getAttribute("aria-expanded")).toBe("true");

    const writeText = stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    await render(<ErrorBlock title="Characterize failed" detail={`${RAW}\n`} labels={LABELS} />);
    const copy = host.querySelector<HTMLButtonElement>(".disclosure__actions button")!;
    await act(async () => copy.click());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(copy.getAttribute("aria-label")).toBe("Copy");
  });

  it("renders actions", async () => {
    const onRetry = vi.fn();
    await render(<ErrorBlock title="Export failed" actions={<button type="button" onClick={onRetry}>Retry</button>} />);
    await act(async () => host.querySelector<HTMLButtonElement>(".error-block__actions button")!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("uses the error hue on the glyph and title only, with no edge bar", () => {
    const text = css("ErrorBlock.css");
    expect(text).toMatch(/\.error-block\s*\{[^}]*background:\s*var\(--layer-1\)/);
    expect(text).not.toMatch(/border(-left)?:[^;]*var\(--error\)/);
    expect(text).toMatch(/\.error-block__pre\s*\{[^}]*max-height:[^;]+;[^}]*overflow:\s*auto/);
    expect(text).not.toMatch(/-wash\)/);
    expect(text.match(/var\(--error\)/g)).toHaveLength(2);
  });
});

describe("EmptyState", () => {
  it("draws glyph, title and description without actions", async () => {
    await render(<EmptyState icon="inbox" title="No cases" description="Failed retargets show up here." />);
    const empty = host.querySelector(".empty-state")!;
    expect(empty.classList).not.toContain("empty-state--compact");
    const glyph = empty.querySelector(".empty-state__icon")!;
    expect(glyph.getAttribute("data-icon")).toBe("inbox");
    expect(glyph.getAttribute("width")).toBe("16");
    expect(glyph.getAttribute("aria-hidden")).toBe("true");
    expect(empty.querySelector(".empty-state__title")?.textContent).toBe("No cases");
    expect(empty.querySelector(".empty-state__description")?.textContent).toBe("Failed retargets show up here.");
    expect(empty.querySelector("button")).toBeNull();
  });

  it("renders one primary and one secondary action at md, and sm when compact", async () => {
    const onLoad = vi.fn();
    const onSample = vi.fn();
    await render(
      <EmptyState
        title="No source motion"
        primaryAction={{ label: "Open file", icon: "folder", onClick: onLoad }}
        secondaryAction={{ label: "Use sample", onClick: onSample }}
      />,
    );
    const buttons = [...host.querySelectorAll<HTMLButtonElement>(".empty-state__actions button")];
    expect(buttons.map((button) => button.textContent)).toEqual(["Use sample", "Open file"]);
    expect(host.querySelectorAll(".button--primary")).toHaveLength(1);
    expect(buttons[1].classList).toContain("button--primary");
    expect(buttons[1].classList).toContain("button--md");
    expect(buttons[0].classList).toContain("button--secondary");
    await act(async () => buttons[1].click());
    await act(async () => buttons[0].click());
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onSample).toHaveBeenCalledTimes(1);

    await render(<EmptyState compact icon="bone" title="No bones" primaryAction={{ label: "Map", onClick: onLoad }} />);
    expect(host.querySelector(".empty-state")!.classList).toContain("empty-state--compact");
    expect(host.querySelector(".empty-state__icon")!.getAttribute("width")).toBe("14");
    expect(host.querySelector(".empty-state__actions button")!.classList).toContain("button--sm");
  });

  it("keeps the glyph ink-4 and the face neutral", () => {
    const text = css("EmptyState.css");
    expect(text).toMatch(/\.empty-state__icon\s*\{[^}]*color:\s*var\(--ink-4\)/);
    expect(text).not.toMatch(/background/);
    expect(text).not.toMatch(/--mint/);
  });
});
