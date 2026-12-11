import { describe, expect, it } from "vitest";
import {
  hexToHsv,
  hexToLinear,
  hexToRgb,
  hsvToHex,
  hsvToRgb,
  linearToHex,
  linearToSrgb,
  normalizeHex,
  rgbToHex,
  rgbToHsv,
  srgbToLinear,
} from "./color";

describe("hex parsing", () => {
  it("normalises short, long, prefixed and unprefixed hex to lowercase #rrggbb", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("b9c2bd")).toBe("#b9c2bd");
    expect(normalizeHex("  #4FE3C1 ")).toBe("#4fe3c1");
  });

  it("rejects anything that is not 3 or 6 hex digits", () => {
    expect(normalizeHex("")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("#gggggg")).toBeNull();
    expect(normalizeHex("#11223344")).toBeNull();
  });

  it("round-trips hex through rgb and clamps out-of-range channels", () => {
    expect(hexToRgb("#ff8000")).toEqual([1, 128 / 255, 0]);
    expect(rgbToHex(hexToRgb("#b9c2bd"))).toBe("#b9c2bd");
    expect(rgbToHex([2, -1, Number.NaN])).toBe("#ff0000");
    expect(hexToRgb("nope")).toEqual([0, 0, 0]);
  });
});

describe("HSV", () => {
  it("maps the primaries and greys", () => {
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv("#00ff00")).toEqual({ h: 120, s: 1, v: 1 });
    expect(hexToHsv("#0000ff")).toEqual({ h: 240, s: 1, v: 1 });
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("#808080")).toEqual({ h: 0, s: 0, v: 128 / 255 });
    expect(hsvToHex({ h: 300, s: 1, v: 1 })).toBe("#ff00ff");
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("#ff0000");
    expect(hsvToHex({ h: -60, s: 1, v: 1 })).toBe("#ff00ff");
  });

  it("round-trips every 8-bit hex on a coarse lattice exactly", () => {
    for (let r = 0; r < 256; r += 17) {
      for (let g = 0; g < 256; g += 15) {
        for (let b = 0; b < 256; b += 51) {
          const hex = rgbToHex([r / 255, g / 255, b / 255]);
          expect(hsvToHex(hexToHsv(hex))).toBe(hex);
        }
      }
    }
  });

  it("round-trips hsv -> rgb -> hsv for saturated colours", () => {
    for (let h = 0; h < 360; h += 7.5) {
      const hsv = rgbToHsv(hsvToRgb({ h, s: 0.6, v: 0.8 }));
      expect(hsv.h).toBeCloseTo(h, 9);
      expect(hsv.s).toBeCloseTo(0.6, 9);
      expect(hsv.v).toBeCloseTo(0.8, 9);
    }
  });
});

describe("sRGB <-> linear", () => {
  it("uses the IEC piecewise curve by default", () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBe(1);
    expect(srgbToLinear(0.04045)).toBeCloseTo(0.04045 / 12.92, 12);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214041, 6);
    expect(linearToSrgb(0.214041)).toBeCloseTo(0.5, 5);
  });

  it("offers the plain 2.2 power the kiss3d tonemap uses", () => {
    expect(srgbToLinear(0.5, "gamma22")).toBeCloseTo(Math.pow(0.5, 2.2), 12);
    expect(linearToSrgb(Math.pow(0.5, 2.2), "gamma22")).toBeCloseTo(0.5, 12);
  });

  it("round-trips 8-bit hex through linear on both curves", () => {
    for (const curve of ["srgb", "gamma22"] as const) {
      for (let value = 0; value < 256; value += 1) {
        const hex = rgbToHex([value / 255, value / 255, value / 255]);
        expect(linearToHex(hexToLinear(hex, curve), curve)).toBe(hex);
      }
    }
  });
});
