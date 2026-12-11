import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * Portalled primitives stack by z-index at the root of the document. A
 * Select / Popover / Menu / Tooltip opened from inside a Dialog must land
 * above the Dialog plane, and the plane above its backdrop. jsdom does not
 * apply stylesheets, so this reads the rules from the CSS source.
 */

const SRC = fileURLToPath(new URL("../..", import.meta.url));
const read = (path: string) => readFileSync(join(SRC, path), "utf8");
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function tokenValue(name: string): number {
  const match = new RegExp(`${name}:\\s*(\\d+)\\s*;`).exec(read("styles/tokens.css"));
  if (!match) throw new Error(`token ${name} missing from tokens.css`);
  return Number(match[1]);
}

/** z-index of the first rule whose selector list contains `selector`. */
function zIndexOf(path: string, selector: string): number {
  const css = stripComments(read(path));
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((part) => part.trim() === selector)) continue;
    const z = /z-index:\s*([^;]+);/.exec(body)?.[1].trim();
    if (z === undefined) continue;
    const token = /^var\((--[\w-]+)\)$/.exec(z)?.[1];
    return token ? tokenValue(token) : Number(z);
  }
  throw new Error(`no z-index for ${selector} in ${path}`);
}

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(full);
    return entry.name.endsWith(".css") ? [relative(SRC, full).split(sep).join("/")] : [];
  });
}

describe("primitive layering", () => {
  it("stacks dialog backdrop < dialog < floating positioner", () => {
    const backdrop = zIndexOf("components/primitives/Dialog.css", ".prim-dialog-backdrop");
    const dialog = zIndexOf("components/primitives/Dialog.css", ".prim-dialog");
    const floating = zIndexOf("components/primitives/floating.css", ".prim-positioner");
    expect(backdrop).toBeLessThan(dialog);
    expect(dialog).toBeLessThan(floating);
  });

  it("puts detached tear-off panels on the floating step, not a new layer", () => {
    const tearOff = zIndexOf("components/primitives/TearOffPopover.css", ".prim-tear-off-layer");
    expect(tearOff).toBe(zIndexOf("components/primitives/floating.css", ".prim-positioner"));
  });

  it("keeps every portalled layer above in-flow chrome", () => {
    const chrome = [
      zIndexOf("panels/MenuBar.css", ".menu-bar"),
      zIndexOf("console/ConsoleDrawer.css", ".console-drawer"),
    ];
    const backdrop = zIndexOf("components/primitives/Dialog.css", ".prim-dialog-backdrop");
    for (const z of chrome) expect(z).toBeLessThan(backdrop);
  });

  it("leaves the dialog layer to the primitive (no per-dialog z-index overrides)", () => {
    const offenders = cssFiles(SRC)
      .filter((path) => path !== "components/primitives/Dialog.css")
      .filter((path) =>
        [...stripComments(read(path)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(
          ([, selectors, body]) => /\.prim-dialog\b/.test(selectors) && /z-index\s*:/.test(body),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
