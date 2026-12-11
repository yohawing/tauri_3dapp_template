import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Tree, type NodeRendererProps, type RowRendererProps, type TreeApi } from "react-arborist";
import {
  EMPTY_ASSET_SELECTION,
  assetSelectionReducer,
} from "../assetBrowser/core/assetSelection";
import {
  assetPathAncestry,
  assetPathSegments,
  isImportableModel,
  type AssetDataSource,
  type AssetEntry,
  type AssetKind,
} from "../assetBrowser/core/assetSource";
import {
  DEFAULT_ASSET_SORT,
  sortAssetEntries,
  toggleAssetSort,
  type AssetSort,
  type AssetSortKey,
} from "../assetBrowser/core/assetSort";
import { collapseBreadcrumb, type BreadcrumbLayout } from "../assetBrowser/core/breadcrumb";
import {
  canGoBack,
  canGoForward,
  canGoUp,
  createNavigationHistory,
  currentPath,
  goBack,
  goForward,
  goUp,
  navigateTo,
  type NavigationHistory,
} from "../assetBrowser/core/navigationHistory";
import { useAssetListings, type AssetListing } from "../assetBrowser/useAssetListings";
import { Button } from "../components/controls/Button";
import { Icon, type IconName } from "../components/icons";
import { ContextMenu, Menu, Tooltip, type MenuEntry } from "../components/primitives";
import { useLocale, useT, type Locale } from "../i18n";
import { boundSearchQuery, normalizeSearchQuery } from "../searchQuery";
import "./Outliner.css";
import "./AssetBrowser.css";

/*
 * Asset browser: the Outliner panel's Assets tab, a file-system browser in
 * the Explorer / Finder / VS Code mould. Presentational: folder listings come
 * from an AssetDataSource, import and reveal go out through callbacks, and the
 * navigation state can be held by the caller (so it survives a dockview tab
 * switch). Selection is a neutral layer-3 band like the Outliner's selected
 * row: never mint.
 */

export type AssetViewMode = "list" | "grid";

/** What the browser remembers across remounts. */
export interface AssetBrowserState {
  history: NavigationHistory;
  view: AssetViewMode;
  sort: AssetSort;
}

export function createAssetBrowserState(): AssetBrowserState {
  return { history: createNavigationHistory(), view: "list", sort: DEFAULT_ASSET_SORT };
}

/** Panel width from which the folder tree shows beside the contents. */
export const ASSET_SPLIT_MIN_WIDTH = 480;

export type AssetColumn = "kind" | "size" | "modified";

/** Detail columns that fit a contents pane of `width` px (Name always shows). */
export function assetColumnsForWidth(width: number): AssetColumn[] {
  if (width >= 360) return ["kind", "size", "modified"];
  if (width >= 280) return ["size"];
  return [];
}

const KIND_ICON: Record<AssetKind, IconName> = {
  folder: "folder",
  model: "box",
  texture: "image",
  hdri: "sun",
  audio: "music",
  scene: "clapperboard",
  material: "palette",
  other: "file",
};

// react-arborist positions rows numerically: these match --row-height and
// the Outliner's 12px indent.
const TREE_ROW_HEIGHT = 26;
const TREE_INDENT = 12;
const ROOT_NODE_ID = "/";

function treeId(path: string): string {
  return path === "" ? ROOT_NODE_ID : `/${path}`;
}

/** "512 KB", "4.2 MB": binary units, one decimal from MB up. */
export function formatAssetSize(bytes: number, locale: Locale): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit >= 2 && value < 100 ? 1 : 0;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
  return `${number} ${units[unit]}`;
}

const dateFormats = new Map<Locale, Intl.DateTimeFormat>();

function formatModified(time: number, locale: Locale): string {
  let format = dateFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" });
    dateFormats.set(locale, format);
  }
  return format.format(time);
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
}

