/**
 * Pure colour maths for the property panel: hex parsing, HSV for the picker,
 * and the sRGB <-> linear transfer the inspector applies at its boundary.
 *
 * Every hex here is display sRGB (`#rrggbb`, lowercase). Renderers usually
 * store linear channels; convert at the boundary so the swatch shows what the
 * viewport shows. Two transfer curves are offered because renderers differ:
 * `"srgb"` is the IEC 61966-2-1 piecewise curve (three.js), `"gamma22"` is a
 * plain power 2.2 (the kiss3d tonemap pass encodes with `pow(c, 1 / 2.2)`).
 */

export type Rgb = readonly [number, number, number];

/**
 * A display sRGB colour as `#rrggbb` text. A template literal type rather than
 * `string`, so a form schema can tell a colour field from a plain string field
 * (`components/form/defineForm.ts`); a literal like `"#ffffff"` is one already.
 */
export type HexColor = `#${string}`;

/** Hue in degrees [0, 360), saturation and value in [0, 1]. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export type TransferCurve = "srgb" | "gamma22";

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** Accepts `#rgb`, `#rrggbb`, with or without `#`, any case; returns `#rrggbb` or null. */
export function normalizeHex(text: string): HexColor | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) return null;
  const digits = match[1].toLowerCase();
  const full = digits.length === 3 ? digits.split("").map((digit) => digit + digit).join("") : digits;
  return `#${full}`;
}

/** Channels in [0, 1]; an invalid hex reads as black. */
export function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex) ?? `#${"0".repeat(6)}`;
  const channel = (start: number) => Number.parseInt(normalized.slice(start, start + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

function channelToHex(value: number): string {
  return Math.round(clamp01(value) * 255).toString(16).padStart(2, "0");
}

/** Channels are clamped to [0, 1] and rounded to 8 bits. */
export function rgbToHex(rgb: Rgb): HexColor {
  return `#${channelToHex(rgb[0])}${channelToHex(rgb[1])}${channelToHex(rgb[2])}`;
}

export function rgbToHsv(rgb: Rgb): Hsv {
  const r = clamp01(rgb[0]);
  const g = clamp01(rgb[1]);
  const b = clamp01(rgb[2]);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToRgb(hsv: Hsv): [number, number, number] {
  const h = (((Number.isFinite(hsv.h) ? hsv.h : 0) % 360) + 360) % 360;
  const s = clamp01(hsv.s);
  const v = clamp01(hsv.v);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const sectors: [number, number, number][] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r, g, b] = sectors[Math.floor(h / 60)] ?? [0, 0, 0];
  return [r + m, g + m, b + m];
}

export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: Hsv): HexColor {
  return rgbToHex(hsvToRgb(hsv));
}

/** One display-encoded channel to linear light. */
export function srgbToLinear(value: number, curve: TransferCurve = "srgb"): number {
  const c = clamp01(value);
  if (curve === "gamma22") return Math.pow(c, 2.2);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** One linear channel to display encoding (clamped to [0, 1]). */
export function linearToSrgb(value: number, curve: TransferCurve = "srgb"): number {
  const c = clamp01(value);
  if (curve === "gamma22") return Math.pow(c, 1 / 2.2);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** Display hex -> linear channels, for writing a swatch back into a renderer. */
export function hexToLinear(hex: string, curve: TransferCurve = "srgb"): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [srgbToLinear(r, curve), srgbToLinear(g, curve), srgbToLinear(b, curve)];
}

/** Linear channels -> display hex, for showing a renderer colour in the inspector. */
export function linearToHex(rgb: Rgb, curve: TransferCurve = "srgb"): HexColor {
  return rgbToHex([linearToSrgb(rgb[0], curve), linearToSrgb(rgb[1], curve), linearToSrgb(rgb[2], curve)]);
}
