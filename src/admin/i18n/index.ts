import en from "./json/en.json" with { type: "json" }
import de from "./json/de.json" with { type: "json" }

// Loaded under the plugin's own `postal` namespace, so no key can collide with
// the dashboard's or another plugin's. Core strings (`actions.save`, …) still
// resolve through the dashboard's `fallbackNS: "translation"`.
export default {
  en: { postal: en },
  de: { postal: de },
}
