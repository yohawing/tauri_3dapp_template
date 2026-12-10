/*
 * Defaults of the Native scene, for the inspector's reset arrows. They are
 * not invented here: each value mirrors where the Native renderer defines it,
 * and nativeSceneDefaults.test.ts reads those Rust sources to keep them equal.
 *
 * - Transform: the identity (position 0, rotation identity, scale 1), the
 *   transform of a freshly added kiss3d scene node.
 * - Built-in cube material: `DEFAULT_CUBE_HEX` / `DEFAULT_CUBE_METALLIC` /
 *   `DEFAULT_CUBE_ROUGHNESS` in src-tauri/src/renderer.rs.
 * - Built-in key light: `Light::directional(Vec3::new(-0.45, -1.0, -0.35))` in
 *   src-tauri/src/renderer.rs over kiss3d's `impl Default for Light`
 *   (vendor/kiss3d-toon/src/light.rs): white, intensity 3, enabled, casts
 *   shadows.
 *
 * Other nodes (glTF instances, their lights) carry values authored in the
 * asset; Native keeps no copy of the imported value, so they have no default.
 */

export const NATIVE_CUBE_ID = "cube";
export const NATIVE_KEY_LIGHT_ID = "key-light";

export const NATIVE_TRANSFORM_DEFAULTS = {
  translation: [0, 0, 0] as const,
  rotation: [0, 0, 0, 1] as const,
  scale: [1, 1, 1] as const,
};

/** The cube's material as the inspector shows it (display sRGB hex; Native decodes it with a 2.2 curve). */
export const NATIVE_CUBE_MATERIAL_DEFAULTS = {
  color: "#b9c2bd",
  metallic: 0,
  roughness: 0.5,
};

export const NATIVE_KEY_LIGHT_DEFAULTS = {
  color: "#ffffff",
  intensity: 3,
  /** As constructed; Native normalizes a direction it is sent, so compare directions, not vectors. */
  direction: [-0.45, -1, -0.35] as const,
  enabled: true,
  castShadows: true,
};

/** Reasons for rows whose default is not knowable. */
export const NO_AUTHORED_DEFAULT = "authored in the loaded asset; Native keeps no copy of the imported value";

/** Same direction (unit vectors within 1e-5). */
export function sameDirection(a: readonly number[], b: readonly number[]): boolean {
  const unit = (v: readonly number[]) => {
    const length = Math.hypot(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0) || 1;
    return [0, 1, 2].map((index) => (v[index] ?? 0) / length);
  };
  const [ua, ub] = [unit(a), unit(b)];
  return ua.every((part, index) => Math.abs(part - ub[index]) <= 1e-5);
}
