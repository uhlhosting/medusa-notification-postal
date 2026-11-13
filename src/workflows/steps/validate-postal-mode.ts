import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import {
  validateModeRequirements,
  type PostalPublicSettingsSnapshot,
} from "../../modules/postal/settings"

/** Fails the run with INVALID_DATA when the effective settings cannot send. */
export const validateModeRequirementsStep = createStep(
  "validate-mode-requirements",
  (settings: PostalPublicSettingsSnapshot) => {
    const error = validateModeRequirements(settings)
    if (error) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, error)
    }
    return new StepResponse(settings)
  }
)
