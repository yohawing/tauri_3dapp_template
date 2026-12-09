import { useRef } from "react";
import { Toggle } from "../components/controls/Toggle";
import { Dialog, Select } from "../components/primitives";
import { useT } from "../i18n";
import {
  CONSOLE_LEVELS,
  LANGUAGE_SETTINGS,
  UI_SCALES,
  isUiScale,
  type ConsoleLevel,
  type Settings,
} from "./model";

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

function isConsoleLevel(value: string): value is ConsoleLevel {
  return (CONSOLE_LEVELS as readonly string[]).includes(value);
}

function isLanguageSetting(value: string): value is Settings["ui"]["language"] {
  return (LANGUAGE_SETTINGS as readonly string[]).includes(value);
}

/**
 * Settings on the Dialog primitive (focus trap, Esc and backdrop close come
 * from Base UI). Every control applies immediately; there is no footer
 * button, so the only ink fills in the dialog are the toggles that are on.
 */
export function SettingsModal({ open, settings, onChange, onClose }: SettingsModalProps) {
  const t = useT("settings");
  const tConsole = useT("console");
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const commitSettings = (update: (current: Settings) => Settings) => {
    const next = updateSettings(settingsRef.current, update);
    settingsRef.current = next;
    onChange(next);
  };

  const setDebugOverlay = (debugOverlay: boolean) => {
    commitSettings((current) => ({
      ...current,
      viewport: { ...current.viewport, debugOverlay },
    }));
  };

  const setUiScale = (value: string) => {
    const scale = Number(value);
    if (!isUiScale(scale)) return;
    commitSettings((current) => ({
      ...current,
      ui: { ...current.ui, scale },
    }));
  };

  const setLanguage = (value: string) => {
    if (!isLanguageSetting(value)) return;
    commitSettings((current) => ({
      ...current,
      ui: { ...current.ui, language: value },
    }));
  };

  const setMinimumLevel = (value: string) => {
    if (!isConsoleLevel(value)) return;
    commitSettings((current) => ({
      ...current,
      console: { ...current.console, minimumLevel: value },
    }));
  };

  const setAutoScroll = (autoScroll: boolean) => {
    commitSettings((current) => ({
      ...current,
      console: { ...current.console, autoScroll },
    }));
  };

  const languageLabels: Record<Settings["ui"]["language"], string> = {
    system: t.languageSystem,
    en: t.languageEnglish,
    ja: t.languageJapanese,
  };
  const levelLabels: Record<ConsoleLevel, string> = {
    info: tConsole.info,
    warn: tConsole.warn,
    error: tConsole.error,
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t.settings}
      closeLabel={t.closeSettings}
      className="settings-modal"
    >
      <section className="settings-modal__section" aria-labelledby="settings-appearance-title">
        <h3 id="settings-appearance-title" className="settings-modal__section-title">
          {t.appearance}
        </h3>
        <div className="settings-modal__field">
          <span className="settings-modal__label">{t.uiScale}</span>
          <Select
            className="settings-modal__select"
            ariaLabel={t.uiScale}
            value={String(settings.ui.scale)}
            onValueChange={setUiScale}
            options={UI_SCALES.map((scale) => ({
              value: String(scale),
              label: `${Math.round(scale * 100)}%`,
            }))}
          />
        </div>
        <div className="settings-modal__field">
          <span className="settings-modal__label">{t.language}</span>
          <Select
            className="settings-modal__select"
            ariaLabel={t.language}
            value={settings.ui.language}
            onValueChange={setLanguage}
            options={LANGUAGE_SETTINGS.map((language) => ({
              value: language,
              label: languageLabels[language],
            }))}
          />
        </div>
      </section>

      <section className="settings-modal__section" aria-labelledby="settings-viewport-title">
        <h3 id="settings-viewport-title" className="settings-modal__section-title">
          {t.viewport}
        </h3>
        <Toggle
          className="settings-modal__toggle"
          variant="checkbox"
          checked={settings.viewport.debugOverlay}
          onChange={setDebugOverlay}
          label={t.showDebugOverlay}
        />
      </section>

      <section className="settings-modal__section" aria-labelledby="settings-console-title">
        <h3 id="settings-console-title" className="settings-modal__section-title">
          {t.console}
        </h3>
        <div className="settings-modal__field">
          <span className="settings-modal__label">{t.minimumLevel}</span>
          <Select
            className="settings-modal__select"
            ariaLabel={t.minimumLevel}
            value={settings.console.minimumLevel}
            onValueChange={setMinimumLevel}
            options={CONSOLE_LEVELS.map((level) => ({ value: level, label: levelLabels[level] }))}
          />
        </div>
        <Toggle
          className="settings-modal__toggle"
          variant="checkbox"
          checked={settings.console.autoScroll}
          onChange={setAutoScroll}
          label={t.autoScrollNewEntries}
        />
      </section>
    </Dialog>
  );
}
