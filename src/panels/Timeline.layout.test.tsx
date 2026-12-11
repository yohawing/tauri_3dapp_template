// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { fixtureTimelineDataSource } from "../timeline/adapters/fixtureDataSource";
import { Timeline } from "./Timeline";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Timeline panel layout", () => {
  // Regression: the editor's inline title tab shared the toolbar row with
  // the transport, so the panel's "tab" sat among the controls and there was
  // no Console tab. The tab strip is now its own row above the toolbar.
  it("puts the bottom panel tabs in their own row above the editor toolbar", () => {
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <Timeline dataSource={fixtureTimelineDataSource} variant="full" />
        </I18nProvider>,
      );
    });
    const host = container.querySelector(".timeline-host")!;
    const strip = host.querySelector(".bottom-panel-tabs")!;
    const toolbar = host.querySelector(".timeline-editor__toolbar")!;
    expect(strip).not.toBeNull();
    expect(toolbar).not.toBeNull();
    expect(strip.parentElement).toBe(host);
    expect(toolbar.contains(strip)).toBe(false);
    expect(strip.compareDocumentPosition(toolbar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector(".timeline-editor__tabs")).toBeNull();
    expect([...strip.querySelectorAll("button")].map((el) => el.textContent)).toEqual(["Timeline", "Console"]);
  });
});
