import type { ReactNode } from "react";
import { defineForm, type CustomFieldProps } from "../components/form";
import type { ViewportMessageKey } from "../i18n/messages/viewport";
import { DEFAULT_SETTINGS, type ViewportEnvironmentSettings, type ViewportLightingSettings } from "../settings/model";
import type { CameraFov, CameraProjection, CameraViewPreset } from "./ViewportHost";

/*
 * The viewport popovers as typed form schemas (components/form/defineForm.ts),
 * each drawn by FormSurface as `[heading] / [Label | Control]` rows. The
 * structs mirror the IPC settings in src-tauri/src/protocol.rs; the camera
 * and display ones are the popover's slice of `Settings["viewport"]` plus the
 * camera view preset. Defaults (the reset arrows) are the settings defaults,
 * `DEFAULT_SETTINGS.viewport`, the same values the settings dialog restores.
 */

/** Camera popover: projection and FOV are settings, the view preset is an action on the camera. */
export interface ViewportCameraForm {
  projection: CameraProjection;
  fov: CameraFov;
  viewPreset: CameraViewPreset;
}

/** Display popover: the overlay toggles of `Settings["viewport"]`. */
export interface ViewportDisplayForm {
  showGrid: boolean;
  showBones: boolean;
}

const FOVS = [30, 45, 60, 90] as const satisfies readonly CameraFov[];

export const CAMERA_FORM = defineForm<ViewportCameraForm, ViewportMessageKey>({
  defaults: {
    projection: DEFAULT_SETTINGS.viewport.projection,
    fov: DEFAULT_SETTINGS.viewport.fov,
    // Unused: the view preset row has no reset (below).
    viewPreset: "perspective",
  },
  sections: [
    {
      id: "camera",
      fields: [
        {
          key: "projection",
          kind: "segmented",
          label: "projection",
          options: [
            { value: "perspective", label: { key: "perspective" } },
            { value: "orthographic", label: { key: "orthographic" } },
          ],
        },
        {
          key: "fov",
          kind: "segmented",
          label: "fov",
          options: FOVS.map((fov) => ({ value: fov, label: { text: `${fov}°` } })),
        },
        {
          key: "viewPreset",
          kind: "segmented",
          label: "view",
          reset: { none: "an action that moves the camera, not a stored setting" },
          options: [
            { value: "front", label: { key: "front" } },
            { value: "right", label: { key: "right" } },
            { value: "top", label: { key: "top" } },
            { value: "perspective", label: { key: "perspectiveView" } },
          ],
        },
      ],
    },
  ],
});

const SHADOW_RESOLUTIONS = [512, 1024, 2048] as const satisfies readonly ViewportLightingSettings["shadowResolution"][];

export const LIGHTING_FORM = defineForm<ViewportLightingSettings, ViewportMessageKey>({
  defaults: DEFAULT_SETTINGS.viewport.lighting,
  sections: [
    {
      id: "tone",
      title: "sectionTone",
      fields: [
        { key: "exposure", kind: "scalar", label: "exposure", min: 0, max: 16, step: 0.1, unit: "×" },
        {
          key: "tonemap",
          kind: "segmented",
          label: "tonemap",
          options: [
            { value: "none", label: { key: "tonemapNone" } },
            { value: "reinhard", label: { key: "reinhard" } },
            { value: "aces", label: { key: "aces" } },
          ],
        },
      ],
    },
    {
      id: "ambient",
      title: "ambient",
      fields: [
        { key: "ambientIntensity", kind: "scalar", label: "intensity", min: 0, max: 4, step: 0.1 },
        { key: "ambientColor", kind: "color", label: "color" },
      ],
    },
    {
      id: "shadows",
      title: "shadows",
      fields: [
        { key: "shadowsEnabled", kind: "toggle", label: "enabled" },
        {
          key: "shadowResolution",
          kind: "select",
          label: "resolution",
          options: SHADOW_RESOLUTIONS.map((resolution) => ({ value: resolution, label: { text: String(resolution) } })),
          disabledWhen: (lighting) => !lighting.shadowsEnabled,
        },
        {
          key: "shadowSoftness",
          kind: "scalar",
          label: "softness",
          min: 0,
          max: 8,
          step: 0.1,
          disabledWhen: (lighting) => !lighting.shadowsEnabled,
        },
      ],
    },
    {
      id: "background",
      title: "background",
      fields: [
        {
          key: "backgroundMode",
          kind: "segmented",
          label: "mode",
          options: [
            { value: "transparent", label: { key: "backgroundDefault" } },
            { value: "solid", label: { key: "backgroundSolid" } },
          ],
        },
        // Disabled, not hidden, at the default background: the popover keeps its height.
        { key: "backgroundColor", kind: "color", label: "color", disabledWhen: (lighting) => lighting.backgroundMode !== "solid" },
      ],
    },
  ],
});

/**
 * The environment popover. The HDRI row is `custom` (a file dialog and IPC,
 * not a value of the struct): it is still a labelled row, only its control
 * cell is supplied by the host.
 */
export function environmentForm(renderHdri: (props: CustomFieldProps<ViewportEnvironmentSettings>) => ReactNode) {
  return defineForm<ViewportEnvironmentSettings, ViewportMessageKey>({
    defaults: DEFAULT_SETTINGS.viewport.environment,
    sections: [
      {
        id: "environment",
        fields: [
          {
            kind: "custom",
            id: "hdri",
            label: "hdri",
            render: renderHdri,
            reset: { none: "a file picked over IPC; the row's Clear button already returns to no HDRI" },
          },
          { key: "enabled", kind: "toggle", label: "enabled", disabledWhen: (environment) => environment.path.length === 0 },
          {
            key: "rotationDegrees",
            kind: "scalar",
            label: "yRotation",
            min: -180,
            max: 180,
            step: 15,
            unit: "°",
            disabledWhen: (environment) => !environment.enabled,
          },
          {
            key: "intensity",
            kind: "scalar",
            label: "intensity",
            min: 0,
            max: 8,
            step: 0.1,
            disabledWhen: (environment) => !environment.enabled,
          },
        ],
      },
    ],
  });
}

export const DISPLAY_FORM = defineForm<ViewportDisplayForm, ViewportMessageKey>({
  defaults: { showGrid: DEFAULT_SETTINGS.viewport.showGrid, showBones: DEFAULT_SETTINGS.viewport.showBones },
  sections: [
    {
      id: "display",
      fields: [
        { key: "showGrid", kind: "toggle", label: "grid" },
        { key: "showBones", kind: "toggle", label: "bones" },
      ],
    },
  ],
});
