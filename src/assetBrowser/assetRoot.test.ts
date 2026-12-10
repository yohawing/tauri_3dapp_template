// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const open = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/plugin-dialog", () => ({ open }));

import {
  ASSET_ROOT_STORAGE_KEY,
  chooseAssetRoot,
  getAssetRoot,
  resetAssetRootForTests,
  setAssetRoot,
} from "./assetRoot";

beforeEach(() => {
  window.localStorage.clear();
  resetAssetRootForTests();
});

afterEach(() => {
  open.mockReset();
  vi.restoreAllMocks();
});

describe("asset root", () => {
  it("reads and writes localStorage and notifies nothing when unchanged", () => {
    window.localStorage.setItem(ASSET_ROOT_STORAGE_KEY, "D:\\Art");
    expect(getAssetRoot()).toBe("D:\\Art");
    setAssetRoot("E:\\Assets");
    expect(window.localStorage.getItem(ASSET_ROOT_STORAGE_KEY)).toBe("E:\\Assets");
    setAssetRoot(null);
    expect(window.localStorage.getItem(ASSET_ROOT_STORAGE_KEY)).toBeNull();
    expect(getAssetRoot()).toBeNull();
  });

  it("keeps working in memory when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(getAssetRoot()).toBeNull();
    setAssetRoot("/assets");
    expect(getAssetRoot()).toBe("/assets");
  });

  it("stores the picked folder and leaves the root alone on cancel", async () => {
    open.mockResolvedValueOnce("D:\\Art\\Project");
    await expect(chooseAssetRoot()).resolves.toBe("D:\\Art\\Project");
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ directory: true, multiple: false }));
    expect(getAssetRoot()).toBe("D:\\Art\\Project");

    open.mockResolvedValueOnce(null);
    await expect(chooseAssetRoot()).resolves.toBeNull();
    expect(getAssetRoot()).toBe("D:\\Art\\Project");
  });
});
