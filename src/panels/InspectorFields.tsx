import {
  ColorField,
  useEditBuffer,
  type PropertyField,
  type PropertyFieldRenderers,
} from "../components/property";
import { useT } from "../i18n";

type ColorPropertyField = Extract<PropertyField, { kind: "color" }>;

function sameHex(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** The built-in colour row plus translated picker labels. */
function InspectorColorValue({ field }: { field: ColorPropertyField }) {
  const t = useT("inspector");
  const buffer = useEditBuffer(field.value, field.onChange, { equals: sameHex });
  return (
    <ColorField
      value={buffer.value}
      onChange={buffer.edit}
      aria-label={field.label}
      disabled={!field.onChange}
      pickerLabels={{ area: t.colorArea, hue: t.colorHue, hex: t.colorHex }}
    />
  );
}

/** Overrides shared by the Native and three.js inspectors. */
export const INSPECTOR_FIELD_RENDERERS: PropertyFieldRenderers = {
  color: InspectorColorValue,
};
