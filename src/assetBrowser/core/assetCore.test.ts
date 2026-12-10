import { describe, expect, it } from "vitest";
import {
  assetExtension,
  assetKindFromName,
  assetPathAncestry,
  assetPathSegments,
  isImportableModel,
  joinAssetPath,
  parentAssetPath,
  type AssetEntry,
} from "./assetSource";
import { sortAssetEntries, toggleAssetSort } from "./assetSort";
import { collapseBreadcrumb } from "./breadcrumb";
import {
  canGoBack,
  canGoForward,
  canGoUp,
  createNavigationHistory,
  currentPath,
  goBack,
  goForward,
  goUp,
  MAX_NAVIGATION_HISTORY,
  navigateTo,
} from "./navigationHistory";

describe("assetKindFromName", () => {
  it.each([
    ["robot.glb", "model"],
    ["Robot.GLTF", "model"],
    ["barrel.fbx", "model"],
    ["bench.obj", "model"],
    ["albedo.png", "texture"],
    ["photo.JPEG", "texture"],
    ["decal.tga", "texture"],
    ["studio.hdr", "hdri"],
    ["courtyard.exr", "hdri"],
    ["song_master.wav", "audio"],
    ["wind.ogg", "audio"],
    ["main.t3scene", "scene"],
    ["turntable.scene.json", "scene"],
    ["steel.t3mat", "material"],
    ["legacy.mtl", "material"],
    ["notes.md", "other"],
    ["data.json", "other"],
    ["Makefile", "other"],
    [".gitignore", "other"],
    ["trailing.", "other"],
  ])("%s -> %s", (name, kind) => {
    expect(assetKindFromName(name)).toBe(kind);
  });

  it("reads the last extension only", () => {
    expect(assetExtension("archive.tar.gz")).toBe("gz");
    expect(assetExtension("crate.v2.GLB")).toBe("glb");
    expect(assetExtension("noext")).toBe("");
  });

  it("imports only the model formats import_scene_asset accepts", () => {
    expect(isImportableModel({ name: "a.glb", kind: "model" })).toBe(true);
    expect(isImportableModel({ name: "a.FBX", kind: "model" })).toBe(true);
    expect(isImportableModel({ name: "a.obj", kind: "model" })).toBe(false);
    expect(isImportableModel({ name: "a.png", kind: "texture" })).toBe(false);
  });
});

describe("asset paths", () => {
  it("joins, splits and walks up", () => {
    expect(joinAssetPath("", "Models")).toBe("Models");
    expect(joinAssetPath("Models", "Props")).toBe("Models/Props");
    expect(parentAssetPath("Models/Props")).toBe("Models");
    expect(parentAssetPath("Models")).toBe("");
    expect(parentAssetPath("")).toBe("");
    expect(assetPathSegments("")).toEqual([]);
    expect(assetPathSegments("a/b/c")).toEqual(["a", "b", "c"]);
    expect(assetPathAncestry("a/b")).toEqual(["", "a", "a/b"]);
    expect(assetPathAncestry("")).toEqual([""]);
  });
});

const entry = (name: string, kind: AssetEntry["kind"], size?: number, modified?: number): AssetEntry => ({
  name,
  path: name,
  kind,
  size,
  modified,
});

const ENTRIES: AssetEntry[] = [
  entry("zeta.png", "texture", 300, 1),
  entry("Beta", "folder", undefined, 9),
  entry("alpha.glb", "model", 100, 3),
  entry("crate10.glb", "model", 200, 2),
  entry("crate2.glb", "model", 50, 5),
  entry("alpha", "folder", undefined, 2),
  entry("song.wav", "audio", 1000, 4),
];

const names = (list: AssetEntry[]) => list.map((item) => item.name);

