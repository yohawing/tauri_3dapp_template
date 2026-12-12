/*
 * Pure helpers of the design-system audit (dsAudit.ts): colour parsing and
 * matching, scale matching, rule-origin classification, and tokens.css
 * parsing with textual var() resolution. No DOM access here, so the Node CLI
 * (scripts/ds-audit.mjs) can load this file too, and every verdict is unit
 * tested in dsAuditCore.test.ts.
 */

/** A colour as 0–255 sRGB channels and a 0–1 alpha. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Channel tolerance: rgb channels within 1, alpha within 0.01. */
export const COLOR_TOLERANCE = { rgb: 1, alpha: 0.01 };

/** Length tolerance (px) for font sizes and radii on their scales. */
export const SCALE_TOLERANCE = 0.25;

/** Radii at or above this many px are the pill shape. */
export const PILL_RADIUS_PX = 999;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Splits on `separator` outside parentheses and quotes. */
export function splitTopLevel(value: string, separator = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (quote) {
      if (char === "\\") i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "\"" || char === "'") quote = char;
    else if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === separator && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

function parseChannel(token: string, scale: number): number | null {
  if (token === "none") return 0;
  const percent = token.endsWith("%");
  const number = Number.parseFloat(token);
  if (!Number.isFinite(number)) return null;
  return percent ? (number / 100) * scale : number;
}

function parseAlpha(token: string | undefined): number | null {
  if (token === undefined) return 1;
  const value = parseChannel(token, 1);
  return value === null ? null : clamp(value, 0, 1);
}

/**
 * Parses the colour forms a browser serialises computed colours as (rgb(),
 * rgba(), color(srgb ...)), plus hex and `transparent` for token text.
 * Returns null for anything else (oklch, named colours, ...); the browser
 * side converts those through a canvas.
 */
export function parseColor(text: string): Rgba | null {
  const value = text.trim().toLowerCase();
  if (value === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3,8})$/.exec(value);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) digits = digits.split("").map((d) => d + d).join("");
    if (digits.length !== 6 && digits.length !== 8) return null;
    const channel = (index: number) => Number.parseInt(digits.slice(index, index + 2), 16);
    return { r: channel(0), g: channel(2), b: channel(4), a: digits.length === 8 ? Math.round((channel(6) / 255) * 1000) / 1000 : 1 };
  }
  const fn = /^(rgba?|color)\((.*)\)$/.exec(value);
  if (!fn) return null;
  const body = fn[2].trim();
  if (fn[1] === "color") {
    const match = /^srgb\s+(\S+)\s+(\S+)\s+(\S+)(?:\s*\/\s*(\S+))?$/.exec(body);
    if (!match) return null;
    const [r, g, b] = [match[1], match[2], match[3]].map((token) => parseChannel(token, 1));
    const a = parseAlpha(match[4]);
    if (r === null || g === null || b === null || a === null) return null;
    return { r: clamp(r * 255, 0, 255), g: clamp(g * 255, 0, 255), b: clamp(b * 255, 0, 255), a };
  }
  let tokens: string[];
  let alphaToken: string | undefined;
  if (body.includes(",")) {
    tokens = body.split(",").map((token) => token.trim());
    if (tokens.length === 4) alphaToken = tokens.pop();
  } else {
    const [channels, alpha] = body.split("/").map((token) => token.trim());
    tokens = channels.split(/\s+/);
    alphaToken = alpha;
  }
  if (tokens.length !== 3) return null;
  const [r, g, b] = tokens.map((token) => parseChannel(token, 255));
  const a = parseAlpha(alphaToken);
  if (r === null || g === null || b === null || a === null) return null;
  return { r: clamp(r, 0, 255), g: clamp(g, 0, 255), b: clamp(b, 0, 255), a };
}

export function isTransparent(color: Rgba): boolean {
  return color.a <= 0.001;
}

/** True when two colours are equal within COLOR_TOLERANCE. */
export function colorsMatch(a: Rgba, b: Rgba, tolerance = COLOR_TOLERANCE): boolean {
  return Math.abs(a.r - b.r) <= tolerance.rgb
    && Math.abs(a.g - b.g) <= tolerance.rgb
    && Math.abs(a.b - b.b) <= tolerance.rgb
    && Math.abs(a.a - b.a) <= tolerance.alpha;
}

