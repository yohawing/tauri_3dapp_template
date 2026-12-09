import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { attachViewportInput, maybeRunViewportInputSelfTest } from "./input";
import type { CameraState, CanvasViewportSettings } from "./canvasBackend";
import { BackendTransitionController } from "./backendTransition";
import type { ViewportEnvironmentSettings, ViewportLightingSettings, ViewportTonemap } from "../settings/model";
import { isFiniteF32 } from "../wireValidation";
import { useT } from "../i18n";
import { Icon, type IconName } from "../components/icons";
import { Popover, Select, Tooltip } from "../components/primitives";
import { ColorField, ScalarField, hexToLinear, rgbToHex } from "../components/property";
import { Toggle } from "../components/controls/Toggle";

/**
 * Fixed IPC contract shared with the Rust side. Do not change field names or
 * shape without coordinating — src-tauri is coding against exactly this.
 */
export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
}

/** Drop malformed details before internal viewport diagnostics format values. */
export function normalizeViewportRect(value: unknown): ViewportRect | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const { x, y, width, height, scaleFactor } = record;
  if (
    !isFiniteF32(x) ||
    !isFiniteF32(y) ||
    !isFiniteF32(width) ||
    width < 0 ||
    !isFiniteF32(height) ||
    height < 0 ||
    !isFiniteF32(scaleFactor) ||
    scaleFactor <= 0
  ) {
    return null;
  }
  return { x, y, width, height, scaleFactor };
}

export function areViewportRectsEqual(
  left: ViewportRect | null,
  right: ViewportRect,
): boolean {
  return left !== null &&
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height &&
    left.scaleFactor === right.scaleFactor;
}

export type ViewportMode = "native" | "canvas";
export type ManipulatorMode = "translate" | "rotate" | "scale";
export type ManipulatorOrientation = "world" | "local";
export type ViewportDisplayMode = "lit" | "wireframe";
export type CameraProjection = "perspective" | "orthographic";
export type CameraViewPreset = "front" | "right" | "top" | "perspective";
export type CameraFov = 30 | 45 | 60 | 90;

const MANIPULATOR_TOOLS = [
  { mode: "translate", icon: "move-3d", shortcut: "W" },
  { mode: "rotate", icon: "rotate-3d", shortcut: "E" },
  { mode: "scale", icon: "scale-3d", shortcut: "R" },
] as const satisfies readonly { mode: ManipulatorMode; icon: IconName; shortcut: string }[];

type ViewportPopoverId = "camera" | "lighting" | "environment" | "show";

type RailButtonProps = ComponentPropsWithRef<"button"> & {
  tooltip: ReactNode;
  shortcut?: string;
};

/**
 * A ghost rail button with a Tooltip. Popover triggers render it through
 * `render`, so every prop (and the ref) is forwarded to the button, which the
 * Tooltip trigger then merges its own props onto.
 */
function RailButton({ tooltip, shortcut, className, type = "button", ...props }: RailButtonProps) {
  return (
    <Tooltip content={tooltip} shortcut={shortcut}>
      <button type={type} className={`viewport-host__tool-button${className ? ` ${className}` : ""}`} {...props} />
    </Tooltip>
  );
}

function initialPopover(): ViewportPopoverId | null {
  if (import.meta.env.VITE_VIEWPORT_CAMERA_MENU_SELF_TEST) return "camera";
  if (import.meta.env.VITE_VIEWPORT_ENVIRONMENT_MENU_SELF_TEST) return "environment";
  if (import.meta.env.VITE_VIEWPORT_LIGHTING_MENU_SELF_TEST) return "lighting";
  return null;
}

/** Compact device-pixel-ratio text for the HUD: 1 -> "1", 1.25 -> "1.25". */
function formatScaleFactor(scaleFactor: number): string {
  return String(Number(scaleFactor.toFixed(2)));
}

function initialManipulatorMode(): ManipulatorMode {
  const selfTest = import.meta.env.VITE_MANIPULATOR_SELF_TEST;
  return selfTest === "rotate" || selfTest === "scale" ? selfTest : "translate";
}

export function nextManipulatorMode(mode: ManipulatorMode): ManipulatorMode {
  if (mode === "translate") return "rotate";
  if (mode === "rotate") return "scale";
  return "translate";
}

export function nextViewportDisplayMode(mode: ViewportDisplayMode): ViewportDisplayMode {
  return mode === "lit" ? "wireframe" : "lit";
}

// Escape hatch for the dock shell: dockview's onDidLayoutChange fires when a
// panel is moved without being resized (e.g. swapping left/right groups),
// which a ResizeObserver alone would miss even though the viewport's on-screen
// position changed. The mounted instance registers/unregisters itself below.
let remeasure: (() => void) | null = null;
export function requestViewportRemeasure(): void {
  remeasure?.();
}

// Mirrors OrbitCamera::default() in src-tauri/src/camera.rs, used only as a
// fallback when get_camera can't be reached (e.g. plain `vite dev`).
const DEFAULT_CAMERA: CameraState = {
  target: [0, 0, 0],
  yaw: -0.6,
  pitch: 0.35,
  distance: 4.0,
};

const DEFAULT_ENVIRONMENT: ViewportEnvironmentSettings = {
  enabled: false,
  path: "",
  rotationDegrees: 0,
  intensity: 1,
};