/** An icon-only ghost button with a Tooltip (the Viewport rail's pattern). */
function ToolButton({
  tooltip,
  shortcut,
  className,
  ...props
}: ComponentPropsWithRef<"button"> & { tooltip: string; shortcut?: string }) {
  return (
    <Tooltip content={tooltip} shortcut={shortcut}>
      <button type="button" className={`asset-browser__tool${className ? ` ${className}` : ""}`} {...props} />
    </Tooltip>
  );
}

/* ---------- Breadcrumb ---------- */

interface Crumb {
  label: string;
  path: string;
}

function Breadcrumb({ crumbs, onNavigate }: { crumbs: Crumb[]; onNavigate: (path: string) => void }) {
  const t = useT("assets");
  const { ref: rowRef, width } = useElementWidth<HTMLDivElement>();
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<BreadcrumbLayout | null>(null);
  const key = crumbs.map((crumb) => crumb.path).join("\u0000");

  // Measure every segment (separator included) off-screen, then fold the
  // middle ones into the `…` menu until the row fits.
  useLayoutEffect(() => {
    const measure = measureRef.current;
    if (!measure || width <= 0) return;
    const items = Array.from(measure.querySelectorAll<HTMLElement>("[data-crumb]"));
    const overflow = measure.querySelector<HTMLElement>("[data-crumb-overflow]");
    const widths = items.map((item) => item.getBoundingClientRect().width);
    setLayout(collapseBreadcrumb(widths, width, overflow?.getBoundingClientRect().width ?? 0));
  }, [key, width]);

  const visible = layout && layout.visible.length + layout.hidden.length === crumbs.length
    ? layout
    : { visible: crumbs.map((_, index) => index), hidden: [], overflowAfter: -1 };
  const last = crumbs.length - 1;

  const segment = (index: number, measuring: boolean) => {
    const crumb = crumbs[index];
    const isLast = index === last;
    const className = `asset-breadcrumb__segment${isLast ? " asset-breadcrumb__segment--current" : ""}`;
    if (measuring || isLast) {
      return (
        <span className={className} aria-current={!measuring && isLast ? "location" : undefined}>
          {crumb.label}
        </span>
      );
    }
    return (
      <button type="button" className={className} onClick={() => onNavigate(crumb.path)}>
        {crumb.label}
      </button>
    );
  };
  const separator = <Icon name="chevron-right" size={12} className="asset-breadcrumb__separator" />;
  const overflowMenu = (
    <Menu
      ariaLabel={t.hiddenFolders}
      items={visible.hidden.map((hidden) => ({
        id: crumbs[hidden].path,
        label: crumbs[hidden].label,
        run: () => onNavigate(crumbs[hidden].path),
      }))}
      trigger={(
        <ToolButton tooltip={t.hiddenFolders} aria-label={t.hiddenFolders} className="asset-breadcrumb__overflow">
          <Icon name="ellipsis" size={14} />
        </ToolButton>
      )}
    />
  );
  // The root folded too (a very narrow panel): the `…` leads the row.
  const leadingOverflow = visible.overflowAfter === -1 && visible.hidden.length > 0;

  return (
    <nav className="asset-breadcrumb" aria-label={t.path}>
      <div className="asset-breadcrumb__row" ref={rowRef}>
        {leadingOverflow && <span className="asset-breadcrumb__item">{overflowMenu}</span>}
        {visible.visible.map((index, position) => (
          <span key={crumbs[index].path} className={`asset-breadcrumb__item${index === last ? " asset-breadcrumb__item--current" : ""}`}>
            {(position > 0 || leadingOverflow) && separator}
            {segment(index, false)}
            {position === visible.overflowAfter && (
              <>
                {separator}
                {overflowMenu}
              </>
            )}
          </span>
        ))}
      </div>
      <div className="asset-breadcrumb__measure" ref={measureRef} aria-hidden="true">
        {crumbs.map((crumb, index) => (
          <span key={crumb.path} data-crumb="" className="asset-breadcrumb__item">
            {index > 0 && separator}
            {segment(index, true)}
          </span>
        ))}
        <span data-crumb-overflow="" className="asset-breadcrumb__item">
          {separator}
          <span className="asset-browser__tool"><Icon name="ellipsis" size={14} /></span>
        </span>
      </div>
    </nav>
  );
}

