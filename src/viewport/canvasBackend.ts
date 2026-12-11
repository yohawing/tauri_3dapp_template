import * as THREE from "three";
import { invoke } from "@tauri-apps/api/core";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import {
  CanvasPerformanceSampler,
  parsePerformanceSampleFrames,
  parsePerformanceTarget,
  type PerformanceSummary,
} from "./performanceSampler";

/**
 * Fixed IPC shape shared with the Rust side (see src-tauri/src/protocol.rs
 * `CameraState`). Do not change field names without coordinating.
 */
export interface CameraState {
  target: [number, number, number];
  yaw: number;
  pitch: number;
  distance: number;
}

export interface CanvasViewportSettings {
  displayMode: "lit" | "wireframe";
  showGrid: boolean;
  showBones: boolean;
  projection: "perspective" | "orthographic";
  fov: number;
  manipulatorMode: "translate" | "rotate" | "scale";
  manipulatorOrientation: "world" | "local";
  snapEnabled: boolean;
}

// Keep Canvas OrbitControls inside the Rust camera validator's handoff range.
// CameraState is a shared wire contract; changing these values requires
// coordinating src-tauri/src/camera.rs as well.
export const CAMERA_PITCH_LIMIT = 1.55;
export const CAMERA_MIN_DISTANCE = 0.5;
export const CAMERA_MAX_DISTANCE = 100;
export const CAMERA_MIN_POLAR_ANGLE = Math.PI / 2 - CAMERA_PITCH_LIMIT;
export const CAMERA_MAX_POLAR_ANGLE = Math.PI / 2 + CAMERA_PITCH_LIMIT;

interface OrbitControlBounds {
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
}

export function applyCanvasOrbitBounds(controls: OrbitControlBounds): void {
  controls.minDistance = CAMERA_MIN_DISTANCE;
  controls.maxDistance = CAMERA_MAX_DISTANCE;
  controls.minPolarAngle = CAMERA_MIN_POLAR_ANGLE;
  controls.maxPolarAngle = CAMERA_MAX_POLAR_ANGLE;
}

// Mirrors OrbitCamera::eye() in src-tauri/src/camera.rs exactly:
//   eye = target + distance * (cos(pitch)*cos(yaw), sin(pitch), cos(pitch)*sin(yaw))
// three.js is right-handed / Y-up like glam here, so the formula carries over
// unchanged.
function eyeFromCamera(camera: CameraState): THREE.Vector3 {
  const { yaw, pitch, distance } = camera;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return new THREE.Vector3(
    camera.target[0] + distance * cp * cy,
    camera.target[1] + distance * sp,
    camera.target[2] + distance * cp * sy,
  );
}

// Inverse of eyeFromCamera: recovers {yaw, pitch, distance} from a
// position/target pair (e.g. after OrbitControls has moved the three.js
// camera around), so switching back to native can hand Rust an equivalent
// OrbitCamera state.
function cameraFromEye(eye: THREE.Vector3, target: THREE.Vector3): CameraState {
  const d = new THREE.Vector3().subVectors(eye, target);
  const distance = d.length();
  const pitch = distance > 1e-6 ? Math.asin(THREE.MathUtils.clamp(d.y / distance, -1, 1)) : 0;
  const yaw = Math.atan2(d.z, d.x);
  return {
    target: [target.x, target.y, target.z],
    yaw,
    pitch,
    distance,
  };
}

// Viewport palette, mirrored from the native renderer's constants in
// src-tauri/src/renderer.rs (display sRGB hex, the same values as
// src/styles/tokens.css). three.js converts sRGB hex to its linear working
// space and the renderer encodes sRGB on output, so these land on screen as
// written, like the native `ds_color` + tonemap pair.
const VIEWPORT_CLEAR_HEX = 0x030303; // --viewport-bg
const GRID_HALF_EXTENT = 20;
const GRID_MAJOR_INTERVAL = 5;
const GRID_MINOR_HEX = 0x141a17;
const GRID_MAJOR_HEX = 0x232b27;
const GRID_FADE_START_FRACTION = 0.4;
const GRID_FADE_MIN_ALPHA = 0.02;
const FLOOR_AXIS_ALPHA = 0.55;
const X_AXIS_HEX = 0xff5f5f; // --axis-x
const Y_AXIS_HEX = 0x9bd84a; // --axis-y
const Z_AXIS_HEX = 0x4d9bff; // --axis-z
const DEFAULT_CUBE_HEX = 0xb9c2bd; // clay
const DEFAULT_CUBE_METALLIC = 0;
const DEFAULT_CUBE_ROUGHNESS = 0.5;
const LIGHT_HEX = 0xffffff;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Distance fade of the reference grid, measured from the world origin. */
export function referenceGridFade(distance: number): number {
  return 1 - smoothstep(GRID_FADE_START_FRACTION * GRID_HALF_EXTENT, GRID_HALF_EXTENT, distance);
}

