import { describe, expect, it } from "vitest";
import { DEFAULT_FIELD_RESET_TEXT } from "./fieldRowContext";
import { formatNumberDefault, formatOptionDefault, formatToggleDefault, formatVectorDefault } from "./formatDefault";

describe("reset tooltip formatting", () => {
  it("formats numbers with the control's decimals and unit", () => {
    expect(formatNumberDefault(1, 1, "×")).toBe("1.0×");
    expect(formatNumberDefault(0.2, 1)).toBe("0.2");
    expect(formatNumberDefault(-0, 2)).toBe("0.00");
  });

  it("formats vectors, toggles and options like their fields", () => {
    expect(formatVectorDefault([0, 0, 0], 3, "m")).toBe("0.000m, 0.000m, 0.000m");
    expect(formatToggleDefault(true, DEFAULT_FIELD_RESET_TEXT)).toBe("On");
    expect(formatToggleDefault(false, DEFAULT_FIELD_RESET_TEXT)).toBe("Off");
    expect(formatOptionDefault(2048, [{ value: 1024, label: "1024" }, { value: 2048, label: "2048 px" }])).toBe("2048 px");
    expect(formatOptionDefault("x", [])).toBe("x");
  });
});
