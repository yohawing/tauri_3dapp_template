import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Whether `ref`'s text is cut off by its ellipsis, re-measured on resize and
 * whenever `text` changes. Truncation hints show only while this is true.
 */
export function useTruncated(ref: RefObject<HTMLElement | null>, text: unknown): boolean {
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setTruncated(element.scrollWidth > element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, text]);
  return truncated;
}
