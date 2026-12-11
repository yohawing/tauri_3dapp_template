import type { ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import "./Badge.css";

export type BadgeTone = "ok" | "warn" | "error" | "info" | "neutral";

/** Tones that carry a leading glyph, so colour is never the only signal. */
const TONE_ICON: Partial<Record<BadgeTone, IconName>> = {
  ok: "check",
  warn: "triangle-alert",
  error: "circle-x",
};

export interface BadgeProps {
  /** Defaults to `neutral`. */
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  title?: string;
}

/**
 * Short status label. Neutral and info are plain grey steps; ok, warn and
 * error add a 12px glyph (check, triangle-alert, circle-x). ok is a quiet
 * grey, never mint: mint marks only timeline selection and the HUD live dot.
 */
export function Badge({ tone = "neutral", children, className, title }: BadgeProps) {
  const icon = TONE_ICON[tone];
  const classes = ["badge", `badge--${tone}`, className].filter(Boolean).join(" ");
  return (
    <span className={classes} title={title}>
      {icon && <Icon name={icon} size={12} className="badge__icon" />}
      <span className="badge__label">{children}</span>
    </span>
  );
}
