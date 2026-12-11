import {
  defineForm,
  formFields,
  formValuesEqual,
  lensSection,
  type FormField,
  type FormSection,
  type OptionLabel,
} from "../components/form";
import type { IconName } from "../components/icons";
import type { SettingsMessageKey } from "../i18n/messages/settings";
import { normalizeSearchQuery } from "../searchQuery";
import {
  CONSOLE_LEVELS,
  DEFAULT_SETTINGS,
  LANGUAGE_SETTINGS,
  TIMELINE_FRAME_RATES,
  UI_SCALES,
  type Settings,
  type ViewportLightingSettings,
} from "./model";

/*
 * The settings dialog renders only from this registry: categories hold
 * sections, sections hold fields, and every field is declared with
 * `defineForm` against the settings struct it edits (`Settings["ui"]`,
 * `ViewportLightingSettings`, ...), then lensed into `Settings`. A field's
 * kind is checked against the struct field's type, so a toggle cannot edit a
 * number. The dialog draws the sections with FormSurface (the "settings"
 * variant). Each form takes its slice of `DEFAULT_SETTINGS` as `defaults`,
 * which drives both the per-row reset arrow and the per-category "Restore
 * defaults". A new setting is one field here plus its strings in
 * `i18n/messages/settings.ts`.
 */

/** An option label: a message key, or literal text that reads the same in every locale (80%, 45°). */
export type SettingsOptionLabel = OptionLabel<SettingsMessageKey>;

/** One setting: a compiled form field over `Settings`, with an id like `viewport.lighting.exposure`. */
export type SettingsItem = FormField<Settings, SettingsMessageKey>;

export type SettingsSection = FormSection<Settings, SettingsMessageKey>;

export interface SettingsCategory {
  id: string;
  titleKey: SettingsMessageKey;
  icon: IconName;
  /** Sidebar group caption; consecutive categories with the same group share one caption. */
  groupKey: SettingsMessageKey;
  sections: readonly SettingsSection[];
}

// ---------- forms over each settings struct ----------

const LANGUAGE_LABELS = { system: "languageSystem", en: "languageEnglish", ja: "languageJapanese" } as const;
const LEVEL_LABELS = { info: "levelInfo", warn: "levelWarn", error: "levelError" } as const;
const FOVS = [30, 45, 60, 90] as const;
const SHADOW_RESOLUTIONS = [512, 1024, 2048] as const;

const UI_FORM = defineForm<Settings["ui"], SettingsMessageKey>({
  defaults: DEFAULT_SETTINGS.ui,
  sections: [
    {
      id: "appearance",
      title: "sectionAppearance",
      fields: [
        {
          key: "language",
          kind: "select",
          label: "language",
          description: "languageDescription",
          keywords: ["locale", "language", "言語", "English", "日本語"],
          options: LANGUAGE_SETTINGS.map((language) => ({ value: language, label: { key: LANGUAGE_LABELS[language] } })),
        },
        {
          key: "scale",
          kind: "select",
          label: "uiScale",
          description: "uiScaleDescription",
          keywords: ["zoom", "size", "font", "ズーム", "サイズ", "文字"],
          options: UI_SCALES.map((scale) => ({ value: scale, label: { text: `${Math.round(scale * 100)}%` } })),
        },
      ],
    },
  ],
});

