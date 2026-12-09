/**
 * Quaternion <-> Euler conversion for the inspector's rotation field, with no
 * three.js dependency.
 *
 * Convention (identical to three.js `Euler` order "XYZ", its default):
 * - a quaternion is `[x, y, z, w]`, the order `SceneTransform.rotation` uses;
 * - Euler angles are degrees, intrinsic X then Y then Z, i.e. the rotation
 *   matrix is `R = Rx(x) * Ry(y) * Rz(z)` and `q = qx * qy * qz`;
 * - at gimbal lock (|y| = 90 deg) Z is folded into X and reads 0.
 *
 * One deliberate difference from three.js: three.js snaps to the locked branch
 * once |sin y| > 0.9999999 (|y| > ~89.97 deg), which drops up to ~0.03 deg of
 * Z. Here the lock is taken only when cos y is numerically zero, so angles in
 * that band still round-trip exactly.
 */

export type Quaternion = readonly [number, number, number, number];
export type EulerDegrees = readonly [number, number, number];

const DEG = Math.PI / 180;

/** Below this |cos y| the decomposition treats Y as +-90 deg and folds Z into X. */
const GIMBAL_LOCK_COS = 1e-7;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function noNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

/** Unit quaternion; a zero or non-finite input becomes identity. */
export function normalizeQuaternion(q: Quaternion): [number, number, number, number] {
  const length = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!Number.isFinite(length) || length === 0) return [0, 0, 0, 1];
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
}

export function eulerToQuaternion(euler: EulerDegrees): [number, number, number, number] {
  const half = (angle: number) => (Number.isFinite(angle) ? angle : 0) * DEG * 0.5;
  const hx = half(euler[0]);
  const hy = half(euler[1]);
  const hz = half(euler[2]);
  const c1 = Math.cos(hx);
  const c2 = Math.cos(hy);
  const c3 = Math.cos(hz);
  const s1 = Math.sin(hx);
  const s2 = Math.sin(hy);
  const s3 = Math.sin(hz);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

export function quaternionToEuler(q: Quaternion): [number, number, number] {
  const [x, y, z, w] = normalizeQuaternion(q);
  const m11 = 1 - 2 * (y * y + z * z);
  const m12 = 2 * (x * y - w * z);
  const m13 = 2 * (x * z + w * y);
  const m22 = 1 - 2 * (x * x + z * z);
  const m23 = 2 * (y * z - w * x);
  const m32 = 2 * (y * z + w * x);
  const m33 = 1 - 2 * (x * x + y * y);

  // atan2 keeps Y precise near +-90 deg, where asin(m13) loses half the digits.
  const cosY = Math.hypot(m11, m12);
  const ey = Math.atan2(clamp(m13, -1, 1), cosY);
  let ex: number;
  let ez: number;
  if (cosY >= GIMBAL_LOCK_COS) {
    ex = Math.atan2(-m23, m33);
    ez = Math.atan2(-m12, m11);
  } else {
    ex = Math.atan2(m32, m22);
    ez = 0;
  }
  return [noNegativeZero(ex / DEG), noNegativeZero(ey / DEG), noNegativeZero(ez / DEG)];
}

/** True when both quaternions describe the same rotation (q and -q included). */
export function quaternionsEquivalent(a: Quaternion, b: Quaternion, epsilon = 1e-6): boolean {
  const na = normalizeQuaternion(a);
  const nb = normalizeQuaternion(b);
  const dot = na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2] + na[3] * nb[3];
  return 1 - Math.abs(dot) <= epsilon;
}
