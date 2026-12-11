/*
 * Form audit: checks the "Label | Input" rule on the live DOM.
 *
 * Every labelled control inside a form surface (`[data-form-surface]`: the
 * Inspector, the viewport popovers, the settings dialog) sits in a field row
 * (`[data-field-row]`) as that row's only control, is named by the row's
 * label cell (`[data-field-label]`) through `aria-labelledby` or
 * `<label for>`, and carries no caption of its own: the label cell is the
 * caption. Units and axis letters are the only text allowed inside a control.
 *
 * Every row also declares its reset to default: `data-field-reset` (the row
 * knows its default; its label cell shows the reset arrow,
 * `[data-field-reset-button]`, exactly while the row is `data-field-dirty`
 * and not disabled) or `data-field-reset-none="<reason>"`.
 *
 * A subtree may opt out with `data-form-exempt="<reason>"`; the reason is
 * required. Run it from the catalog's "Size audit" story, or from the console
 * in any dev build with `window.__t3FormAudit()`.
 */

export type FormRule =
  /** (a) A control outside any field row. */
  | "outside-row"
  /** (b) A row with more than one top-level control. */
  | "multiple-controls"
  /** (c) A control not named by its row's label cell. */
  | "unlabelled"
  /** (d) A control that draws its own caption. */
  | "caption"
  /** An exemption without a reason. */
  | "exempt-without-reason"
  /** (e) A row that declares neither a default nor `data-field-reset-none="<reason>"`. */
  | "reset-undeclared"
  /** (f) A dirty, enabled row with a default but no reset arrow. */
  | "reset-missing"
  /** (g) A reset arrow on a row at its default (or without one, or disabled). */
  | "reset-stale";

export interface FormViolation {
  rule: FormRule;
  message: string;
  element: Element;
}

/** What counts as a control. Parts inside a matched control count as that control. */
export const FORM_CONTROL_SELECTOR = [
  "input:not([type='hidden'])",
  "[role='switch']",
  "[role='checkbox']",
  "[role='combobox']",
  "button[aria-haspopup='listbox']",
  "[role='radiogroup']",
  "[role='slider']",
  ".scalar-field",
  ".scrub-field",
  ".color-field",
  ".axis-field",
].join(", ");

/** Text a control may draw itself: units and axis letters. */
const ALLOWED_TEXT = "[class*='__unit'], [class*='__key']";

/** Class names of caption parts (`toggle__label`, `scalar-field__label`, ...). */
const CAPTION_CLASS = /__(?:label|caption)$/;

function describe(element: Element): string {
  const classes = Array.from(element.classList).slice(0, 2).join(".");
  const role = element.getAttribute("role");
  return `${element.tagName.toLowerCase()}${classes ? `.${classes}` : ""}${role ? `[role=${role}]` : ""}`;
}

/** Controls under `surface` that are not parts of another control. */
function topLevelControls(surface: Element): Element[] {
  return Array.from(surface.querySelectorAll(FORM_CONTROL_SELECTOR)).filter((element) => {
    // Hidden from assistive tech (e.g. a Select's form-submission input): not a control.
    if (element.closest("[aria-hidden='true']")) return false;
    for (let parent = element.parentElement; parent && parent !== surface; parent = parent.parentElement) {
      if (parent.matches(FORM_CONTROL_SELECTOR)) return false;
    }
    return true;
  });
}

function referencesLabel(element: Element, labelId: string): boolean {
  const ids = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/);
  if (ids.includes(labelId)) return true;
  if (!element.id) return false;
  return Array.from(element.ownerDocument.querySelectorAll("label[for]")).some(
    (label) => label.getAttribute("for") === element.id && label.id === labelId,
  );
}

/** The control, or one of its parts, is named by the label cell. */
function namedByLabel(control: Element, label: Element | null): boolean {
  if (!label?.id) return false;
  if (referencesLabel(control, label.id)) return true;
  return Array.from(control.querySelectorAll("[aria-labelledby], [id]")).some((part) => referencesLabel(part, label.id));
}

function captionIn(control: Element, labelText: string): Element | null {
  for (const part of [control, ...Array.from(control.querySelectorAll("*"))]) {
    if (part.closest(ALLOWED_TEXT)) continue;
    if (Array.from(part.classList).some((name) => CAPTION_CLASS.test(name)) && part.textContent?.trim()) return part;
    const ownText = Array.from(part.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? "")
      .join("")
      .trim();
    if (labelText && ownText.toLocaleLowerCase() === labelText.toLocaleLowerCase()) return part;
  }
  return null;
}

