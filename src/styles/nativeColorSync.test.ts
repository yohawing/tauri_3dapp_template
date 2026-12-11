import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * Colours that cannot read CSS (the native wgpu renderer and the canvas
 * backend) keep hex literals annotated with the token they mirror:
 *   const BONE_HEX: u32 = 0xababab; // --ink-2
 * Every annotated literal must equal that token in tokens.css, so a palette
 * change cannot leave a stale tint behind in the viewport.
 */

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const tokens = read("./tokens.css");
const MIRRORS = ["../../src-tauri/src/renderer.rs", "../viewport/canvasBackend.ts"];

function tokenHex(name: string): string | undefined {
  const match = new RegExp(`${name}: *#([0-9a-fA-F]{6}) *;`).exec(tokens);
  return match?.[1].toLowerCase();
}

describe("native colour mirrors", () => {
  for (const path of MIRRORS) {
    const pairs = [...read(path).matchAll(/0x([0-9a-fA-F]{6})\s*;\s*\/\/\s*(--[a-z0-9-]+)/g)];

    it(`${path} annotates at least one token`, () => {
      expect(pairs.length).toBeGreaterThan(0);
    });

    for (const [, hex, token] of pairs) {
      it(`${path}: ${token} = #${hex.toLowerCase()}`, () => {
        expect(tokenHex(token), `${token} is not a #rrggbb token`).toBeDefined();
        expect(hex.toLowerCase()).toBe(tokenHex(token));
      });
    }
  }
});

describe("neutral chrome", () => {
  it("keeps surfaces and ink free of hue (r = g = b)", () => {
    for (const name of ["--ground", "--panel", "--raised", "--popover", "--ink", "--ink-2", "--ink-3", "--ink-4", "--viewport-bg"]) {
      const hex = tokenHex(name);
      expect(hex, name).toBeDefined();
      const [r, g, b] = [0, 2, 4].map((i) => hex!.slice(i, i + 2));
      expect(new Set([r, g, b]).size, `${name} #${hex} is tinted`).toBe(1);
    }
  });
});
