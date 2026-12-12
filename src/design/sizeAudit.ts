/*
 * Size audit (dev only): checks that every control, row, tab and strip in the
 * live DOM has an outer height from the height scale, and that each component
 * class renders at one height.
 *
 * Run it from the catalog's "Size audit" story, or from the console in any dev
 * build (including the Tauri WebView) with `window.__t3SizeAudit()`.
 */

/** The height scale, smallest first. Every outer height must be one of these. */
export const HEIGHT_TOKENS = [
  "--control-height-sm",
  "--row-height",
  "--control-height",
  "--panel-header-height",
  // Button size="lg". The same 32px as the panel header today (which keeps
  // the match, being first); listed so lg stays on the scale if the two part.
  "--control-height-lg",
  "--toolbar-height",
] as const;

export type HeightToken = (typeof HEIGHT_TOKENS)[number];

export interface ScaleStep {
  token: HeightToken;
  px: number;
}

export interface SizeSample {
  group: string;
  height: number;
}

export type SizeFlag = "off-scale" | "inconsistent";

export interface SizeAuditGroup {
  group: string;
  count: number;
  /** Distinct rendered heights in px (rounded to 0.01), ascending. */
  heights: number[];
  /** Token name per height, or null when the height is off the scale. */
  tokens: (HeightToken | null)[];
  flags: SizeFlag[];
  /** Set when the group is allowed off the scale; it is then never flagged. */
  exempt?: string;
}

export interface SizeAuditReport {
  scale: ScaleStep[];
  groups: SizeAuditGroup[];
  offScale: string[];
  inconsistent: string[];
}

/** Heights closer than this (px) count as the same height. */
export const HEIGHT_TOLERANCE = 0.5;

/**
 * Groups allowed off the scale, each with its reason. They are reported with
 * their heights but never flagged.
 */
export const EXEMPT_GROUPS: Record<string, string> = {
  "outliner-row__caret": "disclosure glyph at icon size inside a 26px row",
  "range-viewport__handle": "drag handle drawn inside the 22px RangeViewport groove",
  "segmented__option": "segment drawn inside the 22px Segmented trough",
};

/** Strips: tab strips, panel headers, toolbars, rails. */
const STRIPS = [
  ".menu-bar",
  ".inspector-panel__header",
  ".inspector-selection",
  ".outliner-panel__header",
  ".outliner-panel__search",
  ".asset-browser__toolbar",
  ".asset-browser__columns",
  ".asset-browser__footer",
  ".bottom-panel-tabs",
  ".console-drawer__controls",
  ".timeline-editor__toolbar",
  ".dv-tabs-and-actions-container",
  ".viewport-host__rail",
  ".prim-dialog__header",
  ".settings-modal__header",
];

/** Tabs (some are spans without a tab role). */
const TABS = [
  ".outliner-panel__tab",
  ".inspector-panel__tab",
  ".bottom-panel-tabs__tab",
  ".dv-tab",
];

/** Rows of lists, trees, menus and property panels. */
const ROWS = [
  ".outliner-row",
  ".asset-row",
  ".timeline-editor__row",
  ".timeline-editor__tree-heading",
  ".console-drawer__entry",
  ".prim-item",
  ".property-section__head",
  ".property-row",
  ".data-table__head",
  ".data-table__row",
];

/** Controls: native controls, roles, and composite field wrappers. */
const CONTROLS = [
  "button",
  "input",
  "select",
  "[role='tab']",
  "[role='menuitem']",
  "[role='treeitem']",
  ".scrub-field",
  ".scalar-field",
  ".scalar-bar",
  ".axis-field",
  ".color-field",
  ".color-hex",
  ".range-viewport",
  ".prim-select",
  ".prim-tooltip",
  ".menu-bar__renderer-toggle",
  ".console-drawer__filter",
  ".segmented",
  ".viewport-host__hud",
];

export const AUDIT_SELECTOR = [...STRIPS, ...TABS, ...ROWS, ...CONTROLS].join(", ");

/** The catalog's own chrome is not a shell component. */
const CATALOG_PREFIXES = ["components-page", "component-story", "controls-preview", "prop-seams", "prim-seams", "icon-sheet", "feedback-seams", "notice-seams", "size-audit"];

/** Inputs that are the text inside a field wrapper, measured via the wrapper. */
const INNER_INPUT_HOSTS = ".scrub-field, .scalar-field, .scalar-bar";

/**
 * Modifiers that select a size variant, so they get their own group.
 * `--static` is the popover section heading (one 26px row) against the 28px
 * disclosure heading; both are visible together while a popover is open or
 * torn off next to the Inspector.
 */
const SIZE_MODIFIER = /--(?:sm|md|lg|icon|static)$/;

