import { useRef } from "react";
import { AxisField, type ScrubPreviewState } from "../controls/ScrubField";
import {
  eulerToQuaternion,
  quaternionToEuler,
  quaternionsEquivalent,
  type Quaternion,
} from "./rotation";

export interface EulerFieldProps {
  /** Rotation as a quaternion `[x, y, z, w]`. */
  value: Quaternion;
  onChange: (quaternion: [number, number, number, number]) => void;
  /** Prefix for each field's accessible name ("Rotation" -> "Rotation X"). */
  label?: string;
  "aria-label"?: string;
  /** Degrees per dragged pixel. Default 0.5. */
  step?: number;
  decimals?: number;
  disabled?: boolean;
  className?: string;
  previewState?: ScrubPreviewState;
}

/** Below this 1 - |dot| two quaternions are the same rotation for display (covers f32 round trips). */
const SAME_ROTATION = 1e-10;

/**
 * Euler XYZ in degrees over a stored quaternion (convention in `rotation.ts`).
 * The angles the user typed or scrubbed are kept while the quaternion still
 * matches them, so a value never flips to an equivalent triple (e.g. 180/0/180
 * for 0/180/0) under the user's pointer.
 */
export function EulerField({
  value,
  onChange,
  label,
  "aria-label": ariaLabel,
  step = 0.5,
  decimals = 1,
  disabled,
  className,
  previewState,
}: EulerFieldProps) {
  const lastRef = useRef<{ quaternion: Quaternion; euler: [number, number, number] } | null>(null);
  const last = lastRef.current;
  const euler = last && quaternionsEquivalent(last.quaternion, value, SAME_ROTATION)
    ? last.euler
    : quaternionToEuler(value);

  return (
    <AxisField
      value={euler}
      onChange={(next) => {
        const quaternion = eulerToQuaternion(next);
        lastRef.current = { quaternion, euler: next };
        onChange(quaternion);
      }}
      step={step}
      decimals={decimals}
      unit="°"
      label={label}
      aria-label={ariaLabel}
      disabled={disabled}
      className={className}
      previewState={previewState}
    />
  );
}
