import { createHash, randomUUID } from "node:crypto"
import { MedusaError } from "@medusajs/framework/utils"

export type PostalWebhookStatus =
  | "sent"
  | "delayed"
  | "failed"
  | "held"
  | "bounced"
  | "clicked"
  | "loaded"
  | "dns_error"
  | "unknown"

export type PostalWebhookRecord = {
  id: string
  event_type: string
  status: PostalWebhookStatus
  message_id: string | null
  occurred_at: string | null
  created_at?: string
  replay_key?: string
  duplicate?: boolean
}

/**
 * The activity API is deliberately metadata-only. Delivery callbacks often
 * carry an email address, subject, tracking URL, and arbitrary provider data.
 * None of those belong in an operator activity stream.
 */
export type PostalWebhookActivity = Pick<
  PostalWebhookRecord,
  "id" | "event_type" | "status" | "message_id" | "occurred_at" | "created_at"
>

export const POSTAL_WEBHOOK_TAG_PREFIX = "uhlhosting.medusa-notification-postal:"

const isPostgresUniqueViolation = (error: unknown): boolean => {
  const visited = new Set<unknown>()
  let current = error

  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current)
    const record = current as Record<string, unknown>
    if (record.code === "23505" || (record.type === MedusaError.Types.INVALID_DATA && typeof record.message === "string" && /^Postal webhook events with replay_key: [a-f0-9]{64}, already exists\.$/.test(record.message))) {
      return true
    }
    current = record.cause || record.driverException || record.parent
  }

  return false
}

// Minimal shape of the generated module service methods this file relies on.
export type PostalWebhookEventService = {
  listPostalWebhookEvents: (
    filter?: Record<string, unknown>,
    config?: Record<string, unknown>
  ) => Promise<PostalWebhookRecord[]>
  createPostalWebhookEvents: (
    data: Record<string, unknown> | Record<string, unknown>[]
  ) => Promise<unknown>
}

const sanitizeString = (value: unknown) =>
  typeof value === "string" ? value.trim() : ""

const pickString = (...values: unknown[]) => {
  for (const value of values) {
    const normalized = sanitizeString(value)
    if (normalized) {
      return normalized
    }
  }

  return ""
}

const pickIdentifier = (...values: unknown[]) => pickString(...values.map(value =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? String(value) : value))

const MAX_CANONICAL_JSON_DEPTH = 32
const MAX_CANONICAL_JSON_NODES = 10_000
const MAX_CANONICAL_JSON_PROPERTIES = 5_000

type CanonicalJsonTask =
  | { kind: "value"; value: unknown; depth: number }
  | { kind: "text"; text: string }

const throwWebhookComplexityError = (): never => {
  throw new MedusaError(
    MedusaError.Types.INVALID_DATA,
    "Postal webhook payload exceeds replay complexity limits"
  )
}

// Stable across JSON property order and callback retries. Iterative traversal
// avoids consuming the call stack, while explicit budgets bound work for the
// UUID-less fallback. Only the digest is stored; callback content stays redacted.
const canonicalJson = (value: unknown): string => {
  const output: string[] = []
  const tasks: CanonicalJsonTask[] = [{ kind: "value", value, depth: 0 }]
  let nodeCount = 1
  let propertyCount = 0

  while (tasks.length) {
    const task = tasks.pop()!
    if (task.kind === "text") {
      output.push(task.text)
      continue
    }

    if (task.depth > MAX_CANONICAL_JSON_DEPTH) {
      throwWebhookComplexityError()
    }

    if (Array.isArray(task.value)) {
      if (nodeCount + task.value.length > MAX_CANONICAL_JSON_NODES) {
        throwWebhookComplexityError()
      }
      nodeCount += task.value.length
      output.push("[")
      tasks.push({ kind: "text", text: "]" })
      for (let index = task.value.length - 1; index >= 0; index--) {
        if (index < task.value.length - 1) {
          tasks.push({ kind: "text", text: "," })
        }
        tasks.push(index in task.value
          ? { kind: "value", value: task.value[index], depth: task.depth + 1 }
          : { kind: "text", text: "" })
      }
      continue
    }

    if (task.value && typeof task.value === "object") {
      const record = task.value as Record<string, unknown>
      const keys = Object.keys(record)
      if (
        propertyCount + keys.length > MAX_CANONICAL_JSON_PROPERTIES ||
        nodeCount + keys.length > MAX_CANONICAL_JSON_NODES
      ) {
        throwWebhookComplexityError()
      }
      propertyCount += keys.length
      nodeCount += keys.length
      keys.sort()
      output.push("{")
      tasks.push({ kind: "text", text: "}" })
      for (let index = keys.length - 1; index >= 0; index--) {
        const key = keys[index]!
        if (index < keys.length - 1) {
          tasks.push({ kind: "text", text: "," })
        }
        tasks.push({ kind: "value", value: record[key], depth: task.depth + 1 })
        tasks.push({ kind: "text", text: ":" })
        tasks.push({ kind: "text", text: JSON.stringify(key)! })
      }
      continue
    }

    output.push(JSON.stringify(task.value) ?? "null")
  }

  return output.join("")
}

