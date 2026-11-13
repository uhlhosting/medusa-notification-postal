/**
 * Response shapes of the Postal admin routes. The routes type their responses
 * with these, and the Admin extension imports them type-only, so both sides
 * share one contract. Kept free of imports from the module, provider or
 * framework, so the Admin typecheck never pulls in backend code.
 *
 * Dates are typed as the route produces them; JSON turns them into ISO strings.
 */
import type { PostalWebhookStatus } from "./postal-webhook-activity"

/** Non-secret effective settings. Secrets appear only as `configured` flags. */
export type AdminPostalPublicSettings = {
  provider_id: "postal"
  auth_type: "smtp-api"
  from: string | null
  base_url: string | null
  test_to: string | null
  api_key: ""
  webhook_token: ""
  configured: {
    from: boolean
    api_key: boolean
    base_url: boolean
    webhook_token: boolean
  }
}

export type AdminPostalSettingsResponse = {
  settings: AdminPostalPublicSettings & {
    /**
     * Set by every accepted save and cleared once the provider runs on the
     * saved values (invariant 24). The admin UI shows a restart notice.
     */
    pending_restart: boolean
  }
}

export type AdminPostalHealthResponse = {
  health:
    | { status: "ok"; auth_type: string; mode: string }
    | { status: "unavailable" }
}

export type AdminPostalNotification = {
  id: string
  channel: string
  template: string | null
  status: string
  external_id: string | null
  provider_id: string | null
  created_at: string | Date
}

export type AdminPostalNotificationsResponse = {
  notifications: AdminPostalNotification[]
  count: number
  limit: number
  offset: number
}

export type AdminPostalWebhookEvent = {
  id: string
  event_type: string
  status: PostalWebhookStatus | string
  message_id: string | null
  occurred_at: string | Date | null
  created_at: string | Date
}

export type AdminPostalWebhookEventsResponse = {
  events: AdminPostalWebhookEvent[]
  count: number
  limit: number
  offset: number
}

export type AdminPostalWebhookUrlResponse = {
  webhook: {
    /** The tokenized callback path, relative to the backend origin. */
    path: string
    /** Absolute callback URL, or null when no backend origin is configured. */
    callback_url: string | null
  }
}

export type AdminPostalSendTestResponse = {
  /** The workflow transaction id, also the send's `workflow_run_id`. */
  workflow_run_id: string
  /** The recipients as the caller sent them, or the resolved ones. */
  to: string | string[]
  delivery: {
    id: string | null
    to: string[]
    subject: string
    delivered_at: string | null
  }
}
