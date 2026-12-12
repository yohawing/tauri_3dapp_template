import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  TimelineEditor,
  type TimelineEditing,
  type TimelineEditorLabels,
  type TimelineHostEditing,
} from "@yohawing/timeline-editor";
import { createLocalPlaybackController } from "@yohawing/timeline-editor/core";
import "@yohawing/timeline-editor/styles.css";
import { Icon } from "../components/icons";
import { Button } from "../components/controls/Button";
import { Tooltip } from "../components/primitives";
import { BottomPanelTabs } from "../console/BottomPanelTabs";
import { boundedDiagnosticText, safeDiagnosticText } from "../console/contracts";
import { messagesFor, useT } from "../i18n";
import { createSelfTestTimerBag } from "../selfTestTimers";
import { isTimelineFrameRate, TIMELINE_FRAME_RATES, type TimelineFrameRate } from "../settings/model";
import { runtimeTimelineDataSource } from "../timeline/adapters/gltfProjectionDataSource";
import {
  overlapsHalfOpen,
  type ClipId,
  type RowId,
  type TimeRange,
  type TimelineClip,
  type TimelineDataSource,
  type TimelineItem,
  type TimelineItemEdit,
  type TimelineKey,
  type TimelineRow,
} from "../timeline/core/contracts";
import { timelineEditSessionFor, type LocalTimelineEditSession } from "../timeline/editing/editSession";
import { TimelineTrackActions } from "../timeline/TimelineTrackActions";
import {
  createTimelineSelectionGesture,
  selectedTimelineItem,
  selectedTimelineKeyIds,
  timelineItemRef,
  timelineKeyRef,
  timelineSelectionReducer,
} from "../timeline/selection";
import {
  indexTimelineSceneNodes,
  sceneNodeForTimelineRow,
  timelineRowIdsForNode,
} from "../timeline/sceneNodeRows";
import { selectSceneNode, useSceneProjection } from "../scene/adapters/sceneProjectionDataSource";
import {
  createTimelinePlaybackDispatcher,
  createTimelinePlaybackListener,
  getTimelinePlayback,
  reportTimelineEventPerformance,
  resolveTimelinePlaybackTarget,
  subscribeTimelinePlayback,
  timelineEventAges,
  timelineSequenceGap,
  createTimelinePlaybackCommandFlight,
  timelinePlaybackCommandResultMatchesFlight,
  shouldRollbackTimelinePlaybackCommand,
  type TimelinePlaybackCommand,
  type TimelinePlaybackCommandFlight,
  type TimelinePlaybackSnapshot,
} from "../timeline/playback";
import {
  acceptPlaybackSnapshot,
  createPlaybackConnectionState,
  type PlaybackConnectionState,
} from "../timeline/playbackState";
import {
  createTimelineEditorPlaybackController,
  stopTimelineEditorPlaybackController,
} from "../timeline/adapters/timelineEditorPlaybackController";
import "./Timeline.css";

export {
  visibleTimelineRowQuery,
  visibleTimelineTicks,
} from "@yohawing/timeline-editor/core";

const TIMELINE_FPS: TimelineFrameRate = 24;
/**
 * Initial track-list width: room for a label next to the row actions
 * (Mute, Solo, Add clip, "...": four 22px buttons). The user can still drag
 * the divider.
 */
export const TIMELINE_TREE_WIDTH = 260;
/** Length of a clip made with Add clip, in seconds. */
export const TIMELINE_NEW_CLIP_SECONDS = 1;
const TIMELINE_INITIAL_VIEW = { treeWidth: TIMELINE_TREE_WIDTH };
const NATIVE_PLAYBACK_EVENT_INTERVAL_MS = 250;
let timelineSelfTestHasRun = false;
let timelinePlaybackSelfTestHasRun = false;
const activeTimelineSelfTestCleanups = new Set<() => void>();

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function reportTimelineDiagnostic(level: "info" | "warn" | "error", message: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("tauri3d:diagnostic", {
      detail: { level, source: "timeline", message },
    }));
  } catch {
    // Diagnostics are best effort; playback state remains authoritative.
  }
}

/** Keep a rejected native transport command visible after optimistic rollback. */
function reportTimelinePlaybackCommandFailure(error: unknown): void {
  const message = `Native playback command failed; rolled back: ${boundedDiagnosticText(error)}`;
  try {
    console.warn("[Timeline]", message);
  } catch {
    // Embedding hosts may replace console methods with throwing shims.
  }
  reportTimelineDiagnostic("error", message);
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("tauri3d:console-toggle", { detail: { open: true } }));
  } catch {
    // Rollback already restored the native snapshot; diagnostics are best effort.
  }
}

function registerTimelineSelfTestCleanup(cleanup: () => void): () => void {
  activeTimelineSelfTestCleanups.add(cleanup);
  return () => activeTimelineSelfTestCleanups.delete(cleanup);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    activeTimelineSelfTestCleanups.forEach((cleanup) => cleanup());
    activeTimelineSelfTestCleanups.clear();
    timelineSelfTestHasRun = false;
    timelinePlaybackSelfTestHasRun = false;
  });
}

type TimelineMessages = ReturnType<typeof messagesFor<"timeline">>;

export function formatTimelinePlaybackStatus(
  connection: PlaybackConnectionState,
  isPlaying: boolean,
  t: TimelineMessages = messagesFor("timeline", "en"),
): string {
  switch (connection.kind) {
    case "browser-preview":
      return isPlaying ? t.previewPlaying : t.previewPaused;
    case "native-loading":
      return t.nativeConnecting;
    case "native-unavailable":
      return t.nativeUnavailable;
    case "native-available":
      return isPlaying ? t.nativePlaying : t.nativePaused;
  }
}

