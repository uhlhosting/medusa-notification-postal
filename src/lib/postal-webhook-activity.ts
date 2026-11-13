// Kept dependency-free so the Admin bundle (status filter and badges) and the
// backend (webhook recording and the activity routes) share one definition.

/** The delivery statuses a recorded Postal callback can carry. */
export const POSTAL_WEBHOOK_STATUSES = [
  "sent",
  "delayed",
  "failed",
  "held",
  "bounced",
  "clicked",
  "loaded",
  "dns_error",
  "unknown",
] as const

export type PostalWebhookStatus = (typeof POSTAL_WEBHOOK_STATUSES)[number]

/**
 * The activity API is deliberately metadata-only. Delivery callbacks often
 * carry an email address, subject, tracking URL, and arbitrary provider data.
 * None of those belong in an operator activity stream.
 */
export const POSTAL_WEBHOOK_ACTIVITY_FIELDS = [
  "id",
  "event_type",
  "status",
  "message_id",
  "occurred_at",
  "created_at",
] as const
