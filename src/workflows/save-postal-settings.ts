import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
  type Hook,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk"
import type {
  PostalPublicSettingsSnapshot,
  PostalSettingsInput,
} from "../modules/postal/settings"
import { validateModeRequirements } from "../modules/postal/settings"
import { savePostalSettingsStep } from "./steps/save-postal-settings"

export type SavePostalSettingsWorkflowInput = PostalSettingsInput

export type SavePostalSettingsWorkflowResult = {
  settings: PostalPublicSettingsSnapshot
  ready_for_test: boolean
  validation_error: string | null
}

type SavePostalSettingsHooks = [
  Hook<
    "postalSettingsSaved",
    { settings: PostalPublicSettingsSnapshot },
    unknown
  >,
]

/**
 * Persists the non-secret Postal settings as a new revision. The save step
 * restores the previous row when a later step, including a
 * `postalSettingsSaved` hook handler, fails.
 */
export const savePostalSettingsWorkflow: ReturnWorkflow<
  SavePostalSettingsWorkflowInput,
  SavePostalSettingsWorkflowResult,
  SavePostalSettingsHooks
> = createWorkflow(
  "save-postal-settings",
  function (payload: SavePostalSettingsWorkflowInput) {
    const settings = savePostalSettingsStep(payload)

    const settingsSaved = createHook("postalSettingsSaved", { settings })

    const result = transform({ settings }, ({ settings }) => {
      const error = validateModeRequirements(settings)
      return {
        settings,
        ready_for_test: !error,
        validation_error: error,
      }
    })

    return new WorkflowResponse(result, { hooks: [settingsSaved] })
  }
)