/** A stable, comma-separated key for grouping ("r,g,b,a", channels rounded). */
export function colorKey(color: Rgba): string {
  const round = (value: number) => Math.round(value);
  return `${round(color.r)},${round(color.g)},${round(color.b)},${Math.round(color.a * 1000) / 1000}`;
}

/** Names of the palette entries a colour matches, in palette order. */
export function paletteMatches<T extends { name: string; color: Rgba }>(color: Rgba, palette: readonly T[]): T[] {
  return palette.filter((entry) => colorsMatch(color, entry.color));
}

export interface ScaleEntry {
  name: string;
  px: number;
}

/** The scale entry a length matches within the tolerance, or null. */
export function matchScale(px: number, scale: readonly ScaleEntry[], tolerance = SCALE_TOLERANCE): ScaleEntry | null {
  return scale.find((entry) => Math.abs(entry.px - px) <= tolerance) ?? null;
}

export type RadiusVerdict =
  | { kind: "zero" }
  | { kind: "scale"; token: string }
  | { kind: "pill" }
  | { kind: "circle" }
  | { kind: "off" };

/**
 * Verdict for one corner radius (px) of a box (width × height px): 0, a step
 * of the radius scale, a pill (>= 999px), or at least half the shorter side
 * (a circle or a fully rounded end). Anything else is off the scale.
 */
export function radiusVerdict(px: number, width: number, height: number, scale: readonly ScaleEntry[], tolerance = SCALE_TOLERANCE): RadiusVerdict {
  if (px <= tolerance) return { kind: "zero" };
  const step = matchScale(px, scale, tolerance);
  if (step) return { kind: "scale", token: step.name };
  if (px >= PILL_RADIUS_PX) return { kind: "pill" };
  if (px >= Math.min(width, height) / 2 - tolerance) return { kind: "circle" };
  return { kind: "off" };
}

/** px of a computed length ("4px", "50%" of `reference`); null otherwise. */
export function parseLengthPx(text: string, reference = 0): number | null {
  const value = text.trim();
  const number = Number.parseFloat(value);
  if (!Number.isFinite(number)) return null;
  if (value.endsWith("%")) return (number / 100) * reference;
  if (value.endsWith("px") || /^-?[\d.]+$/.test(value)) return number;
  return null;
}

export type RuleOrigin = "template" | "vendor" | "app";

/** Default: a path inside a checkout of the template's `src/`. */
export const DEFAULT_DS_SOURCE_PATTERN = "tauri_3dapp_template[^/\\\\]*[/\\\\]src[/\\\\]";

/**
 * Default: an installed package (`node_modules/`), a vendored one
 * (`vendor/<name>/`, the template's submodule layout), or a package's built
 * output (`dist/`). Vite serves linked packages by their real path, without
 * node_modules, and an app does not author CSS in a `dist/` folder.
 */
export const DEFAULT_VENDOR_SOURCE_PATTERN = "[/\\\\](?:node_modules|vendor|dist)[/\\\\]";

/** Origin of a stylesheet source (Vite dev id, link href or inline label). */
export function classifyOrigin(
  source: string,
  dsSourcePattern: RegExp,
  vendorSourcePattern: RegExp = new RegExp(DEFAULT_VENDOR_SOURCE_PATTERN, "i"),
): RuleOrigin {
  if (dsSourcePattern.test(source)) return "template";
  if (vendorSourcePattern.test(source)) return "vendor";
  return "app";
}

/** True when two colours have the same rgb (within tolerance) but a different alpha. */
export function sameHue(a: Rgba, b: Rgba, tolerance = COLOR_TOLERANCE): boolean {
  return Math.abs(a.r - b.r) <= tolerance.rgb
    && Math.abs(a.g - b.g) <= tolerance.rgb
    && Math.abs(a.b - b.b) <= tolerance.rgb;
}

