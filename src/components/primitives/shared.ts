import type { ReactElement } from "react";

/** Join class names, skipping empty ones. */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

/**
 * Whether a trigger element renders a native `<button>`. Base UI wires
 * keyboard activation differently for non-button triggers, so a `<div>` or
 * `<span>` trigger must be declared as such.
 */
export function isNativeButton(element: ReactElement): boolean {
  return typeof element.type === "string" ? element.type === "button" : true;
}

/** Side of the anchor a floating plane opens on. */
export type FloatingSide = "top" | "bottom" | "left" | "right";
/** Alignment of a floating plane along its anchor edge. */
export type FloatingAlign = "start" | "center" | "end";
