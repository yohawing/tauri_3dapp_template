import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_DS_SOURCE_PATTERN,
  capGroups,
  classifyOrigin,
  colorKey,
  colorsMatch,
  expectedTokens,
  firstFamily,
  isVisualProperty,
  matchScale,
  normalizeTokenValue,
  paletteMatches,
  parseColor,
  parseLengthPx,
  parseTokensCss,
  radiusVerdict,
  resolveVars,
  sameHue,
  selectorHasClass,
  selectorParts,
  shortSource,
  splitTopLevel,
} from "./dsAuditCore";

const RADII = [
  { name: "--radius-xs", px: 2 },
  { name: "--radius-sm", px: 3 },
  { name: "--radius-md", px: 4 },
  { name: "--radius-lg", px: 6 },
];

const TYPE = [
  { name: "--font-size-caption", px: 11 },
  { name: "--font-size-label", px: 12 },
  { name: "--font-size-body", px: 13 },
  { name: "--font-size-heading", px: 16 },
  { name: "--font-size-title", px: 20 },
];

describe("colour parsing", () => {
  it("reads the forms browsers serialise computed colours as", () => {
    expect(parseColor("rgb(15, 15, 15)")).toEqual({ r: 15, g: 15, b: 15, a: 1 });
    expect(parseColor("rgba(255, 255, 255, 0.04)")).toEqual({ r: 255, g: 255, b: 255, a: 0.04 });
    expect(parseColor("rgb(255 255 255 / 4%)")).toEqual({ r: 255, g: 255, b: 255, a: 0.04 });
    expect(parseColor("color(srgb 1 0 0.5 / 0.5)")).toEqual({ r: 255, g: 0, b: 127.5, a: 0.5 });
    expect(parseColor("transparent")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it("reads hex token text", () => {
    expect(parseColor("#4fe3c1")).toEqual({ r: 79, g: 227, b: 193, a: 1 });
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor("#00000080")?.a).toBeCloseTo(0.502, 3);
  });

  it("returns null for forms it cannot read", () => {
    expect(parseColor("oklch(0.7 0.1 180)")).toBeNull();
    expect(parseColor("red")).toBeNull();
    expect(parseColor("rgb(1, 2)")).toBeNull();
  });
});

describe("colour matching", () => {
  const palette = [
    { name: "--panel", color: parseColor("#0f0f0f")! },
    { name: "--layer-2", color: parseColor("rgba(255, 255, 255, 0.07)")! },
  ];

  it("accepts one channel step and 0.01 alpha", () => {
    expect(colorsMatch(parseColor("rgb(16, 15, 14)")!, palette[0].color)).toBe(true);
    expect(colorsMatch(parseColor("rgba(255, 255, 255, 0.075)")!, palette[1].color)).toBe(true);
  });

  it("fails an off-palette colour", () => {
    expect(paletteMatches(parseColor("rgb(18, 15, 15)")!, palette)).toEqual([]);
    expect(paletteMatches(parseColor("rgba(255, 255, 255, 0.09)")!, palette)).toEqual([]);
    expect(paletteMatches(parseColor("rgb(15, 15, 15)")!, palette).map((entry) => entry.name)).toEqual(["--panel"]);
  });

  it("tells an alpha variant of a palette colour from an unrelated one", () => {
    expect(sameHue(parseColor("rgba(15, 15, 15, 0.72)")!, palette[0].color)).toBe(true);
    expect(sameHue(parseColor("rgb(18, 15, 15)")!, palette[0].color)).toBe(false);
  });

  it("keys colours stably", () => {
    expect(colorKey({ r: 15.4, g: 15, b: 15, a: 0.86 })).toBe("15,15,15,0.86");
  });
});

describe("scales", () => {
  it("matches a font size within a quarter pixel and fails 15px", () => {
    expect(matchScale(13.2, TYPE)?.name).toBe("--font-size-body");
    expect(matchScale(15, TYPE)).toBeNull();
    expect(matchScale(12.5, TYPE)).toBeNull();
  });

  it("judges radii: zero, scale, pill, circle, off", () => {
    expect(radiusVerdict(0, 40, 20, RADII)).toEqual({ kind: "zero" });
    expect(radiusVerdict(3, 40, 20, RADII)).toEqual({ kind: "scale", token: "--radius-sm" });
    expect(radiusVerdict(999, 40, 20, RADII)).toEqual({ kind: "pill" });
    expect(radiusVerdict(10, 20, 20, RADII)).toEqual({ kind: "circle" });
    expect(radiusVerdict(5, 40, 20, RADII)).toEqual({ kind: "off" });
    expect(radiusVerdict(8, 40, 20, RADII)).toEqual({ kind: "off" });
  });

  it("reads computed lengths and percentages", () => {
    expect(parseLengthPx("4px")).toBe(4);
    expect(parseLengthPx("50%", 30)).toBe(15);
    expect(parseLengthPx("auto")).toBeNull();
  });
});

describe("rule origin", () => {
  const pattern = new RegExp(DEFAULT_DS_SOURCE_PATTERN, "i");

  it("classifies template, vendor and app sources", () => {
    expect(classifyOrigin("F:/Develop/tauri_3dapp_template-wt-x/src/components/controls/Button.css", pattern)).toBe("template");
    expect(classifyOrigin("F:/Develop/yw-retarget-web/external/tauri_3dapp_template/src/styles/base.css", pattern)).toBe("template");
    expect(classifyOrigin("F:\\Develop\\tauri_3dapp_template\\src\\styles\\tokens.css", pattern)).toBe("template");
    expect(classifyOrigin("F:/Develop/app/node_modules/dockview-core/dist/styles/dockview.css", pattern)).toBe("vendor");
    expect(classifyOrigin("F:/Develop/yw-retarget-web/apps/web/src/App.css", pattern)).toBe("app");
    expect(classifyOrigin("F:/Develop/tauri_3dapp_template/node_modules/x/y.css", pattern)).toBe("vendor");
    expect(classifyOrigin("F:/Develop/tauri_3dapp_template-wt-x/vendor/timeline-editor/dist/timeline.css", pattern)).toBe("vendor");
    expect(classifyOrigin("F:/Develop/timeline-editor/dist/timeline.css", pattern)).toBe("vendor");
    expect(classifyOrigin("inline <style> #3", pattern)).toBe("app");
    expect(classifyOrigin("F:/x/lib/y.css", pattern, /[/\\]lib[/\\]/)).toBe("vendor");
  });

  it("shortens sources for display", () => {
    expect(shortSource("F:/Develop/yw-retarget-web/apps/web/src/App.css")).toBe("web/src/App.css");
    expect(shortSource("F:/Develop/a/node_modules/dockview-core/dist/x.css?v=1")).toBe("node_modules/dockview-core/dist/x.css");
  });

  it("keeps visual properties only", () => {
    expect(isVisualProperty("background-color")).toBe(true);
    expect(isVisualProperty("border-top-left-radius")).toBe(true);
    expect(isVisualProperty("padding-left")).toBe(true);
    expect(isVisualProperty("color")).toBe(true);
    expect(isVisualProperty("min-height")).toBe(true);
    expect(isVisualProperty("width")).toBe(false);
    expect(isVisualProperty("cursor")).toBe(false);
    expect(isVisualProperty("--x")).toBe(false);
  });

  it("drops pseudo-element selector parts and finds classes", () => {
    expect(selectorParts(".a::before, .b:hover, .c:after, :is(.d, .e)")).toEqual([".b:hover", ":is(.d, .e)"]);
    expect(selectorHasClass("button.prim-button")).toBe(true);
    expect(selectorHasClass("button[data-x='a.b']")).toBe(false);
    expect(selectorHasClass("*:focus-visible")).toBe(false);
  });
});

describe("tokens", () => {
  const css = `
    :root {
      /* comment with { braces } */
      --ink: #e7e7e7;
      --font-jp: "Noto Sans JP Variable", sans-serif;
      --font-sans: "Geist Variable", var(--font-jp), system-ui;
      --focus: var(--missing, var(--ink));
      --size: 0.6875rem;
    }
    :root:lang(ja) { --size: 0.75rem; }
    .other { --ink: red; }
  `;

  it("parses the root and ja blocks only", () => {
    const blocks = parseTokensCss(css);
    expect(Object.keys(blocks.root)).toEqual(["--ink", "--font-jp", "--font-sans", "--focus", "--size"]);
    expect(blocks.ja).toEqual({ "--size": "0.75rem" });
  });

  it("resolves var() textually, with fallbacks", () => {
    const expected = expectedTokens(css);
    expect(expected.en["--font-sans"]).toBe("\"Geist Variable\", \"Noto Sans JP Variable\", sans-serif, system-ui");
    expect(expected.en["--focus"]).toBe("#e7e7e7");
    expect(expected.en["--size"]).toBe("0.6875rem");
    expect(expected.ja["--size"]).toBe("0.75rem");
    expect(resolveVars("var(--nope)", {})).toBe("var(--nope)");
  });

  it("normalises values so serialisation differences do not count", () => {
    expect(normalizeTokenValue("  0 16px 40px rgba(0,0,0,0.55) ")).toBe(normalizeTokenValue("0 16px 40px rgba(0, 0, 0, 0.55)"));
    expect(normalizeTokenValue("#E7E7E7")).toBe("#e7e7e7");
    expect(normalizeTokenValue("#e7e7e8")).not.toBe(normalizeTokenValue("#e7e7e7"));
  });

  it("reads the real tokens.css", () => {
    const real = readFileSync(fileURLToPath(new URL("../styles/tokens.css", import.meta.url)), "utf8");
    const expected = expectedTokens(real);
    expect(expected.en["--radius-control"]).toBe("0.1875rem");
    expect(expected.en["--font-size-caption"]).toBe("0.6875rem");
    expect(expected.ja["--font-size-caption"]).toBe("0.75rem");
    expect(expected.en["--font-sans"]).not.toContain("var(");
    expect(Object.keys(expected.en).length).toBeGreaterThan(50);
  });
});

describe("misc", () => {
  it("splits top level and takes the first family", () => {
    expect(splitTopLevel("a, f(b, c), 'd, e'")).toEqual(["a", "f(b, c)", "'d, e'"]);
    expect(firstFamily("\"Geist Variable\", Geist, sans-serif")).toBe("geist variable");
  });

  it("caps groups by count", () => {
    const { groups, dropped } = capGroups([{ count: 1 }, { count: 5 }, { count: 3 }], 2);
    expect(groups.map((group) => group.count)).toEqual([5, 3]);
    expect(dropped).toBe(1);
  });
});