function rowName(row: Element): string {
  return row.querySelector("[data-field-label]")?.textContent?.trim() ?? "?";
}

/** The reset rule for one row. */
function auditReset(row: Element): FormViolation[] {
  const declared = row.hasAttribute("data-field-reset");
  const none = row.getAttribute("data-field-reset-none")?.trim();
  const button = row.querySelector("[data-field-reset-button]");
  const dirty = row.hasAttribute("data-field-dirty");
  const disabled = row.hasAttribute("data-disabled");
  if (!declared && !none) {
    return [{
      rule: "reset-undeclared",
      message: `field row "${rowName(row)}" declares no default (data-field-reset) and no data-field-reset-none="<reason>"`,
      element: row,
    }];
  }
  if (declared && dirty && !disabled && !button) {
    return [{ rule: "reset-missing", message: `field row "${rowName(row)}" is off its default but shows no reset arrow`, element: row }];
  }
  if (button && (!declared || !dirty || disabled)) {
    return [{ rule: "reset-stale", message: `field row "${rowName(row)}" shows a reset arrow it cannot use`, element: button }];
  }
  return [];
}

/** Checks every form surface under (and including) `root`. Empty when the rule holds. */
export function auditForm(root: ParentNode = document): FormViolation[] {
  const violations: FormViolation[] = [];
  const surfaces = [
    ...(root instanceof Element && root.matches("[data-form-surface]") ? [root] : []),
    ...Array.from(root.querySelectorAll("[data-form-surface]")),
  ];
  const seen = new Set<Element>();
  for (const surface of surfaces) {
    for (const exempt of Array.from(surface.querySelectorAll("[data-form-exempt]"))) {
      if (!exempt.getAttribute("data-form-exempt")?.trim() && !seen.has(exempt)) {
        seen.add(exempt);
        violations.push({
          rule: "exempt-without-reason",
          message: `${describe(exempt)} is exempt from the form rule without a reason`,
          element: exempt,
        });
      }
    }
    for (const row of Array.from(surface.querySelectorAll("[data-field-row]"))) {
      if (seen.has(row) || row.closest("[data-form-exempt]")) continue;
      seen.add(row);
      violations.push(...auditReset(row));
    }
    const perRow = new Map<Element, Element[]>();
    for (const control of topLevelControls(surface)) {
      if (seen.has(control)) continue;
      seen.add(control);
      if (control.closest("[data-form-exempt]")) continue;
      const row = control.closest("[data-field-row]");
      if (!row || !surface.contains(row)) {
        violations.push({ rule: "outside-row", message: `${describe(control)} is not inside a field row`, element: control });
        continue;
      }
      perRow.set(row, [...(perRow.get(row) ?? []), control]);
      const label = row.querySelector("[data-field-label]");
      if (!namedByLabel(control, label)) {
        violations.push({
          rule: "unlabelled",
          message: `${describe(control)} is not named by its row's label cell (aria-labelledby or <label for>)`,
          element: control,
        });
      }
    }
    for (const [row, controls] of perRow) {
      // The control cell is checked whole: a caption may sit beside the
      // control (a checkbox's <label> text), not only inside it.
      const cell = row.querySelector("[data-field-value]") ?? controls[0];
      const caption = captionIn(cell, row.querySelector("[data-field-label]")?.textContent?.trim() ?? "");
      if (caption) {
        violations.push({
          rule: "caption",
          message: `${describe(controls[0])} draws its own caption "${caption.textContent?.trim()}"; the row's label cell is the caption`,
          element: caption,
        });
      }
      if (controls.length > 1) {
        violations.push({
          rule: "multiple-controls",
          message: `field row "${row.querySelector("[data-field-label]")?.textContent?.trim() ?? "?"}" holds ${controls.length} controls (${controls.map(describe).join(", ")})`,
          element: row,
        });
      }
    }
  }
  return violations;
}

declare global {
  interface Window {
    __t3FormAudit?: (root?: ParentNode) => FormViolation[];
  }
}

/** Dev only: exposes the audit as `window.__t3FormAudit()`. */
export function installFormAudit(): void {
  window.__t3FormAudit = (root?: ParentNode) => {
    const violations = auditForm(root);
    if (violations.length === 0) console.info("form audit: no violations");
    else console.table(violations.map(({ rule, message }) => ({ rule, message })));
    return violations;
  };
}