const VIEWPORT_FORM = defineForm<Settings["viewport"], SettingsMessageKey>({
  defaults: DEFAULT_SETTINGS.viewport,
  sections: [
    {
      id: "display",
      title: "sectionDisplay",
      fields: [
        {
          key: "displayMode",
          kind: "select",
          label: "displayMode",
          description: "displayModeDescription",
          keywords: ["shading", "シェーディング"],
          options: [
            { value: "lit", label: { key: "displayLit" } },
            { value: "wireframe", label: { key: "displayWireframe" } },
          ],
        },
        { key: "showGrid", kind: "toggle", label: "showGrid", description: "showGridDescription" },
        {
          key: "showBones",
          kind: "toggle",
          label: "showBones",
          description: "showBonesDescription",
          keywords: ["skeleton", "スケルトン"],
        },
        {
          key: "debugOverlay",
          kind: "toggle",
          label: "debugOverlay",
          description: "debugOverlayDescription",
          keywords: ["hud", "diagnostics", "診断"],
        },
      ],
    },
    {
      id: "camera",
      title: "sectionCamera",
      fields: [
        {
          key: "projection",
          kind: "select",
          label: "projection",
          description: "projectionDescription",
          keywords: ["camera", "カメラ"],
          options: [
            { value: "perspective", label: { key: "projectionPerspective" } },
            { value: "orthographic", label: { key: "projectionOrthographic" } },
          ],
        },
        {
          key: "fov",
          kind: "select",
          label: "fov",
          description: "fovDescription",
          keywords: ["field of view", "camera", "カメラ"],
          options: FOVS.map((fov) => ({ value: fov, label: { text: `${fov}°` } })),
        },
      ],
    },
  ],
});

const LIGHTING_FORM = defineForm<ViewportLightingSettings, SettingsMessageKey>({
  defaults: DEFAULT_SETTINGS.viewport.lighting,
  sections: [
    {
      id: "lighting",
      title: "sectionLighting",
      fields: [
        {
          key: "exposure",
          kind: "scalar",
          label: "exposure",
          description: "exposureDescription",
          keywords: ["brightness", "明るさ"],
          min: 0,
          max: 16,
          step: 0.1,
          unit: "×",
        },
        {
          key: "tonemap",
          kind: "select",
          label: "tonemap",
          description: "tonemapDescription",
          keywords: ["hdr"],
          options: [
            { value: "none", label: { key: "tonemapNone" } },
            { value: "reinhard", label: { key: "tonemapReinhard" } },
            { value: "aces", label: { key: "tonemapAces" } },
          ],
        },
        {
          key: "ambientIntensity",
          kind: "scalar",
          label: "ambient",
          description: "ambientDescription",
          keywords: ["light", "intensity", "ライト", "強度"],
          min: 0,
          max: 4,
          step: 0.1,
        },
        {
          key: "shadowsEnabled",
          kind: "toggle",
          label: "shadows",
          description: "shadowsDescription",
          keywords: ["shadow", "影"],
        },
        {
          key: "shadowResolution",
          kind: "select",
          label: "shadowResolution",
          description: "shadowResolutionDescription",
          keywords: ["shadow map", "影"],
          options: SHADOW_RESOLUTIONS.map((resolution) => ({ value: resolution, label: { text: `${resolution} px` } })),
        },
        {
          key: "shadowSoftness",
          kind: "scalar",
          label: "shadowSoftness",
          description: "shadowSoftnessDescription",
          keywords: ["blur", "影"],
          min: 0,
          max: 8,
          step: 0.1,
        },
        {
          key: "backgroundMode",
          kind: "select",
          label: "backgroundMode",
          description: "backgroundModeDescription",
          keywords: ["clear color", "background", "背景色"],
          options: [
            { value: "transparent", label: { key: "backgroundDefault" } },
            { value: "solid", label: { key: "backgroundSolid" } },
          ],
        },
      ],
    },
  ],
});

const CONSOLE_FORM = defineForm<Settings["console"], SettingsMessageKey>({
  defaults: DEFAULT_SETTINGS.console,
  sections: [
    {
      id: "log",
      title: "sectionLog",
      fields: [
        {
          key: "minimumLevel",
          kind: "select",
          label: "minimumLevel",
          description: "minimumLevelDescription",
          keywords: ["filter", "log level", "フィルター"],
          options: CONSOLE_LEVELS.map((level) => ({ value: level, label: { key: LEVEL_LABELS[level] } })),
        },
        {
          key: "autoScroll",
          kind: "toggle",
          label: "autoScroll",
          description: "autoScrollDescription",
          keywords: ["follow", "scroll", "スクロール"],
        },
      ],
    },
  ],
});

