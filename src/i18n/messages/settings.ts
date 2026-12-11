const en = {
  settings: "Settings",
  close: "Close",
  closeSettings: "Close Settings",
  /** Search field above the category list; "/" focuses it. */
  searchSettings: "Search settings",
  searchPlaceholder: "Search",
  noResults: "No settings match your search.",
  categories: "Settings categories",
  restoreDefaults: "Restore defaults",
  /** Second step of the two-step restore button. */
  confirmRestoreDefaults: "Click again to restore",

  // Sidebar group captions
  groupApplication: "Application",
  groupEditor: "Editor",

  // Categories
  categoryGeneral: "General",
  categoryViewport: "Viewport",
  categoryConsole: "Console",
  categoryTimeline: "Timeline",

  // Sections
  sectionAppearance: "Appearance",
  sectionDisplay: "Display",
  sectionCamera: "Camera",
  sectionLighting: "Lighting",
  sectionLog: "Log",

  // General
  language: "Language",
  languageDescription: "The language of menus, panels and messages; System follows the OS language.",
  languageSystem: "System",
  // Language names are written in their own language in both locales.
  languageEnglish: "English",
  languageJapanese: "日本語",
  uiScale: "UI scale",
  uiScaleDescription: "Scales text, controls and panels across the whole window.",

  // Viewport: display
  displayMode: "Display mode",
  displayModeDescription: "Draws the scene with lighting, or as a wireframe of its edges.",
  displayLit: "Lit",
  displayWireframe: "Wireframe",
  showGrid: "Grid",
  showGridDescription: "Shows the ground grid on the XZ plane.",
  showBones: "Bones",
  showBonesDescription: "Draws the bones of skinned meshes over the model.",
  debugOverlay: "Debug overlay",
  debugOverlayDescription: "Shows the renderer, surface size and scale factor in the corner of the viewport.",

  // Viewport: camera
  projection: "Projection",
  projectionDescription: "Perspective shows depth; orthographic keeps parallel lines parallel.",
  projectionPerspective: "Perspective",
  projectionOrthographic: "Orthographic",
  fov: "FOV",
  fovDescription: "The vertical field of view of the perspective camera.",

  // Viewport: lighting
  exposure: "Exposure",
  exposureDescription: "Multiplies the brightness of the rendered image before tonemapping.",
  tonemap: "Tonemap",
  tonemapDescription: "Maps bright lighting values to the range of the display.",
  tonemapNone: "None",
  tonemapReinhard: "Reinhard",
  tonemapAces: "ACES",
  ambient: "Ambient",
  ambientDescription: "The strength of the uniform light that fills unlit areas.",
  shadows: "Shadows",
  shadowsDescription: "Casts shadows from the scene's lights.",
  shadowResolution: "Shadow resolution",
  shadowResolutionDescription: "The size of the shadow map; higher values give sharper shadows at a higher cost.",
  shadowSoftness: "Shadow softness",
  shadowSoftnessDescription: "Blurs the edges of shadows; 0 keeps them hard.",
  backgroundMode: "Background",
  backgroundModeDescription: "Clears the viewport to the default colour or to a solid colour.",
  backgroundDefault: "Default",
  backgroundSolid: "Solid",

  // Console
  minimumLevel: "Minimum level",
  minimumLevelDescription: "Hides console entries below this level.",
  levelInfo: "Info",
  levelWarn: "Warn",
  levelError: "Error",
  autoScroll: "Auto-scroll",
  autoScrollDescription: "Keeps the console scrolled to the newest entry.",

  // Timeline
  frameRate: "Frame rate",
  frameRateDescription: "Grid, snapping and frame stepping unit. Does not change native playback speed.",
};

const ja = {
  settings: "設定",
  close: "閉じる",
  closeSettings: "設定を閉じる",
  searchSettings: "設定を検索",
  searchPlaceholder: "検索",
  noResults: "一致する設定はありません。",
  categories: "設定のカテゴリー",
  restoreDefaults: "デフォルトに戻す",
  confirmRestoreDefaults: "もう一度押すと戻します",

  groupApplication: "アプリケーション",
  groupEditor: "エディター",

  categoryGeneral: "一般",
  categoryViewport: "ビューポート",
  categoryConsole: "コンソール",
  categoryTimeline: "タイムライン",

  sectionAppearance: "外観",
  sectionDisplay: "表示",
  sectionCamera: "カメラ",
  sectionLighting: "ライティング",
  sectionLog: "ログ",

  language: "言語",
  languageDescription: "メニュー、パネル、メッセージの言語です。システムは OS の言語に従います。",
  languageSystem: "システム",
  languageEnglish: "English",
  languageJapanese: "日本語",
  uiScale: "UI スケール",
  uiScaleDescription: "ウィンドウ全体の文字、コントロール、パネルを拡大・縮小します。",

  displayMode: "表示モード",
  displayModeDescription: "シーンをライティング付きで描くか、辺のワイヤーフレームで描くかを選びます。",
  displayLit: "シェーディング",
  displayWireframe: "ワイヤーフレーム",
  showGrid: "グリッド",
  showGridDescription: "XZ 平面に地面のグリッドを表示します。",
  showBones: "ボーン",
  showBonesDescription: "スキンメッシュのボーンをモデルに重ねて表示します。",
  debugOverlay: "デバッグオーバーレイ",
  debugOverlayDescription: "ビューポートの隅にレンダラー、サーフェスのサイズ、スケール係数を表示します。",

  projection: "投影",
  projectionDescription: "透視投影は奥行きを表し、平行投影は平行な線を平行のまま保ちます。",
  projectionPerspective: "透視投影",
  projectionOrthographic: "平行投影",
  fov: "視野角",
  fovDescription: "透視投影カメラの垂直方向の視野角です。",

  exposure: "露出",
  exposureDescription: "トーンマップの前に、描画結果の明るさに掛ける倍率です。",
  tonemap: "トーンマップ",
  tonemapDescription: "明るいライティングの値をディスプレイの範囲に収めます。",
  tonemapNone: "なし",
  tonemapReinhard: "Reinhard",
  tonemapAces: "ACES",
  ambient: "環境光",
  ambientDescription: "光の当たらない部分を均一に照らす光の強さです。",
  shadows: "シャドウ",
  shadowsDescription: "シーンのライトから影を落とします。",
  shadowResolution: "シャドウの解像度",
  shadowResolutionDescription: "シャドウマップのサイズです。大きいほど影は鮮明になり、負荷は高くなります。",
  shadowSoftness: "シャドウのぼかし",
  shadowSoftnessDescription: "影の輪郭をぼかします。0 でくっきりした影になります。",
  backgroundMode: "背景",
  backgroundModeDescription: "ビューポートを既定の色か単色でクリアします。",
  backgroundDefault: "既定",
  backgroundSolid: "単色",

  minimumLevel: "最小レベル",
  minimumLevelDescription: "このレベルより低いコンソールのエントリーを隠します。",
  levelInfo: "情報",
  levelWarn: "警告",
  levelError: "エラー",
  autoScroll: "自動スクロール",
  autoScrollDescription: "コンソールを常に最新のエントリーまでスクロールします。",

  frameRate: "フレームレート",
  frameRateDescription: "グリッド・スナップ・コマ送りの単位。ネイティブ再生の速度は変わりません。",
} satisfies typeof en;

export const settingsMessages = { en, ja };

export type SettingsMessageKey = keyof typeof en;
