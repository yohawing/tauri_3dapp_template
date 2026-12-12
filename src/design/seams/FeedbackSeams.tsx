import { useState } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "../../components/controls/Button";
import { Toggle } from "../../components/controls/Toggle";
import { DataTable, type DataTableColumn } from "../../components/data/DataTable";
import { Badge, ProgressBar, Spinner } from "../../components/feedback";
import type { IconName } from "../../components/icons";
import { FileDropSlot, type FileDropSlotState } from "../../components/input/FileDropSlot";
import { Dialog } from "../../components/primitives";
import "./FeedbackSeams.css";

/*
 * Data and feedback sheet: Button, Badge, ProgressBar / Spinner, DataTable,
 * FileDropSlot and a consent-style Dialog, each in its key states with fixed
 * fixtures. Components take every string as a prop; the catalog passes
 * plain English (plus one Japanese badge).
 */

const VARIANTS: readonly ButtonVariant[] = ["ghost", "secondary", "primary"];
const SIZES: readonly ButtonSize[] = ["lg", "md", "sm"];
const TOOLBAR: readonly { icon: IconName; label: string }[] = [
  { icon: "side-by-side", label: "Side by side" },
  { icon: "rest-pose", label: "Rest pose" },
  { icon: "diagnostics", label: "Diagnostics" },
];

interface BoneRow {
  bone: string;
  source: string;
  target: string;
  error: number;
  mapped: boolean;
}

const BONES: BoneRow[] = [
  { bone: "Hips", source: "mixamorig:Hips", target: "J_Bip_C_Hips", error: 0.4, mapped: true },
  { bone: "Spine", source: "mixamorig:Spine", target: "J_Bip_C_Spine", error: 1.2, mapped: true },
  { bone: "Chest", source: "mixamorig:Spine1", target: "J_Bip_C_Chest", error: 2.1, mapped: true },
  { bone: "UpperChest", source: "mixamorig:Spine2", target: "J_Bip_C_UpperChest", error: 3.8, mapped: true },
  { bone: "Neck", source: "mixamorig:Neck", target: "J_Bip_C_Neck", error: 0.9, mapped: true },
  { bone: "Head", source: "mixamorig:Head", target: "J_Bip_C_Head", error: 1.6, mapped: true },
  { bone: "LeftShoulder", source: "mixamorig:LeftShoulder", target: "J_Bip_L_Shoulder", error: 6.4, mapped: true },
  { bone: "LeftUpperArm", source: "mixamorig:LeftArm", target: "J_Bip_L_UpperArm", error: 14.2, mapped: true },
  { bone: "LeftLowerArm", source: "mixamorig:LeftForeArm", target: "J_Bip_L_LowerArm", error: 4.7, mapped: true },
  { bone: "LeftHand", source: "mixamorig:LeftHand", target: "J_Bip_L_Hand", error: 2.3, mapped: true },
  { bone: "LeftUpperLeg", source: "mixamorig:LeftUpLeg", target: "J_Bip_L_UpperLeg", error: 1.1, mapped: true },
  { bone: "Tail", source: "—", target: "J_Sec_Tail", error: 0, mapped: false },
];

const errorTone = (row: BoneRow) =>
  !row.mapped ? undefined : row.error >= 10 ? "error" : row.error >= 3 ? "warn" : undefined;

const BONE_COLUMNS: DataTableColumn<BoneRow>[] = [
  {
    id: "bone",
    header: "Bone",
    width: "26%",
    render: (row) => row.bone,
    tone: (row) => (errorTone(row) === "error" ? "strong" : undefined),
  },
  { id: "source", header: "Source", render: (row) => row.source },
  { id: "target", header: "Target", render: (row) => row.target },
  {
    id: "error",
    header: "Error (°)",
    numeric: true,
    width: "6rem",
    render: (row) => (row.mapped ? row.error.toFixed(1) : "—"),
    tone: errorTone,
  },
];

const DROP_LABELS = { clear: "Clear", dropHere: "Drop a file here" };
const DROP_HINT = "FBX, glTF, BVH";

const DROP_STATES: readonly { title: string; state: FileDropSlotState; dragOver?: boolean }[] = [
  { title: "Empty", state: { kind: "empty" } },
  { title: "Drag over", state: { kind: "empty" }, dragOver: true },
  { title: "Loading", state: { kind: "loading", progress: 0.42, stage: "Parsing FBX" } },
  { title: "Loaded", state: { kind: "loaded", fileName: "walk_cycle_v3.fbx", detail: "52 bones · 300 frames · 30 fps" } },
  { title: "Error", state: { kind: "error", message: "This file has no skeleton. Choose an FBX with a bone hierarchy." } },
];

