import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Tree,
  type CursorProps,
  type DragPreviewProps,
  type NodeRendererProps,
  type RowRendererProps,
} from "react-arborist";
import { Icon, type IconName } from "../components/icons";
import { Tooltip } from "../components/primitives";
import { useT } from "../i18n";
import type { SceneNodeKind, SceneNodeSummary } from "../scene/core/projection";
import { boundSearchQuery, MAX_SEARCH_QUERY_BYTES, normalizeSearchQuery } from "../searchQuery";
import "./Outliner.css";

/** Node id -> explicit expand/collapse state. Ids absent from the map fall
 * back to whatever `defaultOpen` a given `<Tree>`/toggle call was given.
 * Structurally identical to react-arborist's own (unexported) `OpenMap`. */
export type OutlinerOpenState = Record<string, boolean>;

/**
 * Mirrors react-arborist's internal open-state toggle reducer
 * (`state/open-slice.js`'s `VISIBILITY_TOGGLE`) so callers can track the same
 * expand/collapse semantics from outside the mounted `<Tree>` instance —
 * react-arborist only accepts open state as a one-time `initialOpenState`
 * seed, it has no fully-controlled "current open state" prop, so persisting
 * expand state across an unmount/remount means reproducing this toggle
 * ourselves rather than reading it back out of react-arborist.
 */
export function toggleOutlinerNode(
  openState: OutlinerOpenState,
  id: string,
  defaultOpen: boolean,
): OutlinerOpenState {
  const wasOpen = openState[id] ?? defaultOpen;
  return { ...openState, [id]: !wasOpen };
}

interface SceneNode extends SceneNodeSummary {
  children?: SceneNode[];
  uiHidden?: boolean;
  toggleVisibility?: (node: SceneNodeSummary) => void;
}

/** The panel's two pages. */
export type OutlinerTab = "outliner" | "assets";

const OUTLINER_TABS: readonly OutlinerTab[] = ["outliner", "assets"];

export const MAX_OUTLINER_QUERY_BYTES = MAX_SEARCH_QUERY_BYTES;
export const normalizeOutlinerQuery = normalizeSearchQuery;

// Kind icons are ink-3 by default; a host can recolour them through
// --outliner-kind-color (see Outliner.css). The icon alone shows the kind (user
// decision 2026-12-10: a "mesh"/"light" text tag beside it said the same thing
// twice); the tag is the icon's accessible name, a raw identifier left
// untranslated.
const kindMeta: Record<SceneNodeKind, { tag: string; icon: IconName }> = {
  scene: { tag: "root", icon: "layers" },
  light: { tag: "light", icon: "lightbulb" },
  mesh: { tag: "mesh", icon: "box" },
  bone: { tag: "bone", icon: "bone" },
};

// react-arborist positions virtual rows numerically, so this must match the
// --row-height design token rather than relying on the CSS height alone.
const OUTLINER_ROW_HEIGHT = 26;
// Per-level indent: 12px keeps a child's caret clear of its parent's (the
// caret is 16px) while a depth-9 bone row still shows its name in the
// default 228px panel (19px left "Head Top" as "He…").
const OUTLINER_INDENT = 12;

function toTree(
  nodes: SceneNodeSummary[],
  toggleVisibility: (node: SceneNodeSummary) => void,
  query: string,
): SceneNode[] {
  const byId = new Map(nodes.map((node) => [node.id, { ...node } as SceneNode]));
  byId.forEach((node) => {
    node.uiHidden = !node.visible;
    // Reuse one callback for every row; large scenes should not allocate one
    // closure per node just to pass the id already present in the row data.
    node.toggleVisibility = toggleVisibility;
  });
  const roots: SceneNode[] = [];
  byId.forEach((node) => {
    if (node.parent === null) {
      roots.push(node);
      return;
    }
    const parent = byId.get(node.parent);
    if (parent) {
      (parent.children ??= []).push(node);
    }
  });

  const normalizedQuery = normalizeOutlinerQuery(query);
  if (normalizedQuery.length === 0) return roots;

  const filterBranch = (node: SceneNode): SceneNode | null => {
    const children = node.children
      ?.map(filterBranch)
      .filter((child): child is SceneNode => child !== null);
    if (!node.label.toLocaleLowerCase().includes(normalizedQuery) && !children?.length) {
      return null;
    }
    return { ...node, children };
  };

  return roots.map(filterBranch).filter((node): node is SceneNode => node !== null);
}

