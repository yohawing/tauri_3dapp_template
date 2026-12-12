/*
 * Design-system conformance audit over the rendered page.
 *
 * Measures whether a page actually shows the template's design system:
 * token integrity, palette, typography, radii, heights and form rows (the
 * existing size and form audits), and where each interactive control's
 * styling comes from (template, app or vendor rules). Every check looks at
 * visible elements only and skips `<canvas>`, anything inside
 * `[data-ds-exempt="<reason>"]` and the caller's ignore selectors (each with
 * a reason). It reports; it does not decide what is acceptable.
 *
 * Driven by scripts/ds-audit.mjs (Playwright), which serves this module into
 * any app's page, so it imports nothing but its siblings. The report is
 * plain JSON.
 */

import { auditForm, type FormRule } from "./formAudit";
import { groupKey, runSizeAudit, type SizeAuditGroup } from "./sizeAudit";
import {
  DEFAULT_DS_SOURCE_PATTERN,
  DEFAULT_VENDOR_SOURCE_PATTERN,
  capGroups,
  classifyOrigin,
  colorKey,
  firstFamily,
  isTransparent,
  isVisualProperty,
  normalizeTokenValue,
  paletteMatches,
  parseColor,
  parseLengthPx,
  radiusVerdict,
  sameHue,
  selectorHasClass,
  selectorParts,
  shortSource,
  type Rgba,
  type RuleOrigin,
  type ScaleEntry,
} from "./dsAuditCore";

export interface DesignAuditOptions {
  /** Expected template token values per language (from tokens.css, var() resolved). */
  tokens: { en: Record<string, string>; ja: Record<string, string> };
  /** Subtrees to skip, each with its reason. */
  ignore?: { selector: string; reason: string }[];
  /** Regex source: a stylesheet path matching it is the template's. */
  dsSourcePattern?: string;
  /** Regex source: a stylesheet path matching it (and not the template) is a vendor package. */
  vendorSourcePattern?: string;
  /** Audit only under this element (selector); tokens are always global. */
  root?: string;
  /** Groups kept per check (largest first). */
  maxGroups?: number;
}

export interface PaletteEntry {
  name: string;
  value: string;
  color: Rgba;
  key: string;
  origin: RuleOrigin | "unknown";
  source: string;
}

export interface ColorGroup {
  component: string;
  property: string;
  color: string;
  count: number;
  samples: string[];
}

export interface CountGroup {
  component: string;
  value: string;
  count: number;
  samples: string[];
}

export interface ProvenanceGroup {
  component: string;
  verdict: ProvenanceClass;
  count: number;
  appFiles: string[];
  properties: string[];
  samples: string[];
}

export type ProvenanceClass = "ds" | "ds+override" | "app" | "vendor" | "unstyled";

export interface DesignAuditReport {
  url: string;
  lang: string;
  viewport: { width: number; height: number };
  elementsChecked: number;
  exemptions: { what: string; reason: string; elements: number }[];
  tokens: {
    expectedFor: "en" | "ja";
    checked: number;
    missing: { name: string; expected: string }[];
    overridden: { name: string; expected: string; actual: string }[];
  };
  palette: {
    entries: { name: string; key: string; origin: string; source: string }[];
    offPalette: ColorGroup[];
    offPaletteDropped: number;
    appColorsInUse: { name: string; key: string; source: string; uses: number; sameAsTemplate: string[] }[];
    /** Info: a palette colour's rgb at another alpha (not counted as off-palette). */
    alphaVariants: (ColorGroup & { token: string })[];
    mint: ColorGroup[];
  };
  typography: {
    stacks: { sans: string; mono: string };
    scale: ScaleEntry[];
    offStack: CountGroup[];
    offScale: CountGroup[];
    fonts: { family: string; faces: number; loaded: number }[];
  };
  radius: {
    scale: ScaleEntry[];
    offScale: CountGroup[];
    pill: CountGroup[];
  };
  sizes: {
    offScale: SizeAuditGroup[];
    inconsistent: SizeAuditGroup[];
    groups: number;
  };
  form: { rule: FormRule; message: string; sample: string }[];
  provenance: {
    available: boolean;
    reason?: string;
    controls: number;
    counts: Record<ProvenanceClass, number>;
    groups: ProvenanceGroup[];
  };
}

