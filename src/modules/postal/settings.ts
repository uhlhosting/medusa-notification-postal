import { POSTAL_SETTINGS_ID } from "./constants"
import { MedusaError } from "@medusajs/framework/utils"
import { isSafePostalBaseUrl } from "./base-url"

export { POSTAL_PLUGIN_MODULE, POSTAL_SETTINGS_ID } from "./constants"

export type PostalAuthType = "smtp-api"

export type PostalSettingsInput = {
  auth_type?: PostalAuthType
  from?: string
  from_name?: string
  reply_to?: string
  base_url?: string
  api_key?: string
  test_to?: string
  webhook_token?: string
}

// The persisted (non-secret) settings row. Secrets (POSTAL_API_KEY,
// POSTAL_WEBHOOK_TOKEN) are never stored here — they come from the environment.
export type PostalSettingRecord = {
  id: string
  auth_type: string
  from_address: string
  base_url: string
  test_to: string
  pending_restart: boolean
  updated_at?: Date | string
}

// Minimal shape of the generated module service methods this file relies on.
export type PostalSettingService = {
  persistPostalSettingsRevision?: (data: Record<string, unknown>, exists: boolean) => Promise<void>
  readBootSettings?: () => Promise<PostalSettingRecord | null>
  listPostalSettings: (
    filter: Record<string, unknown>,
    config?: Record<string, unknown>
  ) => Promise<PostalSettingRecord[]>
  createPostalSettings: (data: Record<string, unknown>) => Promise<unknown>
  updatePostalSettings: (data: Record<string, unknown>) => Promise<unknown>
  deletePostalSettings?: (ids: string | string[]) => Promise<unknown>
}

export type PostalSettings = PostalSettingsSnapshot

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

const sanitizeValue = (value: unknown) =>
  typeof value === "string" ? value.trim() : ""

type EffectivePostalValues = {
  auth_type: PostalAuthType
  from: string
  base_url: string
  test_to: string
  api_key: string
  webhook_token: string
}

const buildSnapshot = (
  values: EffectivePostalValues
): PostalSettingsSnapshot => ({
  provider_id: "postal",
  auth_type: values.auth_type,
  from: values.from || null,
  base_url: values.base_url || null,
  api_key: values.api_key || "",
  test_to: values.test_to || null,
  webhook_token: values.webhook_token || "",
  configured: {
    from: Boolean(values.from),
    api_key: Boolean(values.api_key),
    base_url: Boolean(values.base_url),
    webhook_token: Boolean(values.webhook_token),
  },
})

export const toPublicPostalSettings = (
  settings: PostalSettingsSnapshot
): PostalPublicSettingsSnapshot => {
  const baseUrl = settings.base_url && isSafePostalBaseUrl(settings.base_url)
    ? settings.base_url
    : null

  return {
    ...settings,
    base_url: baseUrl,
    api_key: "",
    webhook_token: "",
    configured: {
      ...settings.configured,
      base_url: Boolean(baseUrl) && settings.configured.base_url,
    },
  }
}

export const assertValidPostalBaseUrl = (
  value: string | null | undefined
) => {
  const baseUrl = sanitizeValue(value)
  if (baseUrl && !isSafePostalBaseUrl(baseUrl)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal 'base_url' must use http/https without credentials, query, fragment or control characters"
    )
  }
}

export const retrievePostalSettingRecord = async (
  service: PostalSettingService | null | undefined
): Promise<PostalSettingRecord | undefined> => {
  if (!service?.listPostalSettings) {
    return undefined
  }

  const rows = await service.listPostalSettings(
    { id: POSTAL_SETTINGS_ID },
    { take: 1 }
  )
  return rows?.[0]
}

const readSettingRecord = async (
  service: PostalSettingService | null | undefined
): Promise<PostalSettingRecord | undefined> => {
  try {
    return await retrievePostalSettingRecord(service)
  } catch {
    // Fall back to environment-only configuration.
    return undefined
  }
}

