import { useState, type ReactNode } from "react";
import { AxisField, ScrubField, type ScrubPreviewState } from "../../components/controls/ScrubField";
import { Toggle } from "../../components/controls/Toggle";
import { FormSurface, defineForm } from "../../components/form";
import { Select, type MenuEntry } from "../../components/primitives";
import {
  ColorField,
  ColorPicker,
  EulerField,
  PropertyPanel,
  PropertyRow,
  PropertySection,
  ScalarField,
  SchemaPropertyPanel,
  TextValue,
  eulerToQuaternion,
  rgbToHex,
  type PropertyGroup,
} from "../../components/property";
import "./PropertySeams.css";

/*
 * Property panel sheet (Seams catalog): every field kind in its rest / hover /
 * scrubbing / editing / disabled / error states, the colour picker body, and
 * sample Transform and Material sections (EN and JA). Fixed fixtures; pointer
 * states are drawn with `previewState`. Not wired into the page until Phase 3
 * adds the Seams section to ShellComponentsPage.
 */

type StateColumn = "rest" | "hover" | "scrubbing" | "editing" | "disabled" | "error";

const COLUMNS: StateColumn[] = ["rest", "hover", "scrubbing", "editing", "disabled", "error"];

interface CellOptions {
  preview?: ScrubPreviewState;
  disabled: boolean;
  /** Inside a field row (the error column): one control only, as the row rule requires. */
  single?: boolean;
}

interface FieldSpecimen {
  name: string;
  /** Columns this kind has no look for render a dash. */
  supports: StateColumn[];
  render: (options: CellOptions) => ReactNode;
}

const noop = () => {};
// Scene data, not chrome: built from channels so no colour literal is needed.
const CLAY = rgbToHex([185 / 255, 194 / 255, 189 / 255]);
const WARM = rgbToHex([1, 0.72, 0.42]);
const ROTATION = eulerToQuaternion([15, -30, 90]);
const ALL: StateColumn[] = COLUMNS;
const NO_POINTER: StateColumn[] = ["rest", "hover", "disabled", "error"];
const STATIC: StateColumn[] = ["rest", "disabled", "error"];

const LIGHT_TYPES = [
  { value: "directional", label: "Directional" },
  { value: "point", label: "Point" },
  { value: "spot", label: "Spot" },
];

