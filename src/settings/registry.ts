import type { IconName } from "../components/icons";
import type { SettingsMessageKey } from "../i18n/messages/settings";
import { normalizeSearchQuery } from "../searchQuery";
import {
  CONSOLE_LEVELS,
  DEFAULT_SETTINGS,
  LANGUAGE_SETTINGS,
  UI_SCALES,
  isUiScale,
  type Settings,
  type ViewportLightingSettings,
} from "./model";

/*
 * The settings dialog renders only from this registry: categories hold
 * sections, sections hold items, and each item maps onto one field of
 * `Settings` through a pure get / set pair. A new setting is one entry here
 * plus its strings in `i18n/messages/settings.ts`.
 */

/** An option label: a message key, or literal text that reads the same in every locale (80%, 45°). */
export type SettingsOptionLabel = { key: SettingsMessageKey } | { text: string };

export interface SettingsSelectOption {
  value: string;
  label: SettingsOptionLabel;
}

interface SettingsItemBase {
  id: string;
  titleKey: SettingsMessageKey;
  descriptionKey: SettingsMessageKey;
  /** Extra search terms (any language); title and description are always searched. */
  keywords?: readonly string[];
}

export interface SettingsSelectItem extends SettingsItemBase {
  kind: "select";
  options: readonly SettingsSelectOption[];
  get: (settings: Settings) => string;
  /** Returns `settings` unchanged for a value outside `options`. */
  set: (settings: Settings, value: string) => Settings;
}

export interface SettingsToggleItem extends SettingsItemBase {
  kind: "toggle";
  get: (settings: Settings) => boolean;
  set: (settings: Settings, value: boolean) => Settings;
}

export interface SettingsScalarItem extends SettingsItemBase {
  kind: "scalar";
  min: number;
  max: number;
  step: number;
  unit?: string;
  get: (settings: Settings) => number;
  /** Clamps to [min, max]; a non-finite value leaves `settings` unchanged. */
  set: (settings: Settings, value: number) => Settings;
}

export type SettingsItem = SettingsSelectItem | SettingsToggleItem | SettingsScalarItem;

export interface SettingsSection {
  id: string;
  titleKey: SettingsMessageKey;
  items: readonly SettingsItem[];
}

export interface SettingsCategory {
  id: string;
  titleKey: SettingsMessageKey;
  icon: IconName;
  /** Sidebar group caption; consecutive categories with the same group share one caption. */
  groupKey: SettingsMessageKey;
  sections: readonly SettingsSection[];
}

// ---------- field helpers ----------

function withUi(settings: Settings, patch: Partial<Settings["ui"]>): Settings {
  return { ...settings, ui: { ...settings.ui, ...patch } };
}

function withViewport(settings: Settings, patch: Partial<Settings["viewport"]>): Settings {
  return { ...settings, viewport: { ...settings.viewport, ...patch } };
}

function withLighting(settings: Settings, patch: Partial<ViewportLightingSettings>): Settings {
  return withViewport(settings, { lighting: { ...settings.viewport.lighting, ...patch } });
}

function withConsole(settings: Settings, patch: Partial<Settings["console"]>): Settings {
  return { ...settings, console: { ...settings.console, ...patch } };
}

/** A select over a closed set of values; anything else leaves the settings unchanged. */
function selectItem<V extends string | number>(spec: SettingsItemBase & {
  values: readonly V[];
  label: (value: V) => SettingsOptionLabel;
  get: (settings: Settings) => V;
  set: (settings: Settings, value: V) => Settings;
}): SettingsSelectItem {
  const { values, label, get, set, ...base } = spec;
  const byText = new Map(values.map((value) => [String(value), value] as const));
  return {
    ...base,
    kind: "select",
    options: values.map((value) => ({ value: String(value), label: label(value) })),
    get: (settings) => String(get(settings)),
    set: (settings, text) => {
      const value = byText.get(text);
      return value === undefined ? settings : set(settings, value);
    },
  };
}

function scalarItem(spec: SettingsItemBase & {
  min: number;
  max: number;
  step: number;
  unit?: string;
  get: (settings: Settings) => number;
  set: (settings: Settings, value: number) => Settings;
}): SettingsScalarItem {
  const { set, ...rest } = spec;
  return {
    ...rest,
    kind: "scalar",
    set: (settings, value) => {
      if (!Number.isFinite(value)) return settings;
      return set(settings, Math.min(spec.max, Math.max(spec.min, value)));
    },
  };
}

const FOVS = [30, 45, 60, 90] as const;
const SHADOW_RESOLUTIONS = [512, 1024, 2048] as const;

// ---------- the registry ----------

