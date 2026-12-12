import {
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Popover } from "../primitives";
import { hexToHsv, hsvToHex, normalizeHex, rgbToHex, type HexColor, type Hsv } from "./color";
import type { FieldPreviewState } from "./ScalarField";
import { useFieldRow } from "../form/fieldRowContext";
import "./ColorField.css";

export interface ColorPickerLabels {
  /** Accessible name of the saturation/value area. */
  area: string;
  hue: string;
  hex: string;
}

const DEFAULT_PICKER_LABELS: ColorPickerLabels = {
  area: "Saturation and brightness",
  hue: "Hue",
  hex: "Hex",
};

// Picker gradients show actual colours, not chrome, so they are computed
// rather than written as literals.
const WHITE = rgbToHex([1, 1, 1]);
const BLACK = rgbToHex([0, 0, 0]);
const HUE_STOPS = [0, 60, 120, 180, 240, 300, 360].map((h) => hsvToHex({ h, s: 1, v: 1 })).join(", ");

function fraction(clientPosition: number, start: number, size: number): number {
  return size > 0 ? Math.min(1, Math.max(0, (clientPosition - start) / size)) : 0;
}

interface HexInputProps {
  value: string;
  onCommit: (hex: HexColor) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  editing?: boolean;
}

/** `#rrggbb` text: typed text commits on Enter or blur when it parses, otherwise reverts. */
function HexInput({ value, onCommit, ariaLabel, disabled, className = "", editing }: HexInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const parsed = normalizeHex(draft);
    setDraft(null);
    if (parsed && parsed !== value) onCommit(parsed);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
    }
  };
  return (
    <input
      className={`color-hex ${editing ? "is-editing" : ""} ${className}`.trim()}
      type="text"
      spellCheck={false}
      autoComplete="off"
      maxLength={7}
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft ?? value}
      onFocus={(event) => {
        setDraft(value);
        event.currentTarget.select();
      }}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={handleKeyDown}
    />
  );
}

export interface ColorPickerProps {
  /** `#rrggbb` sRGB. */
  value: string;
  onChange: (hex: HexColor) => void;
  labels?: Partial<ColorPickerLabels>;
  className?: string;
}

/** SV area, hue bar and hex text; the body of ColorField's popover, also usable inline. */
export function ColorPicker({ value, onChange, labels, className = "" }: ColorPickerProps) {
  const text = { ...DEFAULT_PICKER_LABELS, ...labels };
  const hex = normalizeHex(value) ?? BLACK;
  // Hue and saturation are kept locally so they survive greys and black,
  // where the hex alone no longer says which hue was picked.
  const [local, setLocal] = useState<Hsv>(() => hexToHsv(hex));
  const hsv = hsvToHex(local) === hex ? local : hexToHsv(hex);

  const update = (next: Hsv) => {
    setLocal(next);
    const nextHex = hsvToHex(next);
    if (nextHex !== hex) onChange(nextHex);
  };

  const dragArea = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    update({
      h: hsv.h,
      s: fraction(event.clientX, rect.left, rect.width),
      v: 1 - fraction(event.clientY, rect.top, rect.height),
    });
  };

  const dragHue = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    update({ ...hsv, h: fraction(event.clientX, rect.left, rect.width) * 360 });
  };

  const pointerHandlers = (drag: (event: PointerEvent<HTMLDivElement>) => void) => ({
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag(event);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) drag(event);
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
  });

  const handleAreaKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = event.shiftKey ? 0.1 : 0.01;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: hsv.s - delta },
      ArrowRight: { s: hsv.s + delta },
      ArrowDown: { v: hsv.v - delta },
      ArrowUp: { v: hsv.v + delta },
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const next = { ...hsv, ...move };
    update({ ...next, s: Math.min(1, Math.max(0, next.s)), v: Math.min(1, Math.max(0, next.v)) });
  };

  const handleHueKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = event.shiftKey ? 10 : 1;
    let h: number | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") h = hsv.h - delta;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") h = hsv.h + delta;
    if (h === null) return;
    event.preventDefault();
    update({ ...hsv, h: Math.min(360, Math.max(0, h)) });
  };

  const hueHex = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const style = {
    "--picker-s": `${hsv.s * 100}%`,
    "--picker-v": `${(1 - hsv.v) * 100}%`,
    "--picker-h": `${(hsv.h / 360) * 100}%`,
    "--picker-color": hex,
    "--picker-hue-color": hueHex,
  } as CSSProperties;

  return (
    <div className={`color-picker ${className}`.trim()} style={style}>
      <div
        className="color-picker__area"
        role="slider"
        tabIndex={0}
        aria-label={text.area}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`${Math.round(hsv.s * 100)}%, ${Math.round(hsv.v * 100)}%`}
        style={{ background: `linear-gradient(to top, ${BLACK}, transparent), linear-gradient(to right, ${WHITE}, ${hueHex})` }}
        onKeyDown={handleAreaKey}
        {...pointerHandlers(dragArea)}
      >
        <span className="color-picker__thumb color-picker__thumb--area" aria-hidden="true" />
      </div>
      <div
        className="color-picker__hue"
        role="slider"
        tabIndex={0}
        aria-label={text.hue}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        style={{ background: `linear-gradient(to right, ${HUE_STOPS})` }}
        onKeyDown={handleHueKey}
        {...pointerHandlers(dragHue)}
      >
        <span className="color-picker__thumb color-picker__thumb--hue" aria-hidden="true" />
      </div>
      <div className="color-picker__row">
        <span className="color-picker__preview" aria-hidden="true" />
        <HexInput value={hex} onCommit={onChange} ariaLabel={text.hex} />
      </div>
    </div>
  );
}

