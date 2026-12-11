/**
 * Scene values that the dev-only self-tests (VITE_*_SELF_TEST) feed to the
 * renderer. They are scene data, not UI chrome, so the style guard allowlists
 * this module for colour literals.
 */

/** Solid viewport background the lighting self-test switches to (sRGB hex). */
export const LIGHTING_SELF_TEST_BACKGROUND = "#172033";
