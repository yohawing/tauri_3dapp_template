import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * Style guard: design-system rules enforced over the source text of every
 * CSS / TS / TSX file under src (test files and this guard excluded).
 *
 * Every rule is enforced (Phase 3 enabled the last skipped ones). Exceptions
 * are explicit allowlists next to the rule, each entry with its reason.
 */

const SRC = fileURLToPath(new URL("..", import.meta.url));

interface SourceFile {
  /** Path relative to src, with forward slashes. */
  path: string;
  text: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const files: SourceFile[] = walk(SRC)
  .map((full) => relative(SRC, full).split(sep).join("/"))
  .filter((path) => /\.(css|ts|tsx)$/.test(path))
  .filter((path) => !/\.test\.tsx?$/.test(path))
  .map((path) => ({ path, text: readFileSync(join(SRC, path), "utf8") }));

const cssFiles = files.filter((file) => file.path.endsWith(".css"));
const tsFiles = files.filter((file) => !file.path.endsWith(".css"));

const TOKENS = "styles/tokens.css";
const ADAPTERS = "styles/adapters/";

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Selector text of every rule (the part before each `{`), comments removed. */
function cssSelectors(css: string): string[] {
  const selectors: string[] = [];
  const pattern = /([^{};]+)\{/g;
  for (const match of stripCssComments(css).matchAll(pattern)) {
    const selector = match[1].trim();
    if (!selector.startsWith("@")) selectors.push(selector);
  }
  return selectors;
}

/** `property: value` declarations, comments removed. */
function cssDeclarations(css: string): { property: string; value: string }[] {
  const declarations: { property: string; value: string }[] = [];
  const pattern = /([-\w]+)\s*:\s*([^;{}]+)(?=[;}])/g;
  for (const match of stripCssComments(css).matchAll(pattern)) {
    declarations.push({ property: match[1].toLowerCase(), value: match[2].trim() });
  }
  return declarations;
}

function offenders(list: SourceFile[], test: (file: SourceFile) => boolean): string[] {
  return list.filter(test).map((file) => file.path).sort();
}

const RAW_COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const NAMED_COLOR = /(?:^|[\s,(])(?:white|black|red|green|blue|gray|grey|yellow|orange|purple|pink)(?=$|[\s,)])/i;
const TS_COLOR_LITERAL = /["'`](?:#[0-9a-f]{3,8}|(?:rgba?|hsla?)\([^"'`]*\))["'`]/i;

/** TS/TSX with comments removed (a `//` right after `:` is kept, for URLs). */
function stripTsComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/**
 * Scene data, not UI chrome: these colours are document / renderer values a
 * user could set, so they cannot be tokens.
 */
const TS_COLOR_ALLOWLIST: Record<string, string> = {
  "settings/model.ts": "default lighting colours stored in the settings envelope as sRGB hex",
  "timeline/adapters/fixtureDataSource.ts": "track and clip colours of the demo timeline document",
  "selfTestFixtures.ts": "background colour the dev lighting self-test sends to the renderer",
  "panels/nativeSceneDefaults.ts": "Native scene defaults (cube and key light colours) mirrored from renderer.rs for the reset arrows",
};

/**
 * Corners are subtle (`--radius-control` and the xs–lg scale). The fully round
 * pill is reserved for a few spots where the shape itself carries meaning.
 */
const PILL = /var\(--radius-pill\)|\b9{3,}px\b/;
const PILL_ALLOWLIST: Record<string, string> = {
  "components/controls/Toggle.css": "the switch track: a pill reads as an on/off switch",
  "styles/base.css": "scrollbar thumbs",
};

function usesPill(file: SourceFile): boolean {
  return cssDeclarations(file.text).some(({ property, value }) => !property.startsWith("--radius-pill") && PILL.test(value));
}

const MINT_REF = /var\(--mint[\w-]*\)|var\(--on-mint\)|79,\s*227,\s*193|#4fe3c1|#8af0d8/i;

/**
 * v4 accent rule: mint is rare. It marks the selected scene object, timeline
 * selection and the HUD live dot, and nothing else; focus, live scrub / drag
 * states, checked boxes and drop targets are neutral. tokens.css (where the
 * mint tokens are defined) is excluded; comments never count.
 */
const MINT_ALLOWLIST: Record<string, string> = {
  "panels/Outliner.css": "the 2px marker bar on the selected Outliner row",
  "styles/adapters/timeline-editor.css": "selected timeline keys, items and the selected target row's edge",
  "viewport/ViewportHost.css": "the viewport HUD live dot",
};

function usesMint(file: SourceFile): boolean {
  return file.path.endsWith(".css")
    ? cssDeclarations(file.text).some(({ value }) => MINT_REF.test(value))
    : MINT_REF.test(stripTsComments(file.text)) || /["'`]--(?:on-)?mint[\w-]*["'`]/.test(stripTsComments(file.text));
}
/**
 * Field-row rule ("Label | Input"): a labelled control lives in a field row
 * drawn by FormSurface / SchemaPropertyPanel (components/form,
 * components/property). Outside components/ and design/ (the catalog), no
 * TSX builds a row by hand: no row / label-cell classes or attributes, no
 * direct PropertyRow / PropertySection, no captioned Toggle. The live DOM is
 * checked by design/formAudit.ts.
 */
const HAND_BUILT_ROW =
  /\b(?:property-row|property-section|data-field-row|data-field-label|[\w-]*__field-row|[\w-]*__field-label|[\w-]*__row-title|[\w-]*__row-control)\b|<Property(?:Row|Section)\b|<Toggle\b[^>]*(?<![\w-])label=/;
const FIELD_ROW_ALLOWLIST: Record<string, string> = {};

function buildsFieldRowByHand(file: SourceFile): boolean {
  return HAND_BUILT_ROW.test(stripTsComments(file.text));
}

const LENGTH = /^-?(?:\d+|\d*\.\d+)(?:px|rem|em)?$/;

function splitTopLevelCommas(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
}

/** True when a shadow list has a layer that uses mint with a non-zero blur. */
function hasBlurredMintShadow(value: string): boolean {
  return splitTopLevelCommas(value).some((layer) => {
    if (!MINT_REF.test(layer)) return false;
    const lengths = layer
      .replace(/[\w-]*\([^()]*(?:\([^()]*\))*[^()]*\)/g, " ")
      .split(/\s+/)
      .filter((token) => LENGTH.test(token));
    return lengths.length >= 3 && Number.parseFloat(lengths[2]) !== 0;
  });
}

function importsModule(text: string, module: string): boolean {
  const escaped = module.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const pattern = new RegExp(
    `(?:from\\s*|import\\s*|import\\s*\\(\\s*|require\\s*\\(\\s*)["']${escaped}(?:/[^"']*)?["']`,
  );
  return pattern.test(text);
}

describe("style guard", () => {
  it("scans the source tree", () => {
    expect(cssFiles.map((file) => file.path)).toContain(TOKENS);
    expect(tsFiles.length).toBeGreaterThan(0);
  });

  it("has no raw colours in CSS outside tokens.css", () => {
    const found = offenders(
      cssFiles.filter((file) => file.path !== TOKENS),
      (file) => cssDeclarations(file.text).some(
        ({ property, value }) => !property.startsWith("--")
          ? RAW_COLOR.test(value) || NAMED_COLOR.test(value)
          : RAW_COLOR.test(value),
      ),
    );
    expect(found).toEqual([]);
  });

  it("has no raw colour literals in TS/TSX outside the scene-data allowlist", () => {
    const found = offenders(
      tsFiles.filter((file) => !(file.path in TS_COLOR_ALLOWLIST)),
      (file) => TS_COLOR_LITERAL.test(stripTsComments(file.text)),
    );
    expect(found).toEqual([]);
  });

  it("keeps the colour allowlist honest (every entry exists and still needs it)", () => {
    for (const path of Object.keys(TS_COLOR_ALLOWLIST)) {
      const file = tsFiles.find((candidate) => candidate.path === path);
      expect(file, path).toBeDefined();
      expect(TS_COLOR_LITERAL.test(stripTsComments(file!.text)), path).toBe(true);
    }
  });

  it("uses the pill radius only in the allowlisted spots", () => {
    const found = offenders(
      cssFiles.filter((file) => file.path !== TOKENS && !(file.path in PILL_ALLOWLIST)),
      usesPill,
    );
    expect(found).toEqual([]);
  });

  it("keeps the pill allowlist honest (every entry exists and still needs it)", () => {
    for (const path of Object.keys(PILL_ALLOWLIST)) {
      const file = cssFiles.find((candidate) => candidate.path === path);
      expect(file, path).toBeDefined();
      expect(usesPill(file!), path).toBe(true);
    }
  });

  it("uses mint only in the allowlisted spots", () => {
    const found = offenders(
      files.filter((file) => file.path !== TOKENS && !(file.path in MINT_ALLOWLIST)),
      usesMint,
    );
    expect(found).toEqual([]);
  });

  it("keeps the mint allowlist honest (every entry exists and still needs it)", () => {
    for (const path of Object.keys(MINT_ALLOWLIST)) {
      const file = files.find((candidate) => candidate.path === path);
      expect(file, path).toBeDefined();
      expect(usesMint(file!), path).toBe(true);
    }
  });

  it("builds field rows only through the form components", () => {
    const found = offenders(
      tsFiles.filter((file) => file.path.endsWith(".tsx"))
        .filter((file) => !file.path.startsWith("components/") && !file.path.startsWith("design/"))
        .filter((file) => !(file.path in FIELD_ROW_ALLOWLIST)),
      buildsFieldRowByHand,
    );
    expect(found).toEqual([]);
  });

  it("keeps the field-row allowlist honest (every entry exists and still needs it)", () => {
    for (const path of Object.keys(FIELD_ROW_ALLOWLIST)) {
      const file = tsFiles.find((candidate) => candidate.path === path);
      expect(file, path).toBeDefined();
      expect(buildsFieldRowByHand(file!), path).toBe(true);
    }
  });

  it("draws keyboard focus as one quiet 1px neutral ring", () => {
    const tokens = cssFiles.find((file) => file.path === TOKENS)!;
    const declarations = cssDeclarations(tokens.text);
    expect(declarations.find(({ property }) => property === "--focus-color")?.value).toBe("var(--ink-3)");
    expect(declarations.find(({ property }) => property === "--focus-ring")?.value).toBe("0 0 0 1px var(--focus-color)");
  });

  it("never draws a focus ring or outline thicker than 1px", () => {
    const found = offenders(cssFiles, (file) => cssDeclarations(file.text).some(
      ({ value }) => /var\(--focus-color\)/.test(value) && /(?:^|[\s,])(?!(?:0|1)px\b)\d*\.?\d+px\s+(?:solid\s+)?var\(--focus-color\)/.test(value),
    ));
    expect(found).toEqual([]);
  });

  it("never mentions the retired mint halo token", () => {
    // Spelled as a pattern so this file stays out of a plain-text grep.
    const retired = new RegExp(["g", "l", "o", "w"].join(""), "i");
    expect(offenders(files, (file) => retired.test(file.text))).toEqual([]);
  });

  it("has no blurred mint shadows", () => {
    const found = offenders(cssFiles, (file) => cssDeclarations(file.text).some(
      ({ property, value }) => (property === "box-shadow" || property === "text-shadow" || property.startsWith("--"))
        && hasBlurredMintShadow(value),
    ) || /drop-shadow\([^)]*(?:--mint|79,\s*227,\s*193)/i.test(stripCssComments(file.text)));
    expect(found).toEqual([]);
  });

  it("has no backdrop-filter", () => {
    const found = offenders(files, (file) => file.path.endsWith(".css")
      ? cssDeclarations(file.text).some(({ property }) => property === "backdrop-filter" || property === "-webkit-backdrop-filter")
      : /\b(?:Webkit)?[bB]ackdropFilter\s*:/.test(file.text));
    expect(found).toEqual([]);
  });

  it("has no text-transform: uppercase", () => {
    const found = offenders(files, (file) => file.path.endsWith(".css")
      ? cssDeclarations(file.text).some(({ property, value }) => property === "text-transform" && /uppercase/i.test(value))
      : /textTransform\s*:\s*["'`]uppercase/.test(file.text));
    expect(found).toEqual([]);
  });

  it("styles .dv- / .dockview- selectors only in styles/adapters/", () => {
    const found = offenders(
      cssFiles.filter((file) => !file.path.startsWith(ADAPTERS)),
      (file) => cssSelectors(file.text).some((selector) => /\.(?:dv|dockview)-/.test(selector)),
    );
    expect(found).toEqual([]);
  });

  it("styles .timeline-editor selectors only in styles/adapters/", () => {
    const found = offenders(
      cssFiles.filter((file) => !file.path.startsWith(ADAPTERS)),
      (file) => cssSelectors(file.text).some((selector) => /\.timeline-editor/.test(selector)),
    );
    expect(found).toEqual([]);
  });

  it("imports lucide-react only under components/icons/", () => {
    const found = offenders(
      tsFiles.filter((file) => !file.path.startsWith("components/icons/")),
      (file) => importsModule(file.text, "lucide-react"),
    );
    expect(found).toEqual([]);
  });

  it("imports @base-ui/react only under components/primitives/", () => {
    const found = offenders(
      tsFiles.filter((file) => !file.path.startsWith("components/primitives/")),
      (file) => importsModule(file.text, "@base-ui/react"),
    );
    expect(found).toEqual([]);
  });
});

describe("style guard helpers", () => {
  it("finds hand-built field rows, not mentions in comments", () => {
    const tsx = (text: string) => buildsFieldRowByHand({ path: "panels/X.tsx", text });
    expect(tsx('<div className="property-row">')).toBe(true);
    expect(tsx('<div className="viewport-host__field-row">')).toBe(true);
    expect(tsx("<span data-field-label>")).toBe(true);
    expect(tsx("<PropertyRow label={x}>")).toBe(true);
    expect(tsx('<Toggle checked label="Grid" onChange={f} />')).toBe(true);
    expect(tsx("// a property-row in a comment")).toBe(false);
    expect(tsx("<FormSurface form={FORM} />")).toBe(false);
    expect(tsx('<Toggle checked aria-label="Grid" onChange={f} />')).toBe(false);
  });

  it("detects blurred mint shadows and ignores crisp rings", () => {
    expect(hasBlurredMintShadow("0 0 18px rgba(79, 227, 193, 0.45)")).toBe(true);
    expect(hasBlurredMintShadow("0 0 0 1px var(--mint), 0 0 6px var(--mint-line)")).toBe(true);
    expect(hasBlurredMintShadow("0 0 0 1.5px var(--mint)")).toBe(false);
    expect(hasBlurredMintShadow("inset 2px 0 0 var(--mint)")).toBe(false);
    expect(hasBlurredMintShadow("0 16px 40px rgba(0, 0, 0, 0.55)")).toBe(false);
  });

  it("finds mint in declarations and TS, not in comments", () => {
    const css = (text: string) => usesMint({ path: "x.css", text });
    const ts = (text: string) => usesMint({ path: "x.tsx", text });
    expect(css(".a { box-shadow: inset 2px 0 0 var(--mint); }")).toBe(true);
    expect(css(".a { background: var(--mint-wash); }")).toBe(true);
    expect(css(".a { color: var(--on-mint); }")).toBe(true);
    expect(css("/* var(--mint) */ .a { color: var(--ink); }")).toBe(false);
    expect(ts('const s = { color: "var(--mint)" };')).toBe(true);
    expect(ts('el.style.setProperty("--x", "--mint-line");')).toBe(true);
    expect(ts("// var(--mint)\nconst a = 1;")).toBe(false);
  });

  it("matches library imports and their subpaths only", () => {
    expect(importsModule('import { Box } from "lucide-react";', "lucide-react")).toBe(true);
    expect(importsModule('import { Menu } from "@base-ui/react/menu";', "@base-ui/react")).toBe(true);
    expect(importsModule('const m = await import("@base-ui/react");', "@base-ui/react")).toBe(true);
    expect(importsModule('import x from "lucide-react-native";', "lucide-react")).toBe(false);
  });

  it("finds library selectors but not class names in values", () => {
    expect(cssSelectors(".a .dv-tab, .b { color: var(--ink); }")).toEqual([".a .dv-tab, .b"]);
    expect(cssSelectors("@media (max-width: 900px) { .x { top: 0; } }")).toEqual([".x"]);
  });
});
