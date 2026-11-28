import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { isSafePostalBaseUrl } from "../../modules/postal/base-url"
import {
  POSTAL_SETTINGS_ID,
  resolvePostalModule,
} from "../../modules/postal/constants"
import type {
  PostalSettingsInput,
  PostalSettingService,
  PostalSettingRecord,
} from "../../modules/postal/settings"
import {
  assertValidPostalBaseUrl,
  persistPostalSettings,
  retrievePostalSettingRecord,
  toPublicPostalSettings,
} from "../../modules/postal/settings"

export type SavePostalSettingsCompensation = {
  existing: PostalSettingRecord | null
}

export const validatePostalSettingsInput = (payload: PostalSettingsInput) => {
  assertValidPostalBaseUrl(payload.base_url)
}

const withoutUnsafeBaseUrl = (
  existing: PostalSettingRecord
): PostalSettingRecord =>
  existing.base_url && !isSafePostalBaseUrl(existing.base_url)
    ? { ...existing, base_url: "" }
    : existing

export const createSavePostalSettingsCompensation = (
  existing: PostalSettingRecord | null
): SavePostalSettingsCompensation => ({
  existing: existing ? withoutUnsafeBaseUrl(existing) : null,
})

export const restorePostalSettings = async (
  service: PostalSettingService,
  compensation: SavePostalSettingsCompensation
) => {
  if (compensation.existing) {
    const existing = withoutUnsafeBaseUrl(compensation.existing)
    await service.updatePostalSettings({
      id: existing.id,
      auth_type: existing.auth_type,
      from_address: existing.from_address,
      base_url: existing.base_url,
      test_to: existing.test_to,
      pending_restart: existing.pending_restart,
    })
    return
  }

  if (!service.deletePostalSettings) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal module does not support settings rollback"
    )
  }

  await service.deletePostalSettings(POSTAL_SETTINGS_ID)
}

type MutablePostalSettingService = PostalSettingService & {
  deletePostalSettings: NonNullable<PostalSettingService["deletePostalSettings"]>
}

const requirePostalService = (
  service: PostalSettingService | null
): MutablePostalSettingService => {
  if (
    !service?.listPostalSettings ||
    !service.createPostalSettings ||
    !service.updatePostalSettings ||
    !service.deletePostalSettings
  ) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal module is unavailable"
    )
  }

  return service as MutablePostalSettingService
}

export const savePostalSettingsStep = createStep(
  "save-postal-settings",
  async (payload: PostalSettingsInput, { container }) => {
    validatePostalSettingsInput(payload)
    const service = requirePostalService(
      resolvePostalModule<PostalSettingService>(container)
    )
    const existing = await retrievePostalSettingRecord(service) || null
    const settings = await persistPostalSettings(service, payload, existing)

    // Step output is persisted by the workflow engine — return the public
    // DTO so POSTAL_API_KEY / POSTAL_WEBHOOK_TOKEN never enter workflow state.
    return new StepResponse(
      toPublicPostalSettings(settings),
      createSavePostalSettingsCompensation(existing)
    )
  },
  async (
    compensation: SavePostalSettingsCompensation | undefined,
    { container }
  ) => {
    if (!compensation) {
      return
    }

    const service = requirePostalService(
      resolvePostalModule<PostalSettingService>(container)
    )

    await restorePostalSettings(service, compensation)
  }
)
