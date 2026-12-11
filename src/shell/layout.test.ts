import type { DockviewApi } from "dockview-react";
import { describe, expect, it } from "vitest";
import { buildDefaultLayout, dockPanelTitles } from "./layout";

function fakeApi() {
  const added: { id: string; title?: string }[] = [];
  const api = {
    clear: () => undefined,
    addPanel: (options: { id: string; title?: string }) => {
      added.push({ id: options.id, title: options.title });
      return { group: { api: { setSize: () => undefined } } };
    },
  } as unknown as DockviewApi;
  return { api, added };
}

describe("dock panel titles", () => {
  it("come from the shell dictionary", () => {
    expect(dockPanelTitles("en")).toEqual({
      viewport: "Viewport",
      timeline: "Timeline",
      outliner: "Outliner",
      inspector: "Inspector",
    });
    expect(dockPanelTitles("ja").inspector).toBe("インスペクター");
  });

  it("are applied by buildDefaultLayout in the given locale (en by default)", () => {
    const ja = fakeApi();
    buildDefaultLayout(ja.api, "native", "ja");
    expect(Object.fromEntries(ja.added.map(({ id, title }) => [id, title]))).toEqual(dockPanelTitles("ja"));

    const en = fakeApi();
    buildDefaultLayout(en.api, "native");
    expect(en.added.find(({ id }) => id === "outliner")?.title).toBe("Outliner");
  });
});
