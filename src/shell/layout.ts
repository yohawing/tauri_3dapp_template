import type { DockviewApi } from "dockview-react";
import { messagesFor, type Locale } from "../i18n";
import type { ViewportMode } from "../viewport/ViewportHost";

/**
 * Builds the default DCC-style dock layout:
 *
 *   ┌────────────┬──────────────────┬────────────┐
 *   │ Outliner   │  Viewport        │ Inspector  │
 *   ├────────────┴──────────────────┴────────────┤
 *   │ Timeline                                   │
 *   └─────────────────────────────────────────────┘
 *
 * Order matters: viewport is added first (fills everything), then timeline
 * splits the *whole* area below it (full-width bottom row), then outliner /
 * inspector split only viewport's row (left/right), leaving the timeline row
 * untouched. Reversing the order would nest the split differently and shrink
 * the timeline to the center column's width instead of the full width.
 */
export type DockPanelId = "viewport" | "timeline" | "outliner" | "inspector";

/**
 * Dock panel titles in `locale`, from the `shell` dictionary. The tab strip
 * is hidden, but dockview still uses the title for aria labels and floating
 * groups.
 */
export function dockPanelTitles(locale: Locale): Record<DockPanelId, string> {
  const t = messagesFor("shell", locale);
  return { viewport: t.viewport, timeline: t.timeline, outliner: t.outliner, inspector: t.inspector };
}

export function buildDefaultLayout(api: DockviewApi, mode: ViewportMode, locale: Locale = "en"): void {
  api.clear();
  const titles = dockPanelTitles(locale);

  // `title` is still passed on every panel even though dockview's tab bar
  // (the only thing that ever rendered it) is hidden — see the
  // `onDidAddGroup` wiring in App.tsx's onReady. It's harmless to keep, shows
  // up in `api.toJSON()` / layout serialization, and costs nothing to leave
  // in if tabs are ever re-enabled later.
  api.addPanel({
    id: "viewport",
    component: "viewport",
    title: titles.viewport,
    params: { mode },
  });

  // Panel tab strip 32 + editor toolbar 40 + ruler 26 + view-range bar 12
  // + five 26px track rows = 240. The old 112 showed barely one track row.
  const TIMELINE_DEFAULT_HEIGHT = 240;
  const timeline = api.addPanel({
    id: "timeline",
    component: "timeline",
    title: titles.timeline,
    position: { direction: "below", referencePanel: "viewport" },
    initialHeight: TIMELINE_DEFAULT_HEIGHT,
    params: { view: "timeline" },
  });
  timeline.group.api.setSize({ height: TIMELINE_DEFAULT_HEIGHT });

  api.addPanel({
    id: "outliner",
    component: "outliner",
    title: titles.outliner,
    position: { direction: "left", referencePanel: "viewport" },
    initialWidth: 220,
  });

  api.addPanel({
    id: "inspector",
    component: "inspector",
    title: titles.inspector,
    position: { direction: "right", referencePanel: "viewport" },
    initialWidth: 280,
  });
}