const TYPE_SCALE = ["--font-size-caption", "--font-size-label", "--font-size-body", "--font-size-heading", "--font-size-title"];
const RADIUS_SCALE = ["--radius-xs", "--radius-sm", "--radius-md", "--radius-lg"];
const SVG_SHAPES = new Set(["path", "circle", "rect", "line", "polyline", "polygon", "ellipse", "text", "tspan", "use"]);
const MINT_TOKEN = /^--(?:on-)?mint/;
const PROBE_ATTR = "data-ds-audit-probe";
const SIDES = ["top", "right", "bottom", "left"] as const;
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;

export const CONTROL_SELECTOR = [
  "button",
  "a[href]",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  ...["button", "tab", "switch", "checkbox", "radio", "slider", "combobox", "menuitem", "option", "treeitem", "spinbutton"]
    .map((role) => `[role='${role}']`),
].join(", ");

/** `tag.class1.class2 > ...`, at most three levels, outermost first. */
export function samplePath(element: Element): string {
  const parts: string[] = [];
  for (let node: Element | null = element; node && parts.length < 3 && node !== node.ownerDocument.documentElement; node = node.parentElement) {
    const classes = Array.from(node.classList).slice(0, 2).join(".");
    const type = node.tagName === "INPUT" ? `[type=${node.getAttribute("type") ?? "text"}]` : "";
    parts.unshift(`${node.tagName.toLowerCase()}${classes ? `.${classes}` : ""}${type}`);
  }
  return parts.join(" > ");
}

function componentKey(element: Element): string {
  return groupKey(element) ?? element.tagName.toLowerCase();
}

function ownText(element: Element): boolean {
  return Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "");
}

/** Grouping helper that caps samples per group. */
class Groups<G extends { count: number; samples: string[] }> {
  private readonly map = new Map<string, G>();
  add(key: string, make: () => G, element: Element): G {
    let group = this.map.get(key);
    if (!group) {
      group = make();
      this.map.set(key, group);
    }
    group.count += 1;
    if (group.samples.length < 3) {
      const path = samplePath(element);
      if (!group.samples.includes(path)) group.samples.push(path);
    }
    return group;
  }
  list(): G[] {
    return [...this.map.values()];
  }
}

/** Probes resolve token values the way the page sees them (UI scale, lang). */
class Probe {
  private readonly element: HTMLElement;
  private canvas: CanvasRenderingContext2D | null | undefined;
  constructor(private readonly doc: Document) {
    this.element = doc.createElement("div");
    this.element.setAttribute(PROBE_ATTR, "");
    this.element.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:1px;height:1px;left:-10px;top:-10px;";
    doc.body.append(this.element);
  }
  computed(property: string, value: string): string {
    this.element.style.setProperty(property, value);
    const out = this.doc.defaultView!.getComputedStyle(this.element).getPropertyValue(property);
    this.element.style.removeProperty(property);
    return out;
  }
  px(property: string, value: string): number {
    return Number.parseFloat(this.computed(property, value));
  }
  /**
   * Any computed colour string as RGBA. oklch / lab / ... are converted by
   * the browser (color-mix of the colour with itself in srgb serialises as
   * `color(srgb ...)`); a canvas pixel is the last resort.
   */
  color(text: string): Rgba | null {
    const parsed = parseColor(text);
    if (parsed) return parsed;
    const mixed = parseColor(this.computed("color", `color-mix(in srgb, ${text}, ${text})`));
    if (mixed) return mixed;
    if (this.canvas === undefined) {
      const canvas = this.doc.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      try {
        this.canvas = canvas.getContext("2d", { willReadFrequently: true });
      } catch {
        this.canvas = null;
      }
    }
    if (!this.canvas) return null;
    this.canvas.clearRect(0, 0, 1, 1);
    this.canvas.fillStyle = text;
    this.canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = Array.from(this.canvas.getImageData(0, 0, 1, 1).data);
    // ImageData is not premultiplied; low alphas lose rgb precision.
    return { r, g, b, a: a / 255 };
  }
  remove(): void {
    this.element.remove();
  }
}

