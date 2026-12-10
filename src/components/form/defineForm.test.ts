import { describe, expect, it } from "vitest";
import { defineForm, formFields, formPatch, formValuesEqual, isAtDefault, lensSection, resetField, type HexColor } from "./defineForm";

interface Sample {
  exposure: number;
  shadows: boolean;
  tonemap: "none" | "aces";
  resolution: 512 | 1024;
  tint: HexColor;
  position: [number, number, number];
  name: string;
}

type Key = "exposure" | "shadows" | "tonemap" | "resolution" | "tint" | "position" | "name" | "group" | "none" | "aces";

const SAMPLE: Sample = {
  exposure: 1,
  shadows: true,
  tonemap: "none",
  resolution: 512,
  tint: "#ffffff",
  position: [0, 1, 2],
  name: "cube",
};

const one = <F>(fields: F) => ({ defaults: SAMPLE, sections: [{ id: "s", fields }] });

// ---------- the type layer: a kind must fit its key's type ----------
// These are checked by `tsc -b` (tests are part of the build), not at run time.

function typeLevelCases(): void {
  defineForm<Sample, Key>(one([
    { key: "exposure", kind: "scalar", label: "exposure", min: 0, max: 4, step: 0.1 },
    { key: "exposure", kind: "number", label: "exposure" },
    { key: "shadows", kind: "toggle", label: "shadows" },
    { key: "tonemap", kind: "segmented", label: "tonemap", options: [{ value: "none", label: { key: "none" } }] },
    { key: "resolution", kind: "select", label: "resolution", options: [{ value: 512, label: { text: "512" } }] },
    { key: "tint", kind: "color", label: "tint" },
    { key: "position", kind: "vector3", label: "position" },
    { key: "name", kind: "text", label: "name" },
  ]));

  // @ts-expect-error a toggle cannot edit a number
  defineForm<Sample, Key>(one([{ key: "exposure", kind: "toggle", label: "exposure" }]));
  // @ts-expect-error a scalar cannot edit a boolean
  defineForm<Sample, Key>(one([{ key: "shadows", kind: "scalar", label: "shadows", min: 0, max: 1, step: 1 }]));
  // @ts-expect-error a colour field needs a HexColor, not a literal union
  defineForm<Sample, Key>(one([{ key: "tonemap", kind: "color", label: "tonemap" }]));
  // @ts-expect-error a select over a plain string has no domain
  defineForm<Sample, Key>(one([{ key: "name", kind: "select", label: "name", options: [] }]));
  // @ts-expect-error options are typed as the key's union
  defineForm<Sample, Key>(one([{ key: "tonemap", kind: "select", label: "tonemap", options: [{ value: "reinhard", label: { key: "none" } }] }]));
  // @ts-expect-error a scalar needs its range
  defineForm<Sample, Key>(one([{ key: "exposure", kind: "scalar", label: "exposure" }]));
  // @ts-expect-error keys are keys of the struct
  defineForm<Sample, Key>(one([{ key: "missing", kind: "toggle", label: "shadows" }]));
  // @ts-expect-error labels are message keys, not display strings
  defineForm<Sample, Key>(one([{ key: "shadows", kind: "toggle", label: "Shadows" }]));
  // @ts-expect-error a vector3 edits [number, number, number] only
  defineForm<Sample, Key>(one([{ key: "exposure", kind: "vector3", label: "exposure" }]));

  // Every field has a default ("必ず"): the form's `defaults` struct, or an explicit `reset: { none }`.
  defineForm<Sample, Key>(one([{ key: "shadows", kind: "toggle", label: "shadows", reset: { none: "an action" } }]));
  defineForm<Sample, Key>(one([{ kind: "custom", id: "pick", label: "name", render: () => null, reset: { none: "an IPC pick" } }]));
  // @ts-expect-error a form without defaults does not compile
  defineForm<Sample, Key>({ sections: [{ id: "s", fields: [{ key: "shadows", kind: "toggle", label: "shadows" }] }] });
  // @ts-expect-error the defaults are a whole struct: a missing key has no default
  defineForm<Sample, Key>({ defaults: { exposure: 1 }, sections: [{ id: "s", fields: [{ key: "shadows", kind: "toggle", label: "shadows" }] }] });
  // @ts-expect-error a default has the field's type
  defineForm<Sample, Key>({ defaults: { ...SAMPLE, shadows: 1 }, sections: [{ id: "s", fields: [{ key: "shadows", kind: "toggle", label: "shadows" }] }] });
  // @ts-expect-error a custom field has no value default, so it must say why it has no reset
  defineForm<Sample, Key>(one([{ kind: "custom", id: "pick", label: "name", render: () => null }]));
  // @ts-expect-error the escape hatch carries a reason
  defineForm<Sample, Key>(one([{ key: "shadows", kind: "toggle", label: "shadows", reset: {} }]));
}
void typeLevelCases;

