import { describe, expect, it } from "vitest";
import { settingsMessages, type SettingsMessageKey } from "../i18n/messages/settings";
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from "./model";
import {
  SETTINGS_REGISTRY,
  allSettingsItems,
  isCategoryAtDefaults,
  restoreCategoryDefaults,
  searchSettings,
  type SettingsItem,
} from "./registry";

/** Every value an item can take that differs from the default (and the default itself). */
function sampleValues(item: SettingsItem): unknown[] {
  switch (item.kind) {
    case "select":
    case "segmented":
      return item.options.map((option) => option.value);
    case "toggle":
      return [true, false];
    case "scalar":
      return [item.min, item.max, (item.min + item.max) / 2, item.get(DEFAULT_SETTINGS)];
    default:
      throw new Error(`settings do not use the ${item.kind} kind`);
  }
}

function setValue(item: SettingsItem, settings: Settings, value: unknown): Settings {
  return item.set(settings, value);
}

function keysOf(item: SettingsItem): SettingsMessageKey[] {
  const optionKeys = item.kind === "select" || item.kind === "segmented"
    ? item.options.flatMap((option) => ("key" in option.label ? [option.label.key] : []))
    : [];
  return [item.labelKey, ...(item.descriptionKey ? [item.descriptionKey] : []), ...optionKeys];
}

const en = (key: SettingsMessageKey) => settingsMessages.en[key];
const ja = (key: SettingsMessageKey) => settingsMessages.ja[key];

describe("settings registry", () => {
  it("has unique category and item ids", () => {
    const categoryIds = SETTINGS_REGISTRY.map((category) => category.id);
    expect(new Set(categoryIds).size).toBe(categoryIds.length);
    const itemIds = allSettingsItems().map((item) => item.id);
    expect(new Set(itemIds).size).toBe(itemIds.length);
  });

  it("lists the agreed categories and items", () => {
    expect(SETTINGS_REGISTRY.map((category) => category.id)).toEqual(["general", "viewport", "console", "timeline"]);
    expect(allSettingsItems().map((item) => item.id)).toEqual([
      "ui.language",
      "ui.scale",
      "viewport.displayMode",
      "viewport.showGrid",
      "viewport.showBones",
      "viewport.debugOverlay",
      "viewport.projection",
      "viewport.fov",
      "viewport.lighting.exposure",
      "viewport.lighting.tonemap",
      "viewport.lighting.ambientIntensity",
      "viewport.lighting.shadowsEnabled",
      "viewport.lighting.shadowResolution",
      "viewport.lighting.shadowSoftness",
      "viewport.lighting.backgroundMode",
      "console.minimumLevel",
      "console.autoScroll",
      "timeline.frameRate",
    ]);
  });

  it.each(allSettingsItems().map((item) => [item.id, item] as const))(
    "%s round-trips every value through normalizeSettings",
    (_id, item) => {
      for (const value of sampleValues(item)) {
        const next = setValue(item, DEFAULT_SETTINGS, value);
        expect(item.get(next)).toBe(value);
        // The value is a real, persisted field: normalization keeps it.
        const normalized = normalizeSettings(JSON.parse(JSON.stringify(next)));
        expect(normalized).toEqual(next);
        expect(item.get(normalized)).toBe(value);
      }
    },
  );

  it("does not mutate its input and ignores values outside the item's domain", () => {
    const before = JSON.stringify(DEFAULT_SETTINGS);
    for (const item of allSettingsItems()) {
      for (const value of sampleValues(item)) setValue(item, DEFAULT_SETTINGS, value);
      if (item.kind === "select") expect(item.set(DEFAULT_SETTINGS, "not-an-option")).toBe(DEFAULT_SETTINGS);
      if (item.kind === "scalar") {
        expect(item.set(DEFAULT_SETTINGS, Number.NaN)).toBe(DEFAULT_SETTINGS);
        expect(item.get(item.set(DEFAULT_SETTINGS, item.max + 100))).toBe(item.max);
      }
    }
    expect(JSON.stringify(DEFAULT_SETTINGS)).toBe(before);
  });

  it("describes every item (the settings rows carry a description)", () => {
    for (const item of allSettingsItems()) expect(item.descriptionKey, item.id).toBeDefined();
  });

  it("names every string in both en and ja", () => {
    const keys = [
      ...SETTINGS_REGISTRY.flatMap((category) => [
        category.titleKey,
        category.groupKey,
        ...category.sections.flatMap((section) => (section.titleKey ? [section.titleKey] : [])),
      ]),
      ...allSettingsItems().flatMap(keysOf),
    ];
    for (const key of keys) {
      expect(typeof settingsMessages.en[key], key).toBe("string");
      expect(en(key).length, key).toBeGreaterThan(0);
      expect(typeof settingsMessages.ja[key], key).toBe("string");
      expect(ja(key).length, key).toBeGreaterThan(0);
    }
  });

  it("gives every item its DEFAULT_SETTINGS value as the row's reset default", () => {
    for (const item of allSettingsItems()) {
      expect(item.reset, item.id).toEqual({ kind: "default", value: item.get(DEFAULT_SETTINGS) });
    }
  });

  it("restores only the items of one category", () => {
    const viewport = SETTINGS_REGISTRY.find((category) => category.id === "viewport")!;
    const changed: Settings = {
      ui: { ...DEFAULT_SETTINGS.ui, scale: 1.5 },
      viewport: {
        ...DEFAULT_SETTINGS.viewport,
        debugOverlay: true,
        fov: 90,
        environment: { ...DEFAULT_SETTINGS.viewport.environment, enabled: true, path: "C:/hdri/sky.hdr" },
        lighting: { ...DEFAULT_SETTINGS.viewport.lighting, tonemap: "aces", ambientColor: "#ff0000" },
      },
      console: { ...DEFAULT_SETTINGS.console, autoScroll: false },
      timeline: { frameRate: 30 },
    };
    expect(isCategoryAtDefaults(changed, viewport)).toBe(false);
    const restored = restoreCategoryDefaults(changed, viewport);
    expect(isCategoryAtDefaults(restored, viewport)).toBe(true);
    expect(restored.viewport.debugOverlay).toBe(false);
    expect(restored.viewport.fov).toBe(45);
    expect(restored.viewport.lighting.tonemap).toBe("none");
    // Fields outside the registry and other categories are untouched.
    expect(restored.viewport.environment).toEqual(changed.viewport.environment);
    expect(restored.viewport.lighting.ambientColor).toBe("#ff0000");
    expect(restored.ui.scale).toBe(1.5);
    expect(restored.console.autoScroll).toBe(false);
    expect(restored.timeline.frameRate).toBe(30);
  });
});

