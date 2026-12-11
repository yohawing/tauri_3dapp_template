import { describe, expect, it } from "vitest";
import { createFixtureAssetSource, FIXTURE_ASSET_TREE, listFixtureFolder } from "./fixtureAssetSource";

describe("fixture asset source", () => {
  it("lists the project root", () => {
    const names = listFixtureFolder(FIXTURE_ASSET_TREE, "").map((entry) => entry.name);
    expect(names).toEqual(expect.arrayContaining(["Models", "Textures", "HDRI", "Audio", "Scenes", "Materials"]));
  });

  it("carries the demo timeline's song and typed props", () => {
    const audio = listFixtureFolder(FIXTURE_ASSET_TREE, "Audio");
    expect(audio.find((entry) => entry.name === "song_master.wav")).toMatchObject({ kind: "audio", path: "Audio/song_master.wav" });
    const props = listFixtureFolder(FIXTURE_ASSET_TREE, "Models/Props");
    expect(props.find((entry) => entry.name === "crate.glb")?.kind).toBe("model");
    expect(props.find((entry) => entry.name === "barrel.fbx")?.kind).toBe("model");
    expect(props.every((entry) => typeof entry.size === "number" && typeof entry.modified === "number")).toBe(true);
  });

  it("has the edge cases: empty, deep, long, many, failing", () => {
    expect(listFixtureFolder(FIXTURE_ASSET_TREE, "Models/Archive")).toEqual([]);
    expect(listFixtureFolder(FIXTURE_ASSET_TREE, "Projects/Client/Delivery/2026/Week48/Review").length).toBeGreaterThan(0);
    expect(listFixtureFolder(FIXTURE_ASSET_TREE, "Models/Characters").some((entry) => entry.name.length > 60)).toBe(true);
    expect(listFixtureFolder(FIXTURE_ASSET_TREE, "Textures/Smoke Sequence").length).toBeGreaterThanOrEqual(60);
    expect(() => listFixtureFolder(FIXTURE_ASSET_TREE, "Network Share")).toThrow(/offline/);
    expect(() => listFixtureFolder(FIXTURE_ASSET_TREE, "Nope")).toThrow(/No such folder/);
    expect(() => listFixtureFolder(FIXTURE_ASSET_TREE, "notes.md")).toThrow(/Not a folder/);
  });

  it("answers asynchronously after its latency, without native paths", async () => {
    const source = createFixtureAssetSource(FIXTURE_ASSET_TREE, 0);
    const pending = source.list("Scenes");
    expect(pending).toBeInstanceOf(Promise);
    expect((await pending).map((entry) => entry.kind)).toEqual(["scene", "scene", "scene"]);
    await expect(source.list("Network Share")).rejects.toThrow(/offline/);
    expect(source.nativePath).toBeUndefined();
  });
});