function Node({
  node,
  style,
  dragHandle,
  onSelect,
}: NodeRendererProps<SceneNode> & { onSelect: (nodeId: string) => void }) {
  const t = useT("outliner");
  const hidden = node.data.uiHidden === true;
  const meta = kindMeta[node.data.kind];
  const supportsVisibility = node.data.kind !== "bone";
  const selected = useContext(OutlinerSelectedNodeId) === node.data.id;
  return (
    <div
      ref={dragHandle}
      style={style}
      className={`outliner-row${selected ? " outliner-row--selected" : ""}${hidden ? " outliner-row--hidden" : ""}`}
      onClick={() => {
        node.select();
        onSelect(node.data.id);
      }}
    >
      {node.isInternal ? (
        <button
          type="button"
          className={`outliner-row__caret${node.isOpen ? " outliner-row__caret--open" : ""}`}
          aria-label={node.isOpen ? t.collapse(node.data.label) : t.expand(node.data.label)}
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
      <Icon name={meta.icon} size={14} className="outliner-row__kind" aria-label={meta.tag} />
      <span className="outliner-row__label">{node.data.label}</span>
      {supportsVisibility ? (
        <Tooltip content={t.toggleVisibility}>
          <button
            type="button"
            className="outliner-row__visibility"
            aria-label={hidden ? t.show(node.data.label) : t.hide(node.data.label)}
            onClick={(event) => {
              event.stopPropagation();
              node.data.toggleVisibility?.(node.data);
            }}
          >
            <Icon name={hidden ? "eye-off" : "eye"} size={14} />
          </button>
        </Tooltip>
      ) : (
        <span className="outliner-row__visibility outliner-row__visibility--placeholder" aria-hidden="true" />
      )}
    </div>
  );
}

/* react-arborist render hooks. Their structural look (focus ring, drop
 * target, cursor, drag preview) lives in styles/adapters/arborist.css. */

function Row({ node, attrs, innerRef, children }: RowRendererProps<SceneNode>) {
  const className = [
    "t3-arborist-row",
    node.willReceiveDrop ? "t3-arborist-row--drop-target" : "",
    node.isDragging ? "t3-arborist-row--dragging" : "",
  ].filter(Boolean).join(" ");
  // react-arborist sets `min-width: max-content` on the wrapper so a wide row
  // grows past the viewport; here the label ellipsizes instead, so the row
  // stays at the tree's width and the eye column stays pinned at its edge.
  return (
    <div
      {...attrs}
      style={{ ...attrs.style, minWidth: 0 }}
      ref={innerRef}
      className={className}
      onFocus={(event) => event.stopPropagation()}
      onClick={node.handleClick}
    >
      {children}
    </div>
  );
}

function Cursor({ top, left, indent }: CursorProps) {
  return (
    <div
      className="t3-arborist-cursor"
      aria-hidden="true"
      style={{ top: top - 1, left, right: indent }}
    />
  );
}

/**
 * The scene store's selected node id. Rows read the highlight from here, not
 * from react-arborist's own selection. Arborist's select() skips a node that
 * is not visible yet, then scrollTo() opens its parents: on first mount (store
 * selects Cube, Scene collapsed) Cube was revealed but never highlighted while
 * the Inspector showed it. The `selection` prop still drives the reveal and
 * scroll-into-view.
 */
const OutlinerSelectedNodeId = createContext<string | null>(null);

/** Lets the drag preview (rendered by react-arborist outside any row) look up
 * the dragged node's label and kind. */
const OutlinerNodeLookup = createContext<(id: string) => SceneNodeSummary | undefined>(() => undefined);

function DragPreview({ offset, id, dragIds, isDragging }: DragPreviewProps) {
  const lookup = useContext(OutlinerNodeLookup);
  if (!isDragging || !offset || id === null) return null;
  const node = lookup(id);
  if (!node) return null;
  return (
    <div className="t3-arborist-drag-layer" aria-hidden="true">
      <div
        className="t3-arborist-drag-preview"
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      >
        <Icon name={kindMeta[node.kind].icon} size={14} />
        <span className="t3-arborist-drag-preview__label">{node.label}</span>
        {dragIds.length > 1 && (
          <span className="t3-arborist-drag-preview__count">{dragIds.length}</span>
        )}
      </div>
    </div>
  );
}

// react-arborist's <Tree> requires explicit pixel width/height (it virtualizes
// rows via react-window internally), but this panel's size is whatever its
// host layout leaves it — so measure the body element and feed that in.
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, size };
}

