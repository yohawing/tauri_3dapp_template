# Tauri Native WGPU Hybrid Viewport PoC

Tauri + wgpu renderer でつくるDCC／CGアプリ基盤のテンプレートです

## 必要環境

- Windows 10／11（現在の主検証環境）
- Node.js: Vite 7を実行可能な版（20.19以上、または22.12以上）
- Rust stableとCargo
- WindowsではVisual Studio Build ToolsのDesktop development with C++ workload
- WebView2 Runtime

## セットアップと起動

PowerShellでリポジトリrootから実行します。

```powershell
git submodule update --init --recursive
npm ci
npm run tauri dev
```

Native rendererは`vendor/kiss3d-toon`のforkをpath dependencyとして使用します。このforkではTauriが所有するwindow／event loopへKiss3dを埋め込むためのAPIと、アプリ本体に合わせたwgpu 30対応を追加しています。forkを更新する場合は、先にsubmodule側の変更をcommit／pushし、その後このリポジトリでsubmodule pointerを更新してください。

Timeline Editorも`vendor/timeline-editor`をsubmoduleとして固定し、Frontendからlocal packageとして参照します。更新する場合は公開Repo側のcommitを先にpushし、このリポジトリのsubmodule pointerと`package-lock.json`を更新してください。

Frontendだけをブラウザーで確認する場合:

```powershell
npm run dev
```

ブラウザー単体ではTauri IPCが存在しないため、native rendererやnative Camera操作は動きません。Canvas modeとUI shellの確認用途です。

## 操作

Native mode:

- Drag: Orbit
- Shift + Drag: Pan
- Wheel: Zoom

RendererメニューでNative／Canvasを切り替えます。Canvas modeではThree.jsのOrbitControlsが入力を処理します。

Scene file:

- サンプル: `examples/box.scene.json`、`examples/brainstem.scene.json`
- File > New: 空の`Untitled` Sceneを作成
- File > Open…: `.scene.json`を検証して現在のNative Sceneへ読み込み
- File > Save／Save As…: 現在のCameraを含めて保存
- Shortcuts: `Ctrl+N`、`Ctrl+O`、`Ctrl+S`、`Ctrl+Shift+S`（macOSはCommand）

## 検証

```powershell
npm run verify
```

`npm run verify` はFrontend test／build、Rust fmt、check、clippy、testを順に実行します。

### デザインシステム適合監査（実行時）

ソース文字列を見る`src/styles/styleGuard.test.ts`に加えて、描画済みのページがデザインシステムどおりに見えているかを測る監査があります。Playwright（Chromium）でシナリオごとにページを開き、`src/design/dsAudit.ts`をページへ注入して次を報告します。

- token integrity: `tokens.css`の値と、ページで実際に効いている`:root`の値（`lang(ja)`込み）の差
- palette: `:root`／`html`で宣言された色tokenのどれでもない色（同じrgbで別alphaのものは参考扱い）、mintの使用箇所
- typography: `--font-sans`／`--font-mono`以外の書体、type scale外の文字サイズ、fontの読み込み状況
- radius: 0、`--radius-xs`〜`lg`、pill、円以外の角丸
- heights／form rows: 既存の`sizeAudit`と`formAudit`の結果
- provenance: 操作部品ごとに、効いているCSS ruleがテンプレート由来か、アプリ由来か、vendor由来か

結果は`artifacts/ds-audit/<app>/report.html`（スクリーンショット埋め込み）と`report.json`に出ます。違反があっても終了コードは0です（`--strict`で1）。

テンプレート自身に対して（`npm run dev`を起動した状態で）:

```powershell
npm run audit:ds
# 別ポートのdev serverなら
npm run audit:ds -- --url http://localhost:1433
```

テンプレートを使うアプリに対しては、そのアプリ用のconfigを書き、アプリのVite dev serverを起動したうえで、Playwrightが入っているディレクトリをcwdにして実行します。アプリ側の変更は不要です（監査moduleはこのcheckoutの`src/design/`から配信されます）。

