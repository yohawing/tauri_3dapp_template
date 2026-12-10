import { formatScrubValue } from "../controls/ScrubField";
import type { FieldResetText } from "./fieldRowContext";

/*
 * The reset arrow's tooltip shows the default "formatted like the field":
 * the decimals and unit the control draws, an option's label, On / Off for a
 * toggle. Shared by FormSurface and SchemaPropertyPanel.
 */

/** A number as its control shows it: fixed decimals, then the unit. */
export function formatNumberDefault(value: number, decimals: number, unit?: string): string {
  return `${formatScrubValue(value, decimals)}${unit ?? ""}`;
}

/** Axis values as the axis field shows them, comma separated. */
export function formatVectorDefault(value: readonly number[], decimals: number, unit?: string): string {
  return value.map((part) => formatNumberDefault(part, decimals, unit)).join(", ");
}

export function formatToggleDefault(value: boolean, text: FieldResetText): string {
  return value ? text.on : text.off;
}

/** The label of the option holding `value`, or the value itself. */
export function formatOptionDefault(value: unknown, options: readonly { value: unknown; label: string }[]): string {
  return options.find((option) => Object.is(option.value, value))?.label ?? String(value);
}