/**
 * The editor's user-visible strings from the `timeline` namespace. Every key
 * is supplied (`satisfies Required<...>`), so a label upstream adds fails the
 * type check instead of showing English in another locale.
 */
export function timelineEditorLabels(t: TimelineMessages): TimelineEditorLabels {
  return {
    editor: t.timelineEditor,
    title: t.timeline,
    transport: t.playbackControls,
    skipToStart: t.goToStart,
    previousFrame: t.previousFrame,
    play: t.play,
    pause: t.pause,
    playPause: t.playPause,
    nextFrame: t.nextFrame,
    skipToEnd: t.goToEnd,
    loop: t.loop,
    toggleLoop: t.toggleLoop,
    snap: t.snap,
    snapOn: t.snapOn,
    snapOff: t.snapOff,
    snapBypassHint: t.snapBypassHint,
    snapBypassHintUnity: t.snapBypassHintUnity,
    playbackRate: t.playbackRate,
    enterPlaybackRate: t.enterPlaybackRate,
    currentTime: t.currentTime,
    currentFrame: t.currentFrame,
    currentSeconds: t.currentSeconds,
    enterCurrentTime: t.enterCurrentTime,
    settings: t.timelineSettings,
    settingsControls: t.settingsControls,
    operationPreset: t.operationPreset,
    operationPresetName: t.operationPresetName,
    autoScroll: t.autoScroll,
    settingsDisplay: t.settingsDisplay,
    timeDisplay: t.timeDisplay,
    frames: t.frames,
    seconds: t.seconds,
    frameRate: t.frameRate,
    framesPerSecond: t.framesPerSecond,
    settingsPlayback: t.settingsPlayback,
    rangeStart: t.rangeStart,
    rangeEnd: t.rangeEnd,
    playbackStartTime: t.playbackStartTime,
    playbackEndTime: t.playbackEndTime,
    speed: t.speed,
    playbackSpeed: t.playbackSpeed,
    tracks: t.tracks,
    empty: t.empty,
    trackPanelWidth: t.trackPanelWidth,
    ungroupDropHint: t.ungroupDropHint,
    selectTarget: t.selectPlaybackTarget,
    selectRow: t.selectRow,
    expandGroup: t.expandGroup,
    collapseGroup: t.collapseGroup,
    expandRow: t.expandRow,
    collapseRow: t.collapseRow,
    trackName: t.trackName,
    renameHint: t.renameHint,
    muted: t.mutedBadge,
    locked: t.lockedBadge,
    seekTimeline: t.seekTimeline,
    timelineScrubber: t.timelineScrubber,
    loopRange: t.loopRange,
    loopRangeHint: t.loopRangeHint,
    clearLoopRange: t.clearLoopRange,
    playbackStart: t.playbackStart,
    playbackEnd: t.playbackEnd,
    playbackRangeStart: t.playbackRangeStart,
    playbackRangeEnd: t.playbackRangeEnd,
    playbackRangeHint: t.playbackRangeHint,
    viewRange: t.viewRange,
    viewRangeHint: t.viewRangeHint,
    clip: t.clip,
    clipDisabled: t.clipDisabled,
    trimClipStart: t.trimClipStart,
    trimClipEnd: t.trimClipEnd,
    audioWaveform: t.audioWaveform,
    event: t.event,
    eventPropertiesHint: t.eventPropertiesHint,
    toggleSidebar: t.toggleSidebar,
    closeSidebar: t.closeSidebar,
    resizeSidebar: t.resizeSidebar,
  } satisfies Required<TimelineEditorLabels>;
}

/**
 * Split the editor's tooltip text into label and shortcut. Toolbar tooltips
 * end in the active preset's key, e.g. `Play / Pause (Space)`.
 */
export function splitTimelineTooltip(content: string): { label: string; shortcut?: string } {
  const match = /^(.+?) \(([^()]+)\)$/.exec(content);
  return match ? { label: match[1], shortcut: match[2] } : { label: content };
}

/**
 * Editor tooltips drawn by the template's Tooltip primitive (its shared
 * TOOLTIP_DELAY_MS, mono shortcut) instead of the native `title`, whose OS
 * delay cannot be set. The editor removes the child's `title` first.
 */
function renderTimelineTooltip(content: string, child: ReactElement): ReactNode {
  const { label, shortcut } = splitTimelineTooltip(content);
  return <Tooltip content={label} shortcut={shortcut}>{child}</Tooltip>;
}

// Transport glyphs at the rail/transport size; play and pause are filled by
// the icon set. The labels stay on the buttons as aria-labels. Group
// disclosure uses the 12px chevrons, as the outliner does.
const TIMELINE_EDITOR_SLOTS = {
  playIcon: <Icon name="play" size={16} />,
  pauseIcon: <Icon name="pause" size={16} />,
  loopIcon: <Icon name="repeat" size={16} />,
  expandedIcon: <Icon name="chevron-down" size={12} />,
  collapsedIcon: <Icon name="chevron-right" size={12} />,
  tooltip: renderTimelineTooltip,
};

/** A press on the editor's Canvas area (where clips and keys are hit-tested). */
function isTimelineCanvasTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".timeline-editor__viewport") !== null;
}

/** Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y as timeline history steps. */
export function timelineHistoryShortcut(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
): "undo" | "redo" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !event.shiftKey) return "redo";
  return null;
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (
    target.isContentEditable ||
    target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") !== null
  );
}

/**
 * A Canvas item edit (markers, cues, event cues: clips are DOM-edited, see
 * `timelineEditing`) as session commands. Point items only move; a clip edit
 * is mapped too in case a clip ever falls back to the Canvas path.
 */