```powershell
cd <app>\apps\web
node <template>\scripts\ds-audit.mjs --config <app>.ds-audit.config.json --out <dir>
```

configは`app`、`baseUrl`、`viewport`、`ignore`（`selector`と`reason`が必須）、`block`（監査中に止めるrequestのURL pattern。データ収集APIなど）、`dsSourcePattern`／`vendorSourcePattern`（ruleの出所判定、省略時は`tauri_3dapp_template*/src/`がテンプレート、`node_modules/`・`vendor/`・`dist/`がvendor）、`scenarios`（`name`、`path`、`lang`、`steps`、`root`）です。stepsは`click`、`press`、`fill`、`waitFor`、`wait`、`hover`、`setInputFiles`を順に実行します。要素単位の除外は`data-ds-exempt="<理由>"`です。provenanceはVite dev serverの`data-vite-dev-id`を使うため、production buildでは「unavailable」になります。

`--sanity`を付けると、各チェックに既知の違反（palette外の色、15px、5pxの角丸、上書きしたtokenなど）を1つずつ注入し、どれかが検出されなければ終了コード1になります。計器が実際に失敗を検出できることの確認用です。

外部BrainStem assetを使う実データgateは通常の自己完結testから分離しています。fixtureをtrackedせず、明示したpathだけを読み込みます。

```powershell
$env:TAURI3D_BRAINSTEM_GLTF = "F:\path\to\BrainStem.gltf"
cargo test --locked --manifest-path src-tauri/Cargo.toml brainstem_metadata_is_available_without_renderer_startup -- --ignored
```

### 開発用診断フラグ

起動前に必要な環境変数を設定します。

```powershell
$env:TAURI3D_LOG_VIEWPORT_RECT = "1"
$env:TAURI3D_LOG_ASSET_DECODE = "1"
$env:VITE_INPUT_SELF_TEST = "1"
$env:VITE_BACKEND_SELF_TEST = "1"
$env:VITE_DOCK_SELF_TEST = "1"
$env:TAURI3D_FORCE_NATIVE_FAILURE = "1"
$env:TAURI3D_FORCE_DEVICE_LOST = "1"
npm run tauri dev
```

| 変数 | 内容 |
|---|---|
| `TAURI3D_LOG_VIEWPORT_RECT` | Rust側でViewport矩形変更を記録 |
| `TAURI3D_LOG_ASSET_DECODE` | Scene replacementごとのasset種別／instance数、queue／decode／main-thread時間を記録（絶対パスは出力しない） |
| `VITE_INPUT_SELF_TEST` | Pointer／Wheelのscripted入力を一度実行 |
| `VITE_BACKEND_SELF_TEST` | Native→Canvas→Native切替を一度実行 |
| `VITE_DOCK_SELF_TEST` | panel move、Inspector非表示、layout resetを順に実行 |
| `TAURI3D_FORCE_NATIVE_FAILURE` | Native renderer構築直後にunavailableを注入し、自動Canvas fallbackと復旧案内を検証 |
| `TAURI3D_FORCE_DEVICE_LOST` | wgpu deviceを起動後にdestroyし、実Device Lost callbackからCanvas fallbackまでを検証 |

通常起動へ戻す場合はPowerShell sessionを閉じるか、設定した環境変数を削除してください。

## 設計上の境界

- Scene、Selection、Cameraなどの正本は最終的にNative Rust側へ置く。
- ReactはUI Projectionと入力layerを担当する。
- Canvas backendはSafe Mode／Previewであり、Nativeとの完全な描画一致を目標にしない。
- NativeとCanvasでGPU resourceを共有しない。
- `ViewportHost`のDOM contractを共通化し、Renderer backendでUI layoutを変えない。
- 将来のshell交換に備え、core／renderer／protocolをTauri固有処理から分離する。

## 関連文書

- [`docs/IDEA.md`](docs/IDEA.md): PoCの目的、成功条件、採否ゲート

詳細なTODO、検証台帳、設計メモ、実装計画はローカル作業資料としてGit管理外に置きます。リポジトリで公開する文書は、このREADMEと`docs/IDEA.md`を正とします。

## License

MIT