const SPECIMENS: FieldSpecimen[] = [
  {
    name: "Vector3",
    supports: ALL,
    render: ({ preview, disabled }) => (
      <AxisField value={[1.25, 0, -3.5]} onChange={noop} unit="m" label="Position" disabled={disabled} previewState={preview} />
    ),
  },
  {
    name: "Euler",
    supports: ALL,
    render: ({ preview, disabled }) => (
      <EulerField value={ROTATION} onChange={noop} label="Rotation" disabled={disabled} previewState={preview} />
    ),
  },
  {
    name: "Number",
    supports: ALL,
    render: ({ preview, disabled }) => (
      <ScrubField value={45} onChange={noop} unit="°" decimals={1} aria-label="FOV" disabled={disabled} previewState={preview} />
    ),
  },
  {
    name: "Scalar",
    supports: ALL,
    render: ({ preview, disabled }) => (
      <ScalarField value={0.5} onChange={noop} min={0} max={1} aria-label="Roughness" disabled={disabled} previewState={preview} />
    ),
  },
  {
    name: "Color",
    supports: ["rest", "hover", "editing", "disabled", "error"],
    render: ({ preview, disabled }) => (
      <ColorField value={CLAY} onChange={noop} aria-label="Color" disabled={disabled} previewState={preview} />
    ),
  },
  {
    name: "Switch",
    supports: NO_POINTER,
    // In a row (the error column) the toggle is the cell's only child, so it sits flush right as in a real row.
    render: ({ preview, disabled, single }) => single ? (
      <Toggle checked onChange={noop} aria-label="Enabled" disabled={disabled} previewState={preview === "hover" ? "hover" : undefined} />
    ) : (
      <span className="prop-seams__pair">
        <Toggle checked onChange={noop} aria-label="Enabled" disabled={disabled} previewState={preview === "hover" ? "hover" : undefined} />
        <Toggle checked={false} onChange={noop} aria-label="Disabled" disabled={disabled} previewState={preview === "hover" ? "hover" : undefined} />
      </span>
    ),
  },
  {
    name: "Checkbox",
    supports: NO_POINTER,
    // In a row (the error column) the toggle is the cell's only child, so it sits flush right as in a real row.
    render: ({ preview, disabled, single }) => single ? (
      <Toggle variant="checkbox" checked onChange={noop} aria-label="On" disabled={disabled} previewState={preview === "hover" ? "hover" : undefined} />
    ) : (
      <span className="prop-seams__pair">
        <Toggle variant="checkbox" checked onChange={noop} aria-label="On" disabled={disabled} previewState={preview === "hover" ? "hover" : undefined} />
        <Toggle variant="checkbox" checked={false} onChange={noop} aria-label="Off" disabled={disabled} previewState={preview === "hover" ? "hover" : undefined} />
      </span>
    ),
  },
  {
    name: "Select",
    supports: STATIC,
    render: ({ disabled }) => (
      <Select value="directional" onValueChange={noop} options={LIGHT_TYPES} ariaLabel="Type" size="sm" disabled={disabled} />
    ),
  },
  {
    name: "Text",
    supports: STATIC,
    render: () => <TextValue mono>node-0042</TextValue>,
  },
];

function StateCell({ specimen, column }: { specimen: FieldSpecimen; column: StateColumn }) {
  if (!specimen.supports.includes(column)) {
    return <span className="prop-seams__na" aria-hidden="true">—</span>;
  }
  const preview = column === "hover" || column === "scrubbing" || column === "editing" ? column : undefined;
  const field = specimen.render({ preview, disabled: column === "disabled", single: column === "error" });
  if (column !== "error") return <>{field}</>;
  return (
    <PropertyPanel className="prop-seams__error-panel">
      <PropertyRow label={specimen.name} reset={{ none: "catalog specimen of the error state" }} error="Value rejected by the host">{field}</PropertyRow>
    </PropertyPanel>
  );
}

