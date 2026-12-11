import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/*
 * Edit buffer: the inspector's values come from a projection that polls every
 * ~100ms, so a field that showed the external value while the user scrubs
 * would jump back to a stale poll between ticks. The buffer holds the user's
 * last edit and shows it instead, then lets go once the external value has
 * caught up (equal to the edit) or the edit has gone quiet for `releaseMs`,
 * whichever comes first. A clamped edit therefore snaps to the external
 * value after the timeout. A rejected one snaps at once when the host says
 * so through `EditRejectionMarker` (see below).
 */

export interface EditBufferOptions<T> {
  /** How long after the last edit the buffer gives up waiting for a match. Default 400ms. */
  releaseMs?: number;
  /** Equality between an edit and the external value. Default: numeric/array/primitive, 1e-6 tolerance. */
  equals?: (a: T, b: T) => boolean;
}

export const DEFAULT_RELEASE_MS = 400;

/** Primitives by `Object.is`, numbers within 1e-6, arrays element-wise. */
export function editValuesEqual(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") {
    return Object.is(a, b) || Math.abs(a - b) <= 1e-6;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => editValuesEqual(item, b[index]));
  }
  return Object.is(a, b);
}

/**
 * Framework-free core of `useEditBuffer`: one held value plus a release timer.
 * `onRelease` fires when the held value is dropped so a host can re-render.
 */
export class EditBuffer<T> {
  private held: { value: T } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly releaseMs: number;
  private readonly equals: (a: T, b: T) => boolean;

  constructor(
    private readonly onRelease: () => void,
    options: EditBufferOptions<T> = {},
  ) {
    this.releaseMs = options.releaseMs ?? DEFAULT_RELEASE_MS;
    this.equals = options.equals ?? editValuesEqual;
  }

  /** True while an edit is being shown in place of the external value. */
  get holding(): boolean {
    return this.held !== null;
  }

  /** What the field should show. */
  display(external: T): T {
    return this.held ? this.held.value : external;
  }

  /** Records an edit and (re)arms the quiet-period release. */
  edit(value: T): void {
    this.held = { value };
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.release();
    }, this.releaseMs);
  }

  /** Call whenever the external value changes; releases once it matches the edit. */
  sync(external: T): void {
    if (this.held && this.equals(this.held.value, external)) this.release();
  }

  /** Drops the held value now. */
  release(): void {
    this.clearTimer();
    if (!this.held) return;
    this.held = null;
    this.onRelease();
  }

  dispose(): void {
    this.clearTimer();
    this.held = null;
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

/**
 * A marker the host bumps whenever it learns that a command from the fields
 * below was refused (SchemaPropertyPanel provides one per group from
 * `PropertyGroup.rejectedSequence`). A change releases every held edit under
 * it, so a refused value snaps back to the external one immediately instead
 * of after `releaseMs`: the external value never changes on a refusal, so
 * `sync` alone cannot notice. `undefined` means no host reports refusals.
 */
export const EditRejectionMarker = createContext<number | undefined>(undefined);

export interface EditBufferHandle<T> {
  /** The value to show: the held edit while editing, otherwise `external`. */
  value: T;
  /** Shows `next` locally and passes it to `commit`. */
  edit: (next: T) => void;
  /** True while the shown value is a local edit. */
  editing: boolean;
}

/**
 * Shows the local value while editing, and releases it once `external`
 * matches it or after the edit has been quiet for `releaseMs`.
 */
export function useEditBuffer<T>(
  external: T,
  commit: ((value: T) => void) | undefined,
  options?: EditBufferOptions<T>,
): EditBufferHandle<T> {
  const [, setVersion] = useState(0);
  const bufferRef = useRef<EditBuffer<T> | null>(null);
  if (bufferRef.current === null) {
    bufferRef.current = new EditBuffer<T>(() => setVersion((version) => version + 1), options);
  }
  const buffer = bufferRef.current;
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    buffer.sync(external);
  }, [buffer, external]);

  // Release on a change of the marker only, not on mount: a refusal reported
  // before this field existed is not about its edits. Done while rendering
  // (React's "adjust state when a prop changes" pattern), not in an effect,
  // so the render that carries the refusal already shows the external value
  // and the refused one is never painted. Releasing twice is a no-op.
  const rejection = useContext(EditRejectionMarker);
  const [seenRejection, setSeenRejection] = useState(rejection);
  if (!Object.is(seenRejection, rejection)) {
    setSeenRejection(rejection);
    buffer.release();
  }

  useEffect(() => () => buffer.dispose(), [buffer]);

  const edit = useCallback((next: T) => {
    buffer.edit(next);
    setVersion((version) => version + 1);
    commitRef.current?.(next);
  }, [buffer]);

  return { value: buffer.display(external), edit, editing: buffer.holding };
}
