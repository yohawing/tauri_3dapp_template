import type { ComponentPropsWithRef, ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import "./Button.css";

export type ButtonVariant = "ghost" | "secondary" | "primary";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonBaseProps extends Omit<ComponentPropsWithRef<"button">, "children"> {
  /** `ghost` (default): no face; `secondary`: layer-1 face; `primary`: the region's one ink fill. */
  variant?: ButtonVariant;
  /** `md` = --control-height (28px), `sm` = --control-height-sm (22px), `lg` = --control-height-lg (32px). */
  size?: ButtonSize;
  /** Leading glyph: 14px in `sm`, 16px in `md` and `lg`. */
  icon?: IconName;
}

interface TextButtonProps extends ButtonBaseProps {
  iconOnly?: false;
  children: ReactNode;
}

interface IconOnlyButtonProps extends ButtonBaseProps {
  /** Square button that shows only `icon`; its accessible name is `aria-label`. */
  iconOnly: true;
  icon: IconName;
  "aria-label": string;
  children?: never;
}

export type ButtonProps = TextButtonProps | IconOnlyButtonProps;

/**
 * The shared text / icon button. Ghost is the default: no face or rim, ink-2
 * text, layer-2 + ink on hover and layer-3 + ink while pressed (or
 * `aria-pressed`). Secondary sits on a layer-1 face; primary is an ink fill
 * with ground text, so a region keeps at most one. Never mint. Forwards `ref`
 * (React 19 ref prop) and native button props; defaults to `type="button"`.
 */
export function Button({
  variant = "ghost",
  size = "md",
  icon,
  iconOnly = false,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    "button",
    `button--${variant}`,
    `button--${size}`,
    iconOnly && "button--icon",
    className,
  ].filter(Boolean).join(" ");
  return (
    <button {...rest} type={type} className={classes}>
      {icon && <Icon name={icon} size={size === "sm" ? 14 : 16} className="button__icon" />}
      {!iconOnly && <span className="button__label">{children}</span>}
    </button>
  );
}
