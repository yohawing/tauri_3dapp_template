import { createContext, useContext } from "react";

/*
 * Labelling a form row hands to its control. A form surface is always
 * `[section heading]` then `[Label | Control]` rows (see FormSurface.tsx); the
 * row's label cell is the control's visible name, so the control is named by
 * reference (`aria-labelledby`), never by a hidden `aria-label` alone. The
 * row (PropertyRow) publishes the ids here and every field control (Toggle,
 * ScalarField, ScrubField, AxisField, ColorField, Select, Segmented) reads
 * them, so a control dropped into a row is labelled without extra props.
 */

export interface FieldRowLabelling {
  /** Id of the row's label cell (`[data-field-label]`). */
  labelId: string;
  /** Space-separated ids that name the control: the section heading, when there is one, then the label cell. */
  labelledBy: string;
  /** Id of the row's description (settings rows), if any. */
  describedBy?: string;
}

export const FieldRowContext = createContext<FieldRowLabelling | null>(null);

/** The enclosing row's labelling, or null outside a form row. */
export function useFieldRow(): FieldRowLabelling | null {
  return useContext(FieldRowContext);
}

/** Id of the enclosing section heading, so rows can prefix their name with it. */
export const FieldSectionContext = createContext<string | null>(null);

/**
 * Strings of the reset-to-default arrow every field row carries (see
 * PropertyRow), and of a section's options menu (PropertySection).
 * Components never import i18n; the app provides the translated set
 * (shell/FieldResetTextProvider.tsx) and this English set is the fallback
 * for a row rendered outside it (tests, isolated stories).
 */
export interface FieldResetText {
  /** Accessible name of the arrow, e.g. "Reset Exposure to default". */
  resetToDefault: (label: string) => string;
  /** Tooltip, e.g. "Default: 1.0". */
  defaultValue: (value: string) => string;
  /** A toggle's value in the tooltip. */
  on: string;
  off: string;
  /** Section options menu item that restores every row of the section, e.g. "Reset". */
  resetSection: string;
  /** Accessible name of a section's options trigger, e.g. "Transform options" ("Options" without a title). */
  sectionOptions: (title: string) => string;
}

export const DEFAULT_FIELD_RESET_TEXT: FieldResetText = {
  resetToDefault: (label) => `Reset ${label} to default`,
  defaultValue: (value) => `Default: ${value}`,
  on: "On",
  off: "Off",
  resetSection: "Reset",
  sectionOptions: (title) => (title ? `${title} options` : "Options"),
};

export const FieldResetTextContext = createContext<FieldResetText>(DEFAULT_FIELD_RESET_TEXT);

/** The reset arrow's strings in the current locale. */
export function useFieldResetText(): FieldResetText {
  return useContext(FieldResetTextContext);
}