export function FeedbackSeams() {
  const [pressed, setPressed] = useState(true);
  const [toolbar, setToolbar] = useState<IconName[]>(["side-by-side"]);
  const [selectedBone, setSelectedBone] = useState<string | null>("LeftUpperArm");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [lastFiles, setLastFiles] = useState("No file yet");

  const openDialog = () => {
    setAgreed(false);
    setDialogOpen(true);
  };

  return (
    <div className="feedback-seams">
      <section className="feedback-seams__section">
        <h3 className="feedback-seams__title">Button</h3>
        <p className="feedback-seams__note">
          Ghost (default), secondary and primary at lg (32px), md (28px) and sm (22px); leading icon, icon-only,
          pressed (aria-pressed) and disabled. Primary is the one ink fill of a region. The last row is a viewport
          toolbar of lg icon-only toggles: side by side, rest pose, diagnostics.
        </p>
        {SIZES.map((size) => (
          <div key={size} className="feedback-seams__row">
            <span className="feedback-seams__label">{size}</span>
            {VARIANTS.map((variant) => (
              <Button key={variant} variant={variant} size={size}>
                {variant === "ghost" ? "Ghost" : variant === "secondary" ? "Secondary" : "Primary"}
              </Button>
            ))}
            <Button size={size} icon="folder">Open folder</Button>
            <Button size={size} variant="secondary" icon="plus">Add</Button>
            <Button size={size} iconOnly icon="ellipsis" aria-label="More options" />
            <Button size={size} icon="eye" aria-pressed={pressed} onClick={() => setPressed((value) => !value)}>
              Pressed
            </Button>
            <Button size={size} disabled>Disabled</Button>
            <Button size={size} variant="primary" disabled>Disabled</Button>
          </div>
        ))}
        <div className="feedback-seams__row" role="toolbar" aria-label="Viewport display">
          <span className="feedback-seams__label">toolbar</span>
          {TOOLBAR.map(({ icon, label }) => (
            <Button
              key={icon}
              size="lg"
              iconOnly
              icon={icon}
              aria-label={label}
              aria-pressed={toolbar.includes(icon)}
              onClick={() => setToolbar((on) => (on.includes(icon) ? on.filter((key) => key !== icon) : [...on, icon]))}
            />
          ))}
        </div>
      </section>

      <section className="feedback-seams__section">
        <h3 className="feedback-seams__title">Badge</h3>
        <div className="feedback-seams__row">
          <Badge tone="neutral">Neutral</Badge>
          <Badge tone="info">Info</Badge>
          <Badge tone="ok">Mapped</Badge>
          <Badge tone="warn">Check pose</Badge>
          <Badge tone="error">Failed</Badge>
          <Badge tone="warn">要確認</Badge>
        </div>
      </section>

      <section className="feedback-seams__section">
        <h3 className="feedback-seams__title">Progress</h3>
        <div className="feedback-seams__stack">
          <ProgressBar value={0.4} label="Retargeting" detail="120 / 300 f" elapsed="0:04" />
          <ProgressBar label="Characterizing source" elapsed="0:01" />
          <ProgressBar value={0.72} tone="error" label="Export failed at frame 216" detail="216 / 300 f" />
          <div className="feedback-seams__row">
            <Spinner label="Loading" size={14} />
            <Spinner label="Loading" size={16} />
            <span className="feedback-seams__label">Spinner 14 / 16</span>
          </div>
        </div>
      </section>

      <section className="feedback-seams__section">
        <h3 className="feedback-seams__title">DataTable</h3>
        <p className="feedback-seams__note">
          Click a row, or focus the table and use ↑ ↓ Home End. Tail is dim (unmapped); errors of 3° and up
          are warn, 10° and up error.
        </p>
        <div className="feedback-seams__table">
          <DataTable
            columns={BONE_COLUMNS}
            rows={BONES}
            rowKey={(row) => row.bone}
            selectedKey={selectedBone}
            onSelect={setSelectedBone}
            isRowDim={(row) => !row.mapped}
            caption="Per-bone retarget error"
            emptyText="No bones"
          />
        </div>
      </section>

      <section className="feedback-seams__section">
        <h3 className="feedback-seams__title">FileDropSlot</h3>
        <div className="feedback-seams__slots">
          {DROP_STATES.map(({ title, state, dragOver }) => (
            <div key={title} className="feedback-seams__slot">
              <span className="feedback-seams__label">{title}</span>
              <FileDropSlot
                label="Source"
                hint={DROP_HINT}
                accept=".fbx,.glb,.gltf,.bvh"
                state={state}
                onFiles={(files) => setLastFiles(files.map((file) => file.name).join(", "))}
                onClear={() => setLastFiles("Cleared")}
                labels={DROP_LABELS}
                previewState={dragOver ? "dragover" : undefined}
              />
            </div>
          ))}
        </div>
        <output className="feedback-seams__note">Last: {lastFiles}</output>
      </section>

      <section className="feedback-seams__section">
        <h3 className="feedback-seams__title">Consent dialog</h3>
        <div className="feedback-seams__row">
          <Button variant="secondary" onClick={openDialog}>Open consent dialog</Button>
        </div>
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          size="sm"
          title="Share this case"
          closeLabel="Close"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button variant="primary" disabled={!agreed} onClick={() => setDialogOpen(false)}>Continue</Button>
            </>
          }
        >
          <div className="feedback-seams__dialog-body">
            <p className="feedback-seams__copy">
              The skeleton and the first 300 frames of the motion are sent to help improve retargeting. The
              mesh and textures are never uploaded.
            </p>
            <Toggle variant="checkbox" checked={agreed} onChange={setAgreed} label="I agree to share this case" />
          </div>
        </Dialog>
      </section>
    </div>
  );
}
