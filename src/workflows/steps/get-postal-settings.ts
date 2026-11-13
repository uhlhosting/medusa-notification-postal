import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { resolvePostalModule } from "../../modules/postal/constants"
import {
  getPostalSettings,
  toPublicPostalSettings,
} from "../../modules/postal/settings"

export const getPostalSettingsStep = createStep(
  "get-postal-settings",
  async (_, { container }) => {
    const settings = await getPostalSettings(resolvePostalModule(container))

    // Step output is persisted by the workflow engine, so it must never
    // carry POSTAL_API_KEY / POSTAL_WEBHOOK_TOKEN — only the public DTO.
    return new StepResponse(toPublicPostalSettings(settings))
  }
)