const DEFAULT_LIGHTING: ViewportLightingSettings = {
  exposure: 1,
  tonemap: "none",
  ambientIntensity: 0.2,
  ambientColor: rgbToHex([1, 1, 1]),
  shadowsEnabled: true,
  shadowResolution: 2048,
  shadowSoftness: 1,
  backgroundMode: "transparent",
  backgroundColor: rgbToHex([0, 0, 0]),
};

const SHADOW_RESOLUTIONS: readonly ViewportLightingSettings["shadowResolution"][] = [512, 1024, 2048];

// Keep this wire guard aligned with `validate_camera_state` in camera.rs.
// These limits are intentionally local so the transparent Native host does
// not eagerly pull the Three.js Canvas backend into the initial chunk.
const CAMERA_PITCH_LIMIT = 1.55;
const CAMERA_MIN_DISTANCE = 0.5;
const CAMERA_MAX_DISTANCE = 100;
const CAMERA_BASIS_EPSILON_SQ = 1.1920929e-7; // f32::EPSILON
/** Validate a CameraState returned by the Native IPC boundary. */
export function normalizeCameraState(value: unknown): CameraState | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const target = record.target;
  const yaw = record.yaw;
  const pitch = record.pitch;
  const distance = record.distance;
  if (
    !Array.isArray(target) ||
    target.length !== 3 ||
    !target.every(isFiniteF32) ||
    !isFiniteF32(yaw) ||
    !isFiniteF32(pitch) ||
    Math.abs(pitch) > CAMERA_PITCH_LIMIT ||
    !isFiniteF32(distance) ||
    distance < CAMERA_MIN_DISTANCE ||
    distance > CAMERA_MAX_DISTANCE
  ) {
    return null;
  }

  const [targetX, targetY, targetZ] = target as [number, number, number];
  const [sinYaw, cosYaw] = [Math.sin(yaw), Math.cos(yaw)];
  const [sinPitch, cosPitch] = [Math.sin(pitch), Math.cos(pitch)];
  const offset = [
    distance * cosPitch * cosYaw,
    distance * sinPitch,
    distance * cosPitch * sinYaw,
  ];
  const eye = [targetX + offset[0], targetY + offset[1], targetZ + offset[2]];
  const separation = [eye[0] - targetX, eye[1] - targetY, eye[2] - targetZ];
  const separationSquared = separation.reduce((sum, component) => sum + component * component, 0);
  if (
    eye.some((component) => !Number.isFinite(component)) ||
    !Number.isFinite(separationSquared) ||
    separationSquared <= CAMERA_BASIS_EPSILON_SQ
  ) {
    return null;
  }
  return { target: [targetX, targetY, targetZ], yaw, pitch, distance };
}

// Outside a real Tauri runtime (e.g. plain `vite dev` in a browser tab)
// `invoke` rejects for every call. Log once instead of spamming the console
// on every resize frame.
let hasWarnedAboutMissingTauri = false;

async function sendViewportRect(rect: ViewportRect): Promise<void> {
  try {
    await invoke("set_viewport_rect", { rect });
  } catch (err) {
    if (!hasWarnedAboutMissingTauri) {
      hasWarnedAboutMissingTauri = true;
      console.warn(
        "[ViewportHost] set_viewport_rect invoke failed once (expected when " +
          "running outside the Tauri shell, e.g. plain `vite dev`):",
        err,
      );
    }
  }
}

type InvokeDependency = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

/** Maximum ordered commands retained, including the in-flight command. */
export const MAX_SERIAL_INVOKES = 256;

/** Serialize ordered IPC and reject commands after the bounded queue is full. */
export function createSerialInvoker(dependency: InvokeDependency) {
  let tail: Promise<void> = Promise.resolve();
  let queued = 0;
  return function serialInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    if (queued >= MAX_SERIAL_INVOKES) {
      return Promise.reject(new Error("serial invoke queue is full; command was rejected"));
    }
    queued += 1;
    let result!: T;
    const current = tail.then(async () => {
      result = await dependency<T>(cmd, args);
    });
    tail = current.then(
      () => {
        queued -= 1;
      },
      () => {
        queued -= 1;
      },
    );
    return current.then(() => result);
  };
}

interface LatestCommandState {
  inFlight: boolean;
  pending?: {
    args?: Record<string, unknown>;
    resolve: (value: unknown) => void;
    reject: (error: unknown) => void;
  };
}

/**
 * Keeps one in-flight and one latest pending snapshot for each command.
 * Superseded or disposed pending calls resolve with `undefined` without
 * reaching the transport, so callers should treat this as best-effort state
 * synchronization rather than a delivery acknowledgement.
 */
export function createLatestCommandInvoker(dependency: InvokeDependency) {
  const states = new Map<string, LatestCommandState>();

  const drain = async <T,>(cmd: string, state: LatestCommandState): Promise<void> => {
    if (state.inFlight || !state.pending) return;
    const next = state.pending;
    state.pending = undefined;
    state.inFlight = true;
    try {
      next.resolve(await dependency<T>(cmd, next.args));
    } catch (error) {
      next.reject(error);
    } finally {
      state.inFlight = false;
      if (state.pending) {
        void drain<T>(cmd, state);
      } else if (states.get(cmd) === state) {
        states.delete(cmd);
      }
    }
  };

  const latestInvoke = function latestInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    const state = states.get(cmd) ?? { inFlight: false };
    states.set(cmd, state);
    return new Promise<T>((resolve, reject) => {
      if (state.pending) {
        state.pending.resolve(undefined);
      }
      state.pending = { args, resolve: resolve as (value: unknown) => void, reject };
      void drain<T>(cmd, state);
    });
  };
  latestInvoke.dispose = () => {
    for (const state of states.values()) {
      state.pending?.resolve(undefined);
      state.pending = undefined;
    }
    states.clear();
  };
  return latestInvoke;
}

