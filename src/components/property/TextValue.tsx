import { useRef, type ReactNode } from "react";
import { Tooltip } from "../primitives";
import { useTruncated } from "./useTruncated";

export interface TextValueProps {
  children: ReactNode;
  /** Numbers, ids and paths read better in the mono face. */
  mono?: boolean;
  className?: string;
}

/**
 * A read-only value: `ink-2`, single line, ellipsis. While the ellipsis cuts
 * the text off, the full text shows in a Tooltip (not the native `title`,
 * whose OS delay cannot be set).
 */
export function TextValue({ children, mono = false, className = "" }: TextValueProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const truncated = useTruncated(ref, children);
  const classes = ["property-text", mono ? "property-text--mono" : "", className].filter(Boolean).join(" ");
  return (
    <Tooltip content={children} disabled={!truncated || typeof children !== "string"}>
      <span ref={ref} className={classes}>
        {children}
      </span>
    </Tooltip>
  );
}
