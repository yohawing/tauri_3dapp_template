import { parentAssetPath } from "./assetSource";

/** Back / forward stack of visited folders, like a file browser window. */
export interface NavigationHistory {
  entries: string[];
  index: number;
}

/** Bound on remembered folders; the oldest fall off the back. */
export const MAX_NAVIGATION_HISTORY = 100;

export function createNavigationHistory(path = ""): NavigationHistory {
  return { entries: [path], index: 0 };
}

export function currentPath(history: NavigationHistory): string {
  return history.entries[history.index];
}

/** Visits `path`: drops the forward entries. Visiting the current folder is a no-op. */
export function navigateTo(history: NavigationHistory, path: string): NavigationHistory {
  if (currentPath(history) === path) return history;
  const entries = [...history.entries.slice(0, history.index + 1), path].slice(-MAX_NAVIGATION_HISTORY);
  return { entries, index: entries.length - 1 };
}

export function canGoBack(history: NavigationHistory): boolean {
  return history.index > 0;
}

export function canGoForward(history: NavigationHistory): boolean {
  return history.index < history.entries.length - 1;
}

export function canGoUp(history: NavigationHistory): boolean {
  return currentPath(history) !== "";
}

export function goBack(history: NavigationHistory): NavigationHistory {
  return canGoBack(history) ? { ...history, index: history.index - 1 } : history;
}

export function goForward(history: NavigationHistory): NavigationHistory {
  return canGoForward(history) ? { ...history, index: history.index + 1 } : history;
}

/** Up is a new visit to the parent (Back then returns to the child). */
export function goUp(history: NavigationHistory): NavigationHistory {
  return canGoUp(history) ? navigateTo(history, parentAssetPath(currentPath(history))) : history;
}