export interface ReferenceGridSegment {
  start: [number, number, number];
  end: [number, number, number];
  /** Display sRGB hex. */
  hex: number;
  alpha: number;
}

/**
 * The reference grid on the XZ plane as 1m segments carrying their own
 * distance-fade alpha; the same walk as `for_each_reference_grid_segment` in
 * renderer.rs. The lines through the origin come last in the X/Z axis
 * colours; there is no upward Y line.
 */
export function referenceGridSegments(): ReferenceGridSegment[] {
  const segments: ReferenceGridSegment[] = [];
  const point = (alongZ: boolean, coordinate: number, t: number): [number, number, number] =>
    alongZ ? [coordinate, 0, t] : [t, 0, coordinate];
  const line = (alongZ: boolean, coordinate: number, hex: number, alpha: number) => {
    for (let step = -GRID_HALF_EXTENT; step < GRID_HALF_EXTENT; step += 1) {
      const start = point(alongZ, coordinate, step);
      const end = point(alongZ, coordinate, step + 1);
      const mid = Math.hypot((start[0] + end[0]) / 2, (start[2] + end[2]) / 2);
      const faded = alpha * referenceGridFade(mid);
      if (faded >= GRID_FADE_MIN_ALPHA) segments.push({ start, end, hex, alpha: faded });
    }
  };
  for (let index = -GRID_HALF_EXTENT; index <= GRID_HALF_EXTENT; index += 1) {
    if (index === 0) continue;
    const hex = index % GRID_MAJOR_INTERVAL === 0 ? GRID_MAJOR_HEX : GRID_MINOR_HEX;
    line(true, index, hex, 1);
    line(false, index, hex, 1);
  }
  line(false, 0, X_AXIS_HEX, FLOOR_AXIS_ALPHA);
  line(true, 0, Z_AXIS_HEX, FLOOR_AXIS_ALPHA);
  return segments;
}

