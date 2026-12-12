import { useLayoutEffect, useMemo, useState } from "react";
import type { EditorAction } from "../actions/editorActions";
import { RangeViewport, type RangeViewportValue } from "../components/controls/RangeViewport";
import { ScalarBar } from "../components/controls/ScalarBar";
import { AxisField, ScrubField } from "../components/controls/ScrubField";
import { Toggle } from "../components/controls/Toggle";
import { Select } from "../components/primitives";
import { ConsoleDrawer } from "../console/ConsoleDrawer";
import { createConsoleStore } from "../console/state";
import { I18nProvider, type Locale } from "../i18n";
import { FieldResetTextProvider } from "../shell/FieldResetTextProvider";
import { Inspector } from "../panels/Inspector";
import { MenuBar } from "../panels/MenuBar";
import { Outliner } from "../panels/Outliner";
import { Timeline } from "../panels/Timeline";
import { DEFAULT_SETTINGS, type Settings } from "../settings/model";
import { SettingsModal } from "../settings/SettingsModal";
import { fixtureTimelineDataSource } from "../timeline/adapters/fixtureDataSource";
import { ViewportHost } from "../viewport/ViewportHost";
import { FeedbackSeams } from "./seams/FeedbackSeams";
import { IconSheet } from "./seams/IconSheet";
import { NoticeSeams } from "./seams/NoticeSeams";
import { PrimitivesSeams } from "./seams/PrimitivesSeams";
import { PropertySeams } from "./seams/PropertySeams";
import { SizeAuditStory } from "./seams/SizeAuditStory";
import "./shellComponents.css";

function makeActions(): readonly EditorAction[] {
  const noop = () => undefined;
  return [
    { id: "file.new", label: "New Scene", shortcut: { code: "KeyN", primary: true }, enabled: true, run: noop },
    { id: "file.open", label: "Open…", shortcut: { code: "KeyO", primary: true }, enabled: true, run: noop },
    { id: "file.import", label: "Import Asset…", enabled: true, run: noop },
    { id: "file.save", label: "Save", shortcut: { code: "KeyS", primary: true }, enabled: true, run: noop },
    { id: "file.saveAs", label: "Save As…", shortcut: { code: "KeyS", primary: true, shift: true }, enabled: false, run: noop },
    { id: "renderer.native", label: "Native wgpu", enabled: true, checked: true, run: noop },
    { id: "renderer.canvas", label: "Canvas fallback", enabled: true, checked: false, run: noop },
    { id: "view.inspector.toggle", label: "Inspector", enabled: true, checked: true, run: noop },
    { id: "view.console.toggle", label: "Console", enabled: true, checked: true, run: noop },
    { id: "view.settings.open", label: "Settings…", enabled: true, run: noop },
    { id: "view.layout.reset", label: "Reset Layout", enabled: true, run: noop },
  ];
}

function Story({
  id,
  title,
  note,
  className = "",
  children,
}: {
  id: string;
  title: string;
  note: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={`component-story ${className}`}>
      <header className="component-story__header">
        <div><strong>{title}</strong><span>{note}</span></div>
        <code>production</code>
      </header>
      <div className="component-story__stage">{children}</div>
    </section>
  );
}

const storyLinks = [
  ["menu-bar", "MenuBar"],
  ["controls", "Controls"],
  ["outliner", "Outliner"],
  ["inspector", "Inspector"],
  ["viewport", "ViewportHost"],
  ["timeline", "Timeline"],
  ["console", "ConsoleDrawer"],
  ["settings", "SettingsModal"],
  ["seams-icons", "Icons"],
  ["seams-primitives", "Primitives"],
  ["seams-property", "Property panel"],
  ["seams-feedback", "Data and feedback"],
  ["seams-notices", "Notices and fields"],
  ["size-audit", "Size audit"],
] as const;

const LOCALES: readonly { locale: Locale; label: string }[] = [
  { locale: "en", label: "EN" },
  { locale: "ja", label: "JA" },
];

