import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Toggle } from "../components/controls/Toggle";
import { Icon } from "../components/icons";
import { ScalarField } from "../components/property";
import { Dialog, DialogCloseButton, DialogTitle, Select } from "../components/primitives";
import { useT } from "../i18n";
import type { SettingsMessageKey } from "../i18n/messages/settings";
import { boundSearchQuery } from "../searchQuery";
import type { Settings } from "./model";
import {
  SETTINGS_REGISTRY,
  isCategoryAtDefaults,
  restoreCategoryDefaults,
  searchSettings,
  type SettingsCategory,
  type SettingsItem,
} from "./registry";

export interface SettingsModalProps {
  open: boolean;
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}

export function updateSettings(settings: Settings, update: (current: Settings) => Settings): Settings {
  // This helper keeps every control immediate while preserving the controlled
  // component contract expected by App. The parent owns persistence and the
  // consumers of the values.
  return update(settings);
}

/** How long the armed "Restore defaults" button waits for its second press. */
export const RESTORE_CONFIRM_MS = 4000;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA";
}

/**
 * A two-pane settings window on the Dialog primitive: a category sidebar with
 * search, and a content pane of grouped cards rendered from
 * `SETTINGS_REGISTRY`. Every control applies immediately. Esc clears the
 * search first and closes the dialog second; "/" focuses the search.
 */
