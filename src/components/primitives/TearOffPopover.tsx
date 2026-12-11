import {
  cloneElement,
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons";
import { Popover } from "./Popover";
import { cx, type FloatingAlign, type FloatingSide } from "./shared";
import { panelOf, tearOffStore, type Bounds, type Point, type TearOffStore } from "./tearOff";
import { Tooltip } from "./Tooltip";
import "./TearOffPopover.css";

/*
 * A popover that can be torn off into a floating panel.
 *
 * Attached, it is an ordinary popover under its trigger with a minimal top
 * bar: a centred grip line, the title (ink-3, small) and an x. Dragging the
 * bar more than DRAG_THRESHOLD px, or Enter / Space on the grip, tears it off.
 *
 * Detached, it is a non-modal dialog portalled into one shared layer on
 * `--z-floating` (no new layer; panels stack inside it, last touched on
 * top). It ignores outside clicks, Escape and toolbar clicks; only its x
 * closes it. The bar drags it (clamped inside the window); the grip ("Move
 * {title}") moves it 8px per arrow key, 40px with Shift; Escape returns
 * focus to the trigger without closing. The trigger shows pressed
 * (`data-detached`) and pressing it focuses the panel instead of opening a
 * second copy.
 *
 * Panels carry `data-viewport-ui`, and a drag listens on the window in the
 * capture phase and stops propagation, so the native viewport never sees a
 * pointer event that belongs to a panel.
 */

/** Pointer travel (px) before a press on the bar becomes a drag. */
export const DRAG_THRESHOLD = 4;
const KEY_STEP = 8;
const KEY_STEP_LARGE = KEY_STEP * 5;

export interface TearOffLabels {
  /** The grip of the attached popover, e.g. "Detach Lighting". */
  detach: string;
  /** The grip of the detached panel, e.g. "Move Lighting". */
  move: string;
  /** The x button, e.g. "Close Lighting". */
  close: string;
}

export interface TearOffPopoverProps {
  /** Unique per panel; the remembered position is keyed by it. */
  id: string;
  /** Shown in the bar. */
  title: string;
  /** Accessible name of the popover and the detached dialog. Defaults to `title`. */
  ariaLabel?: string;
  labels: TearOffLabels;
  trigger: ReactElement;
  children: ReactNode;
  side?: FloatingSide;
  align?: FloatingAlign;
  collisionBoundary?: Element | null;
  /** Marks both forms `data-viewport-ui`. */
  viewportUi?: boolean;
  className?: string;
  /** Defaults to the app-wide store; tests pass their own. */
  store?: TearOffStore;
}

function windowBounds(): Bounds {
  return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
}

function sizeOf(element: Element) {
  const rect = element.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

let layer: HTMLDivElement | null = null;

/** The one portal container for detached panels, created on first use. */
function tearOffLayer(): HTMLDivElement {
  if (!layer || !layer.isConnected) {
    layer = document.createElement("div");
    layer.className = "prim-tear-off-layer";
    document.body.append(layer);
  }
  return layer;
}

/** Trigger elements by panel id, for Escape's focus return. */
function triggerOf(id: string): HTMLElement | null {
  const triggers = document.querySelectorAll<HTMLElement>("[data-tear-off-trigger]");
  return [...triggers].find((element) => element.dataset.tearOffTrigger === id) ?? null;
}

export function TearOffPopover({
  id,
  title,
  ariaLabel,
  labels,
  trigger,
  children,
  side = "bottom",
  align = "center",
  collisionBoundary,
  viewportUi = false,
  className,
  store = tearOffStore,
}: TearOffPopoverProps) {
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const panel = panelOf(state, id);
  const detached = panel.status === "detached";
  const panelRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  const name = ariaLabel ?? title;

  // Focus requests (tear-off, trigger pressed while detached) land on the
  // grip. The closing attached popover returns no focus when it was torn
  // off (finalFocus below), and the task boundary lets the trigger's own
  // press settle first.
  const focusSeq = state.focus?.id === id ? state.focus.seq : 0;
  useEffect(() => {
    if (!detached || focusSeq === 0) return;
    const timer = window.setTimeout(() => panelRef.current?.querySelector<HTMLElement>(".prim-tear-off__grip")?.focus());
    return () => window.clearTimeout(timer);
  }, [detached, focusSeq]);

  // Keep a detached panel inside the window when the window shrinks.
  useEffect(() => {
    if (!detached) return;
    const reclamp = () => {
      const element = panelRef.current;
      const position = store.getState().panels[id]?.position;
      if (element && position) store.dispatch({ type: "move", id, position, size: sizeOf(element), bounds: windowBounds() });
    };
    window.addEventListener("resize", reclamp);
    return () => window.removeEventListener("resize", reclamp);
  }, [detached, id, store]);

  /** The plane (attached popup or detached panel) the bar belongs to. */
  const planeOf = (element: Element) => element.closest(".prim-plane");

  const detachAt = (plane: Element, position: Point) =>
    store.dispatch({ type: "detach", id, position, size: sizeOf(plane), bounds: windowBounds() });

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest(".prim-tear-off__close")) return;
    const plane = planeOf(event.currentTarget);
    if (!plane) return;
    const origin = plane.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    const pointerId = event.pointerId;
    let dragging = false;
    const at = (moveEvent: PointerEvent): Point => ({
      x: origin.left + moveEvent.clientX - start.x,
      y: origin.top + moveEvent.clientY - start.y,
    });
    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.stopPropagation();
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - start.x, moveEvent.clientY - start.y) <= DRAG_THRESHOLD) return;
        dragging = true;
      }
      moveEvent.preventDefault();
      if (panelOf(store.getState(), id).status === "detached") {
        const size = panelRef.current ? sizeOf(panelRef.current) : sizeOf(plane);
        store.dispatch({ type: "move", id, position: at(moveEvent), size, bounds: windowBounds() });
      } else {
        detachAt(plane, at(moveEvent));
      }
    };
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      upEvent.stopPropagation();
      suppressClick.current = dragging;
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
  };

  const onGripClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    // A drag ends with a click on the grip; only a real press detaches.
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (detached) return;
    const plane = planeOf(event.currentTarget);
    if (!plane) return;
    const rect = plane.getBoundingClientRect();
    detachAt(plane, panel.position ?? { x: rect.left, y: rect.top });
  };

  const onGripKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!detached || !panel.position || !panelRef.current) return;
    const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();
    store.dispatch({
      type: "move",
      id,
      position: { x: panel.position.x + move.x, y: panel.position.y + move.y },
      size: sizeOf(panelRef.current),
      bounds: windowBounds(),
    });
  };

  const bar = (
    <div className="prim-tear-off__bar" onPointerDown={startDrag}>
      <Tooltip content={detached ? labels.move : labels.detach}>
        <button
          type="button"
          className="prim-tear-off__grip"
          aria-label={detached ? labels.move : labels.detach}
          onClick={onGripClick}
          onKeyDown={onGripKeyDown}
        />
      </Tooltip>
      <span className="prim-tear-off__title">{title}</span>
      <Tooltip content={labels.close}>
        <button
          type="button"
          className="prim-tear-off__close"
          aria-label={labels.close}
          onClick={() => {
            const returnTo = detached ? triggerOf(id) : null;
            store.dispatch({ type: "close", id });
            returnTo?.focus();
          }}
        >
          <Icon name="x" size={14} />
        </button>
      </Tooltip>
    </div>
  );

  const triggerWithState = cloneElement(trigger as ReactElement<Record<string, unknown>>, {
    "data-tear-off-trigger": id,
    "data-detached": detached ? "" : undefined,
  });

  return (
    <>
      <Popover
        open={panel.status === "attached"}
        onOpenChange={(next) => store.dispatch(next ? { type: "open", id } : { type: "dismiss", id })}
        trigger={triggerWithState}
        side={side}
        align={align}
        collisionBoundary={collisionBoundary}
        viewportUi={viewportUi}
        className={cx("prim-tear-off", className)}
        ariaLabel={name}
        finalFocus={() => panelOf(store.getState(), id).status !== "detached"}
      >
        {bar}
        {children}
      </Popover>
      {detached &&
        panel.position &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="false"
            aria-label={name}
            className={cx("prim-plane", "prim-popover", "prim-tear-off", "prim-tear-off--detached", className)}
            data-viewport-ui={viewportUi ? "" : undefined}
            data-tear-off-panel={id}
            style={{ left: panel.position.x, top: panel.position.y, zIndex: state.order.indexOf(id) + 1 }}
            onPointerDownCapture={() => store.dispatch({ type: "raise", id })}
            onFocusCapture={() => store.dispatch({ type: "raise", id })}
            onKeyDown={(event) => {
              // Only keys from the panel's own DOM: a Select list or colour
              // picker opened from it is portalled elsewhere and closes on
              // its own Escape (React still bubbles it here). A tooltip
              // closing on the same Escape does not count.
              if (event.key !== "Escape" || !panelRef.current?.contains(event.target as Node)) return;
              event.preventDefault();
              triggerOf(id)?.focus();
            }}
          >
            {bar}
            {children}
          </div>,
          tearOffLayer(),
        )}
    </>
  );
}
