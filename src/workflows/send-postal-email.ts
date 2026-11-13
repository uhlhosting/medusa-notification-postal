import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
  type Hook,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk"
import type { CreateNotificationDTO } from "@medusajs/framework/types"
import { sendNotificationsStep } from "@medusajs/medusa/core-flows"
import {
  buildPostalNotificationsStep,
  type BuildPostalNotificationsStepInput,
} from "./steps/build-postal-notifications"

export type SendPostalEmailWorkflowInput = BuildPostalNotificationsStepInput

export type PostalSentNotification = {
  id: string
  to: string
  status: "pending" | "success" | "failure"
  /** The Postal message id; null when Postal returned none. */
  external_id: string | null
  created_at: string
}

export type SendPostalEmailWorkflowResult = {
  notifications: PostalSentNotification[]
  /**
   * True when at least one recipient was skipped because a notification with
   * the same idempotency key was already sent (a retried or replayed run).
   */
  deduplicated: boolean
}

type SendPostalEmailHooks = [
  Hook<"postalNotificationsBuilt", { notifications: CreateNotificationDTO[] }, unknown>,
  Hook<"postalEmailSent", { notifications: PostalSentNotification[] }, unknown>,
]

/**
 * Sends one Postal e-mail per recipient through the core Notification module.
 *
 * Hooks: `postalNotificationsBuilt` runs before the send and may reject it by
 * throwing; `postalEmailSent` runs after the notification rows exist.
 */
export const sendPostalEmailWorkflow: ReturnWorkflow<
  SendPostalEmailWorkflowInput,
  SendPostalEmailWorkflowResult,
  SendPostalEmailHooks
> = createWorkflow(
  "send-postal-email",
  function (input: SendPostalEmailWorkflowInput) {
    const notifications = buildPostalNotificationsStep(input)

    const notificationsBuilt = createHook("postalNotificationsBuilt", {
      notifications,
    })

    const sent = sendNotificationsStep(notifications)

    const result = transform({ sent, notifications }, (data) => ({
      notifications: data.sent.map((notification) => ({
        id: notification.id,
        to: notification.to,
        status: notification.status,
        external_id: notification.external_id ?? null,
        created_at: new Date(notification.created_at).toISOString(),
      })),
      deduplicated: data.sent.length < data.notifications.length,
    }))

    const emailSent = createHook("postalEmailSent", {
      notifications: result.notifications,
    })

    return new WorkflowResponse(result, {
      hooks: [notificationsBuilt, emailSent],
    })
  }
)
