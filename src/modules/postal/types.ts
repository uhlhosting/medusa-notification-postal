import type { InferTypeOf } from "@medusajs/framework/types"
import type PostalSetting from "./models/postal-setting"
import type PostalWebhookEvent from "./models/postal-webhook-event"

// Row shapes inferred from the data models, so helpers and callers can never
// drift from the generated module service.
export type PostalSettingRow = InferTypeOf<typeof PostalSetting>
export type PostalWebhookEventRow = InferTypeOf<typeof PostalWebhookEvent>

/**
 * The non-secret settings this process booted with, captured once by the
 * module loader. The provider applies them at construction and acknowledges
 * `pending_restart` only for this exact revision.
 */
export type PostalBootSettings = Readonly<
  Pick<
    PostalSettingRow,
    "id" | "auth_type" | "from_address" | "base_url" | "test_to" | "revision"
  >
>

/**
 * `null` when no settings row exists yet; `{ unavailable: true }` when the row
 * could not be read at boot, which blocks persisted provider configuration.
 */
export type PostalBootSettingsState =
  | PostalBootSettings
  | null
  | { readonly unavailable: true }

/**
 * A settings save. A field left out keeps its stored value; a field sent as
 * an empty string clears the stored override so the environment applies.
 */
export type PostalSettingsChange = Partial<
  Pick<PostalSettingRow, "from_address" | "base_url" | "test_to">
>

export type PostalSettingsRevision = {
  previous: PostalSettingRow | null
  current: PostalSettingRow
}
