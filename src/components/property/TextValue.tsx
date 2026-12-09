import type { ReactNode } from "react";

export interface TextValueProps {
  children: ReactNode;
  /** Numbers, ids and paths read better in the mono face. */
  mono?: boolean;
  className?: string;
}

/** A read-only value: `ink-2`, single line, ellipsis with the full text as a tooltip. */
export function TextValue({ children, mono = false, className = "" }: TextValueProps) {
  const classes = ["property-text", mono ? "property-text--mono" : "", className].filter(Boolean).join(" ");
  return (
    <span className={classes} title={typeof children === "string" ? children : undefined}>
      {children}
    </span>
  );
}
