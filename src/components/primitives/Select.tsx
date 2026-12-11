import { Select as BaseSelect } from "@base-ui/react/select";
import { useFieldRow } from "../form/fieldRowContext";
import { Icon } from "../icons";
import { cx } from "./shared";
import "./floating.css";
import "./Select.css";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  /** Names the list popup, and the trigger when no form row names it. */
  ariaLabel: string;
  /** Defaults to the enclosing form row's label cell. */
  ariaLabelledBy?: string;
  /** Id of the element that describes the trigger (a settings row description). */
  ariaDescribedBy?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
  /** Marks the list popup `data-viewport-ui` (viewport outside-click handling). */
  viewportUi?: boolean;
}

/**
 * Pill trigger with a 12px chevron; the list is a popover plane of 26px rows
 * with a check on the selected one. Typeahead and keyboard come from Base UI.
 */
export function Select({
  value,
  onValueChange,
  options,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  size = "sm",
  disabled = false,
  className,
  viewportUi = false,
}: SelectProps) {
  const row = useFieldRow();
  return (
    <BaseSelect.Root<string>
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onValueChange(next);
      }}
      items={options}
      disabled={disabled}
    >
      <BaseSelect.Trigger
        className={cx("prim-select", `prim-select--${size}`, className)}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy ?? row?.labelledBy}
        aria-describedby={ariaDescribedBy ?? row?.describedBy}
      >
        <BaseSelect.Value className="prim-select__value" />
        <BaseSelect.Icon className="prim-select__chevron">
          <Icon name="chevron-down" size={12} />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          className="prim-positioner"
          side="bottom"
          align="start"
          sideOffset={4}
          alignItemWithTrigger={false}
        >
          <BaseSelect.Popup
            className="prim-plane prim-list prim-select__list"
            aria-label={ariaLabel}
            data-viewport-ui={viewportUi ? "" : undefined}
          >
            {options.map((option) => (
              <BaseSelect.Item
                key={option.value}
                className="prim-item"
                value={option.value}
                label={option.label}
                disabled={option.disabled}
              >
                <span className="prim-item__check" aria-hidden="true">
                  <BaseSelect.ItemIndicator render={<span />}>
                    <Icon name="check" size={14} />
                  </BaseSelect.ItemIndicator>
                </span>
                <BaseSelect.ItemText className="prim-item__label">{option.label}</BaseSelect.ItemText>
              </BaseSelect.Item>
            ))}
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