export interface LatestSerialSender<T> {
  /** Resolves on transport completion, superseding, or disposal. */
  send(value: T): Promise<void>;
  dispose(): void;
}

/** Serializes rect updates while retaining only the latest pending value. */
export function createLatestSerialSender<T>(
  dependency: (value: T) => Promise<void>,
): LatestSerialSender<T> {
  let inFlight = false;
  let pending: { value: T; waiter: { resolve: () => void; reject: (error: unknown) => void } } | null = null;
  let disposed = false;

  const drain = async () => {
    if (inFlight || disposed || !pending) return;
    const next = pending;
    pending = null;
    inFlight = true;
    try {
      await dependency(next.value);
      next.waiter.resolve();
    } catch (error) {
      next.waiter.reject(error);
    } finally {
      inFlight = false;
      if (!disposed) void drain();
    }
  };

  return {
    send: (value) => {
      if (disposed) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        if (pending) {
          // The previous value will not reach the transport. Its caller only
          // needs to know that it was superseded, so resolve it now instead
          // of retaining an unbounded waiter list during a stalled invoke.
          pending.waiter.resolve();
          pending.value = value;
          pending.waiter = { resolve, reject };
        } else {
          pending = { value, waiter: { resolve, reject } };
        }
        void drain();
      });
    },
    dispose: () => {
      disposed = true;
      pending?.waiter.resolve();
      pending = null;
    },
  };
}

/** Clamp numeric viewport controls to the same finite ranges as Rust. */
/**
 * Lighting colours on the `set_viewport_lighting` wire. Settings keep sRGB
 * hex (what the ColorField shows); kiss3d takes linear colour and its
 * tonemap pass encodes with pow(c, 1/2.2), so the wire decodes with the same
 * 2.2 gamma as the inspector and `ds_color` in renderer.rs. Sending hex/255
 * instead made ambient and background colours show too bright.
 */
