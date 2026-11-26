import {
  createWorkflow,
  transform,
  WorkflowResponse,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk"
import {
  sendNotificationsStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import { POSTAL_SETTINGS_ID } from "../modules/postal/constants"
import {
  getEffectivePostalSettings,
  toPublicPostalSettings,
  type PostalPublicSettingsSnapshot,
} from "../modules/postal/settings"
import type { PostalAdminTestBody } from "./postal-test-payload"
import { buildPostalTestNotificationsStep } from "./steps/build-postal-test-notifications"
import { validateModeRequirementsStep } from "./steps/validate-postal-mode"
import { validateTestRecipientStep } from "./steps/validate-postal-test-recipient"

export type SendPostalTestWorkflowInput = PostalAdminTestBody & {
  /** Keys the idempotency of the send; the route passes its transaction id. */
  run_id: string
}

export type PostalSentNotification = {
  id: string
  to: string
  status: "pending" | "success" | "failure"
  /** The Postal message id; null when Postal returned none. */
  external_id: string | null
  created_at: string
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
  /**
   * True when at least one recipient was skipped because a notification with
   * the same idempotency key already exists (a retried or replayed run).
   */
  deduplicated: boolean
  settings: PostalPublicSettingsSnapshot
}

/**
 * The only path for Admin test sends (invariant 5). It reads the effective
 * settings, validates them and the recipient, builds one complete
 * notification per recipient and sends them with Medusa's own
 * `sendNotificationsStep`. The execution is stored for seven days, so a test
 * send can be inspected in Settings > Workflows.
 */
export const sendPostalTestWorkflow: ReturnWorkflow<
  SendPostalTestWorkflowInput,
  SendPostalTestWorkflowResult,
  []
> = createWorkflow(
  { name: "send-postal-test", store: true, retentionTime: 604800 },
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

    const notifications = buildPostalTestNotificationsStep({
      body: input,
      to,
      run_id: input.run_id,
    })

    const sent = sendNotificationsStep(notifications)

    const result = transform(
      { sent, notifications, to, validatedSettings },
      (data) => {
        const rows = data.sent.map((notification) => ({
          id: notification.id,
          to: notification.to,
          status: notification.status,
          external_id: notification.external_id ?? null,
          created_at: new Date(notification.created_at).toISOString(),
        }))
        return {
          delivery: {
            id: rows[0]?.id ?? null,
            to: data.to,
            subject: data.notifications[0].content?.subject ?? "",
            delivered_at: rows[0]?.created_at ?? null,
          },
          notifications: rows,
          deduplicated: rows.length < data.notifications.length,
          settings: data.validatedSettings,
        }
      }
    )

    return new WorkflowResponse(result)
  }
)
