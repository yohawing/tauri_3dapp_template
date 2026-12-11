import { useState } from "react";
import { Button } from "../../components/controls/Button";
import { ScrubField } from "../../components/controls/ScrubField";
import { Disclosure } from "../../components/data/Disclosure";
import { Banner, EmptyState, ErrorBlock, type BannerTone } from "../../components/feedback";
import { TextArea } from "../../components/input/TextArea";
import { TextField } from "../../components/input/TextField";
import { Select } from "../../components/primitives";
import { PropertyPanel, PropertyRow, PropertySection } from "../../components/property";
import "./NoticeSeams.css";

/*
 * Notices and fields sheet: Banner (every tone, action, dismiss),
 * ErrorBlock (with and without raw detail, Copy, Retry), TextField /
 * TextArea (sizes, icon + clear, hint, error, read-only, disabled,
 * auto-grow, inside a PropertySection next to ScrubField and Select),
 * Disclosure (uncontrolled, controlled, with actions) and EmptyState
 * (default and compact). Components take every string as a prop; the
 * catalog passes retargeting-flavoured English plus one Japanese row
 * (lang="ja") per component where text width matters.
 */

const TONES: readonly { tone: BannerTone; title: string; message: string }[] = [
  { tone: "info", title: "Preview", message: "Only the first 300 frames are retargeted in the browser." },
  { tone: "ok", title: "Characterized", message: "52 of 52 bones mapped to the target skeleton." },
  { tone: "warn", title: "Check pose", message: "The source rest pose is not a T-pose; arms may drift by up to 14°." },
  { tone: "error", title: "Retarget failed", message: "The solver stopped at frame 216. See the error below." },
];

const CHARACTERIZE_ERROR = `characterize failed: required slot LeftUpperLeg has no match
  source skeleton: mixamorig (65 bones)
  matched: Hips, Spine, Spine1, Spine2, Neck, Head, LeftShoulder, LeftArm,
           LeftForeArm, LeftHand, RightShoulder, RightArm, RightForeArm, RightHand
  missing: LeftUpperLeg, LeftLowerLeg, LeftFoot, RightUpperLeg, RightLowerLeg, RightFoot
  hint: legs are named "mixamorig:LeftUpLeg" but parented under "Armature_Root",
        not under Hips; reparent or pass a profile with an explicit map.
    at characterize (retarget_wasm.js:1)
    at runPipeline (pipeline.ts:212)
    at async onSourceLoaded (ViewportPanel.tsx:604)`;

const SOLVE_ERROR = `solve_frame(216): NaN in local rotation of J_Bip_L_LowerArm
  quaternion = [NaN, NaN, NaN, NaN]
  parent = J_Bip_L_UpperArm, twist = 181.2°`;

const ERROR_LABELS = { detail: "Details", copy: "Copy", copied: "Copied" };
const ERROR_LABELS_JA = { detail: "詳細", copy: "コピー", copied: "コピーしました" };

const SHADING = [
  { value: "smooth", label: "Smooth" },
  { value: "flat", label: "Flat" },
];