describe("sortAssetEntries", () => {
  it("sorts by name naturally and case-insensitively, folders first", () => {
    expect(names(sortAssetEntries(ENTRIES, { key: "name", direction: "asc" }))).toEqual([
      "alpha", "Beta", "alpha.glb", "crate2.glb", "crate10.glb", "song.wav", "zeta.png",
    ]);
  });

  it("keeps folders first when descending", () => {
    expect(names(sortAssetEntries(ENTRIES, { key: "name", direction: "desc" }))).toEqual([
      "Beta", "alpha", "zeta.png", "song.wav", "crate10.glb", "crate2.glb", "alpha.glb",
    ]);
  });

  it("sorts by type in kind order, then by name", () => {
    expect(names(sortAssetEntries(ENTRIES, { key: "kind", direction: "asc" }))).toEqual([
      "alpha", "Beta", "alpha.glb", "crate2.glb", "crate10.glb", "zeta.png", "song.wav",
    ]);
    expect(names(sortAssetEntries(ENTRIES, { key: "kind", direction: "desc" }))).toEqual([
      "Beta", "alpha", "song.wav", "zeta.png", "crate10.glb", "crate2.glb", "alpha.glb",
    ]);
  });

  it("sorts by size; folders (no size) stay first and fall back to their names", () => {
    expect(names(sortAssetEntries(ENTRIES, { key: "size", direction: "asc" }))).toEqual([
      "alpha", "Beta", "crate2.glb", "alpha.glb", "crate10.glb", "zeta.png", "song.wav",
    ]);
    expect(names(sortAssetEntries(ENTRIES, { key: "size", direction: "desc" }))).toEqual([
      "Beta", "alpha", "song.wav", "zeta.png", "crate10.glb", "alpha.glb", "crate2.glb",
    ]);
  });

  it("sorts by modified, folders included", () => {
    expect(names(sortAssetEntries(ENTRIES, { key: "modified", direction: "asc" }))).toEqual([
      "alpha", "Beta", "zeta.png", "crate10.glb", "alpha.glb", "song.wav", "crate2.glb",
    ]);
    expect(names(sortAssetEntries(ENTRIES, { key: "modified", direction: "desc" }))).toEqual([
      "Beta", "alpha", "crate2.glb", "song.wav", "alpha.glb", "crate10.glb", "zeta.png",
    ]);
  });

  it("compares the name before the extension first, like a file manager", () => {
    const files = [entry("crate_damaged.glb", "model"), entry("crate.glb", "model"), entry("crate.fbx", "model")];
    expect(names(sortAssetEntries(files, { key: "name", direction: "asc" }))).toEqual([
      "crate.fbx", "crate.glb", "crate_damaged.glb",
    ]);
  });

  it("does not mutate its input", () => {
    const before = names(ENTRIES);
    sortAssetEntries(ENTRIES, { key: "size", direction: "desc" });
    expect(names(ENTRIES)).toEqual(before);
  });

  it("a header click flips the same key and starts another ascending", () => {
    expect(toggleAssetSort({ key: "name", direction: "asc" }, "name")).toEqual({ key: "name", direction: "desc" });
    expect(toggleAssetSort({ key: "name", direction: "desc" }, "size")).toEqual({ key: "size", direction: "asc" });
  });
});

