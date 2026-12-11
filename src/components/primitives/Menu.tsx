import type { ReactElement } from "react";
import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Menubar as BaseMenubar } from "@base-ui/react/menubar";
import { Icon } from "../icons";
import { cx, isNativeButton, type FloatingAlign, type FloatingSide } from "./shared";
import "./floating.css";
import "./Menu.css";

/*
 * Menu model. `MenuActionItem` mirrors `EditorAction` (src/actions) field for
 * field, so the app can hand its actions over unchanged; the shortcut type is
 * a parameter because `EditorAction.shortcut` is a `ShortcutSpec` that only
 * the app knows how to format (pass `formatShortcut`).
 */

/** A runnable row. `checked` defined (true or false) makes it a checkbox row. */
export interface MenuActionItem<S = string> {
  kind?: "item";
  id: string;
  label: string;
  shortcut?: S;
  /** Defaults to true. */
  enabled?: boolean;
  checked?: boolean;
  run: () => void | PromiseLike<void>;
}

export interface MenuSeparatorItem {
  kind: "separator";
  id?: string;
}

export interface MenuSubmenuItem<S = string> {
  kind: "submenu";
  id: string;
  label: string;
  /** Defaults to true. */
  enabled?: boolean;
  items: readonly MenuEntry<S>[];
}

export type MenuEntry<S = string> = MenuActionItem<S> | MenuSeparatorItem | MenuSubmenuItem<S>;

/** One top-level menu of a menubar (File, View, ...). */
export interface MenubarMenu<S = string> {
  id: string;
  label: string;
  items: readonly MenuEntry<S>[];
  disabled?: boolean;
}

interface MenuBehaviour<S> {
  /** Turns an item's `shortcut` into display text. Strings pass through. */
  formatShortcut?: (shortcut: S) => string;
  /**
   * Called when an item's `run` throws or rejects. Defaults to
   * `console.error`; the menu has closed either way.
   */
  onActionError?: (id: string, error: unknown) => void;
}

function defaultFormatShortcut(shortcut: unknown): string {
  return typeof shortcut === "string" ? shortcut : "";
}

function defaultActionError(id: string, error: unknown): void {
  console.error(`[Menu] action ${id} failed`, error);
}

function runItem<S>(item: MenuActionItem<S>, onError: (id: string, error: unknown) => void): void {
  try {
    const result = item.run();
    if (result && typeof (result as PromiseLike<void>).then === "function") {
      (result as PromiseLike<void>).then(undefined, (error: unknown) => onError(item.id, error));
    }
  } catch (error) {
    onError(item.id, error);
  }
}

function isAction<S>(entry: MenuEntry<S>): entry is MenuActionItem<S> {
  return entry.kind === undefined || entry.kind === "item";
}

interface EntryContext<S> {
  format: (shortcut: S) => string;
  onError: (id: string, error: unknown) => void;
  viewportUi: boolean;
}

/** Rows of one popup. A check column is reserved only if some row is checkable. */
function MenuEntries<S>({ entries, ctx }: { entries: readonly MenuEntry<S>[]; ctx: EntryContext<S> }) {
  const hasCheckColumn = entries.some((entry) => isAction(entry) && entry.checked !== undefined);
  return (
    <>
      {entries.map((entry, index) => {
        if (entry.kind === "separator") {
          return <BaseMenu.Separator key={entry.id ?? `separator-${index}`} className="prim-separator" />;
        }
        const checkColumn = hasCheckColumn && <span className="prim-item__check" aria-hidden="true" />;
        if (entry.kind === "submenu") {
          return (
            <BaseMenu.SubmenuRoot key={entry.id}>
              <BaseMenu.SubmenuTrigger
                className="prim-item"
                disabled={entry.enabled === false}
                label={entry.label}
              >
                {checkColumn}
                <span className="prim-item__label">{entry.label}</span>
                <Icon name="chevron-right" size={12} className="prim-item__chevron" />
              </BaseMenu.SubmenuTrigger>
              <MenuPlane entries={entry.items} ctx={ctx} side="right" align="start" sideOffset={4} />
            </BaseMenu.SubmenuRoot>
          );
        }
        const shortcut = entry.shortcut === undefined ? "" : ctx.format(entry.shortcut);
        const body = (
          <>
            <span className="prim-item__label">{entry.label}</span>
            {shortcut && <span className="prim-kbd">{shortcut}</span>}
          </>
        );
        if (entry.checked !== undefined) {
          return (
            <BaseMenu.CheckboxItem
              key={entry.id}
              className="prim-item"
              checked={entry.checked}
              disabled={entry.enabled === false}
              label={entry.label}
              closeOnClick
              onClick={() => runItem(entry, ctx.onError)}
            >
              <span className="prim-item__check" aria-hidden="true">
                <BaseMenu.CheckboxItemIndicator render={<span />}>
                  <Icon name="check" size={14} />
                </BaseMenu.CheckboxItemIndicator>
              </span>
              {body}
            </BaseMenu.CheckboxItem>
          );
        }
        return (
          <BaseMenu.Item
            key={entry.id}
            className="prim-item"
            disabled={entry.enabled === false}
            label={entry.label}
            onClick={() => runItem(entry, ctx.onError)}
          >
            {checkColumn}
            {body}
          </BaseMenu.Item>
        );
      })}
    </>
  );
}

