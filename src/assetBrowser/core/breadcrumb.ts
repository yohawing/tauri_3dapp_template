/**
 * Breadcrumb overflow. The last segment (the current folder) always stays;
 * when the row does not fit, middle segments fold into one `…` menu,
 * nearest-to-the-root first, so the folders closest to where the user is
 * stay visible. The root stays too unless keeping it would squeeze the
 * current folder below {@link MIN_CURRENT_SEGMENT_WIDTH}; then it folds into
 * the menu as well and the `…` leads the row. Widths are measured by the
 * caller.
 */

/** Room the current folder keeps before the root gives way (it ellipsizes inside it). */
export const MIN_CURRENT_SEGMENT_WIDTH = 56;

export interface BreadcrumbLayout {
  /** Indices of segments drawn inline, in order. */
  visible: number[];
  /** Indices folded into the `…` menu, in order (empty when everything fits). */
  hidden: number[];
  /**
   * Position in `visible` after which the `…` button goes. -1 with an empty
   * `hidden`: no button; -1 with `hidden` non-empty: the button leads the row.
   */
  overflowAfter: number;
}

/**
 * @param widths   rendered width of each segment, separators included
 * @param available width of the breadcrumb row
 * @param overflowWidth width of the `…` button with its separator
 */
export function collapseBreadcrumb(
  widths: readonly number[],
  available: number,
  overflowWidth: number,
): BreadcrumbLayout {
  const all = widths.map((_, index) => index);
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (widths.length <= 1 || total <= available) return { visible: all, hidden: [], overflowAfter: -1 };
  const last = widths.length - 1;
  // How much the current folder can give back by ellipsizing down to its minimum.
  const currentShrink = widths[last] - Math.min(widths[last], MIN_CURRENT_SEGMENT_WIDTH);
  const rootOnly = (): BreadcrumbLayout => ({ visible: [last], hidden: all.slice(0, last), overflowAfter: -1 });
  if (widths.length === 2) {
    return total - currentShrink <= available ? { visible: all, hidden: [], overflowAfter: -1 } : rootOnly();
  }

  let used = total + overflowWidth;
  let end = 1; // hidden = [1, end)
  while (end < widths.length - 1 && used > available) {
    used -= widths[end];
    end += 1;
  }
  // Fold at least one segment: an overflow button that hides nothing is noise.
  if (end === 1) end = 2;
  if (end === last && used - currentShrink > available) return rootOnly();
  const hidden = all.slice(1, end);
  return { visible: [0, ...all.slice(end)], hidden, overflowAfter: 0 };
}
