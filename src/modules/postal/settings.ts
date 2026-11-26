import { POSTAL_SETTINGS_ID } from "./constants"
import type PostalPluginModuleService from "./service"
import type {
  PostalSettingRow,
  PostalSettingsChange,
  PostalSettingsRevision,
} from "./types"

export { POSTAL_PLUGIN_MODULE, POSTAL_SETTINGS_ID } from "./constants"
export type { PostalSettingRow } from "./types"

export type PostalAuthType = "smtp-api"

// The non-secret fields an admin save may carry. Secrets are never accepted:
// the HTTP schema rejects them strictly (invariant 3).
export type PostalSettingsInput = {
  auth_type?: PostalAuthType
  from?: string
  base_url?: string
  test_to?: string
}

export type PostalSettingsSnapshot = {
  provider_id: "postal"
  auth_type: PostalAuthType
  from: string | null
  base_url: string | null
  api_key: string
  test_to: string | null
  webhook_token: string
  configured: {
    from: boolean
    api_key: boolean
    base_url: boolean
    webhook_token: boolean
  }
}

// The shape allowed to cross workflow-step, workflow-result and HTTP
// boundaries: identical to the snapshot except the secret fields are always
// empty strings. Durable workflow state and API payloads must never carry
// POSTAL_API_KEY or POSTAL_WEBHOOK_TOKEN — and no secret-derived hints
// (suffixes, lengths) either, since those leak partial key material.
export type PostalPublicSettingsSnapshot = Omit<
  PostalSettingsSnapshot,
  "api_key" | "webhook_token"
> & {
  api_key: ""
  webhook_token: ""
}

type PostalSettingOverrides = Pick<
  PostalSettingRow,
  "from_address" | "base_url" | "test_to"
>

export const toPublicPostalSettings = (
  settings: PostalSettingsSnapshot
): PostalPublicSettingsSnapshot => ({
  ...settings,
  api_key: "",
  webhook_token: "",
})

/**
 * The Postal webhook token. It is a secret, sourced from the environment only
 * and never persisted.
 */
export const getPostalWebhookToken = (): string =>
  (process.env.POSTAL_WEBHOOK_TOKEN || "").trim()

/**
 * Effective settings: every non-secret field is the stored override when one
 * is set, otherwise the environment value. Secrets come from the environment.
 */
export const getEffectivePostalSettings = (
  record: PostalSettingOverrides | null | undefined
): PostalSettingsSnapshot => {
  const from = record?.from_address || process.env.POSTAL_FROM || ""
  const baseUrl = record?.base_url || process.env.POSTAL_BASE_URL || ""
  const testTo = record?.test_to || process.env.POSTAL_TEST_TO || ""
  const apiKey = process.env.POSTAL_API_KEY || ""
  const webhookToken = getPostalWebhookToken()

  return {
    provider_id: "postal",
    auth_type: "smtp-api",
    from: from || null,
    base_url: baseUrl || null,
    api_key: apiKey,
    test_to: testTo || null,
    webhook_token: webhookToken,
    configured: {
      from: Boolean(from),
      api_key: Boolean(apiKey),
      base_url: Boolean(baseUrl),
      webhook_token: Boolean(webhookToken),
    },
  }
}

export const retrievePostalSettingRecord = async (
  service: Pick<PostalPluginModuleService, "listPostalSettings">
): Promise<PostalSettingRow | undefined> => {
  const [record] = await service.listPostalSettings(
    { id: POSTAL_SETTINGS_ID },
    { take: 1 }
  )
  return record
}

// Database errors propagate: a failed read must never present environment
// values as the effective configuration.
export const getPostalSettings = async (
  service: Pick<PostalPluginModuleService, "listPostalSettings">
): Promise<PostalSettingsSnapshot> =>
  getEffectivePostalSettings(await retrievePostalSettingRecord(service))

// A field left out of the payload keeps its stored value. A field sent empty
// clears the stored override, so the environment value applies again.
const toSettingsChange = (payload: PostalSettingsInput): PostalSettingsChange => {
  const change: PostalSettingsChange = {}
  if (payload.from !== undefined) change.from_address = payload.from.trim()
  if (payload.base_url !== undefined) change.base_url = payload.base_url.trim()
  if (payload.test_to !== undefined) change.test_to = payload.test_to.trim()
  return change
}

export type PersistedPostalSettings = {
  settings: PostalSettingsSnapshot
  previous: PostalSettingsRevision["previous"]
}

/**
 * Persists the non-secret settings as a new revision through the module
 * service and returns the effective settings a re-read would produce, plus the
 * row it replaced (for workflow compensation).
 */
export const persistPostalSettings = async (
  service: Pick<PostalPluginModuleService, "savePostalSettingsRevision">,
  payload: PostalSettingsInput
): Promise<PersistedPostalSettings> => {
  const { previous, current } = await service.savePostalSettingsRevision(
    toSettingsChange(payload)
  )

  return { settings: getEffectivePostalSettings(current), previous }
}

export const validateModeRequirements = (settings: PostalSettingsSnapshot) => {
  if (!settings.from) {
    return "POSTAL_FROM is required"
  }

  if (!settings.base_url) {
    return "POSTAL_BASE_URL is required for API mode"
  }

  if (!settings.configured.api_key) {
    return "POSTAL_API_KEY is required for API mode"
  }

  return null
}
