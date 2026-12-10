/**
 * Breadcrumb overflow. The first segment (the root) and the last (the
 * current folder) always stay; when the row does not fit, middle segments
 * fold into one `…` menu, nearest-to-the-root first, so the folders closest
 * to where the user is stay visible. Widths are measured by the caller.
 */
export interface BreadcrumbLayout {
  /** Indices of segments drawn inline, in order. */
  visible: number[];
  /** Indices folded into the `…` menu, in order (empty when everything fits). */
  hidden: number[];
  /** Position in `visible` after which the `…` button goes (-1: none). */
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
  if (widths.length <= 2 || total <= available) return { visible: all, hidden: [], overflowAfter: -1 };

  let used = total + overflowWidth;
  let end = 1; // hidden = [1, end)
  while (end < widths.length - 1 && used > available) {
    used -= widths[end];
    end += 1;
  }
  // Fold at least one segment: an overflow button that hides nothing is noise.
  if (end === 1) end = 2;
  const hidden = all.slice(1, end);
  return { visible: [0, ...all.slice(end)], hidden, overflowAfter: 0 };
}
