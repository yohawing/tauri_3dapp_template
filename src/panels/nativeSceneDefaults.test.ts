import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  NATIVE_CUBE_ID,
  NATIVE_CUBE_MATERIAL_DEFAULTS,
  NATIVE_KEY_LIGHT_DEFAULTS,
  NATIVE_KEY_LIGHT_ID,
  sameDirection,
} from "./nativeSceneDefaults";

/*
 * The inspector's Native defaults mirror the Rust sources; this keeps them
 * equal, so a change on the Native side turns this red instead of leaving a
 * reset arrow that restores a stale value.
 */

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const renderer = read("../../src-tauri/src/renderer.rs");
const light = read("../../vendor/kiss3d-toon/src/light.rs");

function capture(source: string, pattern: RegExp): string {
  const match = pattern.exec(source);
  if (!match) throw new Error(`pattern ${pattern} not found`);
  return match[1];
}

describe("Native scene defaults", () => {
  it("names the built-in nodes as renderer.rs does", () => {
    expect(capture(renderer, /pub const CUBE_ID: &str = "([^"]+)"/)).toBe(NATIVE_CUBE_ID);
    expect(capture(renderer, /pub const KEY_LIGHT_ID: &str = "([^"]+)"/)).toBe(NATIVE_KEY_LIGHT_ID);
  });

  it("mirrors the cube material constants", () => {
    expect(`#${capture(renderer, /const DEFAULT_CUBE_HEX: u32 = 0x([0-9a-f]{6})/i).toLowerCase()}`).toBe(NATIVE_CUBE_MATERIAL_DEFAULTS.color);
    expect(Number(capture(renderer, /const DEFAULT_CUBE_METALLIC: f32 = ([\d.]+);/))).toBe(NATIVE_CUBE_MATERIAL_DEFAULTS.metallic);
    expect(Number(capture(renderer, /const DEFAULT_CUBE_ROUGHNESS: f32 = ([\d.]+);/))).toBe(NATIVE_CUBE_MATERIAL_DEFAULTS.roughness);
  });

  it("mirrors the key light: its direction in renderer.rs, the rest from kiss3d's Light default", () => {
    const direction = capture(renderer, /key_light = scene\.add_light\(Light::directional\(Vec3::new\(([^)]+)\)\)\)/)
      .split(",")
      .map((part) => Number(part.trim()));
    expect(direction).toEqual([...NATIVE_KEY_LIGHT_DEFAULTS.direction]);
    const lightDefault = capture(light, /impl Default for Light \{([\s\S]*?)\r?\n\}/);
    expect(lightDefault).toMatch(/color: crate::color::WHITE,/);
    expect(NATIVE_KEY_LIGHT_DEFAULTS.color).toBe("#ffffff");
    expect(Number(capture(lightDefault, /intensity: ([\d.]+),/))).toBe(NATIVE_KEY_LIGHT_DEFAULTS.intensity);
    expect(capture(lightDefault, /enabled: (true|false),/)).toBe(String(NATIVE_KEY_LIGHT_DEFAULTS.enabled));
    expect(capture(lightDefault, /casts_shadows: (true|false),/)).toBe(String(NATIVE_KEY_LIGHT_DEFAULTS.castShadows));
  });

  it("compares directions, not vectors", () => {
    const unit = Math.hypot(-0.45, -1, -0.35);
    expect(sameDirection([-0.45 / unit, -1 / unit, -0.35 / unit], NATIVE_KEY_LIGHT_DEFAULTS.direction)).toBe(true);
    expect(sameDirection([0, -1, 0], NATIVE_KEY_LIGHT_DEFAULTS.direction)).toBe(false);
  });
});