interface SheetSource {
  source: string;
  hasDevId: boolean;
}

function sheetSource(sheet: CSSStyleSheet, index: number): SheetSource {
  let top: CSSStyleSheet = sheet;
  while (top.parentStyleSheet) top = top.parentStyleSheet;
  const owner = top.ownerNode;
  if (owner instanceof Element) {
    const devId = owner.getAttribute("data-vite-dev-id");
    if (devId) return { source: devId, hasDevId: true };
    if (owner.tagName === "LINK") return { source: (owner as HTMLLinkElement).href, hasDevId: false };
  }
  if (sheet.href) return { source: sheet.href, hasDevId: false };
  return { source: `inline <style> #${index}`, hasDevId: false };
}

function allSheets(doc: Document): CSSStyleSheet[] {
  const adopted = (doc as Document & { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? [];
  return [...Array.from(doc.styleSheets), ...adopted];
}

function readRules(sheet: CSSStyleSheet): CSSRule[] {
  try {
    return Array.from(sheet.cssRules);
  } catch {
    return [];
  }
}

interface FlatRule {
  parts: string[];
  props: string[];
  origin: RuleOrigin;
  source: string;
}

function conditionApplies(rule: CSSRule, win: Window): boolean {
  const text = (rule as CSSRule & { conditionText?: string }).conditionText;
  if (typeof CSSMediaRule !== "undefined" && rule instanceof CSSMediaRule) {
    return text ? win.matchMedia(text).matches : true;
  }
  if (typeof CSSSupportsRule !== "undefined" && rule instanceof CSSSupportsRule) {
    try {
      return text ? CSS.supports(text) : true;
    } catch {
      return true;
    }
  }
  return true;
}

function nestSelector(part: string, parent: string | null): string {
  if (!parent) return part;
  return part.includes("&") ? part.replace(/&/g, `:is(${parent})`) : `:is(${parent}) ${part}`;
}

/** Style rules that currently apply, flattened out of @media / @supports / @layer and nesting. */
function flattenRules(doc: Document, classify: (source: string) => RuleOrigin): { rules: FlatRule[]; devIds: boolean } {
  const win = doc.defaultView!;
  const rules: FlatRule[] = [];
  let devIds = false;
  const visit = (list: CSSRule[], origin: RuleOrigin, source: string, parent: string | null) => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) {
        const parts = selectorParts(rule.selectorText).map((part) => nestSelector(part, parent));
        const props: string[] = [];
        for (let i = 0; i < rule.style.length; i += 1) {
          const name = rule.style[i];
          if (isVisualProperty(name)) props.push(name);
        }
        if (parts.length > 0 && props.length > 0) rules.push({ parts, props, origin, source });
        const nested = readNested(rule);
        if (nested.length > 0) visit(nested, origin, source, parts.join(", ") || parent);
        continue;
      }
      if (typeof CSSImportRule !== "undefined" && rule instanceof CSSImportRule) {
        if (rule.styleSheet) visit(readRules(rule.styleSheet), origin, source, parent);
        continue;
      }
      const nested = readNested(rule);
      if (nested.length > 0 && conditionApplies(rule, win)) visit(nested, origin, source, parent);
    }
  };
  allSheets(doc).forEach((sheet, index) => {
    const { source, hasDevId } = sheetSource(sheet, index);
    devIds ||= hasDevId;
    visit(readRules(sheet), classify(source), source, null);
  });
  return { rules, devIds };
}

function readNested(rule: CSSRule): CSSRule[] {
  const list = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules;
  if (!list) return [];
  try {
    return Array.from(list);
  } catch {
    return [];
  }
}

