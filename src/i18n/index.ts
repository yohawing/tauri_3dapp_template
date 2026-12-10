import { createI18n } from "./createI18n";
import { assetsMessages } from "./messages/assets";
import { consoleMessages } from "./messages/console";
import { inspectorMessages } from "./messages/inspector";
import { menuMessages } from "./messages/menu";
import { outlinerMessages } from "./messages/outliner";
import { settingsMessages } from "./messages/settings";
import { shellMessages } from "./messages/shell";
import { timelineMessages } from "./messages/timeline";
import { viewportMessages } from "./messages/viewport";

export {
  createI18n,
  resolveLocale,
  type I18nProviderProps,
  type Locale,
  type LocaleSetting,
  type MessageValue,
  type Messages,
  type Namespace,
} from "./createI18n";

/** The template shell's dictionaries, keyed by namespace. */
export const MESSAGES = {
  shell: shellMessages,
  menu: menuMessages,
  viewport: viewportMessages,
  outliner: outlinerMessages,
  assets: assetsMessages,
  inspector: inspectorMessages,
  timeline: timelineMessages,
  console: consoleMessages,
  settings: settingsMessages,
};

export type MessageNamespace = keyof typeof MESSAGES;

export const { I18nProvider, useLocale, useT, messagesFor } = createI18n(MESSAGES);