export function NoticeSeams() {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [retries, setRetries] = useState(0);
  const [query, setQuery] = useState("LeftUp");
  const [caseLabel, setCaseLabel] = useState("walk_cycle_v3");
  const [token, setToken] = useState("");
  const [notes, setNotes] = useState("Arms drift after frame 200.\nCompare with the HumanIK take.");
  const [boneName, setBoneName] = useState("J_Bip_L_UpperArm");
  const [blend, setBlend] = useState(0.75);
  const [shading, setShading] = useState("smooth");
  const [detailOpen, setDetailOpen] = useState(false);
  const [emptyAction, setEmptyAction] = useState("No action yet");

  const dismiss = (key: string) => setDismissed((keys) => [...keys, key]);
  const shown = (key: string) => !dismissed.includes(key);

  return (
    <div className="notice-seams">
      <section className="notice-seams__section">
        <h3 className="notice-seams__title">Banner</h3>
        <p className="notice-seams__note">
          info, ok, warn and error on a neutral layer-1 strip; only the 2px edge and the glyph take the tone.
          Error is role=alert, the rest role=status.
        </p>
        <div className="notice-seams__stack">
          {TONES.map(({ tone, title, message }) => (
            <Banner key={tone} tone={tone} title={title}>{message}</Banner>
          ))}
          <Banner tone="info">Plain message without a title.</Banner>
          {shown("action") && (
            <Banner
              tone="warn"
              title="Unsaved retarget"
              action={<Button size="sm" variant="secondary">Export</Button>}
              onDismiss={() => dismiss("action")}
              dismissLabel="Dismiss"
            >
              The result is kept only until you load another source.
            </Banner>
          )}
          {shown("ja") && (
            <div lang="ja">
              <Banner tone="warn" onDismiss={() => dismiss("ja")} dismissLabel="閉じる">
                画面幅が狭いため、パネルが重なって表示されることがあります。PC での利用を推奨します。
              </Banner>
            </div>
          )}
          {dismissed.length > 0 && (
            <div className="notice-seams__row">
              <Button size="sm" icon="rotate-ccw" onClick={() => setDismissed([])}>Restore dismissed banners</Button>
            </div>
          )}
        </div>
      </section>

      <section className="notice-seams__section">
        <h3 className="notice-seams__title">ErrorBlock</h3>
        <p className="notice-seams__note">
          The error hue marks the glyph and title only, with no edge bar. The raw text is a collapsible mono block that
          scrolls past 12rem; Copy is left out where the clipboard API is unavailable.
        </p>
        <div className="notice-seams__grid">
          <ErrorBlock
            title="Characterize failed"
            message="The source skeleton has no legs under Hips, so the target cannot be matched."
            detail={CHARACTERIZE_ERROR}
            labels={ERROR_LABELS}
            actions={
              <>
                <Button size="sm" variant="secondary" icon="rotate-ccw" onClick={() => setRetries((value) => value + 1)}>
                  Retry
                </Button>
                <Button size="sm">Choose another file</Button>
              </>
            }
          />
          <ErrorBlock
            title="Retarget failed at frame 216"
            message={`The solver produced an invalid rotation. Retried ${retries} times.`}
            detail={SOLVE_ERROR}
            labels={ERROR_LABELS}
            defaultDetailOpen
          />
          <ErrorBlock title="WebGL could not start" message="The viewport needs WebGL 2. Other panels still work." />
          <div lang="ja">
            <ErrorBlock
              title="キャラクタライズに失敗しました"
              message="ソースのスケルトンに脚のボーンが見つかりません。別のファイルを選んでください。"
              detail={CHARACTERIZE_ERROR}
              labels={ERROR_LABELS_JA}
              actions={<Button size="sm" variant="secondary">再試行</Button>}
            />
          </div>
        </div>
      </section>

      <section className="notice-seams__section">
        <h3 className="notice-seams__title">TextField and TextArea</h3>
        <p className="notice-seams__note">
          md 28 (default) and sm 22 in the field look of Select and ScrubField: layer-1 at rest, a
          hairline-strong rim on hover, layer-3 while typing. Error sets aria-invalid; hint and error describe the
          field.
        </p>
        <div className="notice-seams__fields">
          <TextField label="Case label" hint="Shown in the case list" value={caseLabel} onChange={(event) => setCaseLabel(event.currentTarget.value)} />
          <TextField
            label="Search bones"
            type="search"
            icon="search"
            placeholder="Filter by name"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onClear={() => setQuery("")}
            clearLabel="Clear search"
          />
          <TextField
            label="prod Bearer token"
            type="password"
            placeholder="CASES_API_TOKEN"
            value={token}
            onChange={(event) => setToken(event.currentTarget.value)}
            error="Token rejected (401)"
          />
          <TextField label="Source file" value="walk_cycle_v3.fbx" readOnly hint="Read-only" />
          <TextField label="Target" value="VRoid_A.vrm" disabled />
          <TextField
            label="sm"
            size="sm"
            icon="search"
            placeholder="Filter"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onClear={() => setQuery("")}
            clearLabel="Clear search"
          />
          <div lang="ja">
            <TextField label="ケース名" hint="一覧に表示されます" placeholder="例: 歩行サイクル" error="この名前は既に使われています" />
          </div>
        </div>
        <div className="notice-seams__fields">
          <TextArea label="Notes" hint="Grows to 6 lines, then scrolls" autoGrow rows={2} maxRows={6} value={notes} onChange={(event) => setNotes(event.currentTarget.value)} />
          <TextArea label="Raw solve report" rows={3} value={SOLVE_ERROR} readOnly />
          <TextArea label="Comment" rows={3} disabled placeholder="Sign in to comment" />
        </div>
        <div className="notice-seams__panel">
          <PropertyPanel aria-label="Bone mapping">
            <PropertySection title="Mapping">
              <PropertyRow label="Target bone" reset={{ isDefault: boneName === "J_Bip_L_UpperArm", defaultText: "J_Bip_L_UpperArm", onReset: () => setBoneName("J_Bip_L_UpperArm") }}>
                <TextField size="sm" value={boneName} onChange={(event) => setBoneName(event.currentTarget.value)} />
              </PropertyRow>
              <PropertyRow label="Blend" reset={{ isDefault: blend === 0.75, defaultText: "0.75", onReset: () => setBlend(0.75) }}>
                <ScrubField value={blend} onChange={setBlend} step={0.01} decimals={2} min={0} max={1} />
              </PropertyRow>
              <PropertyRow label="Shading" reset={{ isDefault: shading === "smooth", defaultText: "Smooth", onReset: () => setShading("smooth") }}>
                <Select ariaLabel="Shading" value={shading} onValueChange={setShading} options={SHADING} />
              </PropertyRow>
              <PropertyRow label="Source path" reset={{ none: "read-only file path" }}>
                <TextField size="sm" value="assets/mixamo/walk_cycle_v3.fbx" readOnly />
              </PropertyRow>
            </PropertySection>
          </PropertyPanel>
        </div>
      </section>

      <section className="notice-seams__section">
        <h3 className="notice-seams__title">Disclosure</h3>
        <p className="notice-seams__note">
          26px summary row; the chevron is the same one PropertySection turns, and stops animating under reduced
          motion.
        </p>
        <div className="notice-seams__stack notice-seams__stack--narrow">
          <Disclosure summary="What is collected">
            The skeleton, the retarget options and the first 300 frames of the source motion at 15 fps. Meshes and
            textures are never uploaded.
          </Disclosure>
          <Disclosure
            summary={detailOpen ? "Hide solver settings" : "Show solver settings"}
            open={detailOpen}
            onOpenChange={setDetailOpen}
          >
            retarget_model v4 · floor contact on · foot IK off · 30 fps
          </Disclosure>
          <Disclosure summary="Solve report" defaultOpen actions={<Button size="sm" icon="copy">Copy</Button>}>
            52 bones · worst frame 216 · worst bone LeftUpperArm (14.2°)
          </Disclosure>
          <div lang="ja">
            <Disclosure summary="収集されるデータの詳細">
              スケルトン、リターゲット設定、ソースモーションの先頭 300 フレーム(15 fps)。メッシュとテクスチャは送信されません。
            </Disclosure>
          </div>
        </div>
      </section>

      <section className="notice-seams__section">
        <h3 className="notice-seams__title">EmptyState</h3>
        <div className="notice-seams__empties">
          <div className="notice-seams__box">
            <EmptyState
              icon="inbox"
              title="No cases yet"
              description="Failed and successful retargets from the web app are collected here."
              primaryAction={{ label: "Refresh", icon: "rotate-ccw", onClick: () => setEmptyAction("Refresh") }}
              secondaryAction={{ label: "Open folder", icon: "folder", onClick: () => setEmptyAction("Open folder") }}
            />
          </div>
          <div className="notice-seams__box notice-seams__box--small">
            <EmptyState compact icon="bone" title="No bones mapped" description="Load a source to see its skeleton." />
          </div>
          <div className="notice-seams__box notice-seams__box--small">
            <EmptyState compact title="Select a row" description="Its payload and solve report show here." secondaryAction={{ label: "Clear filter", onClick: () => setEmptyAction("Clear filter") }} />
          </div>
          <div className="notice-seams__box notice-seams__box--small" lang="ja">
            <EmptyState compact icon="file" title="ソースが未選択です" description="FBX・glTF・BVH ファイルをドロップしてください。" primaryAction={{ label: "ファイルを開く", onClick: () => setEmptyAction("ファイルを開く") }} />
          </div>
        </div>
        <output className="notice-seams__note">Last: {emptyAction}</output>
      </section>
    </div>
  );
}
