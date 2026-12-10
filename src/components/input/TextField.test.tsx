// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FieldRowContext } from "../form/fieldRowContext";
import { TextArea, fitTextArea } from "./TextArea";
import { TextField } from "./TextField";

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

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(node));
}

function css(name: string): string {
  const path = fileURLToPath(import.meta.url).replace(/TextField\.test\.tsx$/, name);
  return readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

const describedText = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);

/** Sets a controlled input's value the way React's onChange sees it. */
function typeInto(input: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const proto = input instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("TextField", () => {
  it("labels the input, describes it by its hint and defaults to md", async () => {
    await render(<TextField label="Case label" hint="Shown in the case list" placeholder="walk_cycle" />);
    const input = host.querySelector<HTMLInputElement>("input")!;
    const label = host.querySelector<HTMLLabelElement>("label.text-field__label")!;
    expect(label.htmlFor).toBe(input.id);
    expect(label.textContent).toBe("Case label");
    expect(input.hasAttribute("aria-labelledby")).toBe(false);
    expect(describedText(input)).toEqual(["Shown in the case list"]);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.classList).toContain("text-field__input--md");
    expect(host.querySelector(".text-field__control")!.classList).toContain("text-field__control--md");
  });

  it("sets aria-invalid and describes the input by hint and error", async () => {
    await render(<TextField label="Token" hint="From .dev.vars" error="Token rejected (401)" aria-describedby="extra" />);
    const input = host.querySelector<HTMLInputElement>("input")!;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    expect(ids[0]).toBe("extra");
    expect(describedText(input).slice(1)).toEqual(["From .dev.vars", "Token rejected (401)"]);
    expect(host.querySelector(".text-field__control")!.classList).toContain("is-invalid");
  });

  it("is named by the enclosing PropertyRow when it has no label", async () => {
    await render(
      <FieldRowContext.Provider value={{ labelId: "row-label", labelledBy: "section row-label", describedBy: "row-desc" }}>
        <TextField size="sm" value="Hips" onChange={() => {}} />
      </FieldRowContext.Provider>,
    );
    const input = host.querySelector<HTMLInputElement>("input")!;
    expect(input.getAttribute("aria-labelledby")).toBe("section row-label");
    expect(input.getAttribute("aria-describedby")).toBe("row-desc");
    expect(input.classList).toContain("text-field__input--sm");
    expect(host.querySelector("label")).toBeNull();
  });

  it("shows the clear button only with a value, clears and refocuses", async () => {
    const onClear = vi.fn();
    function Search() {
      const [query, setQuery] = useState("");
      return (
        <TextField
          type="search"
          icon="search"
          aria-label="Search bones"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onClear={() => {
            onClear();
            setQuery("");
          }}
          clearLabel="Clear search"
        />
      );
    }
    await render(<Search />);
    const input = host.querySelector<HTMLInputElement>("input")!;
    expect(host.querySelector(".text-field__icon")?.getAttribute("data-icon")).toBe("search");
    expect(host.querySelector("button")).toBeNull();
    await act(async () => typeInto(input, "Left"));
    const clear = host.querySelector<HTMLButtonElement>("button[aria-label='Clear search']")!;
    expect(clear.classList).toContain("button--sm");
    await act(async () => clear.click());
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(host.querySelector("button")).toBeNull();
  });

  it("hides the clear button when disabled or read-only and marks those states", async () => {
    await render(<TextField aria-label="A" value="x" onClear={() => {}} clearLabel="Clear" disabled />);
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector("input")!.disabled).toBe(true);
    expect(host.querySelector(".text-field__control")!.classList).toContain("is-disabled");

    await render(<TextField aria-label="A" value="x" onClear={() => {}} clearLabel="Clear" readOnly />);
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector("input")!.readOnly).toBe(true);
    expect(host.querySelector(".text-field__control")!.classList).toContain("is-readonly");
  });

  it("forwards the ref and native props", async () => {
    const ref = { current: null as HTMLInputElement | null };
    await render(<TextField ref={ref} aria-label="Token" type="password" name="token" />);
    expect(ref.current).toBe(host.querySelector("input"));
    expect(ref.current!.type).toBe("password");
    expect(ref.current!.name).toBe("token");
  });

  it("takes its heights from the scale and never draws mint or a ring while typing", () => {
    const text = css("TextField.css");
    expect(text).toMatch(/\.text-field__control\s*\{[^}]*height:\s*var\(--control-height\)/);
    expect(text).toMatch(/\.text-field__control--sm\s*\{[^}]*height:\s*var\(--control-height-sm\)/);
    expect(text).toMatch(/\.text-field__control:focus-within\s*\{[^}]*background:\s*var\(--layer-3\)[^}]*inset 0 0 0 1px var\(--hairline-strong\)/);
    expect(text).not.toMatch(/--mint/);
  });
});

describe("TextArea", () => {
  it("shares the label, hint and error wiring and takes rows", async () => {
    await render(<TextArea label="Notes" hint="Optional" error="Too long" rows={4} />);
    const area = host.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(host.querySelector<HTMLLabelElement>("label")!.htmlFor).toBe(area.id);
    expect(area.rows).toBe(4);
    expect(area.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(area)).toEqual(["Optional", "Too long"]);
    expect(area.classList).not.toContain("is-auto-grow");
  });

  it("supports disabled and read-only", async () => {
    await render(<TextArea aria-label="Raw" value="stack" readOnly />);
    expect(host.querySelector("textarea")!.readOnly).toBe(true);
    expect(host.querySelector(".text-field__control")!.classList).toContain("is-readonly");
    await render(<TextArea aria-label="Raw" disabled />);
    expect(host.querySelector("textarea")!.disabled).toBe(true);
  });

  it("grows with its content up to maxRows, then scrolls", async () => {
    const scrollHeight = vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get");
    try {
      function Notes() {
        const [text, setText] = useState("");
        return (
          <TextArea
            aria-label="Notes"
            autoGrow
            rows={2}
            maxRows={4}
            style={{ lineHeight: "20px", paddingTop: "6px", paddingBottom: "6px" }}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
        );
      }
      scrollHeight.mockReturnValue(52);
      await render(<Notes />);
      const area = host.querySelector<HTMLTextAreaElement>("textarea")!;
      expect(area.classList).toContain("is-auto-grow");
      expect(area.style.height).toBe("52px");
      expect(area.style.overflowY).toBe("hidden");

      scrollHeight.mockReturnValue(200);
      await act(async () => typeInto(area, "a\nb\nc\nd\ne\nf"));
      // 4 lines x 20px + 12px padding.
      expect(area.style.height).toBe("92px");
      expect(area.style.overflowY).toBe("auto");
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it("fits without a cap when the line height is not a length", () => {
    const area = document.createElement("textarea");
    document.body.append(area);
    Object.defineProperty(area, "scrollHeight", { value: 300, configurable: true });
    fitTextArea(area, 3);
    expect(area.style.height).toBe("300px");
    expect(area.style.overflowY).toBe("hidden");
    area.remove();
  });
});
