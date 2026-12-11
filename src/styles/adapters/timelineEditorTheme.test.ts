import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The editor's palette is CSS only (no TS-side theme export since upstream
// main), so the adapter is checked against the CSS texts themselves. Read
// from disk: vitest does not hand CSS text to `?raw` imports. Tests run from
// the repo root.
const STYLES = join(process.cwd(), "src", "styles");
const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
const adapter = readFileSync(join(STYLES, "adapters", "timeline-editor.css"), "utf8");
const editorCss = readFileSync(
  createRequire(join(process.cwd(), "package.json")).resolve("@yohawing/timeline-editor/styles.css"),
  "utf8",
);

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** `--name: value` pairs of the first rule whose selector is exactly `selector`. */
function variables(css: string, selector: string): Map<string, string> {
  const text = stripComments(css);
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(text);
  if (!block) throw new Error(`rule ${selector} not found`);
  return new Map(
    [...block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]),
  );
}

/** `--name: value;` declared in tokens.css. */
function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens);
  if (!match) throw new Error(`token --${name} not found`);
  return match[1].trim();
}

const mapped = variables(adapter, ":root .timeline-editor");
const editorPalette = variables(editorCss, ".timeline-editor");

/** Variables the template defines for its own rules, not read by the editor. */
const TEMPLATE_ONLY = new Set(["--timeline-selection-edge"]);

/** Editor variables that are not colours (layout, fonts, runtime zoom). */
const NON_COLOUR = /^--timeline-(?:font|mono|row-zoom|row-indent|[\w-]*(?:height|width))$/;

/** Colours the Canvas layer reads (react/canvasTheme.ts `tokens`). */
const CANVAS_VARS = [
  "row-divider", "row-group", "row-even", "row-odd", "grid-major", "grid-frame", "grid-minor",
  "selection", "clip-border", "clip-text", "clip-loop-line", "cue-label", "key", "key-selected",
  "key-border", "key-column", "waveform", "clip-text-dark", "clip-bg", "marker",
].map((name) => `--timeline-${name}`);

const CANVAS_COLOUR = /^(?:#[0-9a-f]{6}|rgba?\(\s*\d+,\s*\d+,\s*\d+(?:,\s*[\d.]+)?\s*\))$/i;
const TOKEN_REF = /^var\(--([\w-]+)\)$/;

/** v4 accent rule: the only mint in the timeline is selection. */
const MINT_VARS = ["--timeline-key-selected", "--timeline-selection", "--timeline-selection-edge"];

describe("timeline-editor adapter", () => {
  it("sets only variables the editor declares (plus the template's selected-row edge)", () => {
    const unknown = [...mapped.keys()].filter((name) => !editorPalette.has(name) && !TEMPLATE_ONLY.has(name));
    expect(unknown).toEqual([]);
  });

  it("maps every colour variable of the editor's palette, so no stock hue shows", () => {
    const colours = [...editorPalette.keys()].filter((name) => !NON_COLOUR.test(name));
    expect(colours.length).toBeGreaterThan(40);
    expect(colours.filter((name) => !mapped.has(name))).toEqual([]);
  });

  it("points every variable at a design token", () => {
    for (const [name, value] of mapped) {
      if (value === "transparent") continue;
      const ref = TOKEN_REF.exec(value);
      expect(ref, `${name}: ${value}`).not.toBeNull();
      expect(() => token(ref![1]), `${name}: ${value}`).not.toThrow();
    }
  });

  it("hands the Canvas layer plain hex / rgba colours", () => {
    // A browser substitutes var() in a custom property's computed value, so
    // the Canvas receives the token's own value: it must be a Canvas colour.
    for (const name of CANVAS_VARS) {
      const ref = TOKEN_REF.exec(mapped.get(name) ?? "");
      expect(ref, name).not.toBeNull();
      expect(token(ref![1]), `${name} -> --${ref![1]}`).toMatch(CANVAS_COLOUR);
    }
    expect(mapped.get("--timeline-font")).toBe("var(--font-sans)");
    expect(token("font-sans")).toContain("Geist Variable");
  });

  it("uses mint for selection only: selected keys, clips / markers and the selected row's edge", () => {
    const mint = [...mapped].filter(([, value]) => /var\(--mint/.test(value)).map(([name]) => name);
    expect(mint.sort()).toEqual([...MINT_VARS].sort());
    for (const name of MINT_VARS) expect(mapped.get(name)).toBe("var(--mint)");
    // The row fill stays neutral; the mint edge is drawn from its own variable.
    expect(mapped.get("--timeline-row-selected")).toBe("var(--layer-3)");
    // Both row highlights get the mint edge: the editor's playback-target
    // `.is-target-selected` and the host-owned `.is-selected` (selectedRowIds).
    const edgeRule = /([^{}]+)\{[^}]*box-shadow:\s*inset 2px 0 0 var\(--timeline-selection-edge\)/.exec(
      stripComments(adapter),
    );
    expect(edgeRule).not.toBeNull();
    const selectors = edgeRule![1].split(",").map((selector) => selector.trim());
    expect(selectors).toContain(".timeline-editor__row--target.is-target-selected");
    expect(selectors).toContain(".timeline-editor__row.is-selected");
    // Upstream fills both from --timeline-row-selected (layer-3 above).
    expect(stripComments(editorCss)).toMatch(
      /\.timeline-editor__row\.is-selected\s*\{[^}]*background:\s*var\(--timeline-row-selected\)/,
    );
  });

  it("draws the trim-handle hover in a colour that shows on the clip body", () => {
    // layer-3 on the layer-3 clip body was invisible; ink-3 is neutral and visible.
    expect(mapped.get("--timeline-trim-hover")).not.toBe(mapped.get("--timeline-clip-bg"));
    expect(mapped.get("--timeline-trim-hover")).toBe("var(--ink-3)");
  });

  it("keeps none of the fork-era names or selectors", () => {
    const text = stripComments(adapter);
    for (const retired of [
      "--timeline-row-line", "--timeline-key-stroke", "--timeline-item", "--timeline-hover",
      "--timeline-tab-active-text", "--timeline-row-color", "timeline-editor--no-tabs", "timeline-editor__zoom",
    ]) {
      expect(text, retired).not.toMatch(new RegExp(`${retired}(?![\\w-])`));
    }
  });
});