/** Custom properties declared on :root / html in any stylesheet, with their sheet source. */
function rootCustomProperties(doc: Document, classify: (source: string) => RuleOrigin): Map<string, { origin: RuleOrigin; source: string }> {
  const out = new Map<string, { origin: RuleOrigin; source: string }>();
  const isRootSelector = (selector: string) => selectorParts(selector).some((part) => /^(?::root|html)(?![\w-])/i.test(part.trim()) && !/\s/.test(part.trim()));
  const visit = (list: CSSRule[], origin: RuleOrigin, source: string) => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) {
        if (isRootSelector(rule.selectorText)) {
          for (let i = 0; i < rule.style.length; i += 1) {
            const name = rule.style[i];
            if (name.startsWith("--")) out.set(name, { origin, source });
          }
        }
        continue;
      }
      if (typeof CSSImportRule !== "undefined" && rule instanceof CSSImportRule) {
        if (rule.styleSheet) visit(readRules(rule.styleSheet), origin, source);
        continue;
      }
      visit(readNested(rule), origin, source);
    }
  };
  allSheets(doc).forEach((sheet, index) => {
    const { source } = sheetSource(sheet, index);
    visit(readRules(sheet), classify(source), source);
  });
  return out;
}

function isVisible(element: Element, win: Window): boolean {
  const withCheck = element as Element & { checkVisibility?: (options?: Record<string, boolean>) => boolean };
  if (typeof withCheck.checkVisibility === "function") {
    if (!withCheck.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true, checkOpacity: true, opacityProperty: true })) return false;
  } else {
    const style = win.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }
  const rect = element.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) return false;
  // Visually hidden helpers (form-submission inputs, sr-only text): a 1px
  // box clipped away paints nothing.
  if (rect.width <= 1 && rect.height <= 1) {
    const style = win.getComputedStyle(element);
    if (/rect\(0(?:px)?,? 0(?:px)?,? 0(?:px)?,? 0(?:px)?\)/.test(style.clip) || style.clipPath.startsWith("inset(50%") || style.overflow === "hidden") return false;
  }
  return true;
}

