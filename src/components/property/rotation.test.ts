import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  eulerToQuaternion,
  normalizeQuaternion,
  quaternionToEuler,
  quaternionsEquivalent,
  type EulerDegrees,
} from "./rotation";

const DEG = Math.PI / 180;

function threeQuaternion(euler: EulerDegrees): [number, number, number, number] {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(euler[0] * DEG, euler[1] * DEG, euler[2] * DEG, "XYZ"));
  return [q.x, q.y, q.z, q.w];
}

const SAMPLES: EulerDegrees[] = [
  [0, 0, 0],
  [90, 0, 0],
  [0, 90 - 1e-3, 0],
  [30, 45, 60],
  [-120, 10, 170],
  [179, -89, -179],
  [12.5, -33.25, 77.75],
];

describe("rotation convention", () => {
  it("matches three.js Euler order XYZ", () => {
    for (const euler of SAMPLES) {
      const ours = eulerToQuaternion(euler);
      const theirs = threeQuaternion(euler);
      ours.forEach((component, index) => expect(component).toBeCloseTo(theirs[index], 12));

      const back = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...ours), "XYZ");
      const decoded = quaternionToEuler(ours);
      expect(decoded[0]).toBeCloseTo(back.x / DEG, 9);
      expect(decoded[1]).toBeCloseTo(back.y / DEG, 9);
      expect(decoded[2]).toBeCloseTo(back.z / DEG, 9);
    }
  });

  it("rotates +X about Z by +90 deg into +Y (right-handed)", () => {
    const q = eulerToQuaternion([0, 0, 90]);
    const v = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(...q));
    expect(v.x).toBeCloseTo(0, 12);
    expect(v.y).toBeCloseTo(1, 12);
  });
});

describe("round trips", () => {
  it("euler -> quat -> euler returns the same angles away from gimbal lock", () => {
    for (let x = -170; x <= 170; x += 34) {
      for (let y = -85; y <= 85; y += 17) {
        for (let z = -170; z <= 170; z += 34) {
          const back = quaternionToEuler(eulerToQuaternion([x, y, z]));
          expect(back[0]).toBeCloseTo(x, 8);
          expect(back[1]).toBeCloseTo(y, 8);
          expect(back[2]).toBeCloseTo(z, 8);
        }
      }
    }
  });

  it("quat -> euler -> quat is the same rotation everywhere, including near gimbal lock", () => {
    const pitches = [89, 89.9, 89.99, 89.999, 89.9999, 90, -90, -89.9999, -89.99];
    for (const y of pitches) {
      for (const x of [-150, -30, 0, 45, 170]) {
        for (const z of [-120, 0, 15, 179]) {
          const q = eulerToQuaternion([x, y, z]);
          const again = eulerToQuaternion(quaternionToEuler(q));
          expect(quaternionsEquivalent(q, again, 1e-9)).toBe(true);
        }
      }
    }
  });

  it("folds Z into X at exact gimbal lock and keeps angles finite", () => {
    const euler = quaternionToEuler(eulerToQuaternion([20, 90, 30]));
    expect(euler.every(Number.isFinite)).toBe(true);
    expect(euler[1]).toBeCloseTo(90, 6);
    expect(euler[2]).toBe(0);
    expect(euler[0]).toBeCloseTo(50, 4);
  });

  it("treats q and -q as the same rotation and normalises scaled input", () => {
    const q = eulerToQuaternion([10, 20, 30]);
    const negated = q.map((component) => -component) as [number, number, number, number];
    const scaled = q.map((component) => component * 3) as [number, number, number, number];
    expect(quaternionsEquivalent(q, negated)).toBe(true);
    quaternionToEuler(scaled).forEach((angle, index) => expect(angle).toBeCloseTo([10, 20, 30][index], 8));
    expect(normalizeQuaternion([0, 0, 0, 0])).toEqual([0, 0, 0, 1]);
    expect(quaternionToEuler([0, 0, 0, 1])).toEqual([0, 0, 0]);
  });
});
