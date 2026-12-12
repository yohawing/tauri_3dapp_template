import type { ComponentType, SVGProps } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Axis3d,
  Bone,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clapperboard,
  Columns2,
  Copy,
  Diamond,
  Ellipsis,
  Eye,
  EyeOff,
  File,
  Folder,
  Globe,
  Headphones,
  Image,
  Inbox,
  Info,
  Layers,
  LayoutGrid,
  Lightbulb,
  List,
  Magnet,
  Minus,
  Mountain,
  Move,
  Music,
  Palette,
  Pause,
  PersonStanding,
  Play,
  Plus,
  Repeat,
  RefreshCw,
  RotateCcw,
  Scaling,
  ScanEye,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  StepBack,
  StepForward,
  Sun,
  Terminal,
  TriangleAlert,
  Trash,
  Undo2,
  Video,
  VolumeX,
  X,
  type LucideProps,
} from "lucide-react";
import { ShadedCube } from "./ShadedCube";
import "./Icon.css";

/*
 * The one icon set of the shell. Only this directory imports lucide-react
 * (styleGuard.test.ts enforces it); everything else asks for a glyph by key.
 * Keys are a fixed contract: other modules code against them.
 */

type IconComponent = ComponentType<LucideProps>;

export const ICONS = {
  move: Move,
  "refresh-cw": RefreshCw,
  scaling: Scaling,
  globe: Globe,
  "axis-3d": Axis3d,
  magnet: Magnet,
  box: Box,
  "shaded-cube": ShadedCube,
  lightbulb: Lightbulb,
  mountain: Mountain,
  eye: Eye,
  "eye-off": EyeOff,
  "chevron-down": ChevronDown,
  "chevron-right": ChevronRight,
  play: Play,
  pause: Pause,
  repeat: Repeat,
  "step-back": StepBack,
  "step-forward": StepForward,
  "skip-back": SkipBack,
  "skip-forward": SkipForward,
  diamond: Diamond,
  plus: Plus,
  ellipsis: Ellipsis,
  search: Search,
  layers: Layers,
  video: Video,
  bone: Bone,
  check: Check,
  minus: Minus,
  square: Square,
  copy: Copy,
  x: X,
  // lucide-react 1.x renamed trash-2 to trash (same glyph); Trash2 is only an alias.
  "trash-2": Trash,
  "arrow-down-to-line": ArrowDownToLine,
  "rotate-ccw": RotateCcw,
  "sliders-horizontal": SlidersHorizontal,
  terminal: Terminal,
  "undo-2": Undo2,
  // Asset browser: navigation, view modes and file kinds.
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "arrow-up": ArrowUp,
  list: List,
  "layout-grid": LayoutGrid,
  folder: Folder,
  file: File,
  image: Image,
  sun: Sun,
  music: Music,
  clapperboard: Clapperboard,
  palette: Palette,
  // Asset browser: choose / change the asset folder.
  // Status marks (Badge tones, FileDropSlot errors): never colour alone.
  "triangle-alert": TriangleAlert,
  "circle-x": CircleX,
  // Banner tones (info / ok) and the EmptyState placeholder.
  info: Info,
  "circle-check": CircleCheck,
  inbox: Inbox,
  // Timeline track rows: mute and solo.
  "volume-x": VolumeX,
  headphones: Headphones,
  // 3D viewport toolbar: characters side by side (vs overlaid), show the rest
  // pose, and the colour-coded diagnostics overlay.
  "side-by-side": Columns2,
  "rest-pose": PersonStanding,
  diagnostics: ScanEye,
} satisfies Record<string, IconComponent>;

export type IconName = keyof typeof ICONS;

/** Keys in declaration order, for catalogs and tests. */
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** 16 = rails / transport (--icon-md), 14 = rows / fields / menus (--icon-sm), 12 = chevrons. */
export type IconSize = 12 | 14 | 16;

export const ICON_STROKE = 1.25;
/** Window caption buttons (min / max / restore / close): 14 px at 1.0, a hair under the 1.25 body stroke. */
export const CAPTION_ICON = { size: 14, stroke: 1 } as const;

/** Glyphs drawn solid rather than outlined. */
const FILLED: ReadonlySet<IconName> = new Set<IconName>(["play", "pause"]);

export interface IconProps
  extends Omit<SVGProps<SVGSVGElement>, "ref" | "stroke" | "strokeWidth" | "children"> {
  name: IconName;
  size?: IconSize;
  /** Stroke width in screen px (absolute, independent of size). */
  stroke?: number;
  className?: string;
  /** Makes the icon meaningful; without it the icon is aria-hidden. */
  "aria-label"?: string;
}

export function Icon({
  name,
  size = 16,
  stroke = ICON_STROKE,
  className,
  "aria-label": ariaLabel,
  ...rest
}: IconProps) {
  const Glyph: IconComponent = ICONS[name];
  const classes = ["t3-icon", `t3-icon--${size}`, className].filter(Boolean).join(" ");
  const a11y = ariaLabel
    ? { role: "img", "aria-label": ariaLabel }
    : { "aria-hidden": true };
  return (
    <Glyph
      {...rest}
      {...a11y}
      size={size}
      strokeWidth={stroke}
      absoluteStrokeWidth
      color="currentColor"
      {...(FILLED.has(name) ? { fill: "currentColor" } : null)}
      className={classes}
      data-icon={name}
    />
  );
}