export const getEffectivePostalSettings = (
  record: PostalSettingRecord | undefined | null
): PostalSettingsSnapshot => {
  return buildSnapshot({
    auth_type: "smtp-api",
    from: record?.from_address || process.env.POSTAL_FROM || "",
    base_url: record?.base_url || process.env.POSTAL_BASE_URL || "",
    test_to: record?.test_to || process.env.POSTAL_TEST_TO || "",
    api_key: process.env.POSTAL_API_KEY || "",
    webhook_token: process.env.POSTAL_WEBHOOK_TOKEN || "",
  })
}

// Secrets come from the environment only; non-secret values come from the
// persisted row when present, otherwise from the environment.
export const getPostalSettings = async (
  service: PostalSettingService | null | undefined
): Promise<PostalSettingsSnapshot> => {
  const record = await readSettingRecord(service)
  return getEffectivePostalSettings(record)
}

// Persists non-secret settings via the module service. Secret fields in the
// payload are ignored — secrets are managed through the environment only.
export const persistPostalSettings = async (
  service: PostalSettingService | null | undefined,
  payload: PostalSettingsInput,
  existingRecord?: PostalSettingRecord | null
): Promise<PostalSettingsSnapshot> => {
  // Without a module service nothing is persisted.
  if (
    !service?.listPostalSettings ||
    !service.createPostalSettings ||
    !service.updatePostalSettings
  ) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal module is unavailable"
    )
  }

  const existing = existingRecord === undefined
    ? await retrievePostalSettingRecord(service)
    : existingRecord || undefined

  // A field left out of the payload keeps its stored value. A field sent empty
  // clears the stored override, so the environment value applies again — the
  // effective value is always `row || env` (see getEffectivePostalSettings).
  // Treating "" as "not provided" made a cleared field silently snap back to its
  // old value after a save that reported success.
  const resolveField = (provided: string | undefined, stored: string | undefined) =>
    provided === undefined ? stored ?? "" : sanitizeValue(provided)

  const next = {
    auth_type: "smtp-api" as const,
    from_address: resolveField(payload.from, existing?.from_address),
    base_url: resolveField(payload.base_url, existing?.base_url),
    test_to: resolveField(payload.test_to, existing?.test_to),
    pending_restart: true,
  }

  // Keep the persistence boundary safe even when it is called outside the
  // admin route or an old invalid row is retained by an omitted field.
  assertValidPostalBaseUrl(next.base_url)

  if (service.persistPostalSettingsRevision) {
    await service.persistPostalSettingsRevision({ id: POSTAL_SETTINGS_ID, ...next }, Boolean(existing))
  } else if (existing) {
    await service.updatePostalSettings({ id: POSTAL_SETTINGS_ID, ...next })
  } else {
    await service.createPostalSettings({ id: POSTAL_SETTINGS_ID, ...next })
  }

  // Secrets live only in the environment, so the saved row plus the env
  // values is exactly what a re-read would produce.
  return buildSnapshot({
    auth_type: "smtp-api",
    from: next.from_address || process.env.POSTAL_FROM || "",
    base_url: next.base_url || process.env.POSTAL_BASE_URL || "",
    test_to: next.test_to || process.env.POSTAL_TEST_TO || "",
    api_key: process.env.POSTAL_API_KEY || "",
    webhook_token: process.env.POSTAL_WEBHOOK_TOKEN || "",
  })
}

export const validateModeRequirements = (settings: PostalSettingsSnapshot) => {
  if (!settings.from) {
    return "POSTAL_FROM is required"
  }

  switch (settings.auth_type) {
    case "smtp-api":
      if (!settings.base_url) return "POSTAL_BASE_URL is required for API mode"
      if (!settings.configured.api_key)
        return "POSTAL_API_KEY is required for API mode"
      break
  }

  return null
}
