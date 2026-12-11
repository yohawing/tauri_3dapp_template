// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AxisField } from "./ScrubField";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function Controlled({ onChange }: { onChange: (value: [number, number, number]) => void }) {
  const [value, setValue] = useState<[number, number, number]>([1, 2, 3]);
  return (
    <AxisField
      label="Position"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

async function renderAxis() {
  const onChange = vi.fn();
  await act(async () => root.render(<Controlled onChange={onChange} />));
  const [x, y, z] = [...host.querySelectorAll<HTMLInputElement>("input")];
  return { onChange, x, y, z };
}

/** Sets a controlled input's value the way React's onChange sees it. */
function typeInto(input: HTMLInputElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Dispatches a keydown; returns whether the default action survived. */
async function press(input: HTMLInputElement, key: string, init: KeyboardEventInit = {}): Promise<boolean> {
  let allowed = true;
  await act(async () => {
    allowed = input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
  return allowed;
}

async function startEditing(input: HTMLInputElement) {
  await act(async () => input.focus());
  await press(input, "Enter");
}

const isEditing = (input: HTMLInputElement) => !input.readOnly;
const selectsAll = (input: HTMLInputElement) =>
  input.selectionStart === 0 && input.selectionEnd === input.value.length;

describe("AxisField Tab between components", () => {
  it("Tab commits X and opens Y for typing with its text selected", async () => {
    const { onChange, x, y, z } = await renderAxis();
    await startEditing(x);
    await act(async () => typeInto(x, "4.5"));

    expect(await press(x, "Tab")).toBe(false);

    expect(onChange).toHaveBeenLastCalledWith([4.5, 2, 3]);
    expect(isEditing(x)).toBe(false);
    expect(x.value).toBe("4.500");
    expect(isEditing(y)).toBe(true);
    expect(document.activeElement).toBe(y);
    expect(y.value).toBe("2.000");
    expect(selectsAll(y)).toBe(true);
    expect(isEditing(z)).toBe(false);
  });

  it("Shift+Tab commits Y and goes back to X", async () => {
    const { onChange, x, y } = await renderAxis();
    await startEditing(y);
    await act(async () => typeInto(y, "-7"));

    expect(await press(y, "Tab", { shiftKey: true })).toBe(false);

    expect(onChange).toHaveBeenLastCalledWith([1, -7, 3]);
    expect(isEditing(y)).toBe(false);
    expect(isEditing(x)).toBe(true);
    expect(document.activeElement).toBe(x);
    expect(selectsAll(x)).toBe(true);
  });

  it("leaves Tab from Z and Shift+Tab from X to the browser", async () => {
    const { x, y, z } = await renderAxis();
    await startEditing(z);
    expect(await press(z, "Tab")).toBe(true);
    expect(isEditing(x) || isEditing(y)).toBe(false);

    await startEditing(x);
    expect(await press(x, "Tab", { shiftKey: true })).toBe(true);
    expect(isEditing(y) || isEditing(z)).toBe(false);
  });

  it("does not hijack Tab when the component is not being typed in", async () => {
    const { x, y } = await renderAxis();
    await act(async () => x.focus());
    expect(await press(x, "Tab")).toBe(true);
    expect(isEditing(y)).toBe(false);
  });

  it.each(["Escape", "Enter"])("keeps %s as before: leaves edit mode, focus moves nowhere else", async (key) => {
    const { onChange, x, y } = await renderAxis();
    await startEditing(x);
    await act(async () => typeInto(x, "9"));
    expect(await press(x, key)).toBe(false);
    // Both leave through the blur commit, as ScrubField always has (Escape included).
    expect(onChange).toHaveBeenLastCalledWith([9, 2, 3]);
    expect(isEditing(x)).toBe(false);
    expect(isEditing(y)).toBe(false);
    expect(document.activeElement).not.toBe(y);
  });
});
