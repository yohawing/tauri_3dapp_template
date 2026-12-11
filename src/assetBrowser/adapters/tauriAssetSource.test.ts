// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import {
  assetPathFromNative,
  assetRootLabel,
  createTauriAssetSource,
  nativeAssetPath,
  revealNativeAssetPath,
} from "./tauriAssetSource";

afterEach(() => {
  invoke.mockReset();
});

describe("Tauri asset source", () => {
  it("lists a folder through list_asset_dir and maps entries", async () => {
    invoke.mockResolvedValueOnce([
      { name: "Props", isDir: true, size: null, modified: 1_700_000_000_000 },
      { name: "crate.glb", isDir: false, size: 512, modified: 1_700_000_000_500 },
      { name: "notes.md", isDir: false, size: 12, modified: null },
    ]);
    const source = createTauriAssetSource("D:\\Art\\Project");

    const entries = await source.list("Models");

    expect(invoke).toHaveBeenCalledWith("list_asset_dir", { root: "D:\\Art\\Project", path: "Models" });
    expect(entries).toEqual([
      { name: "Props", path: "Models/Props", kind: "folder", modified: 1_700_000_000_000 },
      { name: "crate.glb", path: "Models/crate.glb", kind: "model", size: 512, modified: 1_700_000_000_500 },
      { name: "notes.md", path: "Models/notes.md", kind: "other", size: 12 },
    ]);
  });

  it("rejects when the folder cannot be read", async () => {
    invoke.mockRejectedValueOnce("The folder cannot be read: the folder does not exist");
    const source = createTauriAssetSource("/home/me/assets");
    await expect(source.list("")).rejects.toBe("The folder cannot be read: the folder does not exist");
  });

  it("labels the root by its last component", () => {
    expect(createTauriAssetSource("D:\\Art\\Project").rootLabel).toBe("Project");
    expect(assetRootLabel("D:\\Art\\Project\\")).toBe("Project");
    expect(assetRootLabel("/home/me/assets")).toBe("assets");
    expect(assetRootLabel("D:\\")).toBe("D:\\");
    expect(assetRootLabel("/")).toBe("/");
  });

  it("builds native paths with the root's own separator and inverts them", () => {
    const windows = createTauriAssetSource("D:\\Art\\Project");
    expect(windows.nativePath?.("")).toBe("D:\\Art\\Project");
    expect(windows.nativePath?.("Models/Props/crate.glb")).toBe("D:\\Art\\Project\\Models\\Props\\crate.glb");
    expect(nativeAssetPath("D:\\", "Models")).toBe("D:\\Models");
    expect(nativeAssetPath("/home/me/assets", "a/b.png")).toBe("/home/me/assets/a/b.png");
    expect(nativeAssetPath("/", "a")).toBe("/a");

    expect(assetPathFromNative("D:\\Art\\Project", "D:\\Art\\Project\\Models\\crate.glb")).toBe("Models/crate.glb");
    expect(assetPathFromNative("D:\\Art\\Project", "D:\\Art\\Project")).toBe("");
    expect(assetPathFromNative("/home/me/assets", "/home/me/assets/a/b.png")).toBe("a/b.png");
    expect(assetPathFromNative("D:\\Art\\Project", "D:\\Art\\Projector\\x")).toBeNull();
  });

  it("reveals through reveal_asset_path with the asset path", async () => {
    invoke.mockResolvedValueOnce(undefined);
    await revealNativeAssetPath("D:\\Art", "D:\\Art\\Models\\crate.glb");
    expect(invoke).toHaveBeenCalledWith("reveal_asset_path", { root: "D:\\Art", path: "Models/crate.glb" });
    await expect(revealNativeAssetPath("D:\\Art", "C:\\Other")).rejects.toThrow("outside");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("asks for a refresh of every listing when the window regains focus", () => {
    const source = createTauriAssetSource("/assets");
    const listener = vi.fn();
    const unsubscribe = source.subscribe!(listener);
    window.dispatchEvent(new Event("focus"));
    expect(listener).toHaveBeenCalledWith(undefined);
    unsubscribe();
    window.dispatchEvent(new Event("focus"));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