/** Shortens a source path for display: from `src/` or the package after `node_modules/`. */
export function shortSource(source: string): string {
  const path = source.replace(/\\/g, "/").replace(/[?#].*$/, "");
  const modules = path.lastIndexOf("/node_modules/");
  if (modules >= 0) return path.slice(modules + 1);
  const parts = path.split("/");
  const src = parts.lastIndexOf("src");
  if (src > 0) return parts.slice(Math.max(0, src - 1)).join("/");
  return parts.slice(-3).join("/");
}

/** Computed CSS properties whose rules count as visual styling of a control. */
export function isVisualProperty(name: string): boolean {
  if (name.startsWith("--")) return false;
  return /^(?:background|border|padding|font|outline)/.test(name)
    || name === "color"
    || name === "height"
    || name === "min-height"
    || name === "box-shadow";
}

/** Selector-list parts that can match an element (pseudo-element parts dropped). */
export function selectorParts(selectorText: string): string[] {
  return splitTopLevel(selectorText).filter(
    (part) => !part.includes("::") && !/:(?:before|after|first-line|first-letter)\b/i.test(part),
  );
}

/** True when a selector part names a class (outside attribute brackets and strings). */
export function selectorHasClass(part: string): boolean {
  const bare = part.replace(/\[[^\]]*\]/g, "").replace(/"[^"]*"|'[^']*'/g, "");
  return /\.[_a-zA-Z-]/.test(bare);
}

/** First family of a font-family list, unquoted and lower-cased. */
export function firstFamily(fontFamily: string): string {
  const first = splitTopLevel(fontFamily)[0] ?? "";
  return first.replace(/^["']|["']$/g, "").trim().toLowerCase();
}

/** Normalises a custom property value for comparison. */
export function normalizeTokenValue(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")");
}

export interface TokenBlocks {
  /** Declarations of the `:root` block(s). */
  root: Record<string, string>;
  /** Declarations of the `:root:lang(ja)` block(s). */
  ja: Record<string, string>;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function declarationsOf(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const declaration of splitTopLevel(body, ";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim();
    if (!name.startsWith("--")) continue;
    out[name] = declaration.slice(colon + 1).trim();
  }
  return out;
}

/** Custom property declarations of the `:root` and `:root:lang(ja)` blocks of a tokens.css. */
export function parseTokensCss(css: string): TokenBlocks {
  const blocks: TokenBlocks = { root: {}, ja: {} };
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of stripComments(css).matchAll(pattern)) {
    const selector = match[1].trim().replace(/\s+/g, "");
    if (selector === ":root") Object.assign(blocks.root, declarationsOf(match[2]));
    else if (selector === ":root:lang(ja)") Object.assign(blocks.ja, declarationsOf(match[2]));
  }
  return blocks;
}

/** Resolves var() references textually against `values` (fallbacks honoured). */
export function resolveVars(value: string, values: Record<string, string>, depth = 0): string {
  if (depth > 16) return value;
  let out = "";
  let index = 0;
  while (index < value.length) {
    const start = value.indexOf("var(", index);
    if (start < 0) {
      out += value.slice(index);
      break;
    }
    out += value.slice(index, start);
    let level = 0;
    let end = start + 3;
    for (; end < value.length; end += 1) {
      if (value[end] === "(") level += 1;
      else if (value[end] === ")") {
        level -= 1;
        if (level === 0) break;
      }
    }
    const inner = value.slice(start + 4, end);
    const comma = splitTopLevel(inner).length > 1 ? inner.indexOf(",") : -1;
    const name = (comma >= 0 ? inner.slice(0, comma) : inner).trim();
    const fallback = comma >= 0 ? inner.slice(comma + 1).trim() : null;
    const replacement = values[name] ?? fallback;
    out += replacement === null ? value.slice(start, end + 1) : resolveVars(replacement, values, depth + 1);
    index = end + 1;
  }
  return out;
}

/** Expected token values per document language, var() resolved. */
export function expectedTokens(css: string): { en: Record<string, string>; ja: Record<string, string> } {
  const blocks = parseTokensCss(css);
  const jaRaw = { ...blocks.root, ...blocks.ja };
  const resolveAll = (raw: Record<string, string>) =>
    Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, resolveVars(value, raw)]));
  return { en: resolveAll(blocks.root), ja: resolveAll(jaRaw) };
}

/** Keeps the `limit` largest groups (by `count`), and reports how many were dropped. */
export function capGroups<T extends { count: number }>(groups: T[], limit: number): { groups: T[]; dropped: number } {
  const sorted = [...groups].sort((a, b) => b.count - a.count);
  return { groups: sorted.slice(0, limit), dropped: Math.max(0, sorted.length - limit) };
}
