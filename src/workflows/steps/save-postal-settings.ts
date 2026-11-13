import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  POSTAL_SETTINGS_ID,
  resolvePostalModule,
} from "../../modules/postal/constants"
import type PostalPluginModuleService from "../../modules/postal/service"
import {
  persistPostalSettings,
  toPublicPostalSettings,
  type PostalSettingRow,
  type PostalSettingsInput,
} from "../../modules/postal/settings"

type SavePostalSettingsCompensation = {
  existing: PostalSettingRow | null
}

export const restorePostalSettings = async (
  service: Pick<
    PostalPluginModuleService,
    "updatePostalSettings" | "deletePostalSettings"
  >,
  compensation: SavePostalSettingsCompensation
) => {
  if (compensation.existing) {
    const existing = compensation.existing
    await service.updatePostalSettings({
      id: existing.id,
      auth_type: existing.auth_type,
      from_address: existing.from_address,
      base_url: existing.base_url,
      test_to: existing.test_to,
      pending_restart: existing.pending_restart,
      revision: existing.revision,
    })
    return
  }

  await service.deletePostalSettings(POSTAL_SETTINGS_ID)
}

export const savePostalSettingsStep = createStep(
  "save-postal-settings",
  async (payload: PostalSettingsInput, { container }) => {
    const service = resolvePostalModule(container)
    const { settings, previous } = await persistPostalSettings(service, payload)

    // Step output is persisted by the workflow engine — return the public
    // DTO so POSTAL_API_KEY / POSTAL_WEBHOOK_TOKEN never enter workflow state.
    return new StepResponse(toPublicPostalSettings(settings), {
      existing: previous,
    })
  },
  async (
    compensation: SavePostalSettingsCompensation | undefined,
    { container }
  ) => {
    if (!compensation) {
      return
    }

    await restorePostalSettings(resolvePostalModule(container), compensation)
  }
)