export const SETTINGS_REGISTRY: readonly SettingsCategory[] = [
  {
    id: "general",
    titleKey: "categoryGeneral",
    icon: "sliders-horizontal",
    groupKey: "groupApplication",
    sections: [
      {
        id: "appearance",
        titleKey: "sectionAppearance",
        items: [
          selectItem({
            id: "ui.language",
            titleKey: "language",
            descriptionKey: "languageDescription",
            keywords: ["locale", "language", "言語", "English", "日本語"],
            values: LANGUAGE_SETTINGS,
            label: (language) => ({
              key: ({ system: "languageSystem", en: "languageEnglish", ja: "languageJapanese" } as const)[language],
            }),
            get: (settings) => settings.ui.language,
            set: (settings, language) => withUi(settings, { language }),
          }),
          selectItem({
            id: "ui.scale",
            titleKey: "uiScale",
            descriptionKey: "uiScaleDescription",
            keywords: ["zoom", "size", "font", "ズーム", "サイズ", "文字"],
            values: UI_SCALES,
            label: (scale) => ({ text: `${Math.round(scale * 100)}%` }),
            get: (settings) => settings.ui.scale,
            set: (settings, scale) => (isUiScale(scale) ? withUi(settings, { scale }) : settings),
          }),
        ],
      },
    ],
  },
  {
    id: "viewport",
    titleKey: "categoryViewport",
    icon: "box",
    groupKey: "groupEditor",
    sections: [
      {
        id: "display",
        titleKey: "sectionDisplay",
        items: [
          selectItem({
            id: "viewport.displayMode",
            titleKey: "displayMode",
            descriptionKey: "displayModeDescription",
            keywords: ["shading", "シェーディング"],
            values: ["lit", "wireframe"] as const,
            label: (mode) => ({ key: mode === "lit" ? "displayLit" : "displayWireframe" }),
            get: (settings) => settings.viewport.displayMode,
            set: (settings, displayMode) => withViewport(settings, { displayMode }),
          }),
          {
            id: "viewport.showGrid",
            kind: "toggle",
            titleKey: "showGrid",
            descriptionKey: "showGridDescription",
            get: (settings) => settings.viewport.showGrid,
            set: (settings, showGrid) => withViewport(settings, { showGrid }),
          },
          {
            id: "viewport.showBones",
            kind: "toggle",
            titleKey: "showBones",
            descriptionKey: "showBonesDescription",
            keywords: ["skeleton", "スケルトン"],
            get: (settings) => settings.viewport.showBones,
            set: (settings, showBones) => withViewport(settings, { showBones }),
          },
          {
            id: "viewport.debugOverlay",
            kind: "toggle",
            titleKey: "debugOverlay",
            descriptionKey: "debugOverlayDescription",
            keywords: ["hud", "diagnostics", "診断"],
            get: (settings) => settings.viewport.debugOverlay,
            set: (settings, debugOverlay) => withViewport(settings, { debugOverlay }),
          },
        ],
      },
      {
        id: "camera",
        titleKey: "sectionCamera",
        items: [
          selectItem({
            id: "viewport.projection",
            titleKey: "projection",
            descriptionKey: "projectionDescription",
            keywords: ["camera", "カメラ"],
            values: ["perspective", "orthographic"] as const,
            label: (projection) => ({
              key: projection === "perspective" ? "projectionPerspective" : "projectionOrthographic",
            }),
            get: (settings) => settings.viewport.projection,
            set: (settings, projection) => withViewport(settings, { projection }),
          }),
          selectItem({
            id: "viewport.fov",
            titleKey: "fov",
            descriptionKey: "fovDescription",
            keywords: ["field of view", "camera", "カメラ"],
            values: FOVS,
            label: (fov) => ({ text: `${fov}°` }),
            get: (settings) => settings.viewport.fov,
            set: (settings, fov) => withViewport(settings, { fov }),
          }),
        ],
      },
      {
        id: "lighting",
        titleKey: "sectionLighting",
        items: [
          scalarItem({
            id: "viewport.lighting.exposure",
            titleKey: "exposure",
            descriptionKey: "exposureDescription",
            keywords: ["brightness", "明るさ"],
            min: 0,
            max: 16,
            step: 0.1,
            unit: "×",
            get: (settings) => settings.viewport.lighting.exposure,
            set: (settings, exposure) => withLighting(settings, { exposure }),
          }),
          selectItem({
            id: "viewport.lighting.tonemap",
            titleKey: "tonemap",
            descriptionKey: "tonemapDescription",
            keywords: ["hdr"],
            values: ["none", "reinhard", "aces"] as const,
            label: (tonemap) => ({
              key: ({ none: "tonemapNone", reinhard: "tonemapReinhard", aces: "tonemapAces" } as const)[tonemap],
            }),
            get: (settings) => settings.viewport.lighting.tonemap,
            set: (settings, tonemap) => withLighting(settings, { tonemap }),
          }),
          scalarItem({
            id: "viewport.lighting.ambientIntensity",
            titleKey: "ambient",
            descriptionKey: "ambientDescription",
            keywords: ["light", "intensity", "ライト", "強度"],
            min: 0,
            max: 4,
            step: 0.1,
            get: (settings) => settings.viewport.lighting.ambientIntensity,
            set: (settings, ambientIntensity) => withLighting(settings, { ambientIntensity }),
          }),
          {
            id: "viewport.lighting.shadowsEnabled",
            kind: "toggle",
            titleKey: "shadows",
            descriptionKey: "shadowsDescription",
            keywords: ["shadow", "影"],
            get: (settings) => settings.viewport.lighting.shadowsEnabled,
            set: (settings, shadowsEnabled) => withLighting(settings, { shadowsEnabled }),
          },
          selectItem({
            id: "viewport.lighting.shadowResolution",
            titleKey: "shadowResolution",
            descriptionKey: "shadowResolutionDescription",
            keywords: ["shadow map", "影"],
            values: SHADOW_RESOLUTIONS,
            label: (resolution) => ({ text: `${resolution} px` }),
            get: (settings) => settings.viewport.lighting.shadowResolution,
            set: (settings, shadowResolution) => withLighting(settings, { shadowResolution }),
          }),
          scalarItem({
            id: "viewport.lighting.shadowSoftness",
            titleKey: "shadowSoftness",
            descriptionKey: "shadowSoftnessDescription",
            keywords: ["blur", "影"],
            min: 0,
            max: 8,
            step: 0.1,
            get: (settings) => settings.viewport.lighting.shadowSoftness,
            set: (settings, shadowSoftness) => withLighting(settings, { shadowSoftness }),
          }),
          selectItem({
            id: "viewport.lighting.backgroundMode",
            titleKey: "backgroundMode",
            descriptionKey: "backgroundModeDescription",
            keywords: ["clear color", "background", "背景色"],
            values: ["transparent", "solid"] as const,
            label: (mode) => ({ key: mode === "transparent" ? "backgroundDefault" : "backgroundSolid" }),
            get: (settings) => settings.viewport.lighting.backgroundMode,
            set: (settings, backgroundMode) => withLighting(settings, { backgroundMode }),
          }),
        ],
      },
    ],
  },
  {
    id: "console",
    titleKey: "categoryConsole",
    icon: "terminal",
    groupKey: "groupEditor",
    sections: [
      {
        id: "log",
        titleKey: "sectionLog",
        items: [
          selectItem({
            id: "console.minimumLevel",
            titleKey: "minimumLevel",
            descriptionKey: "minimumLevelDescription",
            keywords: ["filter", "log level", "フィルター"],
            values: CONSOLE_LEVELS,
            label: (level) => ({
              key: ({ info: "levelInfo", warn: "levelWarn", error: "levelError" } as const)[level],
            }),
            get: (settings) => settings.console.minimumLevel,
            set: (settings, minimumLevel) => withConsole(settings, { minimumLevel }),
          }),
          {
            id: "console.autoScroll",
            kind: "toggle",
            titleKey: "autoScroll",
            descriptionKey: "autoScrollDescription",
            keywords: ["follow", "scroll", "スクロール"],
            get: (settings) => settings.console.autoScroll,
            set: (settings, autoScroll) => withConsole(settings, { autoScroll }),
          },
        ],
      },
    ],
  },
];