export interface OutlinerViewProps {
  /** Flat scene node list; parent/child structure is derived from `parent`. */
  nodes: SceneNodeSummary[];
  selectedNodeId: string | null;
  /** Controlled search query (already bound to `boundSearchQuery`). */
  query: string;
  uiScale?: number;
  onQueryChange: (query: string) => void;
  onSelect: (nodeId: string) => void;
  onToggleVisibility: (node: SceneNodeSummary) => void;
  /** Whether to render this panel's own internal "Outliner / Assets"
   * pseudo-tab row (the `outliner-panel__header` block below). Defaults to
   * `true` (unchanged behavior). A host whose real tab affordance already
   * lives one level up — e.g. dockview's own native tab strip, once a host
   * stops hiding `group.header` — should pass `false` here instead of
   * showing two stacked tab rows for the same panel. */
  showTabStrip?: boolean;
  /**
   * Node ids explicitly expanded/collapsed. Passed straight through to
   * react-arborist's `initialOpenState`, which only seeds the tree once per
   * mount (react-arborist has no fully-controlled "current open state"
   * prop) — so a caller that wants expand state to survive this component
   * unmounting (e.g. a dockview tab switch away and back) must persist this
   * map somewhere outside OutlinerView (a ref, a module-level singleton, a
   * store) and feed the latest value back in via this prop plus
   * `onOpenStateChange` below. Omit to let OutlinerView keep its own state
   * for as long as this instance stays mounted, and no longer — the
   * presentational default, matching how every other prop here works.
   */
  openState?: OutlinerOpenState;
  /** Expand state for a node absent from `openState`. Defaults to `false`
   * (collapsed) — react-arborist's own default is `true`, which is exactly
   * the bug this prop exists to override (a freshly mounted tree opening
   * every node). */
  defaultOpen?: boolean;
  /** Called after a node is expanded or collapsed with the resulting full
   * map, so a caller can persist it (see `openState` above). Fires whether
   * or not `openState` is controlled. */
  onOpenStateChange?: (openState: OutlinerOpenState) => void;
  /** Enables drag-and-drop reordering and receives the drop. Omit (the app's
   * default) to keep the tree drag-free; the component catalog passes one
   * to show the drag preview, drop cursor and drop-target states. */
  onMove?: (args: { dragIds: string[]; parentId: string | null; index: number }) => void;
  /**
   * Content of the Assets tab. Omit to keep that tab disabled (the
   * presentational default; the catalog renders the tree alone).
   */
  assets?: ReactNode;
  /** Selected tab. Like `openState`, a caller that wants it to survive this
   * component unmounting (a dockview tab switch) keeps it outside and feeds
   * it back; omit to let OutlinerView keep it while mounted. */
  activeTab?: OutlinerTab;
  onActiveTabChange?: (tab: OutlinerTab) => void;
}

/**
 * Presentational scene tree. Takes scene node data and callbacks as props —
 * no data source, no Tauri IPC, no window event bus. Safe to import into any
 * host that can supply an `SceneNodeSummary[]` and wire the two callbacks.
 */
