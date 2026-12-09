import type { ReactNode } from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Icon } from "../icons";
import { cx } from "./shared";
import "./floating.css";
import "./Dialog.css";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Accessible name of the close button. */
  closeLabel: string;
}

/**
 * Modal popover plane over a translucent `ground` backdrop. Esc, the close
 * button and a backdrop press all report `onOpenChange(false)`.
 */
export function Dialog({ open, onOpenChange, title, children, footer, className, closeLabel }: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="prim-dialog-backdrop" />
        <BaseDialog.Popup className={cx("prim-plane", "prim-dialog", className)}>
          <header className="prim-dialog__header">
            <BaseDialog.Title className="prim-dialog__title">{title}</BaseDialog.Title>
            <BaseDialog.Close className="prim-icon-button" aria-label={closeLabel}>
              <Icon name="x" size={14} />
            </BaseDialog.Close>
          </header>
          <div className="prim-dialog__body">{children}</div>
          {footer && <footer className="prim-dialog__footer">{footer}</footer>}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
