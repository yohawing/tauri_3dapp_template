// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable, type DataTableColumn } from "./DataTable";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface Bone {
  name: string;
  error: number;
  mapped: boolean;
}

const ROWS: Bone[] = [
  { name: "Hips", error: 0.4, mapped: true },
  { name: "Spine", error: 3.2, mapped: true },
  { name: "Neck", error: 12.5, mapped: true },
  { name: "Tail", error: 0, mapped: false },
];

const COLUMNS: DataTableColumn<Bone>[] = [
  { id: "bone", header: "Bone", render: (row) => row.name },
  {
    id: "error",
    header: "Error (°)",
    numeric: true,
    width: "6rem",
    render: (row) => row.error.toFixed(1),
    tone: (row) => (row.error > 10 ? "error" : row.error > 3 ? "warn" : undefined),
  },
];

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(node));
}

function Selectable({ initial = null as string | null, onSelect = (_key: string) => {} }) {
  const [selected, setSelected] = useState<string | null>(initial);
  return (
    <DataTable
      columns={COLUMNS}
      rows={ROWS}
      rowKey={(row) => row.name}
      selectedKey={selected}
      onSelect={(key) => {
        setSelected(key);
        onSelect(key);
      }}
      isRowDim={(row) => !row.mapped}
      caption="Bone errors"
      emptyText="No bones"
    />
  );
}

const bodyRows = () => [...host.querySelectorAll<HTMLTableRowElement>("tbody tr")];

async function press(target: HTMLElement, key: string): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

describe("DataTable", () => {
  it("renders a captioned table with header cells and no selection semantics when read-only", async () => {
    await render(
      <DataTable columns={COLUMNS} rows={ROWS} rowKey={(row) => row.name} caption="Bone errors" emptyText="No bones" />,
    );
    const table = host.querySelector("table")!;
    expect(table.getAttribute("role")).toBeNull();
    expect(table.querySelector("caption")?.textContent).toBe("Bone errors");
    expect([...table.querySelectorAll("th")].map((th) => [th.textContent, th.getAttribute("scope")])).toEqual([
      ["Bone", "col"],
      ["Error (°)", "col"],
    ]);
    expect(table.querySelectorAll("col")[1].getAttribute("style")).toBe("width: 6rem;");
    expect(bodyRows()).toHaveLength(4);
    expect(bodyRows()[0].hasAttribute("aria-selected")).toBe(false);
    expect(bodyRows()[0].hasAttribute("tabindex")).toBe(false);
  });

  it("marks numeric cells, cell tones and dim rows", async () => {
    await render(<Selectable />);
    const [, spine, neck, tail] = bodyRows();
    const numeric = spine.cells[1];
    expect(numeric.classList).toContain("data-table__cell--numeric");
    expect(numeric.classList).toContain("data-table__cell--end");
    expect(numeric.classList).toContain("data-table__cell--warn");
    expect(neck.cells[1].classList).toContain("data-table__cell--error");
    expect(bodyRows()[0].cells[1].className).not.toMatch(/--warn|--error|--strong/);
    expect(tail.classList).toContain("data-table__row--dim");
  });

  it("is a row-selection grid with roving focus on the selected row", async () => {
    await render(<Selectable initial="Spine" />);
    expect(host.querySelector("table")?.getAttribute("role")).toBe("grid");
    const rows = bodyRows();
    expect(rows.map((row) => row.getAttribute("aria-selected"))).toEqual(["false", "true", "false", "false"]);
    expect(rows.map((row) => row.tabIndex)).toEqual([-1, 0, -1, -1]);
    expect(rows[1].classList).toContain("data-table__row--selected");
  });

  it("moves the selection and focus with ArrowUp / ArrowDown / Home / End", async () => {
    const onSelect = vi.fn();
    await render(<Selectable onSelect={onSelect} />);
    // Nothing selected: the first row is the tab stop.
    expect(bodyRows()[0].tabIndex).toBe(0);
    bodyRows()[0].focus();

    await press(document.activeElement as HTMLElement, "ArrowDown");
    expect(onSelect).toHaveBeenLastCalledWith("Spine");
    expect(document.activeElement).toBe(bodyRows()[1]);
    expect(bodyRows()[1].getAttribute("aria-selected")).toBe("true");

    await press(document.activeElement as HTMLElement, "End");
    expect(onSelect).toHaveBeenLastCalledWith("Tail");
    expect(document.activeElement).toBe(bodyRows()[3]);

    await press(document.activeElement as HTMLElement, "ArrowDown");
    expect(onSelect).toHaveBeenLastCalledWith("Tail");

    await press(document.activeElement as HTMLElement, "ArrowUp");
    expect(onSelect).toHaveBeenLastCalledWith("Neck");

    await press(document.activeElement as HTMLElement, "Home");
    expect(onSelect).toHaveBeenLastCalledWith("Hips");
    expect(document.activeElement).toBe(bodyRows()[0]);
    expect(bodyRows().map((row) => row.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  it("selects on click", async () => {
    const onSelect = vi.fn();
    await render(<Selectable onSelect={onSelect} />);
    await act(async () => bodyRows()[2].cells[0].click());
    expect(onSelect).toHaveBeenCalledWith("Neck");
    expect(bodyRows()[2].getAttribute("aria-selected")).toBe("true");
  });

  it("shows the empty text in one spanning row", async () => {
    await render(
      <DataTable columns={COLUMNS} rows={[]} rowKey={(row: Bone) => row.name} caption="Bone errors" emptyText="No bones" onSelect={() => {}} />,
    );
    const rows = bodyRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].cells[0].colSpan).toBe(2);
    expect(rows[0].textContent).toBe("No bones");
  });
});