export function SettingsModal({ open, settings, onChange, onClose }: SettingsModalProps) {
  const t = useT("settings");
  const text = (key: SettingsMessageKey) => t[key];
  const baseId = useId();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const searchRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  const [categoryId, setCategoryId] = useState(SETTINGS_REGISTRY[0].id);
  const [query, setQuery] = useState("");
  const queryRef = useRef(query);
  queryRef.current = query;
  const [restoreArmed, setRestoreArmed] = useState(false);

  const category = SETTINGS_REGISTRY.find((entry) => entry.id === categoryId) ?? SETTINGS_REGISTRY[0];
  const searching = query.trim().length > 0;
  const results = useMemo(() => (searching ? searchSettings(query, (key) => t[key]) : []), [query, searching, t]);

  // A fresh open starts unarmed and without a stale query.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setRestoreArmed(false);
    }
  }, [open]);

  useEffect(() => {
    if (!restoreArmed) return;
    const timer = window.setTimeout(() => setRestoreArmed(false), RESTORE_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [restoreArmed]);

  const commitSettings = (update: (current: Settings) => Settings) => {
    const next = updateSettings(settingsRef.current, update);
    settingsRef.current = next;
    onChange(next);
  };

  const selectCategory = (id: string, focus = false) => {
    setCategoryId(id);
    setQuery("");
    setRestoreArmed(false);
    if (focus) tabRefs.current.get(id)?.focus();
  };

  const onNavKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = SETTINGS_REGISTRY.findIndex((entry) => entry.id === category.id);
    const last = SETTINGS_REGISTRY.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = index >= last ? 0 : index + 1;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = index <= 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    selectCategory(SETTINGS_REGISTRY[next].id, true);
  };

  const onFrameKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  const atDefaults = isCategoryAtDefaults(settings, category);
  const onRestore = () => {
    if (atDefaults) return;
    if (!restoreArmed) {
      setRestoreArmed(true);
      return;
    }
    setRestoreArmed(false);
    commitSettings((current) => restoreCategoryDefaults(current, category));
  };

  const tabId = (id: string) => `${baseId}-tab-${id}`;
  const panelId = `${baseId}-panel`;

  // Consecutive categories with the same group share one caption.
  const navGroups: { groupKey: SettingsMessageKey; categories: SettingsCategory[] }[] = [];
  for (const entry of SETTINGS_REGISTRY) {
    const lastGroup = navGroups[navGroups.length - 1];
    if (lastGroup?.groupKey === entry.groupKey) lastGroup.categories.push(entry);
    else navGroups.push({ groupKey: entry.groupKey, categories: [entry] });
  }

  const renderRow = (item: SettingsItem) => (
    <SettingsRow
      key={item.id}
      item={item}
      settings={settings}
      idPrefix={baseId}
      text={text}
      onCommit={commitSettings}
    />
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next, reason) => {
        if (next) return;
        if (reason === "escape-key" && queryRef.current.length > 0) {
          setQuery("");
          searchRef.current?.focus();
          return;
        }
        onClose();
      }}
      title={t.settings}
      closeLabel={t.closeSettings}
      className="settings-modal"
      layout="custom"
      initialFocus={searchRef}
    >
      <div className="settings-modal__frame" onKeyDown={onFrameKeyDown}>
        <aside className="settings-modal__sidebar">
          <label className="settings-modal__search">
            <Icon name="search" size={14} className="settings-modal__search-icon" />
            <input
              ref={searchRef}
              className="settings-modal__search-input"
              type="text"
              role="searchbox"
              value={query}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchSettings}
              aria-controls={panelId}
              onChange={(event) => setQuery(boundSearchQuery(event.currentTarget.value))}
            />
            <kbd className="settings-modal__search-key" aria-hidden="true">/</kbd>
          </label>
          <div
            className="settings-modal__nav"
            role="tablist"
            aria-orientation="vertical"
            aria-label={t.categories}
            onKeyDown={onNavKeyDown}
          >
            {navGroups.map((group) => (
              <div key={group.groupKey} className="settings-modal__nav-group" role="presentation">
                <div className="settings-modal__nav-caption" aria-hidden="true">{t[group.groupKey]}</div>
                {group.categories.map((entry) => {
                  const active = entry.id === category.id;
                  return (
                    <button
                      key={entry.id}
                      ref={(element) => {
                        if (element) tabRefs.current.set(entry.id, element);
                        else tabRefs.current.delete(entry.id);
                      }}
                      id={tabId(entry.id)}
                      type="button"
                      role="tab"
                      className="settings-modal__category"
                      aria-selected={active}
                      aria-controls={panelId}
                      tabIndex={active ? 0 : -1}
                      onClick={() => selectCategory(entry.id)}
                    >
                      <Icon name={entry.icon} size={14} />
                      <span className="settings-modal__category-label">{t[entry.titleKey]}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        <section className="settings-modal__main">
          <header className="settings-modal__header">
            <DialogTitle className="settings-modal__crumbs">
              <span className="settings-modal__crumb">{t.settings}</span>
              <span className="settings-modal__crumb-separator" aria-hidden="true"> / </span>
              <span className="settings-modal__crumb settings-modal__crumb--current">
                {searching ? t.searchPlaceholder : t[category.titleKey]}
              </span>
            </DialogTitle>
            <div className="settings-modal__header-actions">
              {!searching && (
                <button
                  type="button"
                  className="settings-modal__restore"
                  data-armed={restoreArmed || undefined}
                  // aria-disabled, not disabled: the button keeps focus after it restores.
                  aria-disabled={atDefaults || undefined}
                  onClick={onRestore}
                  onBlur={() => setRestoreArmed(false)}
                >
                  <Icon name="rotate-ccw" size={14} />
                  <span>{restoreArmed ? t.confirmRestoreDefaults : t.restoreDefaults}</span>
                </button>
              )}
              <DialogCloseButton label={t.closeSettings} />
            </div>
          </header>

          <div
            id={panelId}
            className="settings-modal__scroll"
            role="tabpanel"
            aria-labelledby={searching ? undefined : tabId(category.id)}
            aria-label={searching ? t.searchSettings : undefined}
          >
            <div className="settings-modal__content">
              {searching ? (
                results.length === 0 ? (
                  <p className="settings-modal__empty">{t.noResults}</p>
                ) : (
                  results.map((group) => (
                    <SettingsGroup key={group.category.id} title={t[group.category.titleKey]}>
                      {group.items.map(renderRow)}
                    </SettingsGroup>
                  ))
                )
              ) : (
                category.sections.map((section) => (
                  <SettingsGroup key={section.id} title={t[section.titleKey]}>
                    {section.items.map(renderRow)}
                  </SettingsGroup>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </Dialog>
  );
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-modal__section">
      <h2 className="settings-modal__section-title">{title}</h2>
      <div className="settings-modal__card">{children}</div>
    </section>
  );
}

interface SettingsRowProps {
  item: SettingsItem;
  settings: Settings;
  idPrefix: string;
  text: (key: SettingsMessageKey) => string;
  onCommit: (update: (current: Settings) => Settings) => void;
}

/** Title and description on the left, the control on the right. */
function SettingsRow({ item, settings, idPrefix, text, onCommit }: SettingsRowProps) {
  const title = text(item.titleKey);
  const descriptionId = `${idPrefix}-${item.id}-description`;
  let control: ReactNode;
  switch (item.kind) {
    case "select":
      control = (
        <Select
          className="settings-modal__select"
          size="md"
          ariaLabel={title}
          ariaDescribedBy={descriptionId}
          value={item.get(settings)}
          onValueChange={(value) => onCommit((current) => item.set(current, value))}
          options={item.options.map((option) => ({
            value: option.value,
            label: "key" in option.label ? text(option.label.key) : option.label.text,
          }))}
        />
      );
      break;
    case "toggle":
      control = (
        <Toggle
          variant="switch"
          aria-label={title}
          aria-describedby={descriptionId}
          checked={item.get(settings)}
          onChange={(value) => onCommit((current) => item.set(current, value))}
        />
      );
      break;
    case "scalar":
      control = (
        <ScalarField
          className="settings-modal__scalar"
          size="md"
          aria-label={title}
          aria-describedby={descriptionId}
          value={item.get(settings)}
          min={item.min}
          max={item.max}
          step={item.step}
          unit={item.unit}
          onChange={(value) => onCommit((current) => item.set(current, value))}
        />
      );
      break;
  }
  return (
    <div className="settings-modal__row" data-setting={item.id}>
      <div className="settings-modal__row-text">
        <span className="settings-modal__row-title">{title}</span>
        <p id={descriptionId} className="settings-modal__row-description">{text(item.descriptionKey)}</p>
      </div>
      <div className="settings-modal__row-control">{control}</div>
    </div>
  );
}