/* ---------- Folder tree (wide layout) ---------- */

interface FolderNode {
  id: string;
  name: string;
  path: string;
  children?: FolderNode[];
}

const FOLDER_SORT: AssetSort = { key: "name", direction: "asc" };

/** Folders only. An unread folder gets `[]` (a caret, read on open); a read
 * one without subfolders, or one that failed, is a leaf. */
function folderTree(rootLabel: string, listings: ReadonlyMap<string, AssetListing>): FolderNode[] {
  const childrenOf = (path: string): FolderNode[] | undefined => {
    const listing = listings.get(path);
    if (!listing || listing.status === "loading") return [];
    if (listing.status === "error") return undefined;
    const folders = sortAssetEntries(listing.entries.filter((entry) => entry.kind === "folder"), FOLDER_SORT);
    if (folders.length === 0) return undefined;
    return folders.map((folder) => ({
      id: treeId(folder.path),
      name: folder.name,
      path: folder.path,
      children: childrenOf(folder.path),
    }));
  };
  return [{ id: ROOT_NODE_ID, name: rootLabel, path: "", children: childrenOf("") }];
}

const CurrentFolderPath = createContext<string>("");

function FolderTreeNode({ node, style, dragHandle }: NodeRendererProps<FolderNode>) {
  const t = useT("outliner");
  const selected = useContext(CurrentFolderPath) === node.data.path;
  return (
    <div
      ref={dragHandle}
      style={style}
      className={`outliner-row${selected ? " outliner-row--selected" : ""}`}
    >
      {node.isInternal ? (
        <button
          type="button"
          tabIndex={-1}
          className={`outliner-row__caret${node.isOpen ? " outliner-row__caret--open" : ""}`}
          aria-label={node.isOpen ? t.collapse(node.data.name) : t.expand(node.data.name)}
          aria-expanded={node.isOpen}
          onClick={(event) => {
            event.stopPropagation();
            node.toggle();
          }}
        >
          <Icon name="chevron-right" size={12} />
        </button>
      ) : (
        <span className="outliner-row__caret" aria-hidden="true" />
      )}
      <Icon name="folder" size={14} className="outliner-row__kind" />
      <span className="outliner-row__label">{node.data.name}</span>
    </div>
  );
}

function FolderTreeRow({ node, attrs, innerRef, children }: RowRendererProps<FolderNode>) {
  return (
    <div
      {...attrs}
      style={{ ...attrs.style, minWidth: 0 }}
      ref={innerRef}
      className="t3-arborist-row"
      onFocus={(event) => event.stopPropagation()}
      onClick={node.handleClick}
    >
      {children}
    </div>
  );
}

function FolderTree({
  rootLabel,
  listings,
  path,
  uiScale,
  onLoad,
  onNavigate,
}: {
  rootLabel: string;
  listings: ReadonlyMap<string, AssetListing>;
  path: string;
  uiScale: number;
  onLoad: (path: string) => void;
  onNavigate: (path: string) => void;
}) {
  const t = useT("assets");
  const { ref, width, height } = useElementWidth<HTMLDivElement>();
  const treeRef = useRef<TreeApi<FolderNode> | null>(null);
  const data = useMemo(() => folderTree(rootLabel, listings), [rootLabel, listings]);
  const [initialOpenState] = useState(() =>
    Object.fromEntries(assetPathAncestry(path).map((ancestor) => [treeId(ancestor), true])),
  );
  const revealed = useRef<string | null>(null);

  // Reveal the current folder once its node exists (its ancestors load first).
  useEffect(() => {
    const id = treeId(path);
    const api = treeRef.current;
    if (!api || revealed.current === id || !api.get(id)) return;
    revealed.current = id;
    api.openParents(id);
    void api.scrollTo(id);
  }, [path, data, width, height]);

  return (
    <div className="asset-browser__tree" ref={ref}>
      {width > 0 && height > 0 && (
        <CurrentFolderPath.Provider value={path}>
          <Tree<FolderNode>
            ref={treeRef}
            data={data}
            aria-label={t.folders}
            className="t3-arborist"
            width={width}
            height={height}
            rowHeight={TREE_ROW_HEIGHT * uiScale}
            indent={TREE_INDENT * uiScale}
            openByDefault={false}
            initialOpenState={initialOpenState}
            onToggle={(id) => {
              const node = treeRef.current?.get(id);
              if (node) onLoad(node.data.path);
            }}
            onActivate={(node) => onNavigate(node.data.path)}
            disableEdit
            disableDrag
            disableDrop
            renderRow={FolderTreeRow}
          >
            {FolderTreeNode}
          </Tree>
        </CurrentFolderPath.Provider>
      )}
    </div>
  );
}

