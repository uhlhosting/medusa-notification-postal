import type { Resources } from "@medusajs/dashboard"
import type en from "./i18n/json/en.json"

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation"
    fallbackNS: "translation"
    resources: {
      translation: Resources["translation"]
      // The plugin namespace, typed with the core keys it falls back to.
      postal: typeof en & Resources["translation"]
    }
  }
}
