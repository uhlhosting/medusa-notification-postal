import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  buildPostalTestNotifications,
  type PostalAdminTestBody,
} from "../postal-test-payload"

export type BuildPostalTestNotificationsStepInput = {
  body: PostalAdminTestBody
  to: string[]
  run_id: string
}

/** Validates the template and builds one complete notification per recipient. */
export const buildPostalTestNotificationsStep = createStep(
  "build-postal-test-notifications",
  (input: BuildPostalTestNotificationsStepInput) =>
    new StepResponse(buildPostalTestNotifications(input))
)
