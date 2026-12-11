import { useEffect, useState } from "react";
import { getCurrentWindow, type Window as TauriWindow } from "@tauri-apps/api/window";
import { isMacPlatform } from "../actions/editorActions";
import { CAPTION_ICON, Icon, type IconName } from "../components/icons";
import { Tooltip } from "../components/primitives";
import { useT } from "../i18n";
import "./WindowControls.css";

function tauriWindow(): TauriWindow | null {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return null;
  if (typeof navigator !== "undefined" && isMacPlatform(navigator.platform)) return null;
  return getCurrentWindow();
}

function reportWindowError(operation: string, error: unknown): void {
  try {
    console.error(`[WindowControls] ${operation} failed`, error);
  } catch {
    // A host-provided console must not turn a caption click into a rejection.
  }
}

/**
 * Minimize / maximize-or-restore / close for the undecorated Windows title
 * bar (`decorations: false` in tauri.conf.json). Renders nothing outside
 * Tauri and on macOS, which keeps its native traffic lights
 * (tauri.macos.conf.json). Pass it to `MenuBar`'s `windowControls` slot.
 */
export function WindowControls() {
  const t = useT("shell");
  const [appWindow] = useState(tauriWindow);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!appWindow) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const sync = () => {
      appWindow.isMaximized().then(
        (value) => { if (!disposed) setMaximized(value); },
        (error: unknown) => reportWindowError("isMaximized", error),
      );
    };
    sync();
    // Maximize, restore, Aero snap and double-clicking the drag region all
    // arrive as a resize.
    appWindow.onResized(sync).then(
      (stop) => {
        if (disposed) stop();
        else unlisten = stop;
      },
      (error: unknown) => reportWindowError("onResized", error),
    );
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [appWindow]);

  if (!appWindow) return null;

  const button = (
    key: string,
    icon: IconName,
    label: string,
    run: () => Promise<void>,
    extraClass = "",
  ) => (
    <Tooltip key={key} content={label}>
      <button
        type="button"
        className={`window-controls__button${extraClass}`}
        aria-label={label}
        onClick={() => {
          run().catch((error: unknown) => reportWindowError(key, error));
        }}
      >
        <Icon name={icon} size={CAPTION_ICON.size} stroke={CAPTION_ICON.stroke} />
      </button>
    </Tooltip>
  );

  return (
    <div className="window-controls" role="group" aria-label={t.windowControls}>
      {button("minimize", "minus", t.minimize, () => appWindow.minimize())}
      {maximized
        ? button("restore", "copy", t.restore, () => appWindow.toggleMaximize())
        : button("maximize", "square", t.maximize, () => appWindow.toggleMaximize())}
      {button("close", "x", t.close, () => appWindow.close(), " window-controls__button--close")}
    </div>
  );
}
