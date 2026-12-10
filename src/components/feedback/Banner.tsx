import type { ReactNode } from "react";
import { Button } from "../controls/Button";
import { Icon, type IconName } from "../icons";
import "./Banner.css";

export type BannerTone = "info" | "warn" | "error" | "ok";

/** Every tone carries a glyph, so colour is never the only signal. */
const TONE_ICON: Record<BannerTone, IconName> = {
  info: "info",
  ok: "circle-check",
  warn: "triangle-alert",
  error: "circle-x",
};

type BannerDismissProps =
  | { onDismiss?: undefined; dismissLabel?: undefined }
  | {
      /** Shows the ghost × button at the right end. */
      onDismiss: () => void;
      /** Accessible name of the × button, e.g. "Dismiss". */
      dismissLabel: string;
    };

export type BannerProps = BannerDismissProps & {
  /** Defaults to `info`. */
  tone?: BannerTone;
  /** Optional bold lead-in before the message. */
  title?: ReactNode;
  /** The message. */
  children: ReactNode;
  /** Trailing action, normally one `sm` Button. */
  action?: ReactNode;
  className?: string;
};

/**
 * An inline, full-width notice strip for a page or a panel. The surface is a
 * neutral layer-1 face; only the 2px left edge and the glyph take the tone
 * colour (warn and error use their status hue; info and ok are grey steps,
 * as in Badge, and never mint). Error banners are `role="alert"`, the rest
 * `role="status"`. All text comes in through props.
 */
export function Banner({
  tone = "info",
  title,
  children,
  action,
  onDismiss,
  dismissLabel,
  className,
}: BannerProps) {
  const classes = ["banner", `banner--${tone}`, className].filter(Boolean).join(" ");
  return (
    <div className={classes} role={tone === "error" ? "alert" : "status"}>
      <Icon name={TONE_ICON[tone]} size={14} className="banner__icon" />
      <p className="banner__text">
        {title !== undefined && <span className="banner__title">{title}</span>}
        <span className="banner__message">{children}</span>
      </p>
      {action !== undefined && <div className="banner__action">{action}</div>}
      {onDismiss && (
        <Button
          iconOnly
          icon="x"
          size="sm"
          className="banner__dismiss"
          aria-label={dismissLabel}
          onClick={onDismiss}
        />
      )}
    </div>
  );
}
