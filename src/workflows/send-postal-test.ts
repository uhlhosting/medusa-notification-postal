import {
  createWorkflow,
  transform,
  WorkflowResponse,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"
import { POSTAL_SETTINGS_ID } from "../modules/postal/constants"
import {
  getEffectivePostalSettings,
  toPublicPostalSettings,
  type PostalPublicSettingsSnapshot,
} from "../modules/postal/settings"
import type { PostalAdminTestBody } from "./postal-test-payload"
import {
  sendPostalEmailWorkflow,
  type PostalSentNotification,
} from "./send-postal-email"
import { buildPostalTestEmailInputStep } from "./steps/build-postal-test-email-input"
import { validateModeRequirementsStep } from "./steps/validate-postal-mode"
import { validateTestRecipientStep } from "./steps/validate-postal-test-recipient"

export type SendPostalTestWorkflowInput = PostalAdminTestBody & {
  /** Trace id stored as `workflow_run_id`; the route uses the transaction id. */
  run_id: string
}

export type SendPostalTestWorkflowResult = {
  delivery: {
    /** The first notification's id; null when the run was deduplicated. */
    id: string | null
    to: string[]
    subject: string
    /** When the first notification row was created; null when deduplicated. */
    delivered_at: string | null
  }
  notifications: PostalSentNotification[]
  deduplicated: boolean
  settings: PostalPublicSettingsSnapshot
}

/**
 * The only path for Admin test sends (invariant 5). It reads the effective
 * settings, validates them and the recipient, builds a complete test message
 * and sends it through `send-postal-email` as a nested workflow, so test
 * sends and programmatic sends share one delivery pipeline.
 */
export const sendPostalTestWorkflow: ReturnWorkflow<
  SendPostalTestWorkflowInput,
  SendPostalTestWorkflowResult,
  []
> = createWorkflow(
  "send-postal-test",
  function (input: SendPostalTestWorkflowInput) {
    const { data: settingRows } = useQueryGraphStep({
      entity: "postal_setting",
      fields: ["id", "from_address", "base_url", "test_to"],
      filters: { id: POSTAL_SETTINGS_ID },
    })

    // Settings rows hold no secrets (invariant 6); only the public DTO, with
    // empty secret fields, leaves this transform (invariant 3).
    const settings = transform({ settingRows }, ({ settingRows }) =>
      toPublicPostalSettings(getEffectivePostalSettings(settingRows[0]))
    )

    const validatedSettings = validateModeRequirementsStep(settings)

    const to = validateTestRecipientStep({
      to: input.to,
      test_to: validatedSettings.test_to,
      from: validatedSettings.from,
    })

    const emailInput = buildPostalTestEmailInputStep({
      body: input,
      from: validatedSettings.from,
      to,
      run_id: input.run_id,
    })

    const sent = sendPostalEmailWorkflow.runAsStep({ input: emailInput })

    const result = transform(
      { sent, emailInput, to, validatedSettings },
      (data) => {
        const first = data.sent.notifications[0]
        return {
          delivery: {
            id: first?.id ?? null,
            to: data.to,
            subject: data.emailInput.provider_data.subject,
            delivered_at: first?.created_at ?? null,
          },
          notifications: data.sent.notifications,
          deduplicated: data.sent.deduplicated,
          settings: data.validatedSettings,
        }
      }
    )

    return new WorkflowResponse(result)
  }
)