function createReferenceGrid(): THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
  const segments = referenceGridSegments();
  const positions = new Float32Array(segments.length * 6);
  const colors = new Float32Array(segments.length * 8);
  const color = new THREE.Color();
  segments.forEach((segment, index) => {
    positions.set([...segment.start, ...segment.end], index * 6);
    color.setHex(segment.hex);
    colors.set([color.r, color.g, color.b, segment.alpha, color.r, color.g, color.b, segment.alpha], index * 8);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  return new THREE.LineSegments(geometry, material);
}

/**
 * Scene content the Canvas renders instead of its default clay cube (the
 * browser demo fixture, see scene/adapters/threeFixtureScene.ts). The backend
 * adds `root` to its scene, keeps the gizmo on `gizmoTarget()`, and takes
 * ownership: its dispose calls `content.dispose()`.
 */
export interface CanvasSceneContent {
  readonly root: THREE.Object3D;
  /** Meshes for wireframe display and click picking. */
  readonly meshes: readonly THREE.Mesh[];
  /** Object the transform gizmo attaches to, or null to detach it. */
  gizmoTarget(): THREE.Object3D | null;
  /** The gizmo moved `object`; publish its local transform. */
  commitGizmoTransform(object: THREE.Object3D): void;
  /** Click hits, nearest first; selects the first pickable one. True if one was picked. */
  pick(hits: readonly THREE.Object3D[]): boolean;
  /** Fires after the content changed (visibility, selection, edits). */
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

/** A click moves the pointer less than this many CSS pixels. */
const CLICK_SLOP_PX = 4;

export interface CanvasBackendHandle {
  /** Disposes the renderer/scene and returns the final camera state, for
   * handing continuity back to the native side. */
  dispose: () => CameraState;
  updateSettings: (settings: CanvasViewportSettings) => void;
  setViewPreset: (preset: "front" | "right" | "top" | "perspective") => void;
}

export interface CanvasRenderScheduler {
  /** Render one frame for an explicit invalidation (or a control/resize event). */
  invalidate: () => void;
  /** Starts the continuous RAF loop used by the performance sampler. */
  start: () => void;
  /** Stops future frames, including callbacks already queued by the browser. */
  dispose: () => void;
}

/** Keep optional performance reporting from escaping the render/RAF callback. */
export function reportCanvasPerformanceSummary(
  summary: PerformanceSummary,
  report: (summary: PerformanceSummary) => unknown = (value) =>
    invoke("report_performance_summary", { summary: value }),
  onError: (error: unknown) => void = (error) =>
    console.warn("[perf] failed to report Canvas performance summary:", error),
): void {
  const reportError = (error: unknown) => {
    try {
      onError(error);
    } catch {
      // Diagnostics must not create a second unhandled rejection.
    }
  };
  try {
    void Promise.resolve(report(summary)).catch(reportError);
  } catch (error) {
    reportError(error);
  }
}

interface CanvasRenderSchedulerOptions {
  render: (rafTimestamp?: number) => void;
  continuous: boolean;
  requestFrame?: (callback: FrameRequestCallback) => number;
  cancelFrame?: (handle: number) => void;
}

/**
 * Keeps the normal Canvas fallback invalidation-driven while retaining the
 * continuous RAF required by the opt-in performance sampler. The injected RAF
 * functions make the lifecycle deterministic without constructing WebGL in
 * unit tests.
 */
export function createCanvasRenderScheduler({
  render,
  continuous,
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window),
}: CanvasRenderSchedulerOptions): CanvasRenderScheduler {
  let disposed = false;
  let started = false;
  let rafId: number | null = null;

  const schedule = () => {
    if (disposed || !continuous || rafId !== null) return;
    rafId = requestFrame((timestamp) => {
      rafId = null;
      if (disposed) return;
      render(timestamp);
      schedule();
    });
  };

  return {
    invalidate: () => {
      if (!disposed) render();
    },
    start: () => {
      if (disposed || started) return;
      started = true;
      schedule();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (rafId !== null) {
        cancelFrame(rafId);
        rafId = null;
      }
    },
  };
}

/**
 * Mounts a three.js canvas filling `host`, rendering the same clay cube and
 * reference grid as the native wgpu renderer, seeded from `initialCamera`. OrbitControls owns
 * all input directly (no IPC) while this backend is active. With `content`,
 * the canvas renders that scene (and its lights) instead of the cube.
 */
export function mountCanvasBackend(
  host: HTMLElement,
  initialCamera: CameraState,
  initialSettings: CanvasViewportSettings,
  ariaLabel = "Canvas viewport preview",
  content?: CanvasSceneContent,
): CanvasBackendHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(VIEWPORT_CLEAR_HEX);

  const width = Math.max(host.clientWidth, 1);
  const height = Math.max(host.clientHeight, 1);

  const perspectiveCamera = new THREE.PerspectiveCamera(initialSettings.fov, width / height, 0.1, 100);
  const orthographicCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspectiveCamera;
  const target = new THREE.Vector3(...initialCamera.target);
  const initialEye = eyeFromCamera(initialCamera);
  perspectiveCamera.position.copy(initialEye);
  orthographicCamera.position.copy(initialEye);
  perspectiveCamera.lookAt(target);
  orthographicCamera.lookAt(target);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  // The native renderer encodes its linear HDR target with pow(c, 1/2.2), so
  // three.js keeps its default sRGB output: palette hex lands as written.
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const performanceTarget = parsePerformanceTarget(import.meta.env.VITE_PERF_TARGET);
  if (performanceTarget) {
    camera.aspect = performanceTarget[0] / performanceTarget[1];
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(1);
    renderer.setSize(performanceTarget[0], performanceTarget[1], false);
  } else {
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(width, height);
  }
  // Absolutely positioned to fill the host, and behind the (already-mounted)
  // overlay div, which relies on host's `position: relative` + DOM order for
  // its own stacking today. Pin z-index explicitly so appending the canvas
  // after the overlay never covers it.
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.inset = "0";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  renderer.domElement.style.zIndex = "0";
  renderer.domElement.setAttribute("aria-label", ariaLabel);
  host.appendChild(renderer.domElement);

  const material = new THREE.MeshStandardMaterial({
    color: DEFAULT_CUBE_HEX,
    metalness: DEFAULT_CUBE_METALLIC,
    roughness: DEFAULT_CUBE_ROUGHNESS,
  });
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  const meshes: readonly THREE.Mesh[] = content ? content.meshes : [cube];
  const grid = createReferenceGrid();
  const axes = new THREE.AxesHelper(2.5);
  axes.setColors(new THREE.Color(X_AXIS_HEX), new THREE.Color(Y_AXIS_HEX), new THREE.Color(Z_AXIS_HEX));
  // Stand-ins for the native defaults: a low white ambient plus a key light
  // (three.js light units are physical, hence the factor of pi).
  const ambientLight = new THREE.AmbientLight(LIGHT_HEX, 0.2 * Math.PI);
  const keyLight = new THREE.DirectionalLight(LIGHT_HEX, Math.PI);
  keyLight.position.set(3, 5, 4);
  // Content brings its own key light; the low ambient stays either way.
  if (content) scene.add(grid, axes, content.root, ambientLight);
  else scene.add(grid, axes, cube, ambientLight, keyLight);

  const controls = new OrbitControls<THREE.Camera>(camera, renderer.domElement);
  applyCanvasOrbitBounds(controls);
  controls.target.copy(target);
  controls.update();

  const transformControls = new TransformControls(camera, renderer.domElement);
  const transformHelper = transformControls.getHelper();
  scene.add(transformHelper);
  function syncGizmo() {
    const target = content ? content.gizmoTarget() : cube;
    if (target === transformControls.object) return;
    if (target) transformControls.attach(target);
    else transformControls.detach();
  }
  syncGizmo();

  let disposed = false;
  const performanceSampleFrames = parsePerformanceSampleFrames(import.meta.env.VITE_PERF_SAMPLE_FRAMES);
  const performanceSampler =
    performanceTarget && performanceSampleFrames !== null
      ? new CanvasPerformanceSampler(
          performanceTarget[0],
          performanceTarget[1],
          performanceSampleFrames,
      )
      : null;
  const canReportPerformance = "__TAURI_INTERNALS__" in window;

  function render(rafTimestamp?: number) {
    if (disposed) return;
    const startedAt = performance.now();
    renderer.render(scene, camera);
    const summary = performanceSampler?.observe(startedAt, performance.now() - startedAt, rafTimestamp);
    if (summary) {
      console.info(`[perf] ${JSON.stringify(summary)}`);
      if (canReportPerformance) reportCanvasPerformanceSummary(summary);
    }
  }
  const scheduler = createCanvasRenderScheduler({
    render,
    continuous: performanceSampler !== null,
  });
  const renderOnControlChange = () => scheduler.invalidate();
  controls.addEventListener("change", renderOnControlChange);
  transformControls.addEventListener("change", renderOnControlChange);
  const toggleOrbitWhileDragging = (event: { value?: unknown }) => {
    controls.enabled = event.value !== true;
  };
  transformControls.addEventListener("dragging-changed", toggleOrbitWhileDragging);
  const commitGizmoTransform = () => {
    const object = transformControls.object;
    if (content && object) content.commitGizmoTransform(object);
  };
  transformControls.addEventListener("objectChange", commitGizmoTransform);
  const unsubscribeContent = content?.subscribe(() => {
    syncGizmo();
    scheduler.invalidate();
  });

  // Click-without-drag picking, for content only. A press that starts on the
  // gizmo (an axis is hovered) or drags past the slop is not a click.
  const raycaster = new THREE.Raycaster();
  let pressStart: { x: number; y: number } | null = null;
  const onPointerDown = (event: PointerEvent) => {
    pressStart = event.button === 0 && transformControls.axis === null ? { x: event.clientX, y: event.clientY } : null;
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = pressStart;
    pressStart = null;
    if (!content || !start || event.button !== 0) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    content.pick(raycaster.intersectObjects([...content.meshes], false).map((hit) => hit.object));
  };
  if (content) {
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
  }
  scheduler.start();

  function updateProjection(widthPx: number, heightPx: number, fov: number) {
    const aspect = widthPx / heightPx;
    perspectiveCamera.aspect = aspect;
    perspectiveCamera.fov = fov;
    perspectiveCamera.updateProjectionMatrix();

    const distance = camera.position.distanceTo(controls.target);
    const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(fov) * 0.5);
    orthographicCamera.left = -halfHeight * aspect;
    orthographicCamera.right = halfHeight * aspect;
    orthographicCamera.top = halfHeight;
    orthographicCamera.bottom = -halfHeight;
    orthographicCamera.updateProjectionMatrix();
  }

  function selectCamera(projection: CanvasViewportSettings["projection"], fov: number) {
    const next = projection === "orthographic" ? orthographicCamera : perspectiveCamera;
    if (next !== camera) {
      next.position.copy(camera.position);
      next.quaternion.copy(camera.quaternion);
      next.up.copy(camera.up);
      camera = next;
      controls.object = camera;
      transformControls.camera = camera;
    }
    const projectionWidth = performanceTarget?.[0] ?? Math.max(host.clientWidth, 1);
    const projectionHeight = performanceTarget?.[1] ?? Math.max(host.clientHeight, 1);
    updateProjection(projectionWidth, projectionHeight, fov);
    controls.update();
  }

  function updateSettings(settings: CanvasViewportSettings) {
    grid.visible = settings.showGrid;
    axes.visible = settings.showBones;
    for (const mesh of meshes) {
      const meshMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const meshMaterial of meshMaterials) {
        if (meshMaterial instanceof THREE.MeshStandardMaterial) {
          meshMaterial.wireframe = settings.displayMode === "wireframe";
        }
      }
    }
    transformControls.setMode(settings.manipulatorMode);
    transformControls.setSpace(settings.manipulatorOrientation);
    transformControls.setTranslationSnap(settings.snapEnabled ? 1 : null);
    transformControls.setRotationSnap(settings.snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    transformControls.setScaleSnap(settings.snapEnabled ? 0.1 : null);
    selectCamera(settings.projection, settings.fov);
    scheduler.invalidate();
  }

  function setViewPreset(preset: "front" | "right" | "top" | "perspective") {
    const current = cameraFromEye(camera.position, controls.target);
    const pose = {
      ...current,
      ...(preset === "front" ? { yaw: -Math.PI / 2, pitch: 0 } : {}),
      ...(preset === "right" ? { yaw: 0, pitch: 0 } : {}),
      ...(preset === "top" ? { yaw: -Math.PI / 2, pitch: CAMERA_PITCH_LIMIT } : {}),
      ...(preset === "perspective" ? { yaw: -0.6, pitch: 0.35 } : {}),
    };
    camera.position.copy(eyeFromCamera(pose));
    camera.lookAt(controls.target);
    controls.update();
    scheduler.invalidate();
  }

  const resizeObserver = new ResizeObserver(() => {
    const w = Math.max(host.clientWidth, 1);
    const h = Math.max(host.clientHeight, 1);
    updateProjection(performanceTarget?.[0] ?? w, performanceTarget?.[1] ?? h, perspectiveCamera.fov);
    if (!performanceTarget) renderer.setSize(w, h);
    scheduler.invalidate();
  });
  resizeObserver.observe(host);

  updateSettings(initialSettings);

  function dispose(): CameraState {
    const final = cameraFromEye(camera.position, controls.target);
    disposed = true;
    scheduler.dispose();
    resizeObserver.disconnect();
    controls.removeEventListener("change", renderOnControlChange);
    transformControls.removeEventListener("change", renderOnControlChange);
    transformControls.removeEventListener("dragging-changed", toggleOrbitWhileDragging);
    transformControls.removeEventListener("objectChange", commitGizmoTransform);
    unsubscribeContent?.();
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    transformControls.detach();
    transformControls.dispose();
    scene.remove(transformHelper);
    controls.dispose();
    material.dispose();
    cube.geometry.dispose();
    content?.dispose();
    grid.geometry.dispose();
    grid.material.dispose();
    axes.geometry.dispose();
    if (Array.isArray(axes.material)) {
      axes.material.forEach((material) => material.dispose());
    } else {
      axes.material.dispose();
    }
    renderer.dispose();
    if (renderer.domElement.parentNode === host) {
      host.removeChild(renderer.domElement);
    }
    return final;
  }

  return { dispose, updateSettings, setViewPreset };
}
