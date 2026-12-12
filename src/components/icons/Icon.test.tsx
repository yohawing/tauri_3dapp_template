import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CAPTION_ICON, ICON_NAMES, ICONS, Icon, type IconProps } from "./Icon";

function render(props: IconProps): string {
  return renderToStaticMarkup(createElement(Icon, props));
}

describe("Icon", () => {
  it("covers the fixed key contract", () => {
    const contract =
      "move refresh-cw scaling globe axis-3d magnet box shaded-cube lightbulb mountain eye eye-off chevron-down chevron-right play pause repeat step-back step-forward skip-back skip-forward diamond plus ellipsis search layers video bone check minus square copy x trash-2 arrow-down-to-line rotate-ccw sliders-horizontal terminal undo-2 arrow-left arrow-right arrow-up list layout-grid folder file image sun music clapperboard palette triangle-alert circle-x info circle-check inbox volume-x headphones side-by-side rest-pose diagnostics";
    expect(ICON_NAMES).toEqual(contract.split(" "));
    expect(Object.keys(ICONS)).toEqual(ICON_NAMES);
  });

  it.each(ICON_NAMES)("renders %s as an svg with absolute stroke", (name) => {
    const html = render({ name, size: 16 });
    expect(html).toMatch(/^<svg[\s>]/);
    expect(html).toContain('stroke="currentColor"');
    // absoluteStrokeWidth: 1.25 * 24 / 16
    expect(html).toContain('stroke-width="1.875"');
    expect(html).toContain('width="16"');
    expect(html).toContain(`data-icon="${name}"`);
  });

  it("is decorative unless labelled", () => {
    expect(render({ name: "eye" })).toContain('aria-hidden="true"');
    const labelled = render({ name: "eye", "aria-label": "Visible" });
    expect(labelled).toContain('aria-label="Visible"');
    expect(labelled).toContain('role="img"');
    expect(labelled).not.toContain("aria-hidden");
  });

  it("fills play and pause only", () => {
    expect(render({ name: "play" })).toMatch(/^<svg[^>]*fill="currentColor"/);
    expect(render({ name: "pause" })).toMatch(/^<svg[^>]*fill="currentColor"/);
    expect(render({ name: "repeat" })).toMatch(/^<svg[^>]*fill="none"/);
  });

  it("maps sizes to token classes and keeps the caption stroke absolute", () => {
    expect(render({ name: "chevron-right", size: 12 })).toContain("t3-icon--12");
    const caption = render({ name: "x", size: CAPTION_ICON.size, stroke: CAPTION_ICON.stroke });
    expect(caption).toContain("t3-icon--14");
    // 1.0 * 24 / 14
    expect(caption).toMatch(/stroke-width="1\.714285/);
  });

  it("draws the shaded cube with a translucent filled top face", () => {
    expect(render({ name: "shaded-cube" })).toContain('fill-opacity="0.35"');
  });
});
