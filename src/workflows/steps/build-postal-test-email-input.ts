import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  buildPostalAdminTestEmailInput,
  type PostalAdminTestBody,
} from "../postal-test-payload"

export type BuildPostalTestEmailInputStepInput = {
  body: PostalAdminTestBody
  from: string | null
  to: string[]
  run_id: string
}

/** Validates the template and builds the complete test message. */
export const buildPostalTestEmailInputStep = createStep(
  "build-postal-test-email-input",
  (input: BuildPostalTestEmailInputStepInput) =>
    new StepResponse(buildPostalAdminTestEmailInput(input))
)
