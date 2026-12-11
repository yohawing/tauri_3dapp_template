import { useMemo, type ReactNode } from "react";
import {
  actionById,
  shortcutLabel,
  type EditorAction,
  type EditorActionId,
  type ShortcutSpec,
} from "../actions/editorActions";
import { Menubar, type MenubarMenu } from "../components/primitives";
import { boundedDiagnosticText } from "../console/contracts";
import { useT } from "../i18n";

interface MenuBarProps {
  /**
   * The editor actions the menus are built from. Their `label`s are shown as
   * given, so a host translates them where it builds the actions (App.tsx
   * does, from the `menu` dictionary).
   */
  actions: readonly EditorAction[];
  backendLabel: string;
  /** The open document's name, shown right of the drag spacer. */
  documentLabel: string;
  isMac: boolean;
  /**
   * The app-name text drawn in the bar itself (left of the File/View
   * triggers). Defaults to `"Tauri3D"` — a host whose own name isn't
   * "Tauri3D" (e.g. yw-retarget-web) passes its own brand here.
   */
  brand?: string;
  /**
   * Whether to draw the brand `<span>` at all. Defaults to `true`. Passing
   * `brand=""` only blanks the text: the span keeps its box and leaves a gap
   * in the bar. Pass `false` for a host that wants the brand slot gone
   * entirely (e.g. yw-retarget-web, which has no brand text of its own).
   */
  showBrand?: boolean;
  /**
   * Whether to draw the "View" menu (Inspector / Console / Settings / Layout
   * reset). Defaults to `true`. Pass `false` for a host that doesn't expose
   * those panels and actions (e.g. yw-retarget-web, which has its own
   * panel-visibility model); `actions` then needs no `view.*` entries.
   * Symmetric to `showRendererMenu`.
   */
  showViewMenu?: boolean;
  /**
   * Whether to draw the "Renderer" menu, its always-visible Native/Canvas
   * toggle, and the `backendLabel` sr-only text. Defaults to `true`: this
   * template's own host has a real native wgpu backend alongside the
   * Canvas/three.js fallback. Pass `false` for a host that only ever renders
   * one way (e.g. yw-retarget-web, which is Canvas/three.js-only); `actions`
   * then needs no `renderer.native`/`renderer.canvas` entries.
   */
  showRendererMenu?: boolean;
  /**
   * Window caption buttons drawn flush right (the Windows title bar). The
   * bar itself stays free of Tauri: the host passes `<WindowControls />`
   * from `src/shell`, or nothing (macOS keeps native decorations; a browser
   * host has no window to control).
   */
  windowControls?: ReactNode;
}

const FILE_ACTIONS: readonly EditorActionId[] = [
  "file.new",
  "file.open",
  "file.import",
  "file.save",
  "file.saveAs",
];

const VIEW_ACTIONS: readonly EditorActionId[] = [
  "view.inspector.toggle",
  "view.console.toggle",
  "view.settings.open",
  "view.layout.reset",
];
const RENDERER_ACTIONS: readonly EditorActionId[] = ["renderer.native", "renderer.canvas"];

function reportMenuActionError(actionId: string, error: unknown): void {
  const message = `Menu action ${actionId} failed: ${boundedDiagnosticText(error)}`;
  try {
    console.error(`[MenuBar] ${message}`);
  } catch {
    // A host-provided console must not turn action cleanup into a rejection.
  }
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("tauri3d:diagnostic", {
        detail: { level: "error", source: "frontend", message },
      }));
    } catch {
      // Embedders may replace event dispatch; the menu has already closed.
    }
  }
}

export function runEditorActionSafely(action: EditorAction): Promise<void> {
  try {
    return Promise.resolve((action.run as unknown as () => void | PromiseLike<void>)())
      .catch((error) => reportMenuActionError(action.id, error));
  } catch (error) {
    reportMenuActionError(action.id, error);
    return Promise.resolve();
  }
}

/**
 * The 40px title bar: wordmark · menus · drag spacer · document name ·
 * Native/Canvas · window controls. Every non-interactive part carries
 * `data-tauri-drag-region`, so dragging (and double-click maximize) works on
 * an undecorated window; buttons never do. Menu keyboard handling (arrows,
 * Home/End, Esc back to the trigger) comes from the `Menubar` primitive.
 */
export function MenuBar({
  actions,
  backendLabel,
  documentLabel,
  isMac,
  brand = "Tauri3D",
  showBrand = true,
  showViewMenu = true,
  showRendererMenu = true,
  windowControls,
}: MenuBarProps) {
  const t = useT("menu");

  const menus = useMemo<MenubarMenu<ShortcutSpec>[]>(() => {
    const items = (ids: readonly EditorActionId[]) => ids.map((id) => {
      const action = actionById(actions, id);
      return {
        id,
        label: action.label,
        shortcut: action.shortcut,
        enabled: action.enabled,
        checked: action.checked,
        run: action.run,
      };
    });
    const list: MenubarMenu<ShortcutSpec>[] = [
      { id: "file", label: t.file, items: items(FILE_ACTIONS) },
    ];
    if (showViewMenu) list.push({ id: "view", label: t.view, items: items(VIEW_ACTIONS) });
    if (showRendererMenu) list.push({ id: "renderer", label: t.renderer, items: items(RENDERER_ACTIONS) });
    return list;
  }, [actions, showViewMenu, showRendererMenu, t]);

  return (
    <header
      className={`menu-bar${windowControls ? " menu-bar--with-window-controls" : ""}`}
      data-tauri-drag-region
    >
      {showBrand && <span className="menu-bar__title" data-tauri-drag-region>{brand}</span>}
      <Menubar
        className="menu-bar__menus"
        ariaLabel={t.applicationMenu}
        menus={menus}
        formatShortcut={(shortcut) => shortcutLabel(shortcut, isMac)}
        onActionError={reportMenuActionError}
      />
      <div className="menu-bar__spacer" data-tauri-drag-region />
      <span className="menu-bar__document" data-tauri-drag-region>{documentLabel}</span>
      {showRendererMenu && (
        <div className="menu-bar__renderer-toggle" role="group" aria-label={t.rendererBackend}>
          {RENDERER_ACTIONS.map((id) => {
            const action = actionById(actions, id);
            return (
              <button
                key={id}
                type="button"
                className={`menu-bar__renderer-button${action.checked ? " is-active" : ""}`}
                aria-pressed={action.checked}
                disabled={!action.enabled}
                onClick={() => { void runEditorActionSafely(action); }}
              >
                {id === "renderer.native" ? t.native : t.canvas}
              </button>
            );
          })}
        </div>
      )}
      {showRendererMenu && <span className="sr-only">{t.backend(backendLabel)}</span>}
      {windowControls}
    </header>
  );
}
