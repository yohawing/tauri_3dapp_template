const en = {
  applicationMenu: "Application menu",
  file: "File",
  view: "View",
  renderer: "Renderer",
  newScene: "New Scene",
  open: "Open…",
  importAsset: "Import Asset…",
  save: "Save",
  saveAs: "Save As…",
  undoTransform: "Undo Transform",
  redoTransform: "Redo Transform",
  native: "Native",
  canvas: "Canvas",
  showInspector: "Show Inspector",
  hideInspector: "Hide Inspector",
  /** `errorCount > 0` appends a ` • n` badge, as the menu did before i18n. */
  toggleConsole: (visible: boolean, errorCount: number) =>
    `${visible ? "Hide" : "Show"} Console${errorCount > 0 ? ` • ${errorCount}` : ""}`,
  settings: "Settings…",
  resetLayout: "Reset Layout",
  rendererBackend: "Renderer backend",
  backend: (label: string) => `Backend: ${label}`,
};

const ja = {
  applicationMenu: "アプリケーションメニュー",
  file: "ファイル",
  view: "表示",
  renderer: "レンダラー",
  newScene: "新規シーン",
  open: "開く…",
  importAsset: "アセットをインポート…",
  save: "保存",
  saveAs: "名前を付けて保存…",
  undoTransform: "トランスフォームを元に戻す",
  redoTransform: "トランスフォームをやり直す",
  native: "Native",
  canvas: "Canvas",
  showInspector: "インスペクターを表示",
  hideInspector: "インスペクターを非表示",
  toggleConsole: (visible: boolean, errorCount: number) =>
    `コンソールを${visible ? "非表示" : "表示"}${errorCount > 0 ? ` • ${errorCount}` : ""}`,
  settings: "設定…",
  resetLayout: "レイアウトをリセット",
  rendererBackend: "レンダラーバックエンド",
  backend: (label: string) => `バックエンド: ${label}`,
} satisfies typeof en;

export const menuMessages = { en, ja };
