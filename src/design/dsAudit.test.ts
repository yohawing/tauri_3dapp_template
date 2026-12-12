// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDesignAudit, samplePath } from "./dsAudit";

/*
 * Smoke test only: jsdom has no layout and resolves no var(), so this checks
 * the DOM walk, exemptions, serialisation and the token / form / provenance
 * plumbing. The real verification is scripts/ds-audit.mjs in a browser
 * (with --sanity, which injects one violation per check).
 */

describe("design audit (jsdom smoke)", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, right: 10, bottom: 10, width: 10, height: 10, toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    if (typeof globalThis.CSS === "undefined") {
      (globalThis as { CSS?: unknown }).CSS = { supports: () => false };
    }
    document.head.innerHTML = "<style>:root { --ink: #e7e7e7; }</style>";
    document.body.innerHTML = `
      <div class="panel"><button class="prim-button">Run</button></div>
      <div data-ds-exempt="third-party widget"><button class="vendor-thing">X</button></div>
      <div class="ignored-zone"><span>skip</span></div>
      <section data-form-surface><input class="loose-input" /></section>
    `;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("walks visible elements, records exemptions and serialises every check", () => {
    const report = runDesignAudit({
      tokens: { en: { "--ink": "#e7e7e7", "--panel": "#0f0f0f" }, ja: {} },
      ignore: [{ selector: ".ignored-zone", reason: "demo content" }],
    });
    expect(report.exemptions.map((entry) => entry.reason).sort()).toEqual(["demo content", "third-party widget"]);
    expect(report.tokens.missing.map((entry) => entry.name)).toContain("--panel");
    expect(report.form.map((violation) => violation.rule)).toContain("outside-row");
    expect(report.form.find((violation) => violation.rule === "outside-row")?.sample).toBe("body > section > input.loose-input[type=text]");
    expect(report.provenance.available).toBe(false);
    expect(() => JSON.stringify(report)).not.toThrow();
    expect(document.querySelector("[data-ds-audit-probe]")).toBeNull();
  });

  it("writes short sample paths", () => {
    const button = document.querySelector("button")!;
    expect(samplePath(button)).toBe("body > div.panel > button.prim-button");
  });
});
