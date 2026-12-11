import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditBuffer, editValuesEqual } from "./useEditBuffer";

describe("EditBuffer (useEditBuffer core)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the external value when nothing is being edited", () => {
    const buffer = new EditBuffer<number>(() => {});
    expect(buffer.holding).toBe(false);
    expect(buffer.display(3)).toBe(3);
  });

  it("holds the edit over stale polls while scrubbing, then releases once the projection catches up", () => {
    const onRelease = vi.fn();
    const buffer = new EditBuffer<number>(onRelease, { releaseMs: 400 });
    let external = 0;

    // Scrub 0 -> 0.1 -> 0.2 -> 0.3, one pointer move every 16ms; the
    // projection polls every 100ms and lags one poll behind.
    for (const value of [0.1, 0.2, 0.3]) {
      buffer.edit(value);
      vi.advanceTimersByTime(16);
      expect(buffer.display(external)).toBe(value);
    }

    external = 0.1; // stale poll
    buffer.sync(external);
    expect(buffer.display(external)).toBe(0.3);
    expect(onRelease).not.toHaveBeenCalled();

    external = 0.3; // caught up
    buffer.sync(external);
    expect(buffer.holding).toBe(false);
    expect(buffer.display(external)).toBe(0.3);
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("re-arms the release timer on every edit so a slow scrub never snaps back", () => {
    const onRelease = vi.fn();
    const buffer = new EditBuffer<number>(onRelease, { releaseMs: 400 });
    for (let step = 1; step <= 10; step += 1) {
      buffer.edit(step);
      vi.advanceTimersByTime(300);
    }
    expect(buffer.holding).toBe(true);
    expect(buffer.display(0)).toBe(10);
    expect(onRelease).not.toHaveBeenCalled();
  });

  it("releases after the edit goes quiet when the external value never matches (rejected or clamped edit)", () => {
    const onRelease = vi.fn();
    const buffer = new EditBuffer<number>(onRelease, { releaseMs: 400 });
    buffer.edit(-5);
    buffer.sync(0); // host clamped to 0
    vi.advanceTimersByTime(399);
    expect(buffer.display(0)).toBe(-5);
    vi.advanceTimersByTime(1);
    expect(buffer.holding).toBe(false);
    expect(buffer.display(0)).toBe(0);
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("compares arrays element-wise with a small tolerance (f32 round trips)", () => {
    const buffer = new EditBuffer<readonly number[]>(() => {});
    buffer.edit([1, 2, 3]);
    buffer.sync([1, 2, 3.0000001]);
    expect(buffer.holding).toBe(false);

    expect(editValuesEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(editValuesEqual("#ffffff", "#ffffff")).toBe(true);
    expect(editValuesEqual(true, false)).toBe(false);
  });

  it("accepts a custom equality and stops its timer on dispose", () => {
    const onRelease = vi.fn();
    const buffer = new EditBuffer<string>(onRelease, { equals: (a, b) => a.toLowerCase() === b.toLowerCase() });
    buffer.edit("#ABCDEF");
    buffer.sync("#abcdef");
    expect(buffer.holding).toBe(false);

    buffer.edit("#000000");
    buffer.dispose();
    vi.advanceTimersByTime(10_000);
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