function baseClass(element: Element): string | null {
  for (const name of Array.from(element.classList)) {
    if (name.includes("--") || name.startsWith("is-") || name.startsWith("t3-icon")) continue;
    return name;
  }
  return null;
}

/** Component class of an element (with its size modifier), or null to skip it. */
export function groupKey(element: Element): string | null {
  const base = baseClass(element);
  if (base) {
    const modifier = Array.from(element.classList).find((name) => SIZE_MODIFIER.test(name));
    return modifier ? `${base} ${modifier}` : base;
  }
  let parent = element.parentElement;
  while (parent && !baseClass(parent)) parent = parent.parentElement;
  const tag = element.tagName.toLowerCase();
  const role = element.getAttribute("role");
  const self = role ? `${tag}[role=${role}]` : tag;
  return parent ? `${baseClass(parent)} ${self}` : self;
}

function isCatalogChrome(key: string): boolean {
  return CATALOG_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** Matches a height to a scale step within the tolerance. */
export function tokenFor(height: number, scale: readonly ScaleStep[]): HeightToken | null {
  return scale.find((step) => Math.abs(step.px - height) <= HEIGHT_TOLERANCE)?.token ?? null;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Groups samples by component class and flags off-scale or mixed heights. */
export function summarizeSamples(
  samples: readonly SizeSample[],
  scale: readonly ScaleStep[],
  exempt: Record<string, string> = EXEMPT_GROUPS,
): SizeAuditReport {
  const byGroup = new Map<string, number[]>();
  for (const sample of samples) {
    const list = byGroup.get(sample.group) ?? [];
    list.push(sample.height);
    byGroup.set(sample.group, list);
  }
  const groups: SizeAuditGroup[] = [...byGroup.entries()]
    .map(([group, all]) => {
      const heights: number[] = [];
      for (const height of [...all].sort((a, b) => a - b)) {
        const last = heights[heights.length - 1];
        if (last === undefined || height - last > HEIGHT_TOLERANCE) heights.push(round(height));
      }
      const tokens = heights.map((height) => tokenFor(height, scale));
      const reason = exempt[group.split(" ")[0]];
      const flags: SizeFlag[] = [];
      if (!reason) {
        if (tokens.some((token) => token === null)) flags.push("off-scale");
        if (heights.length > 1) flags.push("inconsistent");
      }
      return { group, count: all.length, heights, tokens, flags, ...(reason ? { exempt: reason } : {}) };
    })
    .sort((a, b) => a.group.localeCompare(b.group));
  return {
    scale: [...scale],
    groups,
    offScale: groups.filter((group) => group.flags.includes("off-scale")).map((group) => group.group),
    inconsistent: groups.filter((group) => group.flags.includes("inconsistent")).map((group) => group.group),
  };
}

/** Resolves the height tokens to px by measuring a probe (follows the UI scale). */
export function readScale(doc: Document = document): ScaleStep[] {
  const probe = doc.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:1px;";
  doc.body.append(probe);
  try {
    return HEIGHT_TOKENS.map((token) => {
      probe.style.height = `var(${token})`;
      return { token, px: round(probe.getBoundingClientRect().height) };
    });
  } finally {
    probe.remove();
  }
}

/** Visible audited elements under `root`, as (group, outer height) samples. */
export function collectSamples(root: ParentNode = document): SizeSample[] {
  const samples: SizeSample[] = [];
  for (const element of Array.from(root.querySelectorAll(AUDIT_SELECTOR))) {
    if (element.closest(".size-audit")) continue;
    if (element.tagName === "INPUT" && element.parentElement?.closest(INNER_INPUT_HOSTS)) continue;
    // A row with an error grows by its message line; its control line is
    // still measured through the control itself.
    if (element.matches(".property-row[data-invalid]")) continue;
    // A settings row grows by its description; its control is measured itself.
    if (element.matches(".property-row--described")) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    const group = groupKey(element);
    if (!group || isCatalogChrome(group)) continue;
    samples.push({ group, height: rect.height });
  }
  return samples;
}

/** Runs the audit over the live DOM. */
export function runSizeAudit(root: ParentNode = document): SizeAuditReport {
  return summarizeSamples(collectSamples(root), readScale());
}

declare global {
  interface Window {
    __t3SizeAudit?: (root?: ParentNode) => SizeAuditReport;
  }
}

/** Dev only: exposes the audit as `window.__t3SizeAudit()`. */
export function installSizeAudit(): void {
  window.__t3SizeAudit = (root?: ParentNode) => {
    const report = runSizeAudit(root);
    console.table(report.groups.map((group) => ({
      group: group.group,
      count: group.count,
      heights: group.heights.join(" / "),
      tokens: group.tokens.map((token) => token ?? "—").join(" / "),
      flags: group.flags.join(", ") || (group.exempt ? `exempt: ${group.exempt}` : ""),
    })));
    return report;
  };
}
