import type { RecordedPostalWebhookEvent } from "../../../../modules/postal/webhooks"

export type PostalWebhookResponse =
  | { event: Pick<RecordedPostalWebhookEvent, "id" | "event_type" | "status"> }
  | { ignored: true }

/**
 * The acknowledgement Postal receives. Postal only reads the status code; the
 * body names the recorded event id, never callback content.
 */
export const toPostalWebhookResponse = (
  event: RecordedPostalWebhookEvent | null
): PostalWebhookResponse =>
  event
    ? { event: { id: event.id, event_type: event.event_type, status: event.status } }
    : { ignored: true }
