import { createContext, createElement, useContext, type ReactNode } from "react";

export type Locale = "en" | "ja";
export type LocaleSetting = "system" | Locale;

/** A message is a plain string or a typed formatter such as `(n: number) => string`. */
// `any[]` (not `never[]`/`unknown[]`) so formatters with concrete parameter
// types stay assignable while each dictionary keeps its own exact signature.
export type MessageValue = string | ((...args: any[]) => string);
export type Messages = Record<string, MessageValue>;

/**
 * One namespace file's shape. Declare `en` as a plain (non-`as const`) object
 * and write `const ja = { ... } satisfies typeof en`, so a missing, extra or
 * mistyped Japanese key is a compile error.
 */
export interface Namespace<M extends Messages> {
  readonly en: M;
  readonly ja: M;
}

/**
 * Picks the UI locale. `"system"` follows `navigatorLanguage` (defaulting to
 * `navigator.language` when available): any `ja*` tag maps to Japanese,
 * everything else — including an unknown or missing language — to English.
 */
export function resolveLocale(setting: LocaleSetting, navigatorLanguage?: string): Locale {
  if (setting !== "system") return setting;
  const language = navigatorLanguage
    ?? (typeof navigator === "undefined" ? undefined : navigator.language);
  return language?.trim().toLowerCase().startsWith("ja") ? "ja" : "en";
}

export interface I18nProviderProps {
  locale: Locale;
  children?: ReactNode;
}

/**
 * Builds a Provider and hooks bound to one set of namespaces. Hosts embedding
 * the shell can call this with their own dictionaries; the template's own
 * instance lives in `src/i18n/index.ts`.
 */
export function createI18n<N extends Record<string, Namespace<Messages>>>(namespaces: N) {
  // Without a Provider every consumer reads English.
  const LocaleContext = createContext<Locale>("en");

  function I18nProvider({ locale, children }: I18nProviderProps) {
    return createElement(LocaleContext.Provider, { value: locale }, children);
  }

  function useLocale(): Locale {
    return useContext(LocaleContext);
  }

  /**
   * Returns the active locale's dictionary for `namespace`, typed by its `en`
   * shape: `t.save` is a string, `t.entries(3)` calls a formatter, and a
   * misspelled key or namespace does not compile.
   */
  function useT<K extends keyof N>(namespace: K): N[K]["en"] {
    const locale = useContext(LocaleContext);
    return namespaces[namespace][locale];
  }

  /** Non-hook lookup for code outside React (tests, diagnostics, catalogs). */
  function messagesFor<K extends keyof N>(namespace: K, locale: Locale): N[K]["en"] {
    return namespaces[namespace][locale];
  }

  return { I18nProvider, useLocale, useT, messagesFor, namespaces };
}
