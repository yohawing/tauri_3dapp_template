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