export interface ColorFieldProps {
  /** `#rrggbb` sRGB (display encoded; convert linear renderer colours with `color.ts`). */
  value: string;
  onChange: (hex: HexColor) => void;
  /** Accessible name of the field ("Color"); also the base of the swatch and hex names. */
  "aria-label"?: string;
  /** Defaults to the enclosing form row's label cell. */
  "aria-labelledby"?: string;
  disabled?: boolean;
  className?: string;
  pickerLabels?: Partial<ColorPickerLabels>;
  /** Passed to the Popover positioner (e.g. the viewport host element). */
  collisionBoundary?: Element | null;
  /** Marks the popup as viewport UI so the viewport's outside-click logic ignores it. */
  viewportUi?: boolean;
  previewState?: FieldPreviewState;
}

/** sRGB swatch plus hex text; the swatch opens a popover with the full picker. */
export function ColorField({
  value,
  onChange,
  "aria-label": ariaLabel = "Color",
  "aria-labelledby": ariaLabelledBy,
  disabled = false,
  className = "",
  pickerLabels,
  collisionBoundary,
  viewportUi,
  previewState,
}: ColorFieldProps) {
  const [open, setOpen] = useState(false);
  const row = useFieldRow();
  const hex = normalizeHex(value) ?? BLACK;
  const classes = ["color-field", open ? "is-open" : "", className].filter(Boolean).join(" ");
  const swatch = (
    <button
      type="button"
      className="color-field__swatch"
      aria-label={ariaLabel}
      disabled={disabled}
      style={{ "--swatch-color": hex } as CSSProperties}
    />
  );

  return (
    <div
      className={classes}
      role="group"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy ?? row?.labelledBy}
      aria-describedby={row?.describedBy}
      data-preview={previewState}
      aria-disabled={disabled || undefined}
    >
      <Popover
        trigger={swatch}
        open={open && !disabled}
        onOpenChange={setOpen}
        side="bottom"
        align="start"
        sideOffset={4}
        collisionBoundary={collisionBoundary ?? undefined}
        viewportUi={viewportUi}
        ariaLabel={ariaLabel}
        className="color-field__popover"
      >
        <ColorPicker value={hex} onChange={onChange} labels={pickerLabels} />
      </Popover>
      <HexInput
        value={hex}
        onCommit={onChange}
        ariaLabel={pickerLabels?.hex ? `${ariaLabel} ${pickerLabels.hex}` : `${ariaLabel} hex`}
        disabled={disabled}
        className="color-field__hex"
        editing={previewState === "editing"}
      />
    </div>
  );
}
