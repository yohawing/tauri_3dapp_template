import { describe, expect, it } from "vitest";
import {
  SCRUB_THRESHOLD_PX,
  clampScrubValue,
  formatScrubValue,
  parseScrubInput,
  scrubModifier,
  scrubValue,
} from "./ScrubField";

describe("ScrubField maths", () => {
  it("scrubs by step per pixel with Shift x10 and Alt x0.1", () => {
    expect(scrubModifier({ shiftKey: false, altKey: false })).toBe(1);
    expect(scrubModifier({ shiftKey: true, altKey: false })).toBe(10);
    expect(scrubModifier({ shiftKey: false, altKey: true })).toBe(0.1);
    expect(scrubModifier({ shiftKey: true, altKey: true })).toBe(10);

    expect(scrubValue(1, 25, 0.01, 1, 3)).toBe(1.25);
    expect(scrubValue(1, 25, 0.01, 10, 3)).toBe(3.5);
    expect(scrubValue(1, 25, 0.01, 0.1, 3)).toBe(1.025);
    expect(scrubValue(0, -12, 0.5, 1, 1)).toBe(-6);
  });

  it("rounds scrubbed values to the fixed decimals", () => {
    expect(scrubValue(0.1, 2, 0.1, 1, 3)).toBe(0.3);
    expect(scrubValue(0, 1, 0.0004, 1, 3)).toBe(0);
  });

  it("clamps to optional bounds and fails closed on non-finite input", () => {
    expect(clampScrubValue(5, 0, 1)).toBe(1);
    expect(clampScrubValue(-5, 0, 1)).toBe(0);
    expect(clampScrubValue(5)).toBe(5);
    expect(clampScrubValue(Number.NaN, 2, 4)).toBe(2);
    expect(clampScrubValue(Number.POSITIVE_INFINITY)).toBe(0);
    expect(scrubValue(0.9, 50, 0.01, 1, 2, 0, 1)).toBe(1);
    expect(scrubValue(Number.NaN, 10, 0.1, 1, 1)).toBe(1);
  });

  it("formats with fixed decimals and no negative zero", () => {
    expect(formatScrubValue(0.5, 3)).toBe("0.500");
    expect(formatScrubValue(-90, 1)).toBe("-90.0");
    expect(formatScrubValue(-0.0001, 3)).toBe("0.000");
    expect(formatScrubValue(Number.NaN, 2)).toBe("0.00");
    expect(formatScrubValue(1.5, 0)).toBe("2");
  });

  it("parses typed text, committing non-numbers as 0", () => {
    expect(parseScrubInput("12.345", 2)).toBe(12.35);
    expect(parseScrubInput("  -3 ", 1)).toBe(-3);
    expect(parseScrubInput("abc", 3)).toBe(0);
    expect(parseScrubInput("", 3, 1, 5)).toBe(1);
    expect(parseScrubInput("9", 0, 0, 5)).toBe(5);
  });

  it("uses a 3px drag threshold", () => {
    expect(SCRUB_THRESHOLD_PX).toBe(3);
  });
});
