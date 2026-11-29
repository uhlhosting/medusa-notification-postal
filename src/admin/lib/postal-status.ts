import {
  POSTAL_WEBHOOK_STATUSES,
  type PostalWebhookStatus,
} from "../../lib/postal-webhook-activity"

export type StatusColor = "green" | "red" | "orange" | "blue" | "purple" | "grey"

/** Core notification statuses (`NotificationStatus` in @medusajs/framework). */
export const NOTIFICATION_STATUSES = ["pending", "success", "failure"] as const
export type NotificationStatusValue = (typeof NOTIFICATION_STATUSES)[number]

export const NOTIFICATION_STATUS_COLOR: Record<
  NotificationStatusValue,
  StatusColor
> = {
  pending: "orange",
  success: "green",
  failure: "red",
}

export const WEBHOOK_STATUS_COLOR: Record<PostalWebhookStatus, StatusColor> = {
  sent: "green",
  delayed: "orange",
  failed: "red",
  held: "blue",
  bounced: "red",
  clicked: "purple",
  loaded: "purple",
  dns_error: "red",
  unknown: "grey",
}

export const isNotificationStatus = (
  value: unknown
): value is NotificationStatusValue =>
  NOTIFICATION_STATUSES.some((status) => status === value)

export const isWebhookStatus = (value: unknown): value is PostalWebhookStatus =>
  POSTAL_WEBHOOK_STATUSES.some((status) => status === value)

/** Postal's own message and delivery vocabulary, as `messages/*` reports it. */
export const POSTAL_MESSAGE_STATUSES = [
  "sent",
  "pending",
  "held",
  "softfail",
  "hardfail",
  "bounced",
] as const
export type PostalMessageStatus = (typeof POSTAL_MESSAGE_STATUSES)[number]

export const POSTAL_MESSAGE_STATUS_COLOR: Record<PostalMessageStatus, StatusColor> =
  {
    sent: "green",
    pending: "orange",
    held: "blue",
    softfail: "orange",
    hardfail: "red",
    bounced: "red",
  }

export const toPostalMessageStatus = (
  value?: string | null
): PostalMessageStatus | null => {
  const normalized = (value ?? "").toLowerCase()

  return POSTAL_MESSAGE_STATUSES.find((status) => status === normalized) ?? null
}
