import type { DockviewTheme } from "dockview-react";

/**
 * The template's dockview theme. Its class carries every `--dv-*` variable,
 * mapped to design tokens in `styles/adapters/dockview.css`; it replaces
 * `themeAbyss`, whose palette (e.g. the `#2b2b4a` separators) was off-system.
 */
export const dockTheme: DockviewTheme = {
  name: "t3",
  className: "dockview-theme-t3",
  colorScheme: "dark",
  tabGroupIndicator: "none",
};