// ---------- run time ----------

const FORM = defineForm<Sample, Key>({
  defaults: SAMPLE,
  sections: [
    {
      id: "a",
      title: "group",
      fields: [
        { key: "exposure", kind: "scalar", label: "exposure", min: 0, max: 4, step: 0.1 },
        { key: "shadows", kind: "toggle", label: "shadows" },
        {
          key: "tonemap",
          kind: "segmented",
          label: "tonemap",
          options: [
            { value: "none", label: { key: "none" } },
            { value: "aces", label: { key: "aces" } },
          ],
          disabledWhen: (sample) => !sample.shadows,
        },
      ],
    },
    {
      id: "b",
      title: "group",
      fields: [
        { key: "tint", kind: "color", label: "tint", visibleWhen: (sample) => sample.shadows },
        { key: "position", kind: "vector3", label: "position" },
        { key: "resolution", kind: "select", label: "resolution", options: [{ value: 512, label: { text: "512" } }, { value: 1024, label: { text: "1024" } }] },
      ],
    },
  ],
});

const field = (id: string) => formFields(FORM.sections).find((candidate) => candidate.id === id)!;

describe("defineForm", () => {
  it("compiles keys to ids, labels to keys and kinds with their props", () => {
    expect(formFields(FORM.sections).map((compiled) => [compiled.id, compiled.kind, compiled.labelKey])).toEqual([
      ["exposure", "scalar", "exposure"],
      ["shadows", "toggle", "shadows"],
      ["tonemap", "segmented", "tonemap"],
      ["tint", "color", "tint"],
      ["position", "vector3", "position"],
      ["resolution", "select", "resolution"],
    ]);
    expect(field("exposure")).toMatchObject({ min: 0, max: 4, step: 0.1 });
    expect(FORM.sections.map((section) => section.titleKey)).toEqual(["group", "group"]);
  });

  it("gets and sets by key without mutating, validating each kind", () => {
    const before = JSON.stringify(SAMPLE);
    expect(field("exposure").set(SAMPLE, 2).exposure).toBe(2);
    expect(field("exposure").set(SAMPLE, 99).exposure).toBe(4);
    expect(field("exposure").set(SAMPLE, Number.NaN)).toBe(SAMPLE);
    expect(field("shadows").set(SAMPLE, "yes")).toBe(SAMPLE);
    expect(field("tonemap").set(SAMPLE, "aces").tonemap).toBe("aces");
    expect(field("tonemap").set(SAMPLE, "reinhard")).toBe(SAMPLE);
    expect(field("resolution").set(SAMPLE, 1024).resolution).toBe(1024);
    expect(field("resolution").set(SAMPLE, "1024")).toBe(SAMPLE);
    expect(field("tint").set(SAMPLE, "#AABBCC").tint).toBe("#aabbcc");
    expect(field("tint").set(SAMPLE, "red")).toBe(SAMPLE);
    expect(field("position").set(SAMPLE, [1, 2, 3]).position).toEqual([1, 2, 3]);
    expect(field("position").set(SAMPLE, [1, 2])).toBe(SAMPLE);
    expect(JSON.stringify(SAMPLE)).toBe(before);
  });

  it("evaluates disabled and visible predicates against the value", () => {
    expect(field("tonemap").isDisabled(SAMPLE)).toBe(false);
    expect(field("tonemap").isDisabled({ ...SAMPLE, shadows: false })).toBe(true);
    expect(field("tint").isVisible({ ...SAMPLE, shadows: false })).toBe(false);
    expect(field("exposure").isDisabled(SAMPLE)).toBe(false);
  });

  it("honours get/set overrides", () => {
    const form = defineForm<Sample, Key>(one([
      {
        key: "exposure",
        kind: "number",
        label: "exposure",
        get: (sample) => sample.exposure * 100,
        set: (sample, next) => ({ ...sample, exposure: next / 100 }),
      },
    ]));
    const [compiled] = formFields(form.sections);
    expect(compiled.get(SAMPLE)).toBe(100);
    expect((compiled.set(SAMPLE, 50) as Sample).exposure).toBe(0.5);
  });

  it("enforces the layout rule", () => {
    expect(() => defineForm<Sample, Key>({
      defaults: SAMPLE,
      sections: [
        { id: "a", fields: [{ key: "shadows", kind: "toggle", label: "shadows" }] },
        { id: "b", fields: [{ key: "shadows", kind: "toggle", label: "shadows" }] },
      ],
    })).toThrow();
    expect(() => defineForm<Sample, Key>({
      defaults: SAMPLE,
      sections: [{ id: "a", title: "group", fields: [{ key: "shadows", kind: "toggle", label: "shadows" }] }],
    })).toThrow();
  });

  it("lenses a section into an outer struct with prefixed ids", () => {
    interface Outer { inner: Sample; other: number }
    const outer: Outer = { inner: SAMPLE, other: 7 };
    const section = lensSection(FORM.sections[0], {
      get: (value: Outer) => value.inner,
      set: (value: Outer, inner: Sample) => ({ ...value, inner }),
    }, { idPrefix: "inner." });
    const exposure = section.fields.find((compiled) => compiled.id === "inner.exposure")!;
    expect(exposure.get(outer)).toBe(1);
    const next = exposure.set(outer, 3);
    expect(next).toEqual({ inner: { ...SAMPLE, exposure: 3 }, other: 7 });
    expect(exposure.set(outer, "bad")).toBe(outer);
    const tonemap = section.fields.find((compiled) => compiled.id === "inner.tonemap")!;
    expect(tonemap.isDisabled({ ...outer, inner: { ...SAMPLE, shadows: false } })).toBe(true);
  });

  it("takes every field's default from the defaults struct", () => {
    expect(field("exposure").reset).toEqual({ kind: "default", value: 1 });
    expect(field("position").reset).toEqual({ kind: "default", value: [0, 1, 2] });
    const changed = { ...SAMPLE, exposure: 3, position: [4, 5, 6] as [number, number, number] };
    expect(isAtDefault(field("exposure"), SAMPLE)).toBe(true);
    expect(isAtDefault(field("exposure"), changed)).toBe(false);
    expect(resetField(field("exposure"), changed).exposure).toBe(1);
    expect(isAtDefault(field("position"), changed)).toBe(false);
    expect(resetField(field("position"), changed).position).toEqual([0, 1, 2]);
  });

  it("reads defaults through a get override and keeps them through a lens", () => {
    const form = defineForm<Sample, Key>(one([
      { key: "exposure", kind: "number", label: "exposure", get: (sample) => sample.exposure * 100, set: (sample, next) => ({ ...sample, exposure: next / 100 }) },
    ]));
    const [percent] = formFields(form.sections);
    expect(percent.reset).toEqual({ kind: "default", value: 100 });
    const section = lensSection(FORM.sections[0], {
      get: (value: { inner: Sample }) => value.inner,
      set: (_value, inner: Sample) => ({ inner }),
    });
    const exposure = section.fields.find((compiled) => compiled.id === "exposure")!;
    expect(resetField(exposure, { inner: { ...SAMPLE, exposure: 3 } })).toEqual({ inner: SAMPLE });
  });

  it("opts out only with a reason", () => {
    const form = defineForm<Sample, Key>(one([
      { key: "shadows", kind: "toggle", label: "shadows", reset: { none: "an action" } },
      { kind: "custom", id: "pick", label: "name", render: () => null, reset: { none: "an IPC pick" } },
    ]));
    expect(formFields(form.sections).map((compiled) => compiled.reset)).toEqual([
      { kind: "none", reason: "an action" },
      { kind: "none", reason: "an IPC pick" },
    ]);
    expect(isAtDefault(formFields(form.sections)[0], SAMPLE)).toBe(false);
    expect(() => defineForm<Sample, Key>(one([{ key: "shadows", kind: "toggle", label: "shadows", reset: { none: "  " } }]))).toThrow(/reason/);
  });

  it("patches only the changed key and compares vectors by value", () => {
    const next = field("exposure").set(SAMPLE, 2);
    expect(formPatch(next, { fieldId: "exposure", key: "exposure", value: 2 })).toEqual({ exposure: 2 });
    expect(formValuesEqual([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(formValuesEqual([1, 2, 3], [1, 2, 4])).toBe(false);
    expect(formValuesEqual("a", "a")).toBe(true);
  });
});
