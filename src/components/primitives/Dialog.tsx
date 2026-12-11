import type { ReactNode, RefObject } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Icon } from "../icons";
import { cx } from "./shared";
import "./floating.css";
import "./Dialog.css";

/** Why the dialog asked to change state: "escape-key", "close-press", "outside-press", … */
export type DialogChangeReason = string;

export interface DialogProps {
  open: boolean;
  /**
   * Esc, the close button and a backdrop press all report `false`. The
   * dialog is controlled: leaving `open` true (for example to clear a search
   * on the first Esc) keeps it open.
   */
  onOpenChange: (open: boolean, reason: DialogChangeReason) => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Accessible name of the close button. */
  closeLabel: string;
  /**
   * `default`: the dialog draws its header (title + close) and a padded body.
   * `custom`: children fill the popup and place `DialogTitle` and
   * `DialogCloseButton` themselves; `title` and `footer` are not rendered.
   */
  layout?: "default" | "custom";
  /** Element focused on open (Base UI focuses the first tabbable otherwise). */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Popup width: `sm` 22rem, `md` 32rem (default), `lg` 40rem. */
  size?: DialogSize;
}

export type DialogSize = "sm" | "md" | "lg";

/**
 * Modal popover plane over a translucent `ground` backdrop. Esc, the close
 * button and a backdrop press all report `onOpenChange(false, reason)`.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  children,
  footer,
  className,
  closeLabel,
  layout = "default",
  initialFocus,
  size = "md",
}: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={(next, details) => onOpenChange(next, details.reason)}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="prim-dialog-backdrop" />
        <BaseDialog.Popup
          className={cx(
            "prim-plane",
            "prim-dialog",
            size !== "md" && `prim-dialog--${size}`,
            layout === "custom" && "prim-dialog--custom",
            className,
          )}
          initialFocus={initialFocus}
        >
          {layout === "custom" ? children : (
            <>
              <header className="prim-dialog__header">
                <BaseDialog.Title className="prim-dialog__title">{title}</BaseDialog.Title>
                <DialogCloseButton label={closeLabel} />
              </header>
              <div className="prim-dialog__body">{children}</div>
              {footer && <footer className="prim-dialog__footer">{footer}</footer>}
            </>
          )}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/** The dialog's accessible name, for `layout="custom"`. */
export function DialogTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <BaseDialog.Title className={className}>{children}</BaseDialog.Title>;
}

/** The square ghost X button that closes the dialog, for `layout="custom"`. */
export function DialogCloseButton({ label }: { label: string }) {
  return (
    <BaseDialog.Close className="prim-icon-button" aria-label={label}>
      <Icon name="x" size={14} />
    </BaseDialog.Close>
  );
}