// ---------- queries ----------

export function categoryItems(category: SettingsCategory): SettingsItem[] {
  return category.sections.flatMap((section) => section.items);
}

export function allSettingsItems(registry: readonly SettingsCategory[] = SETTINGS_REGISTRY): SettingsItem[] {
  return registry.flatMap(categoryItems);
}

/** Writes one item's value from `source` into `settings`. */
function copyItem(item: SettingsItem, settings: Settings, source: Settings): Settings {
  switch (item.kind) {
    case "select":
      return item.set(settings, item.get(source));
    case "toggle":
      return item.set(settings, item.get(source));
    case "scalar":
      return item.set(settings, item.get(source));
  }
}

/** Resets only the items of `category` to `DEFAULT_SETTINGS`; every other field is kept. */
export function restoreCategoryDefaults(settings: Settings, category: SettingsCategory): Settings {
  return categoryItems(category).reduce((next, item) => copyItem(item, next, DEFAULT_SETTINGS), settings);
}

/** Whether every item of `category` already holds its default value. */
export function isCategoryAtDefaults(settings: Settings, category: SettingsCategory): boolean {
  return categoryItems(category).every((item) => item.get(settings) === item.get(DEFAULT_SETTINGS));
}

export interface SettingsSearchGroup {
  category: SettingsCategory;
  items: SettingsItem[];
}

/**
 * Items whose title, description, option labels or keywords contain every
 * whitespace-separated term of `query` (case-insensitive, in the current
 * locale via `text`), grouped by category in registry order. An empty query
 * returns no groups.
 */
export function searchSettings(
  query: string,
  text: (key: SettingsMessageKey) => string,
  registry: readonly SettingsCategory[] = SETTINGS_REGISTRY,
): SettingsSearchGroup[] {
  const terms = normalizeSearchQuery(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const groups: SettingsSearchGroup[] = [];
  for (const category of registry) {
    const items = categoryItems(category).filter((item) => {
      const haystack = [
        text(item.titleKey),
        text(item.descriptionKey),
        ...(item.keywords ?? []),
        ...(item.kind === "select"
          ? item.options.map((option) => ("key" in option.label ? text(option.label.key) : option.label.text))
          : []),
      ].join("\n").toLocaleLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
    if (items.length > 0) groups.push({ category, items });
  }
  return groups;
}