function MenuPlane<S>({
  entries,
  ctx,
  side,
  align,
  sideOffset,
  ariaLabel,
}: {
  entries: readonly MenuEntry<S>[];
  ctx: EntryContext<S>;
  side: FloatingSide;
  align: FloatingAlign;
  sideOffset: number;
  ariaLabel?: string;
}) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner className="prim-positioner" side={side} align={align} sideOffset={sideOffset}>
        <BaseMenu.Popup
          className="prim-plane prim-list"
          aria-label={ariaLabel}
          data-viewport-ui={ctx.viewportUi ? "" : undefined}
        >
          <MenuEntries entries={entries} ctx={ctx} />
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

function useEntryContext<S>(behaviour: MenuBehaviour<S>, viewportUi = false): EntryContext<S> {
  return {
    format: behaviour.formatShortcut ?? defaultFormatShortcut,
    onError: behaviour.onActionError ?? defaultActionError,
    viewportUi,
  };
}

export interface MenubarProps<S = string> extends MenuBehaviour<S> {
  menus: readonly MenubarMenu<S>[];
  ariaLabel: string;
  className?: string;
}

/**
 * Row of pill triggers, each opening a menu. Keyboard: Left/Right move
 * between triggers (and between open menus), Down/Enter opens, Esc closes
 * and returns focus to the trigger. Base UI owns all of it.
 */
export function Menubar<S = string>({ menus, ariaLabel, className, ...behaviour }: MenubarProps<S>) {
  const ctx = useEntryContext(behaviour);
  return (
    <BaseMenubar className={cx("prim-menubar", className)} aria-label={ariaLabel} loopFocus>
      {menus.map((menu) => (
        <BaseMenu.Root key={menu.id} disabled={menu.disabled}>
          <BaseMenu.Trigger className="prim-menubar__trigger">{menu.label}</BaseMenu.Trigger>
          <MenuPlane entries={menu.items} ctx={ctx} side="bottom" align="start" sideOffset={4} />
        </BaseMenu.Root>
      ))}
    </BaseMenubar>
  );
}

export interface MenuProps<S = string> extends MenuBehaviour<S> {
  /** The element that opens the menu; it receives the trigger props. */
  trigger: ReactElement;
  items: readonly MenuEntry<S>[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  side?: FloatingSide;
  align?: FloatingAlign;
  sideOffset?: number;
  /** Marks the popup `data-viewport-ui` (viewport outside-click handling). */
  viewportUi?: boolean;
  ariaLabel?: string;
}

/** A standalone dropdown menu opened from `trigger`. */
export function Menu<S = string>({
  trigger,
  items,
  open,
  onOpenChange,
  side = "bottom",
  align = "start",
  sideOffset = 4,
  viewportUi = false,
  ariaLabel,
  ...behaviour
}: MenuProps<S>) {
  const ctx = useEntryContext(behaviour, viewportUi);
  return (
    <BaseMenu.Root open={open} onOpenChange={onOpenChange && ((next) => onOpenChange(next))}>
      <BaseMenu.Trigger render={trigger} nativeButton={isNativeButton(trigger)} />
      <MenuPlane entries={items} ctx={ctx} side={side} align={align} sideOffset={sideOffset} ariaLabel={ariaLabel} />
    </BaseMenu.Root>
  );
}

export interface ContextMenuProps<S = string> extends MenuBehaviour<S> {
  /** The area that opens the menu on right-click / long-press. */
  children: ReactElement;
  items: readonly MenuEntry<S>[];
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  viewportUi?: boolean;
  ariaLabel?: string;
}

/** Right-click menu over `children`, using the same item model as Menubar. */
export function ContextMenu<S = string>({
  children,
  items,
  onOpenChange,
  disabled,
  viewportUi = false,
  ariaLabel,
  ...behaviour
}: ContextMenuProps<S>) {
  const ctx = useEntryContext(behaviour, viewportUi);
  return (
    <BaseContextMenu.Root disabled={disabled} onOpenChange={onOpenChange && ((next) => onOpenChange(next))}>
      <BaseContextMenu.Trigger render={children} />
      <BaseContextMenu.Portal>
        <BaseContextMenu.Positioner className="prim-positioner">
          <BaseContextMenu.Popup
            className="prim-plane prim-list"
            aria-label={ariaLabel}
            data-viewport-ui={viewportUi ? "" : undefined}
          >
            <MenuEntries entries={items} ctx={ctx} />
          </BaseContextMenu.Popup>
        </BaseContextMenu.Positioner>
      </BaseContextMenu.Portal>
    </BaseContextMenu.Root>
  );
}