function StateMatrix() {
  return (
    <div className="prop-seams__matrix" role="table" aria-label="Field states">
      <div className="prop-seams__matrix-row" role="row">
        <span role="columnheader" className="prop-seams__head">kind</span>
        {COLUMNS.map((column) => (
          <span key={column} role="columnheader" className="prop-seams__head">{column}</span>
        ))}
      </div>
      {SPECIMENS.map((specimen) => (
        <div key={specimen.name} className="prop-seams__matrix-row" role="row">
          <span role="rowheader" className="prop-seams__kind">{specimen.name}</span>
          {COLUMNS.map((column) => (
            <span key={column} role="cell" className="prop-seams__cell">
              <StateCell specimen={specimen} column={column} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

interface SampleLabels {
  transform: string;
  position: string;
  rotation: string;
  scale: string;
  material: string;
  color: string;
  metallic: string;
  roughness: string;
  light: string;
  type: string;
  intensity: string;
  enabled: string;
  castShadows: string;
  id: string;
  /** Section "..." menu: the Reset item, the trigger's name, and demo entries. */
  reset: string;
  transformOptions: string;
  snapToGrid: string;
  solo: string;
}

const EN: SampleLabels = {
  transform: "Transform",
  position: "Position",
  rotation: "Rotation",
  scale: "Scale",
  material: "Material",
  color: "Color",
  metallic: "Metallic",
  roughness: "Roughness",
  light: "Light",
  type: "Type",
  intensity: "Intensity",
  enabled: "Enabled",
  castShadows: "Cast shadows",
  id: "Node id",
  reset: "Reset",
  transformOptions: "Transform options",
  snapToGrid: "Snap to grid",
  solo: "Solo",
};

const JA: SampleLabels = {
  transform: "トランスフォーム",
  position: "位置",
  rotation: "回転",
  scale: "スケール",
  material: "マテリアル",
  color: "カラー",
  metallic: "メタリック",
  roughness: "ラフネス",
  light: "ライト",
  type: "種類",
  intensity: "強度",
  enabled: "有効",
  castShadows: "影を落とす",
  id: "ノード ID",
  reset: "リセット",
  transformOptions: "トランスフォームのオプション",
  snapToGrid: "グリッドにスナップ",
  solo: "ソロ",
};

/** Transform via the composition layer, Material and Light via the schema layer, all live. */
function SamplePanel({ labels }: { labels: SampleLabels }) {
  const [position, setPosition] = useState<[number, number, number]>([0, 1.2, 0]);
  const [rotation, setRotation] = useState<[number, number, number, number]>(ROTATION);
  const [scale, setScale] = useState<[number, number, number]>([1, 1, 1]);
  const [color, setColor] = useState<string>(CLAY);
  const [metallic, setMetallic] = useState(0);
  const [roughness, setRoughness] = useState(0.5);
  const [lightType, setLightType] = useState("directional");
  const [lightColor, setLightColor] = useState<string>(WARM);
  const [intensity, setIntensity] = useState(3);
  const [enabled, setEnabled] = useState(true);
  const [shadows, setShadows] = useState(false);
  // Catalog-only checkbox entries: they flip a check and nothing else.
  const [snap, setSnap] = useState(false);
  const [solo, setSolo] = useState(false);

  const positionDefault = position.every((part) => part === 0);
  const scaleDefault = scale.every((part) => part === 1);
  const transformMenu: MenuEntry[] = [
    {
      id: "reset",
      label: labels.reset,
      enabled: !positionDefault || !scaleDefault,
      run: () => {
        setPosition([0, 0, 0]);
        setScale([1, 1, 1]);
      },
    },
    { kind: "separator" },
    { id: "snap", label: labels.snapToGrid, checked: snap, run: () => setSnap((value) => !value) },
  ];

  const groups: PropertyGroup[] = [
    {
      id: "material",
      title: labels.material,
      fields: [
        // Catalog fixtures: each default is the specimen's initial value.
        { kind: "color", key: "color", label: labels.color, value: color, reset: { default: CLAY }, onChange: setColor },
        { kind: "scalar", key: "metallic", label: labels.metallic, value: metallic, reset: { default: 0 }, min: 0, max: 1, onChange: setMetallic },
        { kind: "scalar", key: "roughness", label: labels.roughness, value: roughness, reset: { default: 0.5 }, min: 0, max: 1, onChange: setRoughness },
      ],
    },
    {
      id: "light",
      title: labels.light,
      defaultOpen: false,
      menu: [{ id: "solo", label: labels.solo, checked: solo, run: () => setSolo((value) => !value) }],
      fields: [
        { kind: "select", key: "type", label: labels.type, value: lightType, reset: { default: "directional" }, options: LIGHT_TYPES, onChange: setLightType },
        { kind: "color", key: "color", label: labels.color, value: lightColor, reset: { default: WARM }, onChange: setLightColor },
        { kind: "number", key: "intensity", label: labels.intensity, value: intensity, reset: { default: 3 }, min: 0, step: 0.05, decimals: 2, onChange: setIntensity },
        { kind: "boolean", key: "enabled", label: labels.enabled, value: enabled, reset: { default: true }, onChange: setEnabled },
        { kind: "boolean", key: "shadows", label: labels.castShadows, value: shadows, reset: { default: false }, onChange: setShadows },
        { kind: "text", key: "id", label: labels.id, value: "node-0042", reset: { none: "read-only" } },
      ],
    },
  ];

  return (
    <div className="prop-seams__sample">
      <PropertyPanel aria-label={labels.transform}>
        <PropertySection title={labels.transform} menu={transformMenu} menuLabel={labels.transformOptions}>
          <PropertyRow label={labels.position} reset={{ isDefault: positionDefault, defaultText: "0.000m, 0.000m, 0.000m", onReset: () => setPosition([0, 0, 0]) }}>
            <AxisField value={position} onChange={setPosition} unit="m" label={labels.position} />
          </PropertyRow>
          <PropertyRow label={labels.rotation} reset={{ none: "catalog specimen" }}>
            <EulerField value={rotation} onChange={setRotation} label={labels.rotation} />
          </PropertyRow>
          <PropertyRow label={labels.scale} reset={{ isDefault: scaleDefault, defaultText: "1.000, 1.000, 1.000", onReset: () => setScale([1, 1, 1]) }}>
            <AxisField value={scale} onChange={setScale} label={labels.scale} />
          </PropertyRow>
        </PropertySection>
      </PropertyPanel>
      <SchemaPropertyPanel groups={groups} />
    </div>
  );
}

const WORST_POSITION: [number, number, number] = [-12.345, -12.345, -12.345];
const WORST_ROTATION = eulerToQuaternion([-179.9, -89.9, -179.9]);
const HALF_SCALE: [number, number, number] = [0.5, 0.5, 0.5];
const NARROW_RESET = { isDefault: false, defaultText: "0", onReset: noop };

/**
 * Transform rows at the real inspector's narrowest supported width (360px,
 * including `.inspector-properties` padding) with the widest values, the
 * same fields and decimals SceneNodeInspector uses.
 */
function NarrowTransform({ labels }: { labels: SampleLabels }) {
  return (
    <div className="prop-seams__narrow">
      <PropertyPanel aria-label={labels.transform}>
        <PropertySection
          title={labels.transform}
          menu={[{ id: "reset", label: labels.reset, run: noop }]}
          menuLabel={labels.transformOptions}
        >
          {/* The widest values are away from the default, so the reset arrows show at the narrowest width too. */}
          <PropertyRow label={labels.position} reset={NARROW_RESET}>
            <AxisField value={WORST_POSITION} onChange={noop} unit="m" decimals={3} label={labels.position} />
          </PropertyRow>
          <PropertyRow label={labels.rotation} reset={NARROW_RESET}>
            <EulerField value={WORST_ROTATION} onChange={noop} label={labels.rotation} />
          </PropertyRow>
          <PropertyRow label={labels.scale} reset={NARROW_RESET}>
            <AxisField value={HALF_SCALE} onChange={noop} decimals={3} label={labels.scale} />
          </PropertyRow>
        </PropertySection>
      </PropertyPanel>
    </div>
  );
}

interface Tracking {
  smoothing: number;
  mirror: boolean;
  footLock: boolean;
}

type TrackingKey = "tracking" | "smoothing" | "smoothingHint" | "mirror" | "mirrorHint" | "footLock";

const TRACKING_DEFAULTS: Tracking = { smoothing: 0.35, mirror: false, footLock: true };

// "footLock" has no description, so its row has no hint: the two kinds side by side.
const TRACKING_FORM = defineForm<Tracking, TrackingKey>({
  defaults: TRACKING_DEFAULTS,
  sections: [
    {
      id: "tracking",
      title: "tracking",
      fields: [
        { key: "smoothing", kind: "scalar", label: "smoothing", description: "smoothingHint", min: 0, max: 1, step: 0.01 },
        { key: "mirror", kind: "toggle", label: "mirror", description: "mirrorHint" },
        { key: "footLock", kind: "toggle", label: "footLock" },
      ],
    },
  ],
});

const TRACKING_EN: Record<TrackingKey, string> = {
  tracking: "Tracking",
  smoothing: "Temporal smoothing",
  smoothingHint: "Averages each joint over recent frames. Higher values hide jitter but lag behind fast motion.",
  mirror: "Mirror",
  mirrorHint: "Swaps left and right, as in a mirror.",
  footLock: "Foot lock",
};

const TRACKING_JA: Record<TrackingKey, string> = {
  tracking: "トラッキング",
  smoothing: "時間方向の平滑化",
  smoothingHint: "直近のフレームで各関節を平均します。大きくするとブレは減りますが、速い動きに遅れます。",
  mirror: "ミラー",
  mirrorHint: "鏡のように左右を入れ替えます。",
  footLock: "足の固定",
};

/** FormSurface with `hints="tooltip"`: a field's description becomes its row's hint. */
function HintPanel({ messages }: { messages: Record<TrackingKey, string> }) {
  const [value, setValue] = useState(TRACKING_DEFAULTS);
  return (
    <div className="prop-seams__sample">
      <FormSurface form={TRACKING_FORM} value={value} onChange={setValue} text={(key) => messages[key]} hints="tooltip" />
    </div>
  );
}

export function PropertySeams() {
  const [pickerColor, setPickerColor] = useState(WARM);
  return (
    <div className="prop-seams">
      <section className="prop-seams__section">
        <h3 className="prop-seams__title">Field states</h3>
        <p className="prop-seams__note">
          Pointer states are drawn with previewState. Live (scrubbing) and typing fields are one quiet step: a layer-3 face with
          a single hairline rim, never mint; keyboard focus is a 1px ink-3 ring; a switch or checkbox that is on is an ink fill.
        </p>
        <StateMatrix />
      </section>

      <section className="prop-seams__section">
        <h3 className="prop-seams__title">Colour picker</h3>
        <p className="prop-seams__note">The body of ColorField's popover, shown inline. Hex is display sRGB.</p>
        <div className="prop-seams__picker">
          <ColorPicker value={pickerColor} onChange={setPickerColor} />
        </div>
      </section>

      <section className="prop-seams__section">
        <h3 className="prop-seams__title">Sample sections</h3>
        <div className="prop-seams__samples">
          <div className="prop-seams__frame">
            <span className="prop-seams__locale">en</span>
            <SamplePanel labels={EN} />
          </div>
          <div className="prop-seams__frame" lang="ja">
            <span className="prop-seams__locale">ja</span>
            <SamplePanel labels={JA} />
          </div>
        </div>
      </section>

      <section className="prop-seams__section">
        <h3 className="prop-seams__title">Row hints</h3>
        <p className="prop-seams__note">
          Hover a label: a row with a hint shows it in a Tooltip after the usual delay (the full label above it while the cell
          cuts the label off), and screen readers read it with the control. The row itself looks the same; Foot lock has none.
        </p>
        <div className="prop-seams__samples">
          <div className="prop-seams__frame">
            <span className="prop-seams__locale">en</span>
            <HintPanel messages={TRACKING_EN} />
          </div>
          <div className="prop-seams__frame" lang="ja">
            <span className="prop-seams__locale">ja</span>
            <HintPanel messages={TRACKING_JA} />
          </div>
        </div>
      </section>

      <section className="prop-seams__section">
        <h3 className="prop-seams__title">Inspector at 360px</h3>
        <p className="prop-seams__note">
          The narrowest inspector width, with the widest values: -12.345 m in every axis, rotation near -180°, scale 0.500.
          No value may clip.
        </p>
        <div className="prop-seams__samples prop-seams__samples--narrow">
          <div className="prop-seams__frame">
            <span className="prop-seams__locale">en · 360px</span>
            <NarrowTransform labels={EN} />
          </div>
          <div className="prop-seams__frame" lang="ja">
            <span className="prop-seams__locale">ja · 360px</span>
            <NarrowTransform labels={JA} />
          </div>
        </div>
      </section>
    </div>
  );
}
