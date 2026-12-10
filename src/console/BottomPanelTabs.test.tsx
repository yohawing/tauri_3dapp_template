// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { BottomPanelTabs, type BottomPanelView } from "./BottomPanelTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let toggles: unknown[];
const onToggle = (event: Event) => toggles.push((event as CustomEvent<unknown>).detail);

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  toggles = [];
  window.addEventListener("tauri3d:console-toggle", onToggle);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.removeEventListener("tauri3d:console-toggle", onToggle);
});

function render(active: BottomPanelView, count?: number) {
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <BottomPanelTabs active={active} count={count} />
      </I18nProvider>,
    );
  });
}

const tab = (view: BottomPanelView) =>
  container.querySelector<HTMLButtonElement>(`.bottom-panel-tabs__tab[data-view="${view}"]`)!;

describe("BottomPanelTabs", () => {
  // Regression: the Timeline view used to show only the editor's inline
  // title (a span in its toolbar), with no Console tab to switch to.
  it.each<BottomPanelView>(["timeline", "console"])("offers both tabs in the %s view", (active) => {
    render(active);
    expect([...container.querySelectorAll(".bottom-panel-tabs__tab")].map((el) => el.textContent))
      .toEqual(["Timeline", "Console"]);
    expect(tab(active).getAttribute("aria-pressed")).toBe("true");
    expect(tab(active === "timeline" ? "console" : "timeline").getAttribute("aria-pressed")).toBe("false");
  });

  it("switches to the Console from the Timeline view and back", () => {
    render("timeline");
    act(() => tab("console").click());
    render("console");
    act(() => tab("timeline").click());
    expect(toggles).toEqual([{ open: true }, { open: false }]);
  });

  it("does nothing when the active tab is clicked", () => {
    render("console");
    act(() => tab("console").click());
    render("timeline");
    act(() => tab("timeline").click());
    expect(toggles).toEqual([]);
  });

  it("shows the entry count only when given one", () => {
    render("timeline");
    expect(container.querySelector(".bottom-panel-tabs__count")).toBeNull();
    render("console", 7);
    expect(container.querySelector(".bottom-panel-tabs__count")?.textContent).toBe("7");
  });
});
