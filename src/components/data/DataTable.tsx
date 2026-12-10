import { useRef, type KeyboardEvent, type ReactNode } from "react";
import "./DataTable.css";

export type DataTableCellTone = "warn" | "error" | "strong";
export type DataTableAlign = "start" | "center" | "end";

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  /** Mono, tabular and end-aligned (unless `align` says otherwise). */
  numeric?: boolean;
  align?: DataTableAlign;
  /** CSS width of the column, e.g. "6rem" or "30%". */
  width?: string;
  /** Per-cell emphasis: warn / error text, or strong (ink, 600). */
  tone?: (row: T) => DataTableCellTone | undefined;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  selectedKey?: string | null;
  /** Makes rows selectable: click, and ArrowUp / ArrowDown / Home / End on the focused row. */
  onSelect?: (key: string) => void;
  /** Dim (ink-4) rows, e.g. unmapped or inactive entries. */
  isRowDim?: (row: T) => boolean;
  /** Visually hidden table caption (the table's accessible name). */
  caption: string;
  /** Shown in a single row when `rows` is empty. */
  emptyText: ReactNode;
  className?: string;
}

/**
 * A real `<table>` in a scroll wrapper with a sticky header. Rows are
 * Outliner-height with hairline separators; the selected row is a neutral
 * layer-3 band with aria-selected (no edge, no mint). With `onSelect` the
 * table is a row-selection grid with roving focus: one row is tabbable
 * (the selected one, else the first) and the arrow keys move focus and
 * selection together.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  selectedKey = null,
  onSelect,
  isRowDim,
  caption,
  emptyText,
  className,
}: DataTableProps<T>) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const selectable = onSelect !== undefined;
  const keys = rows.map(rowKey);
  const selectedIndex = selectedKey === null ? -1 : keys.indexOf(selectedKey);
  const tabbableIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const selectIndex = (index: number) => {
    if (!onSelect || index < 0 || index >= keys.length) return;
    onSelect(keys[index]);
    bodyRef.current?.querySelector<HTMLElement>(`tr[data-row-index="${index}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    if (!selectable || keys.length === 0) return;
    const row = (event.target as HTMLElement).closest<HTMLElement>("tr[data-row-index]");
    const current = row ? Number(row.dataset.rowIndex) : tabbableIndex;
    let next: number;
    switch (event.key) {
      case "ArrowDown": next = Math.min(keys.length - 1, current + 1); break;
      case "ArrowUp": next = Math.max(0, current - 1); break;
      case "Home": next = 0; break;
      case "End": next = keys.length - 1; break;
      case "Enter":
      case " ": next = current; break;
      default: return;
    }
    event.preventDefault();
    selectIndex(next);
  };

  return (
    <div className={["data-table", className].filter(Boolean).join(" ")}>
      <table
        className="data-table__table"
        role={selectable ? "grid" : undefined}
        aria-readonly={selectable ? true : undefined}
      >
        <caption className="data-table__caption">{caption}</caption>
        <colgroup>
          {columns.map((column) => (
            <col key={column.id} style={column.width ? { width: column.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr className="data-table__head">
            {columns.map((column) => (
              <th key={column.id} scope="col" className={cellClass(column)}>{column.header}</th>
            ))}
          </tr>
        </thead>
        <tbody ref={bodyRef} onKeyDown={onKeyDown}>
          {rows.length === 0 ? (
            <tr className="data-table__empty">
              <td colSpan={columns.length}>{emptyText}</td>
            </tr>
          ) : rows.map((row, index) => {
            const key = keys[index];
            const selected = selectable && index === selectedIndex;
            const classes = [
              "data-table__row",
              selected && "data-table__row--selected",
              isRowDim?.(row) && "data-table__row--dim",
            ].filter(Boolean).join(" ");
            return (
              <tr
                key={key}
                className={classes}
                data-row-index={index}
                aria-selected={selectable ? selected : undefined}
                tabIndex={selectable ? (index === tabbableIndex ? 0 : -1) : undefined}
                onClick={selectable ? () => selectIndex(index) : undefined}
              >
                {columns.map((column) => (
                  <td key={column.id} className={cellClass(column, column.tone?.(row))}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function cellClass<T>(column: DataTableColumn<T>, tone?: DataTableCellTone): string {
  const align = column.align ?? (column.numeric ? "end" : "start");
  return [
    "data-table__cell",
    column.numeric && "data-table__cell--numeric",
    align !== "start" && `data-table__cell--${align}`,
    tone && `data-table__cell--${tone}`,
  ].filter(Boolean).join(" ");
}