export function OutlinerView({
  nodes,
  selectedNodeId,
  query,
  uiScale = 1,
  onQueryChange,
  onSelect,
  onToggleVisibility,
  showTabStrip = true,
  openState,
  defaultOpen = false,
  onOpenStateChange,
  onMove,
  assets,
  activeTab,
  onActiveTabChange,
}: OutlinerViewProps) {
  const t = useT("outliner");
  const tabIds = useId();
  const tabButtons = useRef<Partial<Record<OutlinerTab, HTMLButtonElement | null>>>({});
  const [uncontrolledTab, setUncontrolledTab] = useState<OutlinerTab>("outliner");
  const assetsAvailable = assets !== undefined;
  const requestedTab = activeTab ?? uncontrolledTab;
  // Without a tab strip (a host with its own tabs) or without assets content,
  // only the tree can show.
  const tab: OutlinerTab = showTabStrip && assetsAvailable ? requestedTab : "outliner";
  const chooseTab = useCallback(
    (next: OutlinerTab) => {
      if (activeTab === undefined) setUncontrolledTab(next);
      onActiveTabChange?.(next);
    },
    [activeTab, onActiveTabChange],
  );
  // Tablist keyboard (WAI-ARIA tabs, automatic activation): arrows move and
  // select, Home/End jump; a disabled tab is skipped.
  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const enabled = OUTLINER_TABS.filter((candidate) => candidate === "outliner" || assetsAvailable);
    const index = enabled.indexOf(tab);
    let next: OutlinerTab | undefined;
    if (event.key === "ArrowRight") next = enabled[(index + 1) % enabled.length];
    else if (event.key === "ArrowLeft") next = enabled[(index - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") next = enabled[0];
    else if (event.key === "End") next = enabled[enabled.length - 1];
    if (next === undefined) return;
    event.preventDefault();
    chooseTab(next);
    tabButtons.current[next]?.focus();
  };
  const tabId = (which: OutlinerTab) => `${tabIds}-tab-${which}`;
  const panelId = (which: OutlinerTab) => `${tabIds}-panel-${which}`;
  const { ref: bodyRef, size } = useElementSize<HTMLDivElement>();
  const tree = useMemo(
    () => toTree(nodes, onToggleVisibility, query),
    [nodes, onToggleVisibility, query],
  );

  // Uncontrolled fallback: only used while the caller doesn't pass its own
  // `openState`. Still lost on unmount, same as any other component-local
  // state — a caller that needs persistence across remounts supplies
  // `openState`/`onOpenStateChange` itself (see Outliner.tsx's container).
  const [uncontrolledOpenState, setUncontrolledOpenState] = useState<OutlinerOpenState>({});
  const isControlled = openState !== undefined;
  const effectiveOpenState = isControlled ? openState : uncontrolledOpenState;

  const handleToggle = useCallback(
    (id: string) => {
      const next = toggleOutlinerNode(effectiveOpenState, id, defaultOpen);
      if (!isControlled) setUncontrolledOpenState(next);
      onOpenStateChange?.(next);
    },
    [effectiveOpenState, defaultOpen, isControlled, onOpenStateChange],
  );

  const nodeLookup = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return (id: string) => byId.get(id);
  }, [nodes]);
  const trimmedQuery = query.trim();
  const emptyMessage = tree.length > 0
    ? null
    : normalizeOutlinerQuery(query).length > 0 ? t.noMatches(trimmedQuery) : t.empty;

  return (
    <div className="outliner-panel">
      {showTabStrip && (
        <div className="outliner-panel__header">
          <div className="outliner-panel__tabs" role="tablist" aria-label={t.panelTabs} onKeyDown={onTabKeyDown}>
            {OUTLINER_TABS.map((which) => {
              const selected = tab === which;
              const disabled = which === "assets" && !assetsAvailable;
              return (
                <button
                  key={which}
                  ref={(element) => {
                    tabButtons.current[which] = element;
                  }}
                  type="button"
                  role="tab"
                  id={tabId(which)}
                  aria-selected={selected}
                  aria-controls={disabled ? undefined : panelId(which)}
                  tabIndex={selected ? 0 : -1}
                  disabled={disabled}
                  className={`outliner-panel__tab${selected ? " outliner-panel__tab--active" : ""}`}
                  onClick={() => chooseTab(which)}
                >
                  {which === "outliner" ? t.outliner : t.assets}
                </button>
              );
            })}
          </div>
          {tab === "outliner" && (
            <span className="outliner-panel__actions" aria-hidden="true">
              <Icon name="plus" size={14} />
              <Icon name="ellipsis" size={14} />
            </span>
          )}
        </div>
      )}
      {/* The tree page stays mounted while Assets shows, so its scroll and
          react-arborist state survive a tab switch; hidden, it measures 0
          and renders no rows. */}
      <div
        className="outliner-panel__page"
        hidden={tab !== "outliner"}
        {...(showTabStrip
          ? { role: "tabpanel", id: panelId("outliner"), "aria-labelledby": tabId("outliner") }
          : null)}
      >
        <label className="outliner-panel__search">
          <span className="sr-only">{t.searchSceneNodes}</span>
          <Icon name="search" size={14} className="outliner-panel__search-icon" />
          <input
            type="search"
            value={query}
            placeholder={t.search}
            aria-label={t.searchSceneNodes}
            onChange={(event) => onQueryChange(boundSearchQuery(event.currentTarget.value))}
          />
        </label>
        <div className="outliner-panel__body" ref={bodyRef}>
          {emptyMessage !== null ? (
            <p className="outliner-panel__empty">{emptyMessage}</p>
          ) : size && size.width > 0 && size.height > 0 && (
            <OutlinerNodeLookup.Provider value={nodeLookup}>
              <OutlinerSelectedNodeId.Provider value={selectedNodeId}>
                <Tree<SceneNode>
                  data={tree}
                  aria-label={t.sceneNodes}
                  className="t3-arborist"
                  width={size.width}
                  height={size.height}
                  rowHeight={OUTLINER_ROW_HEIGHT * uiScale}
                  indent={OUTLINER_INDENT * uiScale}
                  openByDefault={defaultOpen}
                  initialOpenState={effectiveOpenState}
                  onToggle={handleToggle}
                  disableEdit
                  disableDrag={!onMove}
                  disableDrop={!onMove}
                  onMove={onMove}
                  renderRow={Row}
                  renderCursor={Cursor}
                  renderDragPreview={DragPreview}
                  selection={selectedNodeId ?? undefined}
                >
                  {(props) => <Node {...props} onSelect={onSelect} />}
                </Tree>
              </OutlinerSelectedNodeId.Provider>
            </OutlinerNodeLookup.Provider>
          )}
        </div>
      </div>
      {tab === "assets" && (
        <div
          className="outliner-panel__page"
          role="tabpanel"
          id={panelId("assets")}
          aria-labelledby={tabId("assets")}
        >
          {assets}
        </div>
      )}
    </div>
  );
}
