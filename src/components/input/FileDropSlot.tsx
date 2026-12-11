import {
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button } from "../controls/Button";
import { ProgressBar } from "../feedback/Progress";
import { Icon } from "../icons";
import "./FileDropSlot.css";

export type FileDropSlotState =
  | { kind: "empty" }
  | { kind: "loading"; progress?: number; stage?: string }
  | { kind: "loaded"; fileName: string; detail?: ReactNode }
  | { kind: "error"; message: string };

export interface FileDropSlotLabels {
  /** Accessible name of the clear (×) button. */
  clear: string;
  /** Text of the empty drop zone, e.g. "Drop a file here". Also the
   *  accessible name of the error zone, which browses the same way. */
  dropHere: string;
}

export interface FileDropSlotProps {
  /** The slot's name, e.g. "Source". */
  label: ReactNode;
  /** Accepted formats, e.g. "FBX, glTF, BVH". The empty and error zones
   *  show it under their text; loading and loaded do not show it. */
  hint?: ReactNode;
  /** `accept` of the hidden file input. */
  accept?: string;
  multiple?: boolean;
  state: FileDropSlotState;
  onFiles: (files: File[]) => void;
  /** Replaces the file input, e.g. a Tauri native dialog. */
  onBrowse?: () => void;
  /** Shows the clear (×) button in the loaded state. */
  onClear?: () => void;
  labels: FileDropSlotLabels;
  className?: string;
  /** Design-catalog specimens only: draw the drag-over state without a drag. */
  previewState?: "dragover";
}

/** Interactive descendants whose clicks are their own, not "browse". */
const OWN_CLICK = "button, input, select, textarea, a, [role='combobox'], [role='button']:not(.file-drop-slot__zone)";

/**
 * A file slot card. Every state shows one thing and nothing else; the label
 * is kept for screen readers only (the caller places the slot where its role
 * is clear):
 * - empty: a dashed drop zone with the drop text and the accepted formats;
 *   the whole slot opens the file browser on click, Enter or Space;
 * - loading: the ProgressBar with its stage;
 * - loaded: the file name over one quiet detail line, and a ghost clear (×);
 * - error: the empty zone again, dashed in the error colour, holding the
 *   message and the formats. It browses and takes drops like the empty zone,
 *   so there is no separate Browse button.
 * A sample picker or similar belongs outside the slot.
 * Dragging files over it draws the drop-target rule: layer-3 face, 1px solid
 * ink-3 border. All text comes in through props.
 */
export function FileDropSlot({
  label,
  hint,
  accept,
  multiple = false,
  state,
  onFiles,
  onBrowse,
  onClear,
  labels,
  className,
  previewState,
}: FileDropSlotProps) {
  const labelId = useId();
  const hintId = useId();
  const messageId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const acceptsDrop = state.kind !== "loading";

  const browse = () => {
    if (onBrowse) onBrowse();
    else inputRef.current?.click();
  };

  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!acceptsDrop || !hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragOver(true);
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!acceptsDrop || !hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    dragDepth.current = 0;
    setDragOver(false);
    if (!acceptsDrop) return;
    event.preventDefault();
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
  };

  const onCardClick = (event: MouseEvent<HTMLDivElement>) => {
    if (state.kind !== "empty" && state.kind !== "error") return;
    if ((event.target as HTMLElement).closest(OWN_CLICK)) return;
    browse();
  };
  const onZoneKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    browse();
  };

  const classes = [
    "file-drop-slot",
    `file-drop-slot--${state.kind}`,
    (dragOver || previewState === "dragover") && "is-dragover",
    className,
  ].filter(Boolean).join(" ");

  return (
    <div
      className={classes}
      role="group"
      aria-labelledby={labelId}
      aria-busy={state.kind === "loading" || undefined}
      onClick={onCardClick}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        className="file-drop-slot__input"
        type="file"
        accept={accept}
        multiple={multiple}
        tabIndex={-1}
        aria-hidden="true"
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <span className="file-drop-slot__label file-drop-slot__label--hidden" id={labelId}>{label}</span>

      {state.kind === "empty" && (
        <div
          className="file-drop-slot__zone"
          role="button"
          tabIndex={0}
          aria-describedby={hint !== undefined ? hintId : undefined}
          onKeyDown={onZoneKeyDown}
        >
          <span className="file-drop-slot__drop-text">{labels.dropHere}</span>
          {hint !== undefined && <span className="file-drop-slot__formats" id={hintId}>{hint}</span>}
        </div>
      )}

      {state.kind === "loading" && (
        <ProgressBar
          className="file-drop-slot__progress"
          value={state.progress}
          label={state.stage}
          aria-label={state.stage === undefined && typeof label === "string" ? label : undefined}
        />
      )}

      {state.kind === "loaded" && (
        <div className="file-drop-slot__file">
          <div className="file-drop-slot__file-text">
            <span className="file-drop-slot__file-name" title={state.fileName}>{state.fileName}</span>
            {state.detail !== undefined && <span className="file-drop-slot__file-detail">{state.detail}</span>}
          </div>
          {onClear && (
            <Button iconOnly icon="x" size="sm" aria-label={labels.clear} onClick={onClear} />
          )}
        </div>
      )}

      {state.kind === "error" && (
        <div
          className="file-drop-slot__zone"
          role="button"
          tabIndex={0}
          aria-label={labels.dropHere}
          aria-describedby={[messageId, hint !== undefined ? hintId : null].filter(Boolean).join(" ")}
          onKeyDown={onZoneKeyDown}
        >
          <span className="file-drop-slot__error" id={messageId} role="alert">
            <Icon name="circle-x" size={14} className="file-drop-slot__error-icon" />
            <span className="file-drop-slot__error-text">{state.message}</span>
          </span>
          {hint !== undefined && <span className="file-drop-slot__formats" id={hintId}>{hint}</span>}
        </div>
      )}
    </div>
  );
}