const pickNestedTag = (value: unknown) =>
  value && typeof value === "object"
    ? pickString((value as Record<string, unknown>).tag)
    : ""

// Postal POSTs every webhook as { event, timestamp, payload, uuid } and the
// event's own fields (message, status, ...) live in the inner `payload`. The
// tag check and the normalizer read those fields, so unwrap the envelope first.
// A body without that shape (a bare event hash) is returned unchanged.
export const unwrapPostalWebhookEnvelope = (
  body: Record<string, unknown>
): Record<string, unknown> => {
  const inner = body.payload
  if (
    typeof body.event === "string" &&
    inner &&
    typeof inner === "object" &&
    !Array.isArray(inner)
  ) {
    const fields = inner as Record<string, unknown>
    return {
      ...fields,
      event: body.event,
      timestamp: fields.timestamp ?? body.timestamp,
    }
  }

  return body
}

const extractPostalWebhookTag = (body: Record<string, unknown>) => {
  const payload = unwrapPostalWebhookEnvelope(body)

  return pickString(
    payload.tag,
    pickNestedTag(payload.message),
    pickNestedTag(payload.original_message),
    pickNestedTag(payload.data),
    pickNestedTag(
      (payload.data as Record<string, unknown> | undefined)?.message
    )
  )
}

export const isPostalWebhookFromPlugin = (payload: Record<string, unknown>) =>
  extractPostalWebhookTag(payload).startsWith(POSTAL_WEBHOOK_TAG_PREFIX)

export const isPostalSentWebhookFromPlugin = (payload: Record<string, unknown>) => {
  if (!isPostalWebhookFromPlugin(payload)) {
    return false
  }

  return normalizePostalWebhookPayload(payload).status === "sent"
}

const normalizeStatus = (value: string): PostalWebhookStatus => {
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, "")

  switch (normalized) {
    case "messagesent":
    case "message.sent":
    case "sent":
      return "sent"
    case "messagedelayed":
    case "message.delayed":
    case "delayed":
    case "softfail":
      return "delayed"
    case "messagedeliveryfailed":
    case "message.delivery.failed":
    case "message.deliveryfailed":
    case "deliveryfailed":
    case "failed":
    case "hardfail":
    case "error":
      return "failed"
    case "messageheld":
    case "message.held":
    case "held":
      return "held"
    case "messagebounced":
    case "message.bounced":
    case "bounced":
      return "bounced"
    case "messagelinkclicked":
    case "message.linkclicked":
    case "message.link.clicked":
    case "clicked":
      return "clicked"
    case "messageloaded":
    case "message.loaded":
    case "loaded":
      return "loaded"
    case "domaindnserror":
    case "domain.dns.error":
    case "domain.dnserror":
    case "domain.dns_error":
    case "domain_dnserror":
    case "dnserror":
      return "dns_error"
    default:
      return "unknown"
  }
}

const normalizeEventType = (value: string) => {
  const normalized = value.trim()
  const collapsed = normalized.toLowerCase().replace(/[\s_]+/g, ".")
  switch (collapsed.replace(/[^a-z.]/g, "")) {
    case "messagesent":
    case "message.sent":
      return "message.sent"
    case "messagedelayed":
    case "message.delayed":
      return "message.delayed"
    case "messagedeliveryfailed":
    case "message.delivery.failed":
    case "message.deliveryfailed":
      return "message.delivery_failed"
    case "messageheld":
    case "message.held":
      return "message.held"
    case "messagebounced":
    case "message.bounced":
      return "message.bounced"
    case "messagelinkclicked":
    case "message.link.clicked":
      return "message.link_clicked"
    case "messageloaded":
    case "message.loaded":
      return "message.loaded"
    case "domaindnserror":
    case "domain.dns.error":
    case "domain.dnserror":
    case "domain.dns_error":
    case "domain_dnserror":
      return "domain.dns_error"
    default:
      return normalized
  }
}

