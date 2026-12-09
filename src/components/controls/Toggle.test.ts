import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Toggle } from "./Toggle";

describe("Toggle", () => {
  it("renders a switch over a native checkbox with role=switch", () => {
    const html = renderToStaticMarkup(createElement(Toggle, { checked: true, onChange: () => {}, label: "Enabled" }));
    expect(html).toContain('role="switch"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("checked");
    expect(html).toContain("toggle--switch");
    expect(html).toContain("Enabled");
  });

  it("renders the checkbox variant without the switch role", () => {
    const html = renderToStaticMarkup(
      createElement(Toggle, { checked: false, onChange: () => {}, variant: "checkbox", "aria-label": "Cast shadows", disabled: true }),
    );
    expect(html).not.toContain('role="switch"');
    expect(html).toContain('aria-label="Cast shadows"');
    expect(html).toContain("disabled");
  });

  it("never fills the on state with mint", () => {
    const css = readFileSync(new URL("./Toggle.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const checkedRules = css.split("}").filter((rule) => rule.includes(":checked"));
    expect(checkedRules.length).toBeGreaterThan(0);
    for (const rule of checkedRules) expect(rule).not.toMatch(/--mint|--on-mint/);
  });
});
