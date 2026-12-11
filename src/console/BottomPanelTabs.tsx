import { focusLazyPanelHost } from "../components/LazyPanelBoundary";
import { useT } from "../i18n";
import "./BottomPanelTabs.css";

export type BottomPanelView = "timeline" | "console";

export interface BottomPanelTabsProps {
  readonly active: BottomPanelView;
  /** Console entry count, shown after the tabs while the Console is open. */
  readonly count?: number;
}

/**
 * The bottom panel's tab strip (PanelTabs, 32px). Timeline and Console both
 * render it as the first row of their panel body, above their own 40px
 * toolbar, so the tabs sit at the same place in either view and the strip
 * holds nothing but tabs. Dockview's own group header is hidden (App.tsx
 * onDidAddGroup). The inactive tab asks the shell to switch views through
 * `tauri3d:console-toggle`; the active tab does nothing.
 */
export function BottomPanelTabs({ active, count }: BottomPanelTabsProps) {
  const t = useT("console");
  const tab = (view: BottomPanelView, label: string) => {
    const isActive = view === active;
    return (
      <button
        className={`bottom-panel-tabs__tab${isActive ? " bottom-panel-tabs__tab--active" : ""}`}
        type="button"
        aria-pressed={isActive}
        data-view={view}
        onClick={isActive ? undefined : (event) => {
          // The clicked button unmounts with the view; keep focus in the
          // dock panel instead of dropping it to <body>.
          focusLazyPanelHost(event.currentTarget);
          window.dispatchEvent(new CustomEvent("tauri3d:console-toggle", {
            detail: { open: view === "console" },
          }));
        }}
      >
        {label}
      </button>
    );
  };
  return (
    <div className="bottom-panel-tabs" role="group" aria-label={t.bottomPanel}>
      {tab("timeline", t.timeline)}
      {tab("console", t.console)}
      {count !== undefined ? (
        <span className="bottom-panel-tabs__count" aria-label={t.entries(count)}>
          {count}
        </span>
      ) : null}
    </div>
  );
}