export function nativeLightingColor(value: string): [number, number, number] {
  return hexToLinear(/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000", "gamma22");
}

export function clampFinite(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

const latestCommandInvoke = createLatestCommandInvoker(invoke);

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  try {
    return await latestCommandInvoke<T>(cmd, args);
  } catch (err) {
    console.warn(`[ViewportHost] ${cmd} invoke failed (expected outside the Tauri shell):`, err);
    return undefined;
  }
}

interface ViewportHostProps {
  mode: ViewportMode;
  showDebugOverlay?: boolean;
  fallbackReason?: string | null;
  recoveryHint?: string | null;
  displayMode?: ViewportDisplayMode;
  showGrid?: boolean;
  showBones?: boolean;
  projection?: CameraProjection;
  fov?: CameraFov;
  viewPreset?: CameraViewPreset;
  environment?: ViewportEnvironmentSettings;
  lighting?: ViewportLightingSettings;
  onDisplaySettingsChange?: (patch: {
    displayMode?: ViewportDisplayMode;
    showGrid?: boolean;
    showBones?: boolean;
  }) => void;
  onCameraSettingsChange?: (patch: {
    projection?: CameraProjection;
    fov?: CameraFov;
  }) => void;
  onCameraViewChange?: (preset: CameraViewPreset) => void;
  onEnvironmentSettingsChange?: (patch: Partial<ViewportEnvironmentSettings>) => void;
  onEnvironmentBrowse?: () => void;
  onEnvironmentClear?: () => void;
  onLightingSettingsChange?: (patch: Partial<ViewportLightingSettings>) => void;
}

function reportBackendTransitionError(error: unknown): void {
  console.error("[ViewportHost] backend transition failed:", error);
  window.dispatchEvent(
    new CustomEvent("tauri3d:backend-transition-error", {
      detail: error,
    }),
  );
}

/**
 * Central transparent hole in the DOM. In "native" mode the native wgpu
 * renderer draws behind the WebView here and this component's only jobs are
 * to (a) stay visually transparent and (b) keep Rust informed of its
 * on-screen rectangle. In "canvas" mode a three.js canvas is mounted in its
 * place instead (see canvasBackend.ts), driven by its own OrbitControls.
 */
export function ViewportHost({
  mode,
  showDebugOverlay = false,
  fallbackReason = null,
  recoveryHint = null,
  displayMode = "lit",
  showGrid = true,
  showBones = false,
  projection = "perspective",
  fov = 45,
  viewPreset = "perspective",
  environment = DEFAULT_ENVIRONMENT,
  lighting = DEFAULT_LIGHTING,
  onDisplaySettingsChange,
  onCameraSettingsChange,
  onCameraViewChange,
  onEnvironmentSettingsChange,
  onEnvironmentBrowse,
  onEnvironmentClear,
  onLightingSettingsChange,
}: ViewportHostProps) {
  const t = useT("viewport");
  const hostRef = useRef<HTMLDivElement | null>(null);
  // Mirrors hostRef as state so popovers re-render with their collision boundary.
  const [hostElement, setHostElement] = useState<HTMLDivElement | null>(null);
  const setHostRef = useCallback((element: HTMLDivElement | null) => {
    hostRef.current = element;
    setHostElement(element);
  }, []);
  const rafIdRef = useRef<number | null>(null);
  const viewportRectSenderRef = useRef<LatestSerialSender<ViewportRect> | null>(null);
  const inputIdleRef = useRef<Promise<void>>(Promise.resolve());
  const lifecycleEpochRef = useRef(0);
  const canvasSettingsRef = useRef<CanvasViewportSettings>({
    displayMode,
    showGrid,
    showBones,
    projection,
    fov,
    manipulatorMode: initialManipulatorMode(),
    manipulatorOrientation: "world",
    snapEnabled: false,
  });
  // Read when the canvas mounts, so it follows the locale at that moment.
  const canvasLabelRef = useRef(t.canvasPreview);
  canvasLabelRef.current = t.canvasPreview;
  const transitionControllerRef = useRef<BackendTransitionController | null>(null);
  if (transitionControllerRef.current === null) {
    const tauriAvailable = "__TAURI_INTERNALS__" in window;
    transitionControllerRef.current = new BackendTransitionController({
      deactivateNative: async () => {
        if (tauriAvailable) {
          await invoke("set_renderer_active", { active: false });
        }
      },
      waitForViewportInputIdle: () => inputIdleRef.current,
      activateNative: async () => {
        if (tauriAvailable) {
          await invoke("set_renderer_active", { active: true });
        }
      },
      readCamera: async () => {
        if (!tauriAvailable) {
          return DEFAULT_CAMERA;
        }
        const camera = normalizeCameraState(await invoke<unknown>("get_camera"));
        if (!camera) {
          throw new Error("get_camera returned malformed camera state");
        }
        return camera;
      },
      writeCamera: async (camera) => {
        if (tauriAvailable) {
          await invoke("set_camera", { camera });
        }
      },
      prepareCanvas: async () => {
        const { mountCanvasBackend } = await import("./canvasBackend");
        return (camera: CameraState) => {
          const host = hostRef.current;
          if (!host) {
            throw new Error("ViewportHost is not mounted");
          }
          return mountCanvasBackend(host, camera, canvasSettingsRef.current, canvasLabelRef.current);
        };
      },
      reportError: reportBackendTransitionError,
    });
  }
  const transitionController = transitionControllerRef.current!;
  const [lastRect, setLastRect] = useState<ViewportRect | null>(null);
  const lastRectRef = useRef<ViewportRect | null>(null);
  const [manipulatorMode, setManipulatorMode] = useState<ManipulatorMode>(initialManipulatorMode);
  const [manipulatorOrientation, setManipulatorOrientation] = useState<ManipulatorOrientation>("world");
  const [snapEnabled, setSnapEnabled] = useState(false);
  canvasSettingsRef.current = {
    displayMode,
    showGrid,
    showBones,
    projection,
    fov,
    manipulatorMode,
    manipulatorOrientation,
    snapEnabled,
  };
  const [openPopover, setOpenPopover] = useState<ViewportPopoverId | null>(initialPopover);
  // Base UI owns dismissal (outside press, Escape) and focus return; this
  // only keeps at most one viewport popover open at a time.
  const popoverState = (id: ViewportPopoverId) => ({
    open: openPopover === id,
    onOpenChange: (next: boolean) =>
      setOpenPopover((current) => (next ? id : current === id ? null : current)),
  });

  useEffect(() => {
    if (mode !== "native" || !("__TAURI_INTERNALS__" in window)) return;
    void safeInvoke("set_manipulator_mode", { mode: manipulatorMode });
  }, [manipulatorMode, mode]);

  useEffect(() => {
    if (mode !== "native" || !("__TAURI_INTERNALS__" in window)) return;
    void safeInvoke("set_manipulator_orientation", { orientation: manipulatorOrientation });
  }, [manipulatorOrientation, mode]);

  useEffect(() => {
    if (mode !== "native" || !("__TAURI_INTERNALS__" in window)) return;
    void safeInvoke("set_manipulator_snap", {
      settings: {
        enabled: snapEnabled,
        translateIncrement: 1,
        rotateDegrees: 15,
        scaleIncrement: 0.1,
      },
    });
  }, [mode, snapEnabled]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) return;
      const next = ({ w: "translate", e: "rotate", r: "scale" } as const)[event.key.toLowerCase() as "w" | "e" | "r"];
      if (next) setManipulatorMode(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (mode !== "native" || !("__TAURI_INTERNALS__" in window)) return;
    void safeInvoke("set_viewport_display", {
      mode: displayMode,
      showGrid,
      showBones,
    });
  }, [displayMode, mode, showBones, showGrid]);

  useEffect(() => {
    if (mode !== "native" || !("__TAURI_INTERNALS__" in window)) return;
    void safeInvoke("set_camera_settings", {
      settings: { projection, fovDegrees: fov },
    });
  }, [fov, mode, projection]);

  useEffect(() => {
    if (mode !== "native" || !("__TAURI_INTERNALS__" in window)) return;
    void safeInvoke("set_viewport_lighting", {
      settings: {
        exposure: lighting.exposure,
        tonemap: lighting.tonemap,
        ambientIntensity: lighting.ambientIntensity,
        ambientColor: nativeLightingColor(lighting.ambientColor),
        shadowsEnabled: lighting.shadowsEnabled,
        shadowResolution: lighting.shadowResolution,
        shadowSoftness: lighting.shadowSoftness,
        backgroundMode: lighting.backgroundMode,
        backgroundColor: nativeLightingColor(lighting.backgroundColor),
      },
    });
  }, [lighting, mode]);

  useEffect(() => {
    if (mode !== "canvas") return;
    transitionController.updateCanvas((handle) => handle.updateSettings(canvasSettingsRef.current));
  }, [
    displayMode,
    fov,
    manipulatorMode,
    manipulatorOrientation,
    mode,
    projection,
    showBones,
    showGrid,
    snapEnabled,
    transitionController,
  ]);

  useEffect(() => {
    const blurViewportControlOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      const isViewportUi = target instanceof Element && target.closest("[data-viewport-ui]") !== null;
      if (isViewportUi) return;

      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLElement && hostRef.current?.contains(activeElement)) {
        activeElement.blur();
      }
    };

    // Capture outside clicks before the viewport rails' stopPropagation so a
    // click on another panel or the viewport itself always clears focus.
    // Popover dismissal itself is Base UI's; every portalled viewport popup
    // (Popover, ColorField picker, Select list) carries data-viewport-ui.
    document.addEventListener("pointerdown", blurViewportControlOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", blurViewportControlOnOutsidePointer, true);
  }, []);

  // Coalesces any number of triggers (ResizeObserver, window resize, DPI
  // change) into at most one measurement + invoke per animation frame.
  const scheduleMeasure = useCallback(() => {
    if (rafIdRef.current !== null) {
      return;
    }
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      const el = hostRef.current;
      if (!el) {
        return;
      }
      const domRect = el.getBoundingClientRect();
      const rect: ViewportRect = {
        x: domRect.x,
        y: domRect.y,
        width: domRect.width,
        height: domRect.height,
        scaleFactor: window.devicePixelRatio,
      };
      if (areViewportRectsEqual(lastRectRef.current, rect)) return;
      lastRectRef.current = rect;
      setLastRect(rect);
      window.dispatchEvent(
        new CustomEvent("tauri3d:viewport-rect", {
          detail: rect,
        }),
      );
      const sender =
        viewportRectSenderRef.current ??
        (viewportRectSenderRef.current = createLatestSerialSender(sendViewportRect));
      void sender.send(rect);
    });
  }, []);

  // Rect reporting runs regardless of mode: harmless in canvas mode, and
  // keeps native in sync for when we switch back to it.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) {
      return;
    }

    remeasure = scheduleMeasure;
    scheduleMeasure();

    const resizeObserver = new ResizeObserver(() => {
      scheduleMeasure();
    });
    resizeObserver.observe(el);

    window.addEventListener("resize", scheduleMeasure);

    // There's no direct "devicePixelRatio changed" event, so we re-arm a
    // matchMedia query tuned to the current DPR each time it fires. This
    // catches the window being dragged to a monitor with a different scale
    // factor, or the OS display scale being changed.
    let dprQuery: MediaQueryList | null = null;
    const onDprChange = () => {
      scheduleMeasure();
      armDprWatcher();
    };
    function armDprWatcher() {
      dprQuery?.removeEventListener("change", onDprChange);
      dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      dprQuery.addEventListener("change", onDprChange);
    }
    armDprWatcher();

    return () => {
      if (remeasure === scheduleMeasure) {
        remeasure = null;
      }
      resizeObserver.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      dprQuery?.removeEventListener("change", onDprChange);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      viewportRectSenderRef.current?.dispose();
      viewportRectSenderRef.current = null;
      lastRectRef.current = null;
    };
  }, [scheduleMeasure]);

  // Forward pointer/wheel input on the same host element to Rust so the
  // native orbit camera can be driven. Only wired up in native mode — in
  // canvas mode OrbitControls handles input itself, directly on its canvas.
  useEffect(() => {
    let attachment: ReturnType<typeof attachViewportInput> | null = null;
    let inputSelfTest: ReturnType<typeof maybeRunViewportInputSelfTest> | null = null;
    if (mode === "native") {
      const el = hostRef.current;
      if (el) {
        attachment = attachViewportInput(el);
        inputSelfTest = maybeRunViewportInputSelfTest(el);
      }
    }
    const transitionCleanup = transitionController.transition(mode);

    // Keep input teardown and backend transition in one effect so React's
    // cleanup order is explicit: detach + capture the IPC tail, then cancel
    // the previous transition. Canvas deactivation waits on that tail.
    return () => {
      inputSelfTest?.cancel();
      if (attachment) {
        attachment.detach();
        inputIdleRef.current = Promise.all([
          attachment.idle(),
          inputSelfTest?.idle() ?? Promise.resolve(),
        ]).then(() => undefined);
      } else {
        inputIdleRef.current = inputSelfTest?.idle() ?? Promise.resolve();
      }
      transitionCleanup();
    };
  }, [mode, transitionController]);

  useEffect(() => () => {
    latestCommandInvoke.dispose();
  }, []);

  // StrictMode intentionally runs effect setup/cleanup twice in development.
  // Defer disposal by one microtask so that probe cleanup does not permanently
  // dispose the controller before the real effect setup runs.
  useEffect(() => {
    const epoch = ++lifecycleEpochRef.current;
    return () => {
      queueMicrotask(() => {
        if (lifecycleEpochRef.current === epoch) {
          transitionController.dispose();
        }
      });
    };
  }, [transitionController]);

  const browserNativePreview = mode === "native" && !("__TAURI_INTERNALS__" in window);
  const nativeOnly = mode !== "native";
  const viewLabels: Record<CameraViewPreset, string> = {
    front: t.front,
    right: t.right,
    top: t.top,
    perspective: t.perspectiveView,
  };
  const tonemapLabels: Record<ViewportTonemap, string> = {
    none: t.tonemapNone,
    reinhard: t.reinhard,
    aces: t.aces,
  };
  const manipulatorLabels: Record<ManipulatorMode, string> = {
    translate: t.move,
    rotate: t.rotate,
    scale: t.scale,
  };
  const cameraSummary = [
    viewLabels[viewPreset],
    projection === "perspective" ? t.perspective : t.orthographic,
    `${fov}°`,
  ].join(" · ");
  const environmentName = environment.path.split(/[\\/]/).pop() || t.off;
  const lightingSummary = [
    `${lighting.exposure}×`,
    tonemapLabels[lighting.tonemap],
    lighting.shadowsEnabled ? t.shadows : t.noShadows,
  ].join(" · ");
  const orientationLabel = manipulatorOrientation === "world" ? t.world : t.local;
  const displayModeLabel = displayMode === "lit" ? t.lit : t.wireframe;
  const colorPickerLabels = { area: t.colorArea, hue: t.colorHue, hex: t.colorHex };
  const hudText = t.hud(
    mode === "native" ? t.backendNative : t.backendCanvas,
    lastRect
      ? t.hudSize(Math.round(lastRect.width), Math.round(lastRect.height), formatScaleFactor(lastRect.scaleFactor))
      : null,
  );

  const chooseCameraView = (preset: CameraViewPreset) => {
    setOpenPopover(null);
    if (mode === "canvas") {
      transitionController.updateCanvas((handle) => handle.setViewPreset(preset));
    }
    onCameraViewChange?.(preset);
  };

  // Rails swallow pointer input so a click on a tool never orbits the camera.
  const railPointerGuard = {
    "data-viewport-ui": "true",
    onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
    onPointerMove: (event: ReactPointerEvent) => event.stopPropagation(),
  };
  const popoverPlacement = {
    side: "bottom",
    align: "end",
    collisionBoundary: hostElement,
    viewportUi: true,
  } as const;
  const chevron = <Icon name="chevron-down" size={12} className="viewport-host__tool-chevron" />;

  return (
    <div ref={setHostRef} className={`viewport-host${browserNativePreview ? " viewport-host--browser-preview" : ""}`}>
      <div className="viewport-host__rail viewport-host__rail--left" role="toolbar" aria-label={t.transformTools} {...railPointerGuard}>
        <div className="viewport-host__segments" role="group" aria-label={t.manipulator}>
          {MANIPULATOR_TOOLS.map((tool) => {
            const label = manipulatorLabels[tool.mode];
            const active = manipulatorMode === tool.mode;
            return (
              <RailButton
                key={tool.mode}
                className={`viewport-host__tool-button--icon${active ? " is-active" : ""}`}
                tooltip={label}
                shortcut={tool.shortcut}
                aria-label={label}
                aria-pressed={active}
                onClick={() => setManipulatorMode(tool.mode)}
              >
                <Icon name={tool.icon} size={16} />
              </RailButton>
            );
          })}
        </div>
        <span className="viewport-host__rail-separator" aria-hidden="true" />
        <div className="viewport-host__segments" role="group" aria-label={t.orientationAndSnapping}>
          <RailButton
            className={`viewport-host__tool-button--icon${manipulatorOrientation === "local" ? " is-active" : ""}`}
            tooltip={t.withSummary(t.orientation, orientationLabel)}
            aria-label={t.withSummary(t.orientation, orientationLabel)}
            aria-pressed={manipulatorOrientation === "local"}
            onClick={() => setManipulatorOrientation((value) => value === "world" ? "local" : "world")}
          >
            <Icon name={manipulatorOrientation === "world" ? "globe" : "axis-3d"} size={16} />
          </RailButton>
          <RailButton
            className={`viewport-host__tool-button--icon${snapEnabled ? " is-active" : ""}`}
            tooltip={t.transformSnapping}
            aria-label={t.toggleSnap}
            aria-pressed={snapEnabled}
            onClick={() => setSnapEnabled((value) => !value)}
          >
            <Icon name="magnet" size={16} />
          </RailButton>
        </div>
      </div>
      <div className="viewport-host__rail viewport-host__rail--right" role="toolbar" aria-label={t.viewTools} {...railPointerGuard}>
        <RailButton
          className="viewport-host__tool-button--icon"
          tooltip={t.withSummary(t.display, displayModeLabel)}
          aria-label={t.withSummary(t.displayMode, displayModeLabel)}
          onClick={() => onDisplaySettingsChange?.({ displayMode: nextViewportDisplayMode(displayMode) })}
        >
          <Icon name={displayMode === "lit" ? "shaded-cube" : "box"} size={16} />
        </RailButton>
        <span className="viewport-host__rail-separator" aria-hidden="true" />
        <Popover
          {...popoverState("camera")}
          {...popoverPlacement}
          ariaLabel={t.cameraSettings}
          className="viewport-host__popover viewport-host__popover--camera"
          trigger={
            <RailButton
              className="viewport-host__tool-button--menu"
              tooltip={t.camera}
              aria-label={t.withSummary(t.cameraSettings, cameraSummary)}
            >
              <Icon name="camera" size={16} />
              {chevron}
            </RailButton>
          }
        >
          <div className="viewport-host__section">
            <span className="viewport-host__heading">{t.projection}</span>
            <div className="viewport-host__options" role="group" aria-label={t.projection}>
              {(["perspective", "orthographic"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`viewport-host__option${projection === option ? " is-active" : ""}`}
                  aria-pressed={projection === option}
                  onClick={() => onCameraSettingsChange?.({ projection: option })}
                >
                  {option === "perspective" ? t.perspective : t.orthographic}
                </button>
              ))}
            </div>
          </div>
          <div className="viewport-host__section">
            <span className="viewport-host__heading">{t.fov}</span>
            <div className="viewport-host__options" role="group" aria-label={t.fov}>
              {([30, 45, 60, 90] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`viewport-host__option${fov === option ? " is-active" : ""}`}
                  aria-pressed={fov === option}
                  onClick={() => onCameraSettingsChange?.({ fov: option })}
                >
                  {option}°
                </button>
              ))}
            </div>
          </div>
          <div className="viewport-host__section">
            <span className="viewport-host__heading">{t.view}</span>
            <div className="viewport-host__options viewport-host__options--wrap" role="group" aria-label={t.viewPreset}>
              {(["front", "right", "top", "perspective"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`viewport-host__option${viewPreset === option ? " is-active" : ""}`}
                  aria-pressed={viewPreset === option}
                  onClick={() => chooseCameraView(option)}
                >
                  {viewLabels[option]}
                </button>
              ))}
            </div>
          </div>
        </Popover>
        <Popover
          {...popoverState("lighting")}
          {...popoverPlacement}
          ariaLabel={t.lightingSettings}
          className="viewport-host__popover viewport-host__popover--lighting"
          trigger={
            <RailButton
              className="viewport-host__tool-button--menu"
              tooltip={t.lighting}
              aria-label={t.withSummary(t.lightingSettings, lightingSummary)}
              disabled={nativeOnly}
            >
              <Icon name="lightbulb" size={16} />
              {chevron}
            </RailButton>
          }
        >
          <div className="viewport-host__section viewport-host__fields">
            <ScalarField
              label={t.exposure}
              aria-label={t.exposure}
              value={lighting.exposure}
              min={0}
              max={16}
              step={0.1}
              unit="×"
              disabled={nativeOnly}
              onChange={(value) => onLightingSettingsChange?.({
                exposure: clampFinite(value, 0, 16, lighting.exposure),
              })}
            />
          </div>
          <div className="viewport-host__section">
            <span className="viewport-host__heading">{t.tonemap}</span>
            <div className="viewport-host__options" role="group" aria-label={t.tonemap}>
              {(["none", "reinhard", "aces"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`viewport-host__option${lighting.tonemap === option ? " is-active" : ""}`}
                  aria-pressed={lighting.tonemap === option}
                  disabled={nativeOnly}
                  onClick={() => onLightingSettingsChange?.({ tonemap: option })}
                >
                  {tonemapLabels[option]}
                </button>
              ))}
            </div>
          </div>
          <div className="viewport-host__section viewport-host__fields">
            <div className="viewport-host__field-row">
              <ScalarField
                className="viewport-host__grow"
                label={t.ambient}
                aria-label={t.ambient}
                value={lighting.ambientIntensity}
                min={0}
                max={4}
                step={0.1}
                disabled={nativeOnly}
                onChange={(value) => onLightingSettingsChange?.({
                  ambientIntensity: clampFinite(value, 0, 4, lighting.ambientIntensity),
                })}
              />
              <ColorField
                aria-label={t.ambientColor}
                value={lighting.ambientColor}
                disabled={nativeOnly}
                pickerLabels={colorPickerLabels}
                collisionBoundary={hostElement}
                viewportUi
                onChange={(hex) => onLightingSettingsChange?.({ ambientColor: hex })}
              />
            </div>
          </div>
          <div className="viewport-host__section viewport-host__fields">
            <Toggle
              variant="checkbox"
              label={t.shadows}
              checked={lighting.shadowsEnabled}
              disabled={nativeOnly}
              onChange={(checked) => onLightingSettingsChange?.({ shadowsEnabled: checked })}
            />
            <div className="viewport-host__field-row">
              <span className="viewport-host__field-label">{t.resolution}</span>
              <Select
                ariaLabel={t.resolution}
                viewportUi
                value={String(lighting.shadowResolution)}
                options={SHADOW_RESOLUTIONS.map((value) => ({ value: String(value), label: String(value) }))}
                disabled={nativeOnly || !lighting.shadowsEnabled}
                onValueChange={(value) => onLightingSettingsChange?.({
                  shadowResolution: Number(value) as ViewportLightingSettings["shadowResolution"],
                })}
              />
            </div>
            <ScalarField
              label={t.softness}
              aria-label={t.softness}
              value={lighting.shadowSoftness}
              min={0}
              max={8}
              step={0.1}
              disabled={nativeOnly || !lighting.shadowsEnabled}
              onChange={(value) => onLightingSettingsChange?.({
                shadowSoftness: clampFinite(value, 0, 8, lighting.shadowSoftness),
              })}
            />
          </div>
          <div className="viewport-host__section">
            <span className="viewport-host__heading">{t.background}</span>
            <div className="viewport-host__field-row">
              <div className="viewport-host__options" role="group" aria-label={t.backgroundMode}>
                {(["transparent", "solid"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`viewport-host__option${lighting.backgroundMode === option ? " is-active" : ""}`}
                    aria-pressed={lighting.backgroundMode === option}
                    disabled={nativeOnly}
                    onClick={() => onLightingSettingsChange?.({ backgroundMode: option })}
                  >
                    {option === "transparent" ? t.backgroundDefault : t.backgroundSolid}
                  </button>
                ))}
              </div>
              <ColorField
                aria-label={t.backgroundColor}
                value={lighting.backgroundColor}
                disabled={nativeOnly || lighting.backgroundMode !== "solid"}
                pickerLabels={colorPickerLabels}
                collisionBoundary={hostElement}
                viewportUi
                onChange={(hex) => onLightingSettingsChange?.({ backgroundColor: hex })}
              />
            </div>
          </div>
          {environment.enabled && (
            <div className="viewport-host__note">{t.hdriBackgroundNote}</div>
          )}
        </Popover>
        <Popover
          {...popoverState("environment")}
          {...popoverPlacement}
          ariaLabel={t.environmentSettings}
          className="viewport-host__popover viewport-host__popover--environment"
          trigger={
            <RailButton
              className="viewport-host__tool-button--menu"
              tooltip={t.environment}
              aria-label={t.withSummary(t.environmentSettings, environment.enabled ? environmentName : t.off)}
              disabled={nativeOnly}
            >
              <Icon name="mountain" size={16} />
              {chevron}
            </RailButton>
          }
        >
          <div className="viewport-host__actions">
            <button
              type="button"
              className="viewport-host__action"
              disabled={nativeOnly}
              onClick={onEnvironmentBrowse}
            >
              {t.browse}
            </button>
            <button
              type="button"
              className="viewport-host__action"
              disabled={nativeOnly || environment.path.length === 0}
              onClick={onEnvironmentClear}
            >
              {t.clear}
            </button>
          </div>
          <Tooltip content={environment.path || t.noEnvironment}>
            <div className="viewport-host__path">
              {environment.path || t.noEnvironment}
            </div>
          </Tooltip>
          <div className="viewport-host__fields">
            <Toggle
              variant="checkbox"
              label={t.enabled}
              checked={environment.enabled}
              disabled={nativeOnly || environment.path.length === 0}
              onChange={(checked) => onEnvironmentSettingsChange?.({ enabled: checked })}
            />
            <ScalarField
              label={t.yRotation}
              aria-label={t.yRotation}
              value={environment.rotationDegrees}
              min={-180}
              max={180}
              step={15}
              unit="°"
              disabled={nativeOnly || !environment.enabled}
              onChange={(value) => onEnvironmentSettingsChange?.({
                rotationDegrees: clampFinite(value, -180, 180, environment.rotationDegrees),
              })}
            />
            <ScalarField
              label={t.intensity}
              aria-label={t.intensity}
              value={environment.intensity}
              min={0}
              max={8}
              step={0.1}
              disabled={nativeOnly || !environment.enabled}
              onChange={(value) => onEnvironmentSettingsChange?.({
                intensity: clampFinite(value, 0, 8, environment.intensity),
              })}
            />
          </div>
        </Popover>
        <Popover
          {...popoverState("show")}
          {...popoverPlacement}
          ariaLabel={t.displayOptions}
          className="viewport-host__popover viewport-host__popover--show"
          trigger={
            <RailButton
              className="viewport-host__tool-button--menu"
              tooltip={t.show}
              aria-label={t.displayOptions}
            >
              <Icon name="eye" size={16} />
              {chevron}
            </RailButton>
          }
        >
          <div className="viewport-host__fields">
            <Toggle
              variant="checkbox"
              label={t.grid}
              checked={showGrid}
              onChange={(checked) => onDisplaySettingsChange?.({ showGrid: checked })}
            />
            <Toggle
              variant="checkbox"
              label={t.bones}
              checked={showBones}
              onChange={(checked) => onDisplaySettingsChange?.({ showBones: checked })}
            />
          </div>
        </Popover>
      </div>
      {browserNativePreview && <span className="viewport-host__preview-label">{t.browserPreview}</span>}
      {mode === "canvas" && fallbackReason && (
        <div className="viewport-host__fallback" role="status">
          <strong>{t.canvasFallback}</strong>
          <span>{fallbackReason}</span>
          {recoveryHint && <small>{recoveryHint}</small>}
        </div>
      )}
      {showDebugOverlay && (
        <div className="viewport-host__hud" aria-label={t.debugOverlay}>
          <span className="viewport-host__hud-dot" aria-hidden="true" />
          <span>{hudText}</span>
        </div>
      )}
    </div>
  );
}