/** Runs the audit over the live DOM and returns a JSON-serialisable report. */
export function runDesignAudit(options: DesignAuditOptions, doc: Document = document): DesignAuditReport {
  const win = doc.defaultView!;
  const html = doc.documentElement;
  const maxGroups = options.maxGroups ?? 200;
  const dsPattern = new RegExp(options.dsSourcePattern ?? DEFAULT_DS_SOURCE_PATTERN, "i");
  const vendorPattern = new RegExp(options.vendorSourcePattern ?? DEFAULT_VENDOR_SOURCE_PATTERN, "i");
  const classify = (source: string) => classifyOrigin(source, dsPattern, vendorPattern);
  const root = (options.root ? doc.querySelector(options.root) : null) ?? doc.body;
  const probe = new Probe(doc);
  try {
    // --- exemptions and the visible element set -------------------------
    const ignore = (options.ignore ?? []).filter((entry) => {
      try {
        doc.querySelector(entry.selector);
        return true;
      } catch {
        return false;
      }
    });
    const exemptCounts = new Map<string, { what: string; reason: string; elements: number }>();
    const exemptionOf = (element: Element): { what: string; reason: string } | null => {
      const marked = element.closest("[data-ds-exempt]");
      if (marked) return { what: `[data-ds-exempt] ${samplePath(marked)}`, reason: marked.getAttribute("data-ds-exempt")?.trim() || "(no reason given)" };
      for (const entry of ignore) {
        if (element.closest(entry.selector)) return { what: entry.selector, reason: entry.reason };
      }
      return null;
    };
    const elements: Element[] = [];
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (element.closest(`[${PROBE_ATTR}]`)) continue;
      const tag = element.tagName.toLowerCase();
      if (tag === "canvas" || element.closest("canvas")) continue;
      if (!isVisible(element, win)) continue;
      const exempt = exemptionOf(element);
      if (exempt) {
        const key = `${exempt.what}\u0000${exempt.reason}`;
        const entry = exemptCounts.get(key) ?? { ...exempt, elements: 0 };
        entry.elements += 1;
        exemptCounts.set(key, entry);
        continue;
      }
      elements.push(element);
    }
    const included = new Set(elements);

    // --- (a) token integrity --------------------------------------------
    const isJa = (() => {
      try {
        return html.matches(":lang(ja)");
      } catch {
        return (html.lang || "").toLowerCase().startsWith("ja");
      }
    })();
    const expected = isJa ? options.tokens.ja : options.tokens.en;
    const rootStyle = win.getComputedStyle(html);
    const missing: DesignAuditReport["tokens"]["missing"] = [];
    const overridden: DesignAuditReport["tokens"]["overridden"] = [];
    for (const [name, value] of Object.entries(expected)) {
      const actual = rootStyle.getPropertyValue(name);
      if (actual.trim() === "") missing.push({ name, expected: value });
      else if (normalizeTokenValue(actual) !== normalizeTokenValue(value)) overridden.push({ name, expected: value, actual: actual.trim() });
    }

    // --- (b) palette ----------------------------------------------------
    const palette: PaletteEntry[] = [];
    for (const [name, where] of rootCustomProperties(doc, classify)) {
      const value = rootStyle.getPropertyValue(name).trim();
      if (!value || /^(?:currentcolor|inherit|initial|unset|revert|revert-layer)$/i.test(value)) continue;
      if (!CSS.supports("color", value)) continue;
      const color = probe.color(probe.computed("color", `var(${name})`));
      if (!color) continue;
      palette.push({ name, value, color, key: colorKey(color), origin: where.origin, source: shortSource(where.source) });
    }
    const offPalette = new Groups<ColorGroup>();
    const mint = new Groups<ColorGroup>();
    const alphaVariants = new Groups<ColorGroup & { token: string }>();
    const appUses = new Map<string, number>();
    const checkColor = (element: Element, property: string, text: string) => {
      const color = probe.color(text);
      if (!color || isTransparent(color)) return;
      const key = colorKey(color);
      const matches = paletteMatches(color, palette);
      const component = componentKey(element);
      if (matches.length === 0) {
        // A palette colour at another alpha (color-mix with transparent, a
        // translucent border of a token): derived from a token, reported apart.
        const hue = palette.find((entry) => sameHue(color, entry.color));
        if (hue) {
          alphaVariants.add(`${component}|${property}|${key}`, () => ({ component, property, color: key, token: hue.name, count: 0, samples: [] }), element);
          return;
        }
        offPalette.add(`${component}|${property}|${key}`, () => ({ component, property, color: key, count: 0, samples: [] }), element);
        return;
      }
      for (const entry of matches) {
        if (entry.origin === "app") appUses.set(entry.name, (appUses.get(entry.name) ?? 0) + 1);
      }
      const mintEntry = matches.find((entry) => MINT_TOKEN.test(entry.name));
      if (mintEntry) mint.add(`${component}|${property}|${mintEntry.name}`, () => ({ component, property, color: mintEntry.name, count: 0, samples: [] }), element);
    };

    // --- (c, d) typography and radius scales -----------------------------
    const sansFirst = firstFamily(probe.computed("font-family", "var(--font-sans)"));
    const monoFirst = firstFamily(probe.computed("font-family", "var(--font-mono)"));
    const typeScale: ScaleEntry[] = TYPE_SCALE.map((name) => ({ name, px: probe.px("font-size", `var(${name})`) }))
      .filter((entry) => Number.isFinite(entry.px));
    const radiusScale: ScaleEntry[] = RADIUS_SCALE.map((name) => ({ name, px: probe.px("border-top-left-radius", `var(${name})`) }))
      .filter((entry) => Number.isFinite(entry.px));
    const offStack = new Groups<CountGroup>();
    const offScaleType = new Groups<CountGroup>();
    const offScaleRadius = new Groups<CountGroup>();
    const pill = new Groups<CountGroup>();

    for (const element of elements) {
      const style = win.getComputedStyle(element);
      const component = componentKey(element);
      const text = ownText(element);
      const tag = element.tagName.toLowerCase();
      const isSvg = typeof SVGElement !== "undefined" && element instanceof SVGElement;

      if (text) checkColor(element, "color", style.color);
      const background = probe.color(style.backgroundColor);
      const hasBackground = !!background && !isTransparent(background);
      if (hasBackground) checkColor(element, "background-color", style.backgroundColor);
      let hasBorder = false;
      for (const side of SIDES) {
        const width = Number.parseFloat(style.getPropertyValue(`border-${side}-width`));
        const borderStyle = style.getPropertyValue(`border-${side}-style`);
        if (!(width > 0) || borderStyle === "none" || borderStyle === "hidden") continue;
        const colorText = style.getPropertyValue(`border-${side}-color`);
        const borderColor = probe.color(colorText);
        if (borderColor && !isTransparent(borderColor)) hasBorder = true;
        checkColor(element, `border-${side}-color`, colorText);
      }
      const outlineWidth = Number.parseFloat(style.outlineWidth);
      if (style.outlineStyle !== "none" && outlineWidth > 0) checkColor(element, "outline-color", style.outlineColor);
      if (isSvg && SVG_SHAPES.has(tag)) {
        for (const property of ["fill", "stroke"]) {
          const value = style.getPropertyValue(property).trim();
          if (!value || value === "none" || value.startsWith("url(")) continue;
          checkColor(element, property, value);
        }
      }

      if (text) {
        const family = firstFamily(style.fontFamily);
        if (family !== sansFirst && family !== monoFirst) {
          offStack.add(`${component}|${family}`, () => ({ component, value: family, count: 0, samples: [] }), element);
        }
        const size = Number.parseFloat(style.fontSize);
        if (Number.isFinite(size) && !typeScale.some((entry) => Math.abs(entry.px - size) <= 0.25)) {
          const value = `${Math.round(size * 100) / 100}px`;
          offScaleType.add(`${component}|${value}`, () => ({ component, value, count: 0, samples: [] }), element);
        }
      }

      if ((hasBackground || hasBorder) && !isSvg) {
        const rect = element.getBoundingClientRect();
        const off = new Set<string>();
        let isPill = false;
        for (const corner of CORNERS) {
          const raw = style.getPropertyValue(`border-${corner}-radius`).trim().split(/\s+/)[0] ?? "0px";
          const px = parseLengthPx(raw, rect.width);
          if (px === null) continue;
          const verdict = radiusVerdict(px, rect.width, rect.height, radiusScale);
          if (verdict.kind === "off") off.add(`${Math.round(px * 100) / 100}px`);
          if (verdict.kind === "pill") isPill = true;
        }
        if (off.size > 0) {
          const value = [...off].join(" / ");
          offScaleRadius.add(`${component}|${value}`, () => ({ component, value, count: 0, samples: [] }), element);
        }
        if (isPill) pill.add(component, () => ({ component, value: "pill", count: 0, samples: [] }), element);
      }
    }

    const fontFamilies = [...new Set([sansFirst, monoFirst].filter(Boolean))];
    const faces = Array.from((doc as Document & { fonts?: FontFaceSet }).fonts ?? []) as FontFace[];
    const fonts = fontFamilies.map((family) => {
      const own = faces.filter((face) => firstFamily(face.family) === family);
      return { family, faces: own.length, loaded: own.filter((face) => face.status === "loaded").length };
    });

    // --- (e) heights and form rows (existing audits) ----------------------
    const size = runSizeAudit(root);
    const sizeGroups = size.groups.filter((group) => group.flags.length > 0);
    const formViolations = auditForm(root)
      .filter((violation) => !exemptionOf(violation.element))
      .slice(0, maxGroups)
      .map((violation) => ({ rule: violation.rule, message: violation.message, sample: samplePath(violation.element) }));

    // --- (f) component provenance ---------------------------------------
    const counts: Record<ProvenanceClass, number> = { "ds": 0, "ds+override": 0, "app": 0, "vendor": 0, "unstyled": 0 };
    const provenance = new Groups<ProvenanceGroup>();
    const { rules, devIds } = flattenRules(doc, classify);
    let controls = 0;
    if (devIds) {
      for (const element of Array.from(root.querySelectorAll(CONTROL_SELECTOR))) {
        if (!included.has(element)) continue;
        controls += 1;
        let templateComponent = false;
        let vendor = false;
        const appFiles = new Set<string>();
        const appProps = new Set<string>();
        for (const rule of rules) {
          const part = rule.parts.find((candidate) => {
            try {
              return element.matches(candidate);
            } catch {
              return false;
            }
          });
          if (!part) continue;
          if (rule.origin === "template") templateComponent ||= selectorHasClass(part);
          else if (rule.origin === "vendor") vendor = true;
          else {
            appFiles.add(shortSource(rule.source));
            rule.props.forEach((prop) => appProps.add(prop));
          }
        }
        const app = appFiles.size > 0;
        const verdict: ProvenanceClass = templateComponent
          ? (app ? "ds+override" : "ds")
          : app ? "app" : vendor ? "vendor" : "unstyled";
        counts[verdict] += 1;
        if (verdict === "app" || verdict === "ds+override" || verdict === "unstyled") {
          const component = componentKey(element);
          const group = provenance.add(`${component}|${verdict}`, () => ({
            component, verdict, count: 0, appFiles: [], properties: [], samples: [],
          }), element);
          for (const file of appFiles) if (!group.appFiles.includes(file)) group.appFiles.push(file);
          for (const prop of appProps) if (!group.properties.includes(prop)) group.properties.push(prop);
        }
      }
    }

    const cap = <T extends { count: number }>(list: T[]) => capGroups(list, maxGroups).groups;
    const offPaletteCapped = capGroups(offPalette.list(), maxGroups);
    return {
      url: win.location.href,
      lang: html.lang,
      viewport: { width: win.innerWidth, height: win.innerHeight },
      elementsChecked: elements.length,
      exemptions: [...exemptCounts.values()],
      tokens: { expectedFor: isJa ? "ja" : "en", checked: Object.keys(expected).length, missing, overridden },
      palette: {
        entries: palette.map(({ name, key, origin, source }) => ({ name, key, origin, source })),
        offPalette: offPaletteCapped.groups,
        offPaletteDropped: offPaletteCapped.dropped,
        appColorsInUse: palette
          .filter((entry) => entry.origin === "app" && appUses.has(entry.name))
          .map((entry) => ({
            name: entry.name,
            key: entry.key,
            source: entry.source,
            uses: appUses.get(entry.name) ?? 0,
            sameAsTemplate: palette.filter((other) => other.origin === "template" && other.key === entry.key).map((other) => other.name),
          }))
          .sort((a, b) => b.uses - a.uses),
        alphaVariants: cap(alphaVariants.list()),
        mint: cap(mint.list()),
      },
      typography: {
        stacks: { sans: sansFirst, mono: monoFirst },
        scale: typeScale,
        offStack: cap(offStack.list()),
        offScale: cap(offScaleType.list()),
        fonts,
      },
      radius: { scale: radiusScale, offScale: cap(offScaleRadius.list()), pill: cap(pill.list()) },
      sizes: {
        offScale: sizeGroups.filter((group) => group.flags.includes("off-scale")).slice(0, maxGroups),
        inconsistent: sizeGroups.filter((group) => group.flags.includes("inconsistent")).slice(0, maxGroups),
        groups: size.groups.length,
      },
      form: formViolations,
      provenance: devIds
        ? { available: true, controls, counts, groups: cap(provenance.list()) }
        : {
          available: false,
          reason: "no stylesheet carries a source path (data-vite-dev-id); run against a Vite dev server",
          controls: 0,
          counts,
          groups: [],
        },
    };
  } finally {
    probe.remove();
  }
}