describe("collapseBreadcrumb", () => {
  it("shows every segment when they fit", () => {
    expect(collapseBreadcrumb([50, 60, 70], 200, 20)).toEqual({ visible: [0, 1, 2], hidden: [], overflowAfter: -1 });
  });

  it("keeps a two-segment path whole while the current folder keeps its room", () => {
    // 60 + min(300, 56) = 116 <= 130: the current folder ellipsizes inline.
    expect(collapseBreadcrumb([60, 300], 130, 20)).toEqual({ visible: [0, 1], hidden: [], overflowAfter: -1 });
  });

  it("folds the root too when it would squeeze the current folder below its minimum", () => {
    // Seen at a 220px panel: Project (49) + … (22) left Props 8px and unreadable.
    // The current folder is where the user is; the root is one click away in the menu.
    expect(collapseBreadcrumb([49, 60, 41], 62, 22)).toEqual({ visible: [2], hidden: [0, 1], overflowAfter: -1 });
    expect(collapseBreadcrumb([80, 300], 100, 20)).toEqual({ visible: [1], hidden: [0], overflowAfter: -1 });
  });

  it("folds middle segments nearest the root first until the row fits", () => {
    // total 50+60+60+60+40 = 270; available 200, overflow 20
    // fold 1 -> 270+20-60 = 230 (too wide), fold 2 -> 170 (fits)
    expect(collapseBreadcrumb([50, 60, 60, 60, 40], 200, 20)).toEqual({
      visible: [0, 3, 4],
      hidden: [1, 2],
      overflowAfter: 0,
    });
  });

  it("folds every middle segment of a deep chain when space is tight", () => {
    const layout = collapseBreadcrumb([60, 50, 50, 50, 50, 50, 70], 150, 20);
    expect(layout.visible).toEqual([0, 6]);
    expect(layout.hidden).toEqual([1, 2, 3, 4, 5]);
  });

  it("folds the middle even when that alone does not make the row fit", () => {
    // total 110 > 100; folding the 10px segment costs the 30px button (130),
    // and root 50 + button 30 would leave the current folder 20px, so the root folds too.
    expect(collapseBreadcrumb([50, 10, 50], 100, 30).hidden).toEqual([0, 1]);
    // The current folder ellipsizes 100 -> 56: 50 + 30 + 56 = 136 <= 140, so the root stays.
    expect(collapseBreadcrumb([50, 10, 100], 140, 30).hidden).toEqual([1]);
  });
});

describe("navigation history", () => {
  it("visits, goes back and forward", () => {
    let history = createNavigationHistory();
    history = navigateTo(history, "Models");
    history = navigateTo(history, "Models/Props");
    expect(currentPath(history)).toBe("Models/Props");
    expect(canGoForward(history)).toBe(false);
    history = goBack(history);
    expect(currentPath(history)).toBe("Models");
    expect(canGoForward(history)).toBe(true);
    history = goBack(history);
    expect(currentPath(history)).toBe("");
    expect(canGoBack(history)).toBe(false);
    expect(goBack(history)).toBe(history);
    history = goForward(goForward(history));
    expect(currentPath(history)).toBe("Models/Props");
    expect(goForward(history)).toBe(history);
  });

  it("a new visit after going back drops the forward entries", () => {
    let history = navigateTo(navigateTo(createNavigationHistory(), "A"), "A/B");
    history = navigateTo(goBack(history), "C");
    expect(history.entries).toEqual(["", "A", "C"]);
    expect(canGoForward(history)).toBe(false);
  });

  it("visiting the current folder records nothing", () => {
    const history = navigateTo(createNavigationHistory(), "A");
    expect(navigateTo(history, "A")).toBe(history);
  });

  it("up visits the parent, so back returns to the child; the root has no up", () => {
    let history = navigateTo(createNavigationHistory(), "Models/Props");
    history = goUp(history);
    expect(currentPath(history)).toBe("Models");
    expect(currentPath(goBack(history))).toBe("Models/Props");
    history = goUp(history);
    expect(currentPath(history)).toBe("");
    expect(canGoUp(history)).toBe(false);
    expect(goUp(history)).toBe(history);
  });

  it("keeps a bounded history", () => {
    let history = createNavigationHistory();
    for (let i = 0; i < MAX_NAVIGATION_HISTORY + 20; i += 1) history = navigateTo(history, `f${i}`);
    expect(history.entries).toHaveLength(MAX_NAVIGATION_HISTORY);
    expect(history.index).toBe(MAX_NAVIGATION_HISTORY - 1);
    expect(currentPath(history)).toBe(`f${MAX_NAVIGATION_HISTORY + 19}`);
  });
});
