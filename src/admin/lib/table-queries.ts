import type { AdminGetPostalNotificationsParamsType } from "../../api/admin/postal/notifications/validators"
import type { AdminGetPostalWebhookEventsParamsType } from "../../api/admin/postal/webhooks/validators"
import { isNotificationStatus, isWebhookStatus } from "./postal-status"

export const ACTIVITY_PAGE_SIZE = 20

/** URL parameter prefixes, so both activity tables keep their own state. */
export const NOTIFICATIONS_TABLE_PREFIX = "emails"
export const WEBHOOK_EVENTS_TABLE_PREFIX = "events"
export const TEMPLATES_TABLE_PREFIX = "templates"

export type TableQueryParams = {
  offset?: string
  q?: string
  status?: string
}

// The dashboard DataTable stores a filter as JSON in the URL. A hand-edited
// value that is not JSON is used as-is.
export const parseFilterParam = (value?: string): unknown => {
  if (value === undefined) {
    return undefined
  }

  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

const toOffset = (value?: string) => {
  const offset = Number(value)

  return Number.isInteger(offset) && offset > 0 ? offset : 0
}

const toSearch = (value?: string) => value?.trim() || undefined

// Values outside the strict server enums are dropped instead of being sent,
// so an edited URL shows an unfiltered list rather than a 400 error page.
export const toNotificationsQuery = (
  params: TableQueryParams
): AdminGetPostalNotificationsParamsType => {
  const status = parseFilterParam(params.status)

  return {
    limit: ACTIVITY_PAGE_SIZE,
    offset: toOffset(params.offset),
    q: toSearch(params.q)?.slice(0, 200),
    status: isNotificationStatus(status)
      ? (status as AdminGetPostalNotificationsParamsType["status"])
      : undefined,
  }
}

export const toWebhookEventsQuery = (
  params: TableQueryParams
): AdminGetPostalWebhookEventsParamsType => {
  const status = parseFilterParam(params.status)

  return {
    limit: ACTIVITY_PAGE_SIZE,
    offset: toOffset(params.offset),
    q: toSearch(params.q)?.slice(0, 64),
    status: isWebhookStatus(status) ? status : undefined,
  }
}

/** The values of a "select" filter (stored as a JSON array). */
export const toFilterValues = (value?: string): string[] => {
  const parsed = parseFilterParam(value)

  if (Array.isArray(parsed)) {
    return parsed.map(String)
  }

  return parsed === undefined || parsed === null ? [] : [String(parsed)]
}
