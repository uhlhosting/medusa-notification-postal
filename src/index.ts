import type {} from "@medusajs/admin-shared"
import PostalPluginModule from "./modules/postal"

export * from "./modules/postal"
export * from "./providers/postal"

export default PostalPluginModule

// Widget zones of the Postal admin pages, so widgets from other plugins or the
// host project can target them with a typed `defineWidgetConfig` zone:
// `postal.settings` (main column), `postal.settings.side` (side column) and
// `postal.activity`.
declare module "@medusajs/admin-shared" {
  interface InjectionZoneRegistry {
    "postal.settings": true
    "postal.settings.side": true
    "postal.activity": true
  }
}