function commitCanvasItemEdit(session: LocalTimelineEditSession, edit: TimelineItemEdit): void {
  const { item, next } = edit;
  if (item.kind !== "clip" || next.kind !== "clip") {
    if (item.kind !== "clip" && next.kind !== "clip") {
      session.dispatch({ type: "moveItems", itemIds: [item.id], delta: next.time - item.time });
    }
    return;
  }
  if (edit.mode === "move") {
    session.dispatch({ type: "moveItems", itemIds: [item.id], delta: next.range.start - item.range.start });
  } else {
    const edge = edit.mode === "resize-start" ? "start" : "end";
    session.dispatch({ type: "trimClip", clipId: item.id, edge, time: next.range[edge] });
  }
}

/**
 * Where Add clip puts a new clip on a row whose clips cover `occupied`
 * (clips on a row never overlap; touching is fine):
 *
 * 1. TIMELINE_NEW_CLIP_SECONDS from the playhead, shifted left so it ends
 *    inside the range, and cut to the range when the range is shorter.
 * 2. If that is taken, the earliest gap at or after that start that holds a
 *    full-length clip before the range end.
 * 3. Otherwise right after the row's last clip, even past the range end.
 */
export function newClipRange(time: number, range: TimeRange, occupied: readonly TimeRange[] = []): TimeRange {
  const latestStart = Math.max(range.start, range.end - TIMELINE_NEW_CLIP_SECONDS);
  const start = Math.min(Math.max(Number.isFinite(time) ? time : range.start, range.start), latestStart);
  const isFree = (candidate: TimeRange) => !occupied.some((clip) => overlapsHalfOpen(candidate, clip));
  const atPlayhead = { start, end: Math.min(start + TIMELINE_NEW_CLIP_SECONDS, range.end) };
  if (isFree(atPlayhead)) return atPlayhead;
  // A gap starts where a clip ends.
  const gapStarts = occupied.map((clip) => clip.end).filter((end) => end >= start).sort((a, b) => a - b);
  for (const gapStart of gapStarts) {
    const candidate = { start: gapStart, end: gapStart + TIMELINE_NEW_CLIP_SECONDS };
    if (candidate.end <= range.end && isFree(candidate)) return candidate;
  }
  const lastEnd = Math.max(...occupied.map((clip) => clip.end));
  return { start: lastEnd, end: lastEnd + TIMELINE_NEW_CLIP_SECONDS };
}

function allRows(dataSource: TimelineDataSource): readonly TimelineRow[] {
  return dataSource.getRows({ start: 0, count: dataSource.getRowCount() });
}

function findClip(dataSource: TimelineDataSource, id: ClipId): TimelineClip | undefined {
  const rows = dataSource.getRows({ start: 0, count: dataSource.getRowCount() });
  return dataSource
    .getItems({ rowIds: rows.map((row) => row.id), range: { start: -Number.MAX_VALUE, end: Number.MAX_VALUE } })
    .find((item): item is TimelineClip => item.kind === "clip" && item.id === id);
}

export interface TimelineProps {
  dataSource?: TimelineDataSource;
  variant?: "compact" | "full";
  /** Grid, snapping and frame-stepping unit (Settings.timeline.frameRate). */
  frameRate?: TimelineFrameRate;
  /**
   * Picks a frame rate from the editor's settings popover. Without it the
   * popover shows the rate read-only.
   */
  onFrameRateChange?(frameRate: TimelineFrameRate): void;
  displayMode?: "frames" | "seconds";
}

