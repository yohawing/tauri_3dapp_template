import { useEffect, useId, useState, type ReactNode } from "react";
import { Button } from "../controls/Button";
import { Disclosure } from "../data/Disclosure";
import { Icon } from "../icons";
import { Tooltip } from "../primitives";
import "./ErrorBlock.css";

export interface ErrorBlockLabels {
  /** Summary of the collapsible raw-text block, e.g. "Details". */
  detail: string;
  /** Accessible name and tooltip of the icon-only copy button, e.g. "Copy". */
  copy: string;
  /** Its name and tooltip right after a successful copy, e.g. "Copied". */
  copied: string;
}

type ErrorBlockDetailProps =
  | { detail?: undefined; labels?: ErrorBlockLabels }
  | {
      /** Raw error text (e.g. the characterize error), shown monospace in a scrolling block. */
      detail: string;
      labels: ErrorBlockLabels;
    };

export type ErrorBlockProps = ErrorBlockDetailProps & {
  title: ReactNode;
  /** Short human explanation under the title. */
  message?: ReactNode;
  /** Open the detail block initially. */
  defaultDetailOpen?: boolean;
  /** Trailing buttons, e.g. Retry (sm Buttons; at most one primary). */
  actions?: ReactNode;
  className?: string;
};

/** How long the copy button shows the check and reads "Copied". */
export const COPIED_MS = 1500;

function canCopy(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function";
}

/**
 * A failure with detail: an error glyph and title, a short message, an
 * optional collapsible monospace block with the raw text (scrolls past a
 * max-height; a Copy button via `navigator.clipboard`, left out where the
 * clipboard is unavailable) and optional actions. The error hue marks only
 * the 2px left edge, the glyph and the title; the face is neutral layer-1,
 * never an error wash. The title and message are a `role="alert"` region.
 */
export function ErrorBlock({
  title,
  message,
  detail,
  labels,
  defaultDetailOpen = false,
  actions,
  className,
}: ErrorBlockProps) {
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => setCopied(false), [detail]);

  const copy = async () => {
    if (detail === undefined || !canCopy()) return;
    try {
      await navigator.clipboard.writeText(detail);
      setCopied(true);
    } catch {
      // Denied or unavailable: the text is still selectable in the block.
    }
  };

  const classes = ["error-block", className].filter(Boolean).join(" ");
  return (
    <div className={classes} role="group" aria-labelledby={titleId}>
      <div className="error-block__head" role="alert">
        <Icon name="circle-x" size={14} className="error-block__icon" />
        <div className="error-block__text">
          <p className="error-block__title" id={titleId}>{title}</p>
          {message !== undefined && <p className="error-block__message">{message}</p>}
        </div>
      </div>
      {detail !== undefined && labels && (
        <Disclosure
          className="error-block__detail"
          summary={labels.detail}
          defaultOpen={defaultDetailOpen}
          actions={canCopy() ? (
            <Tooltip content={copied ? labels.copied : labels.copy}>
              <Button
                size="sm"
                iconOnly
                icon={copied ? "check" : "copy"}
                aria-label={copied ? labels.copied : labels.copy}
                onClick={copy}
              />
            </Tooltip>
          ) : undefined}
        >
          <pre className="error-block__pre" tabIndex={0}>{detail}</pre>
        </Disclosure>
      )}
      {actions !== undefined && <div className="error-block__actions">{actions}</div>}
    </div>
  );
}