const inferEventTypeFromPayload = (
  payload: Record<string, unknown>,
  status: PostalWebhookStatus
) => {
  const explicitEvent = pickString(
    payload.event,
    payload.event_type,
    payload.type,
    payload.name
  )

  if (explicitEvent) {
    return normalizeEventType(explicitEvent)
  }

  if (status !== "unknown") {
    switch (status) {
      case "sent":
        return "message.sent"
      case "delayed":
        return "message.delayed"
      case "failed":
        return "message.delivery_failed"
      case "held":
        return "message.held"
      case "bounced":
        return "message.bounced"
      case "clicked":
        return "message.link_clicked"
      case "loaded":
        return "message.loaded"
      case "dns_error":
        return "domain.dns_error"
    }
  }

  if (payload.bounce || (payload.original_message && payload.bounce)) {
    return "message.bounced"
  }

  if (payload.url && (payload.message || payload.original_message)) {
    return "message.link_clicked"
  }

  if (
    (payload.ip_address || payload.user_agent) &&
    (payload.message || payload.original_message) &&
    !payload.url
  ) {
    return "message.loaded"
  }

  if (
    payload.domain ||
    payload.dns_checked_at ||
    payload.spf_status ||
    payload.dkim_status ||
    payload.mx_status ||
    payload.return_path_status
  ) {
    return "domain.dns_error"
  }

  return "postal.webhook"
}

// Postgres rejects years outside 1..9999, and toISOString prints anything
// beyond that as "+058465-..." (a millisecond epoch read as seconds, say).
const toIsoTimestamp = (date: Date) => {
  const year = date.getUTCFullYear()

  return Number.isNaN(date.getTime()) || year < 1 || year > 9999
    ? null
    : date.toISOString()
}

const normalizeOccurredAt = (value: unknown) => {
  // Postal sends timestamps as float seconds since the epoch.
  if (typeof value === "number") {
    return Number.isFinite(value) ? toIsoTimestamp(new Date(value * 1000)) : null
  }

  const normalized = sanitizeString(value)
  if (!normalized) {
    return null
  }

  return toIsoTimestamp(new Date(normalized))
}

export const normalizePostalWebhookPayload = (
  body: Record<string, unknown>
): PostalWebhookRecord => {
  const payload = unwrapPostalWebhookEnvelope(body)
  const originalMessage = (
    payload.original_message ||
    payload.message ||
    (payload.data as Record<string, unknown> | undefined)?.message ||
    payload.data ||
    {}
  ) as Record<string, unknown>
  const nestedMessage = (
    payload.bounce ||
    payload.message ||
    (payload.data as Record<string, unknown> | undefined)?.message ||
    payload.data ||
    {}
  ) as Record<string, unknown>
  const rawStatus = pickString(
    payload.status,
    payload.message_status,
    payload.delivery_status,
    originalMessage.status,
    nestedMessage.status
  )
  const eventType = inferEventTypeFromPayload(
    payload,
    normalizeStatus(rawStatus)
  )
  const status = normalizeStatus(rawStatus || eventType)
  const messageId = pickIdentifier(
    originalMessage.id,
    originalMessage.message_id,
    nestedMessage.id,
    nestedMessage.message_id,
    payload.message_id,
    payload.messageId,
    payload.id
  )
  const occurredAt = normalizeOccurredAt(
      payload.timestamp ||
      payload.occurred_at ||
      payload.occurredAt ||
      payload.created_at ||
      originalMessage.timestamp ||
      originalMessage.occurred_at ||
      originalMessage.created_at ||
      nestedMessage.timestamp ||
      nestedMessage.occurred_at ||
      nestedMessage.created_at
  )

  return {
    id: `postal_webhook_${randomUUID()}`,
    event_type: eventType,
    status,
    message_id: messageId || null,
    occurred_at: occurredAt,
    replay_key: createHash("sha256").update(typeof body.uuid === "string" && body.uuid.trim() && body.uuid.length <= 200 ? canonicalJson({ uuid: body.uuid, event: eventType }) : canonicalJson(body)).digest("hex"),
  }
}