/* ---------- The browser ---------- */

export interface AssetBrowserViewProps {
  /** Null: no folder configured (the Tauri app before a folder is chosen). */
  source: AssetDataSource | null;
  /** Navigation, view mode and sort; controlled when given. */
  state?: AssetBrowserState;
  onStateChange?: (state: AssetBrowserState) => void;
  uiScale?: number;
  /** Imports a model by its native path. Enabled for importable models of a
   * source that has native paths. */
  onImport?: (nativePath: string) => void;
  /** Shows a native path in the OS file manager. Omit to disable Reveal. */
  onReveal?: (nativePath: string) => void;
  /** Asks for a different root folder. Given, the no-folder and unreadable
   * root states offer "Choose folder…" and the toolbar gets a change-folder
   * button; the browser fixture has no folder to change, so it omits this. */
  onChooseRoot?: () => void;
}

const SORT_KEYS: readonly AssetSortKey[] = ["name", "kind", "size", "modified"];

export function AssetBrowserView({
  source,
  state: controlledState,
  onStateChange,
  uiScale = 1,
  onImport,
  onReveal,
  onChooseRoot,
}: AssetBrowserViewProps) {
  const t = useT("assets");
  const locale = useLocale();
  const baseId = useId();
  const [ownState, setOwnState] = useState(createAssetBrowserState);
  const state = controlledState ?? ownState;
  const setState = useCallback(
    (next: AssetBrowserState) => {
      if (!controlledState) setOwnState(next);
      onStateChange?.(next);
    },
    [controlledState, onStateChange],
  );
  const { history, view, sort } = state;
  const path = currentPath(history);

  const { listings, ensure } = useAssetListings(source);
  const { ref: rootRef, width: panelWidth } = useElementWidth<HTMLDivElement>();
  const { ref: contentsRef, width: contentsWidth } = useElementWidth<HTMLDivElement>();
  const listRef = useRef<HTMLDivElement | null>(null);
  const split = panelWidth >= ASSET_SPLIT_MIN_WIDTH;

  const [query, setQuery] = useState("");
  const [selection, dispatch] = useReducer(assetSelectionReducer, EMPTY_ASSET_SELECTION);
  // Folder to select once the parent's listing is up (after Up / Back).
  const pendingSelect = useRef<string | null>(null);

  useEffect(() => {
    ensure(path);
    if (split) for (const ancestor of assetPathAncestry(path)) ensure(ancestor);
  }, [ensure, path, split]);

  const listing = listings.get(path);
  const normalizedQuery = normalizeSearchQuery(query);
  const items = useMemo(() => {
    if (listing?.status !== "ready") return [];
    const matching = normalizedQuery.length === 0
      ? listing.entries
      : listing.entries.filter((entry) => entry.name.toLocaleLowerCase().includes(normalizedQuery));
    return sortAssetEntries(matching, sort);
  }, [listing, normalizedQuery, sort]);
  const itemPaths = useMemo(() => items.map((item) => item.path), [items]);
  const byPath = useMemo(() => new Map(items.map((item) => [item.path, item])), [items]);
  const selectedSet = useMemo(() => new Set(selection.selected), [selection.selected]);
  const selectedEntries = useMemo(
    () => selection.selected.map((selected) => byPath.get(selected)).filter((entry): entry is AssetEntry => !!entry),
    [byPath, selection.selected],
  );

  useEffect(() => {
    dispatch({ type: "prune", items: itemPaths });
    const pending = pendingSelect.current;
    if (pending !== null && itemPaths.includes(pending)) {
      pendingSelect.current = null;
      dispatch({ type: "set", path: pending });
    }
  }, [itemPaths]);

  // Keep the keyboard cursor in view.
  const focusIndex = selection.focus === null ? -1 : itemPaths.indexOf(selection.focus);
  const optionId = (index: number) => `${baseId}-option-${index}`;
  useEffect(() => {
    if (focusIndex < 0) return;
    document.getElementById(`${baseId}-option-${focusIndex}`)?.scrollIntoView?.({ block: "nearest" });
  }, [baseId, focusIndex, view]);

  const go = useCallback(
    (next: NavigationHistory, selectAfter: string | null = null) => {
      if (next === history) return;
      setQuery("");
      dispatch({ type: "clear" });
      pendingSelect.current = selectAfter;
      setState({ ...state, history: next });
    },
    [history, setState, state],
  );
  const navigate = useCallback((target: string) => go(navigateTo(history, target)), [go, history]);
  const back = useCallback(() => go(goBack(history), path), [go, history, path]);
  const forward = useCallback(() => go(goForward(history)), [go, history]);
  const up = useCallback(() => go(goUp(history), path), [go, history, path]);

  const nativePathOf = useCallback(
    (entry: AssetEntry) => source?.nativePath?.(entry.path) ?? null,
    [source],
  );
  const canImport = useCallback(
    (entry: AssetEntry) => !!onImport && isImportableModel(entry) && nativePathOf(entry) !== null,
    [nativePathOf, onImport],
  );
  const importEntry = useCallback(
    (entry: AssetEntry) => {
      const native = nativePathOf(entry);
      if (onImport && native !== null && isImportableModel(entry)) onImport(native);
    },
    [nativePathOf, onImport],
  );
  /** Enter / double-click: a folder opens, an importable model imports. */
  const activate = useCallback(
    (entry: AssetEntry) => {
      if (entry.kind === "folder") navigate(entry.path);
      else if (canImport(entry)) importEntry(entry);
    },
    [canImport, importEntry, navigate],
  );

  const contextItems = useMemo((): MenuEntry[] => {
    const one = selectedEntries.length === 1 ? selectedEntries[0] : null;
    return [
      { id: "open", label: t.open, enabled: one?.kind === "folder", run: () => { if (one) navigate(one.path); } },
      { id: "import", label: t.importIntoScene, enabled: !!one && canImport(one), run: () => { if (one) importEntry(one); } },
      { kind: "separator" },
      {
        id: "copy-path",
        label: t.copyPath,
        enabled: selectedEntries.length > 0,
        run: () => navigator.clipboard?.writeText(
          selectedEntries.map((entry) => nativePathOf(entry) ?? entry.path).join("\n"),
        ),
      },
      {
        id: "reveal",
        label: t.reveal,
        enabled: !!one && !!onReveal && nativePathOf(one) !== null,
        run: () => {
          const native = one && nativePathOf(one);
          if (native) onReveal?.(native);
        },
      },
    ];
  }, [canImport, importEntry, navigate, nativePathOf, onReveal, selectedEntries, t]);

  const sortItems = useMemo((): MenuEntry[] => {
    const label: Record<AssetSortKey, string> = {
      name: t.sortName,
      kind: t.sortType,
      size: t.sortSize,
      modified: t.sortModified,
    };
    return [
      ...SORT_KEYS.map((key) => ({
        id: `sort-${key}`,
        label: label[key],
        checked: sort.key === key,
        run: () => setState({ ...state, sort: { ...sort, key } }),
      })),
      { kind: "separator" as const },
      { id: "asc", label: t.ascending, checked: sort.direction === "asc", run: () => setState({ ...state, sort: { ...sort, direction: "asc" } }) },
      { id: "desc", label: t.descending, checked: sort.direction === "desc", run: () => setState({ ...state, sort: { ...sort, direction: "desc" } }) },
      // Changing the folder lives here rather than as its own toolbar
      // button: in a narrow panel one more button squeezed the breadcrumb's
      // current folder down to a few letters.
      ...(onChooseRoot
        ? [{ kind: "separator" as const }, { id: "change-folder", label: t.changeFolder, run: onChooseRoot }]
        : []),
    ];
  }, [onChooseRoot, setState, sort, state, t]);

  /** Tiles per grid row, read from the layout when an arrow key needs it. */
  const gridColumns = () => {
    const tiles = listRef.current?.querySelectorAll<HTMLElement>("[role='option']");
    if (!tiles || tiles.length === 0) return 1;
    const top = tiles[0].offsetTop;
    let columns = 0;
    while (columns < tiles.length && tiles[columns].offsetTop === top) columns += 1;
    return Math.max(1, columns);
  };

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const typing = event.target instanceof HTMLInputElement;
    if (event.altKey && event.key === "ArrowLeft") back();
    else if (event.altKey && event.key === "ArrowRight") forward();
    else if (event.altKey && event.key === "ArrowUp") up();
    else if (event.key === "Backspace" && !typing) up();
    else return;
    event.preventDefault();
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey) return; // history keys, handled by the root
    const extend = event.shiftKey;
    const step = view === "grid" ? gridColumns() : 1;
    const move = (delta: number) => dispatch({ type: "move", items: itemPaths, delta, extend });
    const mod = event.ctrlKey || event.metaKey;
    switch (event.key) {
      case "ArrowDown": move(step); break;
      case "ArrowUp": move(-step); break;
      case "ArrowRight": if (view === "grid") move(1); else return; break;
      case "ArrowLeft": if (view === "grid") move(-1); else return; break;
      case "Home": dispatch({ type: "move", items: itemPaths, to: "first", extend }); break;
      case "End": dispatch({ type: "move", items: itemPaths, to: "last", extend }); break;
      case "Enter": {
        const entry = selection.focus === null ? undefined : byPath.get(selection.focus);
        if (!entry) return;
        activate(entry);
        break;
      }
      case "Escape":
        if (selection.selected.length === 0) return;
        dispatch({ type: "clear" });
        break;
      case " ":
        if (!mod || selection.focus === null) return;
        dispatch({ type: "click", path: selection.focus, items: itemPaths, mode: "toggle" });
        break;
      case "a":
      case "A":
        if (!mod) return;
        dispatch({ type: "selectAll", items: itemPaths });
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const onItemClick = (event: MouseEvent, entry: AssetEntry) => {
    event.stopPropagation();
    const mode = event.shiftKey ? "range" : event.ctrlKey || event.metaKey ? "toggle" : "replace";
    dispatch({ type: "click", path: entry.path, items: itemPaths, mode });
  };

  const onItemContextMenu = (entry: AssetEntry) => {
    if (!selectedSet.has(entry.path)) dispatch({ type: "click", path: entry.path, items: itemPaths, mode: "replace" });
  };

  const chooseFolderButton = onChooseRoot && (
    <Button size="sm" onClick={onChooseRoot}>
      {t.chooseFolder}
    </Button>
  );

  if (!source) {
    return (
      <div className="asset-browser asset-browser--unset" ref={rootRef}>
        <p className="asset-browser__message">{t.noSource}</p>
        {chooseFolderButton && (
          <>
            <p className="asset-browser__hint">{t.noSourceHint}</p>
            <div className="asset-browser__actions">{chooseFolderButton}</div>
          </>
        )}
      </div>
    );
  }

  const crumbs: Crumb[] = [
    { label: source.rootLabel, path: "" },
    ...assetPathSegments(path).map((segment, index, all) => ({
      label: segment,
      path: all.slice(0, index + 1).join("/"),
    })),
  ];
  const folderLabel = crumbs[crumbs.length - 1].label;
  const columns = view === "list" ? assetColumnsForWidth(contentsWidth) : [];
  const kindLabel: Record<AssetKind, string> = {
    folder: t.kindFolder,
    model: t.kindModel,
    texture: t.kindTexture,
    hdri: t.kindHdri,
    audio: t.kindAudio,
    scene: t.kindScene,
    material: t.kindMaterial,
    other: t.kindOther,
  };
  const columnLabel: Record<AssetColumn | "name", string> = {
    name: t.columnName,
    kind: t.sortType,
    size: t.sortSize,
    modified: t.sortModified,
  };

  let message: ReactNode = null;
  if (!listing || listing.status === "loading") message = t.loading;
  else if (listing.status === "error") message = t.loadFailed(listing.message);
  else if (listing.entries.length === 0) message = t.emptyFolder;
  else if (items.length === 0) message = t.noMatches(query.trim());
  // The root itself cannot be read (deleted, unplugged): offer another one.
  const rootUnreadable = listing?.status === "error" && listings.get("")?.status === "error";

  const headerCell = (key: AssetColumn | "name") => {
    const active = sort.key === key;
    return (
      <button
        key={key}
        type="button"
        className={`asset-browser__column-head asset-browser__cell--${key}${active ? " asset-browser__column-head--active" : ""}`}
        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
        onClick={() => setState({ ...state, sort: toggleAssetSort(sort, key) })}
      >
        <span className="asset-browser__column-label">{columnLabel[key]}</span>
        {active && (
          <Icon
            name="chevron-down"
            size={12}
            className={`asset-browser__sort-mark${sort.direction === "asc" ? " asset-browser__sort-mark--asc" : ""}`}
          />
        )}
      </button>
    );
  };

  return (
    <div className="asset-browser" ref={rootRef} onKeyDown={onRootKeyDown} aria-label={t.browser} role="region">
      <div className="asset-browser__toolbar">
        <ToolButton tooltip={t.back} shortcut="Alt+←" aria-label={t.back} disabled={!canGoBack(history)} onClick={back}>
          <Icon name="arrow-left" size={14} />
        </ToolButton>
        <ToolButton tooltip={t.forward} shortcut="Alt+→" aria-label={t.forward} disabled={!canGoForward(history)} onClick={forward}>
          <Icon name="arrow-right" size={14} />
        </ToolButton>
        <ToolButton tooltip={t.up} shortcut="Alt+↑" aria-label={t.up} disabled={!canGoUp(history)} onClick={up}>
          <Icon name="arrow-up" size={14} />
        </ToolButton>
        <Breadcrumb crumbs={crumbs} onNavigate={navigate} />
        <div className="asset-browser__view-toggle" role="group" aria-label={t.viewMode}>
          <ToolButton tooltip={t.listView} aria-label={t.listView} aria-pressed={view === "list"} onClick={() => setState({ ...state, view: "list" })}>
            <Icon name="list" size={14} />
          </ToolButton>
          <ToolButton tooltip={t.gridView} aria-label={t.gridView} aria-pressed={view === "grid"} onClick={() => setState({ ...state, view: "grid" })}>
            <Icon name="layout-grid" size={14} />
          </ToolButton>
        </div>
        <Menu
          ariaLabel={t.moreOptions}
          align="end"
          items={sortItems}
          trigger={(
            <ToolButton tooltip={t.moreOptions} aria-label={t.moreOptions}>
              <Icon name="ellipsis" size={14} />
            </ToolButton>
          )}
        />
      </div>
      <label className="outliner-panel__search">
        <span className="sr-only">{t.searchFolder}</span>
        <Icon name="search" size={14} className="outliner-panel__search-icon" />
        <input
          type="search"
          value={query}
          placeholder={t.search}
          aria-label={t.searchFolder}
          onChange={(event) => setQuery(boundSearchQuery(event.currentTarget.value))}
        />
      </label>
      <div className={`asset-browser__body${split ? " asset-browser__body--split" : ""}`}>
        {split && (
          <FolderTree
            rootLabel={source.rootLabel}
            listings={listings}
            path={path}
            uiScale={uiScale}
            onLoad={ensure}
            onNavigate={navigate}
          />
        )}
        <div className="asset-browser__contents" ref={contentsRef}>
          {view === "list" && message === null && (
            <div className="asset-browser__columns">
              {headerCell("name")}
              {columns.map((column) => headerCell(column))}
            </div>
          )}
          <ContextMenu items={contextItems} ariaLabel={t.itemMenu}>
            <div
              ref={listRef}
              className={`asset-browser__items asset-browser__items--${view}`}
              role="listbox"
              aria-multiselectable="true"
              aria-label={t.contents(folderLabel)}
              aria-activedescendant={focusIndex >= 0 ? optionId(focusIndex) : undefined}
              tabIndex={0}
              onKeyDown={onListKeyDown}
              onClick={() => dispatch({ type: "clear" })}
              onContextMenu={(event) => {
                if (event.target === event.currentTarget) dispatch({ type: "clear" });
              }}
            >
              {message !== null ? (
                <>
                  <p className="asset-browser__message" role={listing?.status === "error" ? "alert" : undefined}>{message}</p>
                  {rootUnreadable && chooseFolderButton && (
                    <div className="asset-browser__actions">{chooseFolderButton}</div>
                  )}
                </>
              ) : items.map((entry, index) => {
                const selected = selectedSet.has(entry.path);
                const className = [
                  view === "list" ? "asset-row" : "asset-tile",
                  selected ? (view === "list" ? "asset-row--selected" : "asset-tile--selected") : "",
                  index === focusIndex ? "is-active" : "",
                ].filter(Boolean).join(" ");
                const icon = KIND_ICON[entry.kind];
                return (
                  <div
                    key={entry.path}
                    id={optionId(index)}
                    role="option"
                    aria-selected={selected}
                    className={className}
                    onClick={(event) => onItemClick(event, entry)}
                    onDoubleClick={() => activate(entry)}
                    onContextMenu={() => onItemContextMenu(entry)}
                  >
                    {view === "list" ? (
                      <>
                        <span className="asset-row__name">
                          <Icon name={icon} size={14} className={`asset-row__icon asset-kind--${entry.kind}`} aria-label={kindLabel[entry.kind]} />
                          <span className="asset-row__label">{entry.name}</span>
                        </span>
                        {columns.map((column) => (
                          <span key={column} className={`asset-row__cell asset-browser__cell--${column}`}>
                            {column === "kind" && kindLabel[entry.kind]}
                            {column === "size" && entry.size !== undefined && formatAssetSize(entry.size, locale)}
                            {column === "modified" && entry.modified !== undefined && formatModified(entry.modified, locale)}
                          </span>
                        ))}
                      </>
                    ) : (
                      <>
                        <span className={`asset-tile__icon asset-kind--${entry.kind}`}>
                          {/* Drawn at 2rem by CSS; stroke 0.625 at size 16 is 1.25px there, matching the 1.25 body stroke. */}
                          <Icon name={icon} size={16} stroke={0.625} aria-label={kindLabel[entry.kind]} />
                        </span>
                        <span className="asset-tile__label">{entry.name}</span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </ContextMenu>
        </div>
      </div>
      <div className="asset-browser__footer" aria-live="polite">
        {listing?.status === "ready" && (
          <>
            {t.items(items.length)}
            {selection.selected.length > 0 && ` · ${t.selected(selection.selected.length)}`}
          </>
        )}
      </div>
    </div>
  );
}
