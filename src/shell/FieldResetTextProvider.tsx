import type { ReactNode } from "react";
import { FieldResetTextContext, type FieldResetText } from "../components/form";
import { useT } from "../i18n";

/**
 * Hands the translated reset-arrow strings to every form row below it. Sits
 * inside the I18nProvider of the app and of the component catalog; portalled
 * popovers and dialogs inherit it through React context.
 */
export function FieldResetTextProvider({ children }: { children: ReactNode }) {
  const t = useT("shell");
  const text: FieldResetText = {
    resetToDefault: t.resetToDefault,
    defaultValue: t.defaultValue,
    on: t.on,
    off: t.off,
    resetSection: t.resetSection,
    sectionOptions: t.sectionOptions,
  };
  return <FieldResetTextContext.Provider value={text}>{children}</FieldResetTextContext.Provider>;
}
