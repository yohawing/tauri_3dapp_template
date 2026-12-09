// Console chrome only. Message bodies, level/source tags in entry rows and
// Rust diagnostics are never translated.
const en = {
  console: "Console",
  timeline: "Timeline",
  diagnostics: "Console diagnostics",
  resize: "Resize Console",
  bottomPanel: "Bottom panel",
  entries: (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`,
  levelFilter: "Console level filter",
  all: "All",
  info: "Info",
  warn: "Warn",
  error: "Error",
  filterMessages: "Filter console messages",
  filter: "Filter…",
  copyAll: "Copy All",
  copied: "Copied",
  copyFailed: "Copy failed",
  clear: "Clear",
  autoScroll: "Auto-scroll",
  empty: "No diagnostics in this view.",
  cleared: "Console cleared.",
  /** Live-region announcement; `level` and `source` are raw tags and stay untranslated. */
  newEntry: (timestamp: string, level: string, source: string, additional: boolean) =>
    `${timestamp}: ${additional ? "Another" : "New"} ${level} diagnostic from ${source}.`,
};

const ja = {
  console: "コンソール",
  timeline: "タイムライン",
  diagnostics: "コンソール診断",
  resize: "コンソールのサイズを変更",
  bottomPanel: "下部パネル",
  entries: (count: number) => `${count} 件`,
  levelFilter: "コンソールのレベルフィルター",
  all: "すべて",
  info: "情報",
  warn: "警告",
  error: "エラー",
  filterMessages: "コンソールメッセージを絞り込み",
  filter: "絞り込み…",
  copyAll: "すべてコピー",
  copied: "コピーしました",
  copyFailed: "コピーに失敗しました",
  clear: "クリア",
  autoScroll: "自動スクロール",
  empty: "この表示に該当する診断はありません",
  cleared: "コンソールをクリアしました。",
  newEntry: (timestamp: string, level: string, source: string, additional: boolean) =>
    `${timestamp}: ${source} から${additional ? "別の" : "新しい"} ${level} 診断があります。`,
} satisfies typeof en;

export const consoleMessages = { en, ja };
