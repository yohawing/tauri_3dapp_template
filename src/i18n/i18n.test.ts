import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createI18n, resolveLocale } from "./createI18n";
import { I18nProvider, MESSAGES, messagesFor, useLocale, useT, type MessageNamespace } from "./index";

function SaveLabel() {
  const t = useT("menu");
  return createElement("span", { "data-locale": useLocale() }, t.save);
}

describe("I18nProvider / useT", () => {
  it("falls back to English without a Provider", () => {
    expect(renderToStaticMarkup(createElement(SaveLabel))).toBe('<span data-locale="en">Save</span>');
  });

  it("reads the Provider's locale", () => {
    const markup = renderToStaticMarkup(createElement(I18nProvider, { locale: "ja" }, createElement(SaveLabel)));
    expect(markup).toBe('<span data-locale="ja">保存</span>');
  });

  it("interpolates function messages per locale", () => {
    expect(messagesFor("console", "en").entries(3)).toBe("3 entries");
    expect(messagesFor("console", "ja").entries(3)).toBe("3 件");
    expect(messagesFor("menu", "en").toggleConsole(false, 2)).toBe("Show Console • 2");
    expect(messagesFor("menu", "ja").toggleConsole(true, 0)).toBe("コンソールを非表示");
    expect(messagesFor("viewport", "ja").withShortcut(messagesFor("viewport", "ja").move, "W")).toBe("移動 (W)");
  });
});

describe("resolveLocale", () => {
  it("returns an explicit setting unchanged", () => {
    expect(resolveLocale("en", "ja-JP")).toBe("en");
    expect(resolveLocale("ja", "en-US")).toBe("ja");
  });

  it("maps system to ja only for Japanese language tags", () => {
    expect(resolveLocale("system", "ja")).toBe("ja");
    expect(resolveLocale("system", "ja-JP")).toBe("ja");
    expect(resolveLocale("system", "JA-jp")).toBe("ja");
    expect(resolveLocale("system", "en-US")).toBe("en");
    expect(resolveLocale("system", "jv")).toBe("en");
    expect(resolveLocale("system", "")).toBe("en");
  });
});

describe("dictionaries", () => {
  it("define the same keys and value kinds in en and ja", () => {
    for (const ns of Object.keys(MESSAGES) as MessageNamespace[]) {
      const { en, ja } = MESSAGES[ns];
      expect(Object.keys(ja).sort(), ns).toEqual(Object.keys(en).sort());
      for (const key of Object.keys(en)) {
        const enValue = (en as Record<string, unknown>)[key];
        const jaValue = (ja as Record<string, unknown>)[key];
        expect(typeof jaValue, `${ns}.${key}`).toBe(typeof enValue);
        if (typeof enValue === "string") expect(enValue.length, `${ns}.${key}`).toBeGreaterThan(0);
        if (typeof jaValue === "string") expect(jaValue.length, `${ns}.${key}`).toBeGreaterThan(0);
      }
    }
  });
});

// Type-level checks: `tsc` fails if any `@ts-expect-error` below stops being an error.
describe("type safety", () => {
  it("rejects unknown keys, unknown namespaces and incomplete ja dictionaries", () => {
    // Never called: these lines exist only for the type checker.
    const typeOnly = () => {
      const t = messagesFor("menu", "en");
      // @ts-expect-error -- misspelled key
      void t.sav;
      // @ts-expect-error -- unknown namespace
      void messagesFor("menus", "en");
      // @ts-expect-error -- formatter argument has the wrong type
      void messagesFor("console", "en").entries("3");
      // @ts-expect-error -- unknown namespace via the hook
      void useT("menus");
    };
    void typeOnly;

    const en = { save: "Save", count: (n: number) => `${n}` };
    // @ts-expect-error -- ja is missing `count`
    void ({ save: "保存" } satisfies typeof en);
    // @ts-expect-error -- ja formatter signature differs from en
    void ({ save: "保存", count: (n: string) => n } satisfies typeof en);

    const local = createI18n({ demo: { en, ja: { save: "保存", count: (n: number) => `${n} 件` } } });
    // @ts-expect-error -- key not in this instance's dictionary
    void local.messagesFor("demo", "ja").open;
    expect(local.messagesFor("demo", "ja").count(2)).toBe("2 件");
  });
});