const TIMELINE_FORM = defineForm<Settings["timeline"], SettingsMessageKey>({
  defaults: DEFAULT_SETTINGS.timeline,
  sections: [
    {
      id: "frames",
      fields: [
        {
          key: "frameRate",
          kind: "select",
          label: "frameRate",
          description: "frameRateDescription",
          keywords: ["fps", "grid", "snap", "グリッド", "スナップ", "コマ送り"],
          options: TIMELINE_FRAME_RATES.map((rate) => ({ value: rate, label: { text: `${rate} fps` } })),
        },
      ],
    },
  ],
});

// ---------- lenses into Settings ----------

const uiLens = {
  get: (settings: Settings) => settings.ui,
  set: (settings: Settings, ui: Settings["ui"]): Settings => ({ ...settings, ui }),
};

const viewportLens = {
  get: (settings: Settings) => settings.viewport,
  set: (settings: Settings, viewport: Settings["viewport"]): Settings => ({ ...settings, viewport }),
};

const lightingLens = {
  get: (settings: Settings) => settings.viewport.lighting,
  set: (settings: Settings, lighting: ViewportLightingSettings): Settings => ({
    ...settings,
    viewport: { ...settings.viewport, lighting },
  }),
};

const consoleLens = {
  get: (settings: Settings) => settings.console,
  set: (settings: Settings, log: Settings["console"]): Settings => ({ ...settings, console: log }),
};

const timelineLens = {
  get: (settings: Settings) => settings.timeline,
  set: (settings: Settings, timeline: Settings["timeline"]): Settings => ({ ...settings, timeline }),
};

// ---------- the registry ----------

export const SETTINGS_REGISTRY: readonly SettingsCategory[] = [
  {
    id: "general",
    titleKey: "categoryGeneral",
    icon: "sliders-horizontal",
    groupKey: "groupApplication",
    sections: UI_FORM.sections.map((section) => lensSection(section, uiLens, { idPrefix: "ui." })),
  },
  {
    id: "viewport",
    titleKey: "categoryViewport",
    icon: "box",
    groupKey: "groupEditor",
    sections: [
      ...VIEWPORT_FORM.sections.map((section) => lensSection(section, viewportLens, { idPrefix: "viewport." })),
      ...LIGHTING_FORM.sections.map((section) => lensSection(section, lightingLens, { idPrefix: "viewport.lighting." })),
    ],
  },
  {
    id: "console",
    titleKey: "categoryConsole",
    icon: "terminal",
    groupKey: "groupEditor",
    sections: CONSOLE_FORM.sections.map((section) => lensSection(section, consoleLens, { idPrefix: "console." })),
  },
  {
    id: "timeline",
    titleKey: "categoryTimeline",
    icon: "clapperboard",
    groupKey: "groupEditor",
    sections: TIMELINE_FORM.sections.map((section) => lensSection(section, timelineLens, { idPrefix: "timeline." })),
  },
];

// ---------- queries ----------

export function categoryItems(category: SettingsCategory): SettingsItem[] {
  return formFields(category.sections);
}

export function allSettingsItems(registry: readonly SettingsCategory[] = SETTINGS_REGISTRY): SettingsItem[] {
  return registry.flatMap(categoryItems);
}

/** Resets only the items of `category` to `DEFAULT_SETTINGS`; every other field is kept. */
export function restoreCategoryDefaults(settings: Settings, category: SettingsCategory): Settings {
  return categoryItems(category).reduce((next, item) => item.set(next, item.get(DEFAULT_SETTINGS)), settings);
}

/** Whether every item of `category` already holds its default value. */
export function isCategoryAtDefaults(settings: Settings, category: SettingsCategory): boolean {
  return categoryItems(category).every((item) => formValuesEqual(item.get(settings), item.get(DEFAULT_SETTINGS)));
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
        text(item.labelKey),
        item.descriptionKey ? text(item.descriptionKey) : "",
        ...item.keywords,
        ...(item.kind === "select" || item.kind === "segmented"
          ? item.options.map((option) => ("key" in option.label ? text(option.label.key) : option.label.text))
          : []),
      ].join("\n").toLocaleLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
    if (items.length > 0) groups.push({ category, items });
  }
  return groups;
}