/**
 * Engagement callbacks: what a recipient did with a delivered message (opened
 * it, clicked a link), as opposed to whether it was delivered.
 */
export const POSTAL_ENGAGEMENT_STATUSES: ReadonlySet<PostalWebhookStatus> =
  new Set<PostalWebhookStatus>(["clicked", "loaded"])

const isPostalEngagementEvent = (event: PostalWebhookRecord) =>
  POSTAL_ENGAGEMENT_STATUSES.has(event.status) ||
  POSTAL_ENGAGEMENT_STATUSES.has(normalizeStatus(event.event_type))

export type RecordPostalWebhookEventOptions = {
  /**
   * Skip `MessageLinkClicked` and `MessageLoaded` callbacks: they are neither
   * stored nor emitted. Plugin option `ignore_engagement_webhooks`.
   */
  ignoreEngagement?: boolean
}

export type PreparedPostalWebhook = {
  event: PostalWebhookRecord
  from_plugin: boolean
}

const KNOWN_EVENT_TYPES = new Set([
  "message.sent", "message.delayed", "message.delivery_failed", "message.held",
  "message.bounced", "message.link_clicked", "message.loaded", "domain.dns_error",
])

// Workflow inputs are persisted by Medusa. Carry only allowlisted metadata;
// provider callback bodies may contain recipients, subjects and tracking URLs.
export const preparePostalWebhook = (payload: Record<string, unknown>): PreparedPostalWebhook => {
  const event = normalizePostalWebhookPayload(payload)
  return {
    event: {
      ...event,
      event_type: KNOWN_EVENT_TYPES.has(event.event_type) ? event.event_type : "postal.webhook",
      message_id: event.message_id && /^\d+$/.test(event.message_id) ? event.message_id : null,
    },
    from_plugin: isPostalWebhookFromPlugin(payload),
  }
}

export const recordPreparedPostalWebhookEvent = async (
  service: PostalWebhookEventService | null | undefined,
  { event, from_plugin }: PreparedPostalWebhook,
  options: RecordPostalWebhookEventOptions = {}
): Promise<PostalWebhookRecord | null> => {
  // Domain DNS failures are server-wide and have no message tag to attribute.
  if (!from_plugin && !(event.event_type === "domain.dns_error" && event.status === "dns_error")) {
    return null
  }

  if (event.status === "unknown") return null
  if (options.ignoreEngagement && isPostalEngagementEvent(event)) return null

  if (!service?.createPostalWebhookEvents || !service.listPostalWebhookEvents) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Postal webhook persistence is unavailable")
  }

  try {
    await service.createPostalWebhookEvents({
      id: event.id,
      event_type: event.event_type,
      status: event.status,
      message_id: event.message_id,
      occurred_at: event.occurred_at,
      replay_key: event.replay_key,
      payload: {},
    })
  } catch (error: unknown) {
    if (isPostgresUniqueViolation(error)) {
      const existing = await service.listPostalWebhookEvents(
        { replay_key: event.replay_key },
        { take: 1 }
      )
      if (existing?.length) return { ...existing[0], duplicate: true }
    }
    throw error
  }

  return event
}

export const recordPostalWebhookEvent = async (
  service: PostalWebhookEventService | null | undefined,
  payload: Record<string, unknown>,
  options: RecordPostalWebhookEventOptions = {}
): Promise<PostalWebhookRecord | null> => {
  return recordPreparedPostalWebhookEvent(service, preparePostalWebhook(payload), options)
}

export const listPostalWebhookEvents = async (
  service: PostalWebhookEventService | null | undefined,
  limit = 25
) => {
  if (!service?.listPostalWebhookEvents) {
    return []
  }

  const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 100) : 25
  try {
    const events = await service.listPostalWebhookEvents(
      {},
      { take: safeLimit, order: { created_at: "DESC" } }
    )
    return events.map(
      ({ id, event_type, status, message_id, occurred_at, created_at }) => ({
        id,
        event_type,
        status,
        message_id,
        occurred_at,
        created_at,
      })
    ) as PostalWebhookActivity[]
  } catch {
    return []
  }
}