export function Timeline({
  dataSource = runtimeTimelineDataSource,
  variant = "compact",
  frameRate = TIMELINE_FPS,
  onFrameRateChange,
  displayMode = "frames",
}: TimelineProps) {
  // Edits are browser-local for now: the session lays them over the
  // read-only projection (native glTF or catalog fixture) and serves the
  // result to the editor. They do not reach native 3D playback yet. The
  // session lives per data source, not per mount: dockview unmounts the panel
  // while its tab is hidden, and the edits and undo history must survive that.
  const session = timelineEditSessionFor(dataSource);
  const editDataSource = session.dataSource;
  const revision = useSyncExternalStore(
    session.subscribe,
    session.getRevision,
    session.getRevision,
  );
  const t = useT("timeline");
  const labels = useMemo(() => timelineEditorLabels(t), [t]);
  const runtime = hasTauriRuntime();
  const [playbackConnection, setPlaybackConnection] = useState<PlaybackConnectionState>(() =>
    createPlaybackConnectionState(runtime),
  );
  const playbackConnectionRef = useRef<PlaybackConnectionState>(playbackConnection);
  const nativePlaybackRef = useRef<TimelinePlaybackSnapshot | null>(null);
  const acceptedPlaybackRef = useRef<TimelinePlaybackSnapshot | null>(null);
  const acceptedPlaybackGenerationRef = useRef(0);
  const playbackFlightIdRef = useRef(0);
  const playbackFlightRef = useRef<TimelinePlaybackCommandFlight | null>(null);
  const lastCommandResultSequenceRef = useRef(0);
  const nativePlaybackEpochRef = useRef(0);
  const playbackDispatcherRef = useRef<ReturnType<typeof createTimelinePlaybackDispatcher> | null>(null);
  const playbackListenersRef = useRef(new Set<() => void>());

  const notifyPlaybackListeners = useCallback(() => {
    playbackListenersRef.current.forEach((listener) => {
      try {
        listener();
      } catch (error) {
        console.warn("[Timeline] package playback subscriber failed", error);
      }
    });
  }, []);
  const dispatchPlayback = useCallback((command: TimelinePlaybackCommand, epoch: number, requestId?: number) => {
    const dispatcher = playbackDispatcherRef.current ?? createTimelinePlaybackDispatcher();
    playbackDispatcherRef.current = dispatcher;
    return dispatcher.dispatch(command, epoch, requestId);
  }, []);

  useEffect(() => () => {
    playbackDispatcherRef.current?.dispose();
    playbackDispatcherRef.current = null;
  }, []);

  const dispatchNativeCommand = useCallback(async (command: TimelinePlaybackCommand, epoch: number) => {
    const currentPlayback = nativePlaybackRef.current;
    if (!currentPlayback?.available || !currentPlayback.instanceId || currentPlayback.clipIndex === null) {
      throw new Error("Native Timeline playback is unavailable");
    }
    if (currentPlayback.epoch !== epoch) throw new Error("Native Timeline playback command is stale");
    const rollbackSnapshot = acceptedPlaybackRef.current ?? currentPlayback;
    const flight = createTimelinePlaybackCommandFlight(
      ++playbackFlightIdRef.current,
      acceptedPlaybackGenerationRef.current,
      command,
      epoch,
      rollbackSnapshot,
    );
    playbackFlightRef.current = flight;
    try {
      await dispatchPlayback(command, epoch, flight.requestId);
    } catch (error) {
      if (shouldRollbackTimelinePlaybackCommand(
        flight,
        playbackFlightRef.current,
        acceptedPlaybackGenerationRef.current,
        acceptedPlaybackRef.current,
      )) {
        playbackFlightRef.current = null;
        nativePlaybackRef.current = flight.rollbackSnapshot;
        notifyPlaybackListeners();
        reportTimelinePlaybackCommandFailure(error);
      }
      throw error;
    }
  }, [dispatchPlayback, notifyPlaybackListeners]);

  useEffect(() => {
    if (!runtime) return;
    let disposed = false;
    const deliveryAges: number[] = [];
    const sampleToEmitAges: number[] = [];
    const emitToListenerAges: number[] = [];
    const eventIntervals: number[] = [];
    let previousReceivedAt: number | undefined;
    let previousEventSequence: number | undefined;
    let previousSnapshotRevision: number | undefined;
    let eventSequenceGaps = 0;
    let revisionGaps = 0;
    const measurementStartedAt = performance.now();
    const sampleTarget = import.meta.env.VITE_TIMELINE_PLAYBACK_SYNC_SELF_TEST ? 100 : 0;
    const markNativeUnavailable = (error: unknown) => {
      if (disposed) return;
      reportTimelineDiagnostic("error", `Native Timeline playback unavailable: ${safeDiagnosticText(error)}`);
      const current = playbackConnectionRef.current;
      const latestRevision = current.kind === "native-loading" || current.kind === "native-unavailable"
        ? current.latestRevision
        : current.kind === "native-available" ? current.latestRevision : 0;
      const next: PlaybackConnectionState = {
        kind: "native-unavailable",
        latestEpoch: Math.max(1, nativePlaybackEpochRef.current),
        latestRevision,
      };
      playbackConnectionRef.current = next;
      nativePlaybackRef.current = null;
      setPlaybackConnection(next);
      notifyPlaybackListeners();
    };

    const applySnapshot = (snapshot: TimelinePlaybackSnapshot, measure: boolean) => {
      if (disposed || snapshot.epoch < nativePlaybackEpochRef.current) return;
      nativePlaybackEpochRef.current = snapshot.epoch;
      const measureEvent = measure && sampleTarget > 0 && deliveryAges.length < sampleTarget;
      if (measureEvent) {
        eventSequenceGaps += timelineSequenceGap(previousEventSequence, snapshot.eventSequence);
        previousEventSequence = snapshot.eventSequence;
      }
      const currentConnection = playbackConnectionRef.current;
      const acceptance = acceptPlaybackSnapshot(currentConnection, snapshot);
      if (!acceptance.accepted) return;
      const currentAcceptedGeneration = acceptedPlaybackGenerationRef.current;
      const currentFlight = playbackFlightRef.current;
      const freshResults = snapshot.commandResults.filter(
        (result) => result.sequence > lastCommandResultSequenceRef.current,
      );
      if (snapshot.commandResults.length > 0) {
        lastCommandResultSequenceRef.current = Math.max(
          lastCommandResultSequenceRef.current,
          snapshot.commandResults[snapshot.commandResults.length - 1].sequence,
        );
      }
      const rejectedFlight = currentFlight && freshResults.find(
        (result) => !result.applied && timelinePlaybackCommandResultMatchesFlight(
          result,
          currentFlight,
          currentAcceptedGeneration,
        ),
      );
      acceptedPlaybackGenerationRef.current += 1;
      acceptedPlaybackRef.current = snapshot.available ? snapshot : null;
      playbackFlightRef.current = null;
      nativePlaybackRef.current = snapshot.available ? snapshot : null;
      const nextConnection = acceptance.state;
      playbackConnectionRef.current = nextConnection;
      setPlaybackConnection(nextConnection);

      if (rejectedFlight && currentFlight && snapshot.available && currentFlight.rollbackSnapshot.available) {
        nativePlaybackRef.current = {
          ...currentFlight.rollbackSnapshot,
          commandResults: snapshot.commandResults,
        };
        reportTimelinePlaybackCommandFailure(rejectedFlight.error ?? "unknown error");
      }
      notifyPlaybackListeners();

      if (!measureEvent) return;
      const receivedAt = performance.now();
      const ages = timelineEventAges(snapshot);
      deliveryAges.push(ages.totalDeliveryAgeMs);
      sampleToEmitAges.push(ages.sampleToEmitAgeMs);
      emitToListenerAges.push(ages.emitToListenerAgeMs);
      revisionGaps += timelineSequenceGap(previousSnapshotRevision, snapshot.revision);
      previousSnapshotRevision = snapshot.revision;
      if (previousReceivedAt !== undefined) eventIntervals.push(receivedAt - previousReceivedAt);
      previousReceivedAt = receivedAt;
      if (deliveryAges.length !== sampleTarget) return;
      const orderedAges = [...deliveryAges].sort((left, right) => left - right);
      const p95Index = Math.min(orderedAges.length - 1, Math.ceil(orderedAges.length * 0.95) - 1);
      const ageSum = orderedAges.reduce((total, age) => total + age, 0);
      const orderedSampleToEmitAges = [...sampleToEmitAges].sort((left, right) => left - right);
      const orderedEmitToListenerAges = [...emitToListenerAges].sort((left, right) => left - right);
      const sampleToEmitSum = orderedSampleToEmitAges.reduce((total, age) => total + age, 0);
      const emitToListenerSum = orderedEmitToListenerAges.reduce((total, age) => total + age, 0);
      const intervalSum = eventIntervals.reduce((total, interval) => total + interval, 0);
      void reportTimelineEventPerformance({
        source: "timeline-event",
        sampleCount: orderedAges.length,
        targetIntervalMs: NATIVE_PLAYBACK_EVENT_INTERVAL_MS,
        elapsedMs: performance.now() - measurementStartedAt,
        averageDeliveryAgeMs: ageSum / orderedAges.length,
        p95DeliveryAgeMs: orderedAges[p95Index],
        maxDeliveryAgeMs: orderedAges[orderedAges.length - 1],
        averageSampleToEmitAgeMs: sampleToEmitSum / orderedSampleToEmitAges.length,
        p95SampleToEmitAgeMs: orderedSampleToEmitAges[p95Index],
        maxSampleToEmitAgeMs: orderedSampleToEmitAges[orderedSampleToEmitAges.length - 1],
        averageEmitToListenerAgeMs: emitToListenerSum / orderedEmitToListenerAges.length,
        p95EmitToListenerAgeMs: orderedEmitToListenerAges[p95Index],
        maxEmitToListenerAgeMs: orderedEmitToListenerAges[orderedEmitToListenerAges.length - 1],
        eventSequenceGaps,
        revisionGaps,
        averageEventIntervalMs: intervalSum / eventIntervals.length,
        maxEventIntervalMs: Math.max(...eventIntervals),
      }).catch((error) => {
        if (!disposed) console.warn("[Timeline] failed to report event performance", error);
      });
    };

    const listener = createTimelinePlaybackListener(
      subscribeTimelinePlayback,
      (snapshot) => applySnapshot(snapshot, true),
      markNativeUnavailable,
    );
    void listener.ready
      .then((stopListening) => {
        if (!stopListening || disposed) return null;
        return getTimelinePlayback();
      })
      .then((snapshot) => {
        if (!snapshot || disposed) return;
        applySnapshot(snapshot, false);
      })
      .catch((error) => {
        markNativeUnavailable(error);
      });
    return () => {
      disposed = true;
      listener.dispose();
    };
  }, [notifyPlaybackListeners, runtime]);

  const localDuration = useMemo(() => {
    const range = editDataSource.getRange();
    return Math.max(1, Number.isFinite(range.end) ? range.end : 1);
  }, [editDataSource, revision]);
  const controllerDuration = runtime ? null : localDuration;
  const playbackController = useMemo(() => {
    if (runtime) {
      return createTimelineEditorPlaybackController({
        getSnapshot: () => nativePlaybackRef.current,
        subscribe: (listener) => {
          playbackListenersRef.current.add(listener);
          return () => playbackListenersRef.current.delete(listener);
        },
        dispatch: dispatchNativeCommand,
      });
    }
    return createLocalPlaybackController(controllerDuration ?? 1);
  }, [controllerDuration, dispatchNativeCommand, runtime]);

  useEffect(() => {
    if (runtime) return;
    return () => stopTimelineEditorPlaybackController(playbackController);
  }, [playbackController, runtime]);

  const playbackSnapshot = useSyncExternalStore(
    playbackController.subscribe,
    playbackController.getSnapshot,
    playbackController.getSnapshot,
  );
  const nativePlayback = playbackConnection.kind === "native-available" ? playbackConnection.snapshot : null;
  const playbackStatus = formatTimelinePlaybackStatus(playbackConnection, playbackSnapshot.playing, t);

  useEffect(() => {
    if (!import.meta.env.DEV || timelineSelfTestHasRun || !import.meta.env.VITE_TIMELINE_SELF_TEST) return;
    timelineSelfTestHasRun = true;
    let completed = false;
    const timers = createSelfTestTimerBag();
    timers.schedule(() => {
      const viewport = document.querySelector<HTMLElement>(".timeline-editor__viewport");
      if (!viewport) {
        timelineSelfTestHasRun = false;
        return;
      }
      viewport.scrollLeft = 1800;
      viewport.scrollTop = 680;
      viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
      completed = true;
    }, 4000);
    const unregister = registerTimelineSelfTestCleanup(() => {
      timers.cancel();
      if (!completed) timelineSelfTestHasRun = false;
    });
    return () => {
      unregister();
      timers.cancel();
      if (!completed) timelineSelfTestHasRun = false;
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV || timelinePlaybackSelfTestHasRun || !import.meta.env.VITE_TIMELINE_PLAYBACK_SELF_TEST) return;
    if (!nativePlayback?.available || !nativePlayback.instanceId || nativePlayback.clipIndex === null) return;
    timelinePlaybackSelfTestHasRun = true;
    const timers = createSelfTestTimerBag();
    let completed = false;
    const target = resolveTimelinePlaybackTarget(null, nativePlayback);
    if (!target) {
      timelinePlaybackSelfTestHasRun = false;
      timers.cancel();
      return;
    }
    const unregister = registerTimelineSelfTestCleanup(() => {
      timers.cancel();
      if (!completed) timelinePlaybackSelfTestHasRun = false;
    });
    void (async () => {
      try {
        if (timers.isCancelled()) return;
        await dispatchPlayback({ type: "pause", ...target }, nativePlayback.epoch);
        if (!(await timers.delay(150))) return;
        const pausedA = await getTimelinePlayback();
        if (!(await timers.delay(250))) return;
        const pausedB = await getTimelinePlayback();
        const seekTime = nativePlayback.duration * 0.5;
        if (timers.isCancelled()) return;
        await dispatchPlayback({ type: "seek", ...target, time: seekTime }, nativePlayback.epoch);
        if (!(await timers.delay(150))) return;
        const sought = await getTimelinePlayback();
        if (timers.isCancelled()) return;
        await dispatchPlayback({ type: "play", ...target }, nativePlayback.epoch);
        if (!(await timers.delay(300))) return;
        const resumed = await getTimelinePlayback();
        if (timers.isCancelled()) return;
        await dispatchPlayback({ type: "pause", ...target }, nativePlayback.epoch);
        if (!(await timers.delay(150))) return;
        const final = await getTimelinePlayback();
        if (timers.isCancelled()) return;
        const passed =
          !pausedA.playing && !pausedB.playing && Math.abs(pausedB.time - pausedA.time) < 0.02 &&
          !sought.playing && Math.abs(sought.time - seekTime) < 0.05 && resumed.playing &&
          resumed.time > sought.time + 0.1 && !final.playing && final.time >= resumed.time;
        reportTimelineDiagnostic(
          passed ? "info" : "error",
          `${passed ? "PASS" : "FAIL"} Native Timeline pause/seek/play self-test: ${final.time.toFixed(2)}s`,
        );
        completed = true;
      } catch (error) {
        if (!timers.isCancelled()) reportTimelineDiagnostic("error", `FAIL Native Timeline playback self-test: ${safeDiagnosticText(error)}`);
      }
    })();
    return () => {
      unregister();
      timers.cancel();
      if (!completed) timelinePlaybackSelfTestHasRun = false;
    };
  }, [dispatchPlayback, nativePlayback?.available, nativePlayback?.clipIndex, nativePlayback?.epoch, nativePlayback?.instanceId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, select, textarea, [contenteditable=true]")) return;
      if (!runtime || !playbackSnapshot.available || !nativePlaybackRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      const snapshot = nativePlaybackRef.current;
      const targetRef = resolveTimelinePlaybackTarget(null, snapshot);
      if (!targetRef) return;
      void dispatchNativeCommand(
        playbackSnapshot.playing ? { type: "pause", ...targetRef } : { type: "play", ...targetRef },
        snapshot.epoch,
      ).catch(() => undefined);
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [dispatchNativeCommand, playbackSnapshot.available, playbackSnapshot.playing, runtime]);

  // Items and keys share one single selection (see timeline/selection.ts).
  const [selection, dispatchSelection] = useReducer(timelineSelectionReducer, null);
  const selectedItem = selectedTimelineItem(selection);
  const selectedKeyIds = selectedTimelineKeyIds(selection);
  const selectionGesture = useMemo(() => createTimelineSelectionGesture(dispatchSelection), []);
  // A different projection has different items; drop a selection into the old one.
  useEffect(() => dispatchSelection({ type: "clear" }), [dataSource]);
  // Both editing forms at once: clips are DOM-edited (move, trim, Delete,
  // undo keys) through the TimelineEditing fields, while markers and cues
  // stay on the Canvas and move through the generic onSelect / onCommit.
  // The editor skips Canvas painting and hit-testing for any clip that
  // canEditClip accepts, so the two paths never claim the same item.
  const selectedRef = useRef(selection);
  selectedRef.current = selection;
  const timelineEditing = useMemo((): TimelineEditing & TimelineHostEditing => ({
    selectedClipId: selectedItem?.kind === "clip" ? selectedItem.id as ClipId : null,
    canEditClip: () => true,
    canDropFiles: () => false,
    onSelectClip: (id: ClipId | null) => {
      if (id) selectionGesture.select({ id, kind: "clip" });
      else dispatchSelection({ type: "clear" });
    },
    onMoveClip: (id: ClipId, _rowId: string, start: number) => {
      const clip = findClip(editDataSource, id);
      if (clip) session.dispatch({ type: "moveItems", itemIds: [id], delta: start - clip.range.start });
    },
    onResizeClip: (id: ClipId, range: TimeRange) => {
      const clip = findClip(editDataSource, id);
      if (!clip) return;
      if (range.start !== clip.range.start) session.dispatch({ type: "trimClip", clipId: id, edge: "start", time: range.start });
      if (range.end !== clip.range.end) session.dispatch({ type: "trimClip", clipId: id, edge: "end", time: range.end });
    },
    onDropFiles: () => undefined,
    onDelete: () => {
      const current = selectedRef.current;
      if (!current || current.kind === "key") return;
      if (session.dispatch({ type: "deleteItems", itemIds: [current.id] })) dispatchSelection({ type: "clear" });
    },
    onUndo: () => session.undo(),
    onRedo: () => session.redo(),
    onSelect: (item: TimelineItem) => selectionGesture.select(timelineItemRef(item)),
    onCommit: (edit: TimelineItemEdit) => commitCanvasItemEdit(session, edit),
  }), [editDataSource, selectedItem?.id, selectedItem?.kind, selectionGesture, session]);
  // A key click (no seek) selects the key; Escape reports null and clears,
  // like the host's own Escape below. `additive` is ignored: single selection.
  const onSelectKey = useCallback((key: TimelineKey | null) => {
    if (key) selectionGesture.select(timelineKeyRef(key));
    else dispatchSelection({ type: "clear" });
  }, [selectionGesture]);

  // Rows <-> scene nodes. The scene store's selectedNodeId is the only row
  // selection: the highlighted rows are derived from it, and a row press
  // selects the row's node there (Outliner, Inspector and Canvas follow).
  const sceneSelectedNodeId = useSceneProjection().selectedNodeId;
  const sceneNodeIndex = useMemo(() => indexTimelineSceneNodes(editDataSource), [editDataSource, revision]);
  const bindsSceneNodes = sceneNodeIndex.rowToNode.size > 0;
  const selectedRowIds = timelineRowIdsForNode(sceneNodeIndex, sceneSelectedNodeId);
  // The scene store is single-select and has no "clear", so `additive` is
  // ignored and a press on a row without a node (or on empty track-list
  // space) leaves the scene selection as it is.
  const onSelectRow = useCallback((rowId: string | null) => {
    const nodeId = sceneNodeForTimelineRow(sceneNodeIndex, rowId);
    if (nodeId !== null) selectSceneNode(nodeId);
  }, [sceneNodeIndex]);
  const onSelectionPointerDownCapture = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    selectionGesture.pointerDownCapture(event.pointerId, isTimelineCanvasTarget(event.target));
  }, [selectionGesture]);
  const onSelectionPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    selectionGesture.pointerDownBubble(event.pointerId);
  }, [selectionGesture]);
  // The editor's convention: Esc cancels a drag and clears the selection.
  const onSelectionKeyDown = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !isTimelineCanvasTarget(event.target)) return;
    dispatchSelection({ type: "clear" });
  }, []);
  // Undo / redo anywhere inside the timeline (rows, toolbar, Canvas) is the
  // timeline's. Taken in the capture phase so the editor's own handler does
  // not step a second time, and stopped so App's window shortcut listener
  // (scene-transform undo) never sees it. Text fields keep native undo.
  const onHistoryKeyDownCapture = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    const step = timelineHistoryShortcut(event);
    if (!step || isTextEntryTarget(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    if (step === "undo") session.undo();
    else session.redo();
  }, [session]);

  const trackActionLabels = useMemo(() => ({
    mute: t.trackMute,
    solo: t.trackSolo,
    addClip: t.addClip,
    trackOptions: t.trackOptions,
    rename: t.renameTrack,
    deleteTrack: t.deleteTrack,
    muteRow: t.muteRow,
    soloRow: t.soloRow,
    addClipToRow: t.addClipToRow,
    rowOptions: t.rowOptions,
  }), [t]);
  const hostRef = useRef<HTMLElement>(null);
  // Add track appends the row at the end of a virtualised list, usually
  // below the fold of a short bottom panel: without a scroll the new row is
  // not even in the DOM. After the commit that adds it, scroll the rows
  // viewport to the end; the editor's own scroll handler then renders it.
  const revealLastRowRef = useRef(false);
  useLayoutEffect(() => {
    if (!revealLastRowRef.current) return;
    revealLastRowRef.current = false;
    const viewport = hostRef.current?.querySelector<HTMLElement>(".timeline-editor__viewport");
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [revision]);
  const onAddTrack = useCallback(() => {
    const labelsInUse = new Set(allRows(editDataSource).map((row) => row.label));
    const id = session.nextLocalId("local-track");
    let index = 1;
    while (labelsInUse.has(t.newTrackLabel(index))) index += 1;
    if (session.dispatch({ type: "addTrack", track: { id, label: t.newTrackLabel(index) } })) {
      revealLastRowRef.current = true;
    }
  }, [editDataSource, session, t]);
  const onAddClip = useCallback((rowId: string) => {
    const occupied = editDataSource
      .getItems({ rowIds: [rowId as RowId], range: { start: -Number.MAX_VALUE, end: Number.MAX_VALUE } })
      .flatMap((item) => item.kind === "clip" && item.rowId === rowId ? [item.range] : []);
    const range = newClipRange(playbackController.getSnapshot().time, editDataSource.getRange(), occupied);
    const id = session.nextLocalId("local-clip");
    session.dispatch({ type: "addClip", clip: { id, rowId, label: t.newClipLabel, range } });
  }, [editDataSource, playbackController, session, t]);
  // The editor's popover lists the same rates as the settings dialog and
  // writes back through the same setting, so the two always agree.
  const frameRateOptions = useMemo(
    () => TIMELINE_FRAME_RATES.map((rate) => ({ value: String(rate), label: t.framesPerSecond(rate) })),
    [t],
  );
  const onEditorFrameRateChange = useCallback((value: string) => {
    const rate = Number(value);
    if (isTimelineFrameRate(rate)) onFrameRateChange?.(rate);
  }, [onFrameRateChange]);
  const onRenameRow = useCallback((rowId: string, label: string) => {
    session.dispatch({ type: "renameTrack", trackId: rowId, label });
  }, [session]);
  // Rename from the "..." menu reuses the editor's inline rename (a
  // double-click on the row label with onRenameRow set) instead of a second
  // rename UI. It waits two frames: the menu closes and Base UI returns focus
  // to its trigger first, which would otherwise blur (and end) the field.
  const onStartRename = useCallback((rowId: string) => {
    const begin = () => {
      const row = [...(hostRef.current?.querySelectorAll<HTMLElement>(".timeline-editor__row") ?? [])]
        .find((element) => element.dataset.rowId === rowId);
      row?.querySelector(".timeline-editor__row-label")
        ?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    };
    requestAnimationFrame(() => requestAnimationFrame(begin));
  }, []);
  // Delete from the "..." menu removes the menu's trigger with its row, so
  // the menu's focus return lands on <body> and the next Ctrl+Z would reach
  // the scene's undo instead of the timeline's. Once the menu has closed (the
  // same two frames as onStartRename), put focus back on the Canvas viewport
  // unless the user has already moved it somewhere.
  const onDeleteTrack = useCallback((rowId: string) => {
    if (!session.dispatch({ type: "removeTrack", trackId: rowId })) return;
    const refocus = () => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      hostRef.current?.querySelector<HTMLElement>(".timeline-editor__viewport")?.focus({ preventScroll: true });
    };
    requestAnimationFrame(() => requestAnimationFrame(refocus));
  }, [session]);
  const onToggleMute = useCallback((rowId: string) => {
    session.dispatch({ type: "setTrackMuted", trackId: rowId, muted: !session.trackState(rowId).muted });
  }, [session]);
  const onToggleSolo = useCallback((rowId: string) => {
    session.dispatch({ type: "setTrackSolo", trackId: rowId, solo: !session.trackState(rowId).solo });
  }, [session]);
  // Rebuilt on every session revision so the rows show the current flags.
  const slots = useMemo(() => ({
    ...TIMELINE_EDITOR_SLOTS,
    rowActions: (row: TimelineRow) => (
      <TimelineTrackActions
        row={row}
        state={session.trackState(row.id)}
        labels={trackActionLabels}
        onToggleMute={onToggleMute}
        onToggleSolo={onToggleSolo}
        onAddClip={onAddClip}
        onRename={onStartRename}
        onDelete={onDeleteTrack}
      />
    ),
    tracksHeaderEnd: (
      <Tooltip content={t.addTrack}>
        <Button size="sm" iconOnly icon="plus" aria-label={t.addTrack} onClick={onAddTrack} />
      </Tooltip>
    ),
  }), [onAddClip, onAddTrack, onDeleteTrack, onStartRename, onToggleMute, onToggleSolo, revision, session, t, trackActionLabels]);

  const onDiagnostic = useCallback((diagnostic: { level: "info" | "warning" | "error"; message: string; error?: unknown }) => {
    const level = diagnostic.level === "warning" ? "warn" : diagnostic.level;
    const message = diagnostic.error
      ? `${diagnostic.message}: ${boundedDiagnosticText(diagnostic.error)}`
      : diagnostic.message;
    reportTimelineDiagnostic(level, message);
  }, []);

  const onPerformanceSummary = useCallback((summary: unknown) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("tauri3d:timeline-performance", {
      detail: { source: "timeline", summary },
    }));
  }, []);

  return (
    <section
      ref={hostRef}
      className="timeline-host"
      aria-label={t.timelinePlayback}
      // Native playback takes play / pause / seek / setLooping only. The
      // adapter stylesheet hides the editor's rate and loop-range controls
      // under this attribute, so they never send a command Rust rejects.
      data-playback={runtime ? "native" : "preview"}
      onPointerDownCapture={onSelectionPointerDownCapture}
      onPointerDown={onSelectionPointerDown}
      onKeyDown={onSelectionKeyDown}
      onKeyDownCapture={onHistoryKeyDownCapture}
    >
      <span className="timeline-host__status" role="status" aria-live="polite" aria-atomic="true">
        {playbackStatus}
      </span>
      <BottomPanelTabs active="timeline" />
      <TimelineEditor
        dataSource={editDataSource}
        playbackController={playbackController}
        frameRate={frameRate}
        frameRateOptions={onFrameRateChange ? frameRateOptions : undefined}
        frameRateValue={String(frameRate)}
        onFrameRateChange={onFrameRateChange ? onEditorFrameRateChange : undefined}
        displayMode={displayMode}
        variant={variant}
        onDiagnostic={onDiagnostic}
        onPerformanceSummary={onPerformanceSummary}
        labels={labels}
        slots={slots}
        initialViewState={TIMELINE_INITIAL_VIEW}
        onRenameRow={onRenameRow}
        // Track colour is a 2px strip, never a fill: clips are layer-3 with
        // the colour on their top edge, markers and cues ink-2 (see the
        // adapter stylesheet).
        itemAppearance="neutral"
        // Host-owned selection: the editor draws `selectedItem` mint and
        // reports presses through `editing.onSelect` / `onSelectClip`; edits
        // go to the local session (see timelineEditing).
        selectedItem={selectedItem}
        editing={timelineEditing}
        selectedKeyIds={selectedKeyIds}
        onSelectKey={onSelectKey}
        // Only a projection whose rows bind scene nodes hands the row
        // highlight to the host; otherwise (native glTF rows) the editor keeps
        // its playback-target highlight.
        selectedRowIds={bindsSceneNodes ? selectedRowIds : undefined}
        onSelectRow={bindsSceneNodes ? onSelectRow : undefined}
        // The editor's own title would sit inline at the start of its
        // toolbar, sharing the row with the transport. The bottom panel's
        // tab strip above (BottomPanelTabs) is the panel's title instead, so
        // the tabs keep their own row in both the Timeline and Console views.
        // Canvas colours and fonts need no locale key: the editor repaints
        // when `lang` on <html> or a stylesheet changes.
        showTitle={false}
      />
    </section>
  );
}
