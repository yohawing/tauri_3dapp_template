// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  TIMELINE_CANVAS_THEME_VARS,
  resolveTimelineCanvasTheme,
  type TimelineCanvasTheme,
} from "@yohawing/timeline-editor";

// Read from disk: vitest does not hand CSS text to `?raw` imports, and under
// jsdom `import.meta.url` is not a file URL. Tests run from the repo root.
const STYLES = join(process.cwd(), "src", "styles");
const tokens = readFileSync(join(STYLES, "tokens.css"), "utf8");
const adapter = readFileSync(join(STYLES, "adapters", "timeline-editor.css"), "utf8");

/** `--name: value;` declared in tokens.css. */
function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens);
  if (!match) throw new Error(`token --${name} not found`);
  return match[1].trim();
}

const CANVAS_COLOUR = /^(?:#[0-9a-f]{6}|rgba?\(\s*\d+,\s*\d+,\s*\d+(?:,\s*[\d.]+)?\s*\))$/i;

/** The expected token per Canvas field (README "Theming and labels"). */
const EXPECTED: Record<Exclude<keyof TimelineCanvasTheme, "font">, string> = {
  rowEven: "panel",
  rowOdd: "panel",
  rowGroup: "raised",
  rowLine: "hairline",
  gridMajor: "hairline-strong",
  gridMinor: "hairline",
  key: "ink-2",
  keySelected: "mint",
  keyStroke: "ground",
  keyColumn: "ink-2",
  item: "hairline-strong",
  itemSelected: "mint",
  itemText: "ink",
  itemLabel: "ink-2",
};

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("timeline-editor adapter", () => {
  it("sets every Canvas variable on the editor root to a token that is a Canvas colour", () => {
    const style = document.createElement("style");
    style.textContent = `${tokens}\n${adapter}`;
    document.head.append(style);
    const root = document.createElement("div");
    root.className = "timeline-editor";
    document.body.append(root);

    // jsdom keeps `var(--token)` in a custom property's computed value; a
    // browser substitutes it. So check the hop jsdom shows (variable ->
    // token) and then that the token itself is a plain hex/rgba colour,
    // which is what Chromium hands the Canvas layer.
    const theme = resolveTimelineCanvasTheme(root);
    for (const [field, name] of Object.entries(EXPECTED)) {
      expect(theme[field as keyof TimelineCanvasTheme], field).toBe(`var(--${name})`);
      expect(token(name), `--${name}`).toMatch(CANVAS_COLOUR);
    }
    expect(theme.font).toBe("var(--font-sans)");
    expect(token("font-sans")).toContain("Geist Variable");
    // Every Canvas variable the package reads is mapped here.
    expect(Object.keys(TIMELINE_CANVAS_THEME_VARS).sort()).toEqual(
      [...Object.keys(EXPECTED), "font"].sort(),
    );
  });
});