export function ShellComponentsPage() {
  const actions = useMemo(makeActions, []);
  // Review both locales: the provider feeds every production component's
  // useT, and the document language turns on the `:root:lang(ja)` tokens.
  const [locale, setLocale] = useState<Locale>("en");
  useLayoutEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => ({
    ui: { ...DEFAULT_SETTINGS.ui },
    viewport: { ...DEFAULT_SETTINGS.viewport },
    console: { ...DEFAULT_SETTINGS.console },
    timeline: { ...DEFAULT_SETTINGS.timeline },
  }));
  useLayoutEffect(() => {
    document.documentElement.style.fontSize = `${settings.ui.scale * 16}px`;
  }, [settings.ui.scale]);
  const [scalarPreview, setScalarPreview] = useState(0.62);
  const [rangePreview, setRangePreview] = useState<RangeViewportValue>({ start: 12, end: 62 });
  const [scrubPreview, setScrubPreview] = useState(0.42);
  const [checkPreview, setCheckPreview] = useState(true);
  const [shadingPreview, setShadingPreview] = useState("smooth");
  const [positionPreview, setPositionPreview] = useState<[number, number, number]>([0, 0.982, -0.031]);
  const [rotationPreview, setRotationPreview] = useState<[number, number, number]>([12.5, -90, 0]);
  const [consoleStore] = useState(() => {
    const store = createConsoleStore({ capacity: 20 });
    store.appendMany([
      { timestamp: "2026-08-09T08:05:20.120Z", level: "info", source: "scene", message: "Scene projection connected" },
      { timestamp: "2026-08-09T08:05:20.331Z", level: "info", source: "viewport", message: "rect x=220 y=24 w=940 h=634" },
      { timestamp: "2026-08-09T08:05:21.004Z", level: "warn", source: "renderer", message: "Canvas fallback is available" },
      { timestamp: "2026-08-09T08:05:22.482Z", level: "error", source: "frontend", message: "Example error state for visual review" },
    ]);
    return store;
  });

  return (
    <I18nProvider locale={locale}>
      <FieldResetTextProvider>
      <main className="components-page">
        <aside className="components-page__nav">
          <div><strong>Tauri3D UI</strong><span>Production component catalog</span></div>
          <nav aria-label="Component stories">
            {storyLinks.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
        </aside>
        <div className="components-page__content">
          <header className="components-page__intro">
            <div><span className="components-page__eyebrow">Actual components</span><h1>Shell component catalog</h1><p>本番コードを直接マウント。比較専用の複製コンポーネントは使用していません。</p></div>
            <div className="components-page__locale" role="group" aria-label="Catalog language">
              {LOCALES.map((option) => (
                <button
                  key={option.locale}
                  type="button"
                  aria-pressed={locale === option.locale}
                  onClick={() => setLocale(option.locale)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </header>

          <Story id="menu-bar" title="MenuBar" note="menus, renderer segmented control, disabled command" className="component-story--menubar">
            <MenuBar actions={actions} backendLabel="Native wgpu" documentLabel="Built-in Scene" isMac={false} />
          </Story>

          <Story id="controls" title="Compact controls" note="production ScalarBar, RangeViewport, Toggle, Select, ScrubField and AxisField with state variants" className="component-story--controls">
            <div className="controls-preview">
              <div className="controls-preview__item"><span>ScalarBar</span><ScalarBar aria-label="Material preview" value={scalarPreview} onChange={setScalarPreview} /><output>{scalarPreview.toFixed(2)}</output></div>
              <div className="controls-preview__item"><span>RangeViewport</span><RangeViewport aria-label="Zoom range preview" start={rangePreview.start} end={rangePreview.end} onChange={setRangePreview} /><output>{rangePreview.start.toFixed(0)}–{rangePreview.end.toFixed(0)}</output></div>
              <div className="controls-preview__item"><Toggle variant="checkbox" checked={checkPreview} onChange={setCheckPreview} label="Cast shadows" /></div>
              <div className="controls-preview__item"><span>Select</span><Select ariaLabel="Shading" value={shadingPreview} onValueChange={setShadingPreview} options={[{ value: "smooth", label: "Smooth" }, { value: "flat", label: "Flat" }]} /></div>
              <div className="controls-preview__item"><span>Disabled</span><ScalarBar aria-label="Disabled preview" value={0.35} onChange={() => undefined} disabled /><Toggle variant="checkbox" checked={false} onChange={() => undefined} aria-label="Disabled checkbox" disabled /></div>
              <div className="controls-preview__item"><span>ScrubField</span><ScrubField aria-label="Blend" value={scrubPreview} onChange={setScrubPreview} step={0.01} decimals={2} min={0} max={1} /></div>
              <div className="controls-preview__item"><span>ScrubField</span><ScrubField aria-label="Fov" value={50} onChange={() => undefined} unit="°" decimals={1} disabled /></div>
              <div className="controls-preview__item"><span>ScrubField</span><ScrubField aria-label="Length" value={1.8} onChange={() => undefined} unit="m" decimals={2} selected /></div>
              <div className="controls-preview__item controls-preview__item--wide"><span>AxisField</span><AxisField label="Position" value={positionPreview} onChange={setPositionPreview} step={0.01} decimals={3} selectedAxis={1} /></div>
              <div className="controls-preview__item"><span>AxisField</span><AxisField label="Rotation" value={rotationPreview} onChange={setRotationPreview} step={0.5} decimals={1} unit="°" /></div>
            </div>
          </Story>

          <div className="components-page__panel-grid">
            <Story id="outliner" title="Outliner" note="tree, selection, visibility, search" className="component-story--panel"><Outliner /></Story>
            <Story id="inspector" title="Inspector" note="transform, material, light, rendering" className="component-story--panel"><Inspector /></Story>
            <Story id="viewport" title="ViewportHost" note="native transparent hole and diagnostics" className="component-story--panel component-story--viewport"><ViewportHost mode="native" /></Story>
          </div>

          <Story id="timeline" title="Timeline" note="full transport, range, tracks, clips, keys" className="component-story--timeline"><Timeline dataSource={fixtureTimelineDataSource} variant="full" /></Story>
          <Story id="console" title="ConsoleDrawer" note="all levels, filters, search, clipboard, auto-scroll" className="component-story--console"><ConsoleDrawer store={consoleStore} /></Story>
          <Story id="settings" title="SettingsModal" note="two-pane settings window from the registry: category tabs, search (/), grouped cards, restore defaults; opens over the page like the app" className="component-story--modal">
            <button type="button" className="components-page__open-button" onClick={() => { setLocale("en"); setSettingsOpen(true); }}>Open settings (EN)</button>
            <button type="button" className="components-page__open-button" onClick={() => { setLocale("ja"); setSettingsOpen(true); }}>設定を開く (JA)</button>
            <SettingsModal open={settingsOpen} settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />
          </Story>
          <Story id="seams-icons" title="Icons" note="Lucide set at 16 / 14 / 12 on panel and raised"><IconSheet /></Story>
          <Story id="seams-primitives" title="Primitives" note="Base UI floating layer: menubar, menu, select, tooltip, popover, dialog"><PrimitivesSeams /></Story>
          <Story id="seams-property" title="Property panel" note="field kinds and states, sample sections, row hints"><PropertySeams /></Story>
          <Story id="seams-feedback" title="Data and feedback" note="Button, Badge, ProgressBar / Spinner, DataTable, FileDropSlot and a consent dialog"><FeedbackSeams /></Story>
          <Story id="seams-notices" title="Notices and fields" note="Banner, ErrorBlock, TextField / TextArea, Disclosure and EmptyState in every tone and state"><NoticeSeams /></Story>
          <Story id="size-audit" title="Size audit" note="rendered heights per component class against the height scale (also window.__t3SizeAudit() in dev)"><SizeAuditStory /></Story>
        </div>
      </main>
      </FieldResetTextProvider>
    </I18nProvider>
  );
}