describe("searchSettings", () => {
  const ids = (query: string, text = en) =>
    searchSettings(query, text).map((group) => [group.category.id, group.items.map((item) => item.id)]);

  it("returns nothing for an empty query", () => {
    expect(searchSettings("   ", en)).toEqual([]);
  });

  it("matches titles case-insensitively and groups by category", () => {
    expect(ids("SHADOW")).toEqual([
      ["viewport", [
        "viewport.lighting.shadowsEnabled",
        "viewport.lighting.shadowResolution",
        "viewport.lighting.shadowSoftness",
      ]],
    ]);
  });

  it("matches descriptions, keywords and option labels", () => {
    expect(ids("parallel")).toEqual([["viewport", ["viewport.projection"]]]);
    expect(ids("zoom")).toEqual([["general", ["ui.scale"]]]);
    expect(ids("wireframe")).toEqual([["viewport", ["viewport.displayMode"]]]);
  });

  it("spans categories and requires every term", () => {
    expect(ids("level").map(([category]) => category)).toContain("console");
    expect(ids("scroll newest")).toEqual([["console", ["console.autoScroll"]]]);
  });

  it("searches the current locale", () => {
    expect(ids("デバッグ", ja)).toEqual([["viewport", ["viewport.debugOverlay"]]]);
    expect(ids("デバッグ", en)).toEqual([]);
    expect(ids("UI スケール", ja)).toEqual([["general", ["ui.scale"]]]);
  });

  it("returns no groups when nothing matches", () => {
    expect(ids("no-such-setting")).toEqual([]);
  });
});
