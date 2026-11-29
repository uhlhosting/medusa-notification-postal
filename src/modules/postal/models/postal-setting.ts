import { model } from "@medusajs/framework/utils"

// Non-secret Postal configuration persisted in the plugin module: a single row
// with the fixed id POSTAL_SETTINGS_ID. Secrets (POSTAL_API_KEY,
// POSTAL_WEBHOOK_TOKEN) are intentionally NOT stored here — they are sourced
// from provider options / environment at boot only.
//
// `revision` increases on every accepted admin save. The running provider
// acknowledges `pending_restart` only for the revision it booted with, so a
// save made after boot keeps the restart notice even when its values match.
const PostalSetting = model.define("postal_setting", {
  id: model.text().primaryKey(),
  auth_type: model.text().default("smtp-api"),
  from_address: model.text().default(""),
  base_url: model.text().default(""),
  test_to: model.text().default(""),
  pending_restart: model.boolean().default(false),
  revision: model.number().default(0),
})

export default PostalSetting
