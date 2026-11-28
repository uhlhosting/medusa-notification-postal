import type PostalPluginModuleService from "../../../modules/postal/service"
import { BlockList, isIP } from "node:net"
import {
  AbstractNotificationProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  Logger,
  Attachment,
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import {
  normalizePostalCustomArgs,
  resolvePostalTemplate,
  resolvePostalSender,
  stripPostalHtml,
} from "../templates"
import { isSingleEmailAddress } from "../address"
// The webhook side matches this exact prefix to attribute callbacks back to the
// plugin, so writer and reader must share one definition.
import { POSTAL_WEBHOOK_TAG_PREFIX } from "../../../modules/postal/webhooks"
import { isSafePostalBaseUrl } from "../../../modules/postal/base-url"

const CRLF_REGEX = /[\r\n]/

type PostalAuthType = "smtp-api"

interface PostalOptions {
  auth_type?: PostalAuthType
  base_url?: string
  api_key?: string
  from: string
  /**
   * Outbound Postal HTTP timeout in milliseconds, clamped to 1-60s. Falls back
   * to POSTAL_REQUEST_TIMEOUT_MS, then 10s, when unset or not a number.
   */
  request_timeout_ms?: number | string
}

type PostalApiResult = {
  status?: string
  data?: unknown
}

type PostalApiData = Record<string, unknown>

export type PostalMessageInspection = {
  message: {
    status: {
      status: string | null
    } | null
    details: {
      rcpt_to: string | null
      mail_from: string | null
      subject: string | null
      message_id: string | null
      timestamp: number | null
      tag: string | null
    } | null
  }
  deliveries: Array<{
    id: number
    status: string | null
    details: string | null
    output: string | null
    timestamp: number | null
  }>
}

// Postal answers most endpoints with an object in `data`, but
// `messages/deliveries` answers with an array (an empty one while a message has
// no delivery attempts yet), so each caller states the shape it expects.
const isPostalApiObject = (value: unknown): value is PostalApiData =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value)

const isPostalApiList = (value: unknown): value is PostalApiData[] =>
  Array.isArray(value) && value.every(isPostalApiObject)

const asPostalApiObject = (value: unknown): PostalApiData | null =>
  isPostalApiObject(value) ? value : null

const inspectionString = (value: unknown): string | null =>
  typeof value === "string" ? value : null

const inspectionNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null

type PostalRecipientMessage = {
  id?: unknown
  token?: unknown
}

type PostalSendPayload = {
  to: string[]
  cc?: string[]
  bcc?: string[]
  from: string
  reply_to?: string
  subject: string
  html_body?: string
  plain_body?: string
  tag?: string
  headers?: Record<string, string>
  attachments?: Array<{
    name: string
    content_type: string
    data: string
  }>
}

type PostalNotificationProviderData = {
  from?: string
  from_name?: string
  reply_to?: string
  subject?: string
  html?: string
  text?: string
  cc?: string | string[]
  bcc?: string | string[]
  headers?: Record<string, string>
  custom_args?: Record<string, unknown>
  metadata?: Record<string, unknown>
  workflow_event?: string
  workflow_run_id?: string
}

const POSTAL_DEFAULT_TIMEOUT_MS = 10000
const POSTAL_MIN_TIMEOUT_MS = 1000
const POSTAL_MAX_TIMEOUT_MS = 60000
// Matches the admin send-test schema while also protecting every notification
// caller that reaches the provider through another workflow.
export const POSTAL_MAX_HTML_LENGTH = 2_097_152

const blockedPostalAddresses = new BlockList()
for (const [address, prefix, family] of [
  ["0.0.0.0", 8, "ipv4"], ["10.0.0.0", 8, "ipv4"],
  ["127.0.0.0", 8, "ipv4"], ["169.254.0.0", 16, "ipv4"],
  ["172.16.0.0", 12, "ipv4"], ["192.168.0.0", 16, "ipv4"],
  ["::", 128, "ipv6"], ["::1", 128, "ipv6"],
  ["fc00::", 7, "ipv6"], ["fe80::", 10, "ipv6"],
] as const) blockedPostalAddresses.addSubnet(address, prefix, family)

// IPv4-compatible (::/96), IPv4-translated (::ffff:0:0:0/96) and NAT64
// (64:ff9b::/96) literals carry an IPv4 address in their last 32 bits.
const embeddedPostalIPv4 = (address: string): string | null => {
  const halves = address.split("::")
  if (halves.length > 2) return null
  const parse = (part: string) => (part ? part.split(":").map((g) => parseInt(g, 16)) : [])
  const head = parse(halves[0] ?? "")
  const tail = halves.length === 2 ? parse(halves[1] ?? "") : []
  const missing = 8 - head.length - tail.length
  if (missing < 0) return null
  const g = [...head, ...new Array(missing).fill(0), ...tail]
  if (g.length !== 8 || g.some((x) => !Number.isInteger(x) || x < 0 || x > 0xffff)) return null
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0)
  const carries = zeros(0, 6) || (zeros(0, 4) && g[4] === 0xffff && g[5] === 0) ||
    (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6))
  return carries ? [g[6]! >> 8, g[6]! & 0xff, g[7]! >> 8, g[7]! & 0xff].join(".") : null
}

const isBlockedPostalBaseUrl = (baseUrl: string): boolean => {
  const hostname = new URL(baseUrl).hostname.toLowerCase().replace(/\.+$/, "")
  if (hostname === "localhost" || hostname.endsWith(".localhost")) return true
  const address = hostname.replace(/^\[|\]$/g, "")
  const family = isIP(address)
  const embedded = family === 6 ? embeddedPostalIPv4(address) : null
  if (embedded) return blockedPostalAddresses.check(embedded, "ipv4")
  return family !== 0 && blockedPostalAddresses.check(address, family === 4 ? "ipv4" : "ipv6")
}

const parseTimeoutMs = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") {
    return null
  }
  const raw =
    typeof value === "number" ? Math.trunc(value) : Number.parseInt(String(value), 10)
  return Number.isFinite(raw) ? raw : null
}

/**
 * The provider option `request_timeout_ms` wins; POSTAL_REQUEST_TIMEOUT_MS is
 * the fallback, then 10s. Either way the value is clamped to 1-60s so a Postal
 * call always fails fast.
 */
export const resolveRequestTimeoutMs = (option?: unknown): number => {
  const raw =
    parseTimeoutMs(option) ?? parseTimeoutMs(process.env.POSTAL_REQUEST_TIMEOUT_MS)
  if (raw === null) {
    return POSTAL_DEFAULT_TIMEOUT_MS
  }
  return Math.min(Math.max(raw, POSTAL_MIN_TIMEOUT_MS), POSTAL_MAX_TIMEOUT_MS)
}

const TRUTHY = new Set(["1", "true", "yes", "on"])

export const SANDBOX_HEADER = "X-Postal-Sandbox"
export const SANDBOX_ORIGINAL_TO_HEADER = "X-Postal-Sandbox-To"
export const SANDBOX_ORIGINAL_CC_HEADER = "X-Postal-Sandbox-Cc"
export const SANDBOX_ORIGINAL_BCC_HEADER = "X-Postal-Sandbox-Bcc"
const RESERVED_SANDBOX_HEADERS: ReadonlySet<string> = new Set(
  [SANDBOX_HEADER, SANDBOX_ORIGINAL_TO_HEADER, SANDBOX_ORIGINAL_CC_HEADER, SANDBOX_ORIGINAL_BCC_HEADER]
    .map((name) => name.toLowerCase())
)
const withoutReservedSandboxHeaders = (headers: Record<string, string>) =>
  Object.fromEntries(Object.entries(headers).filter(
    ([name]) => !RESERVED_SANDBOX_HEADERS.has(name.toLowerCase().replace(/_/g, "-"))
  ))

export type PostalSandboxConfig = {
  enabled: boolean
  recipient: string
}

/**
 * Whether this process may mail real people, and where its mail goes instead.
 *
 * A staging or preview deployment sends the same mail a production one does -
 * order confirmations, quotes, contact enquiries - to the same real customers,
 * because nothing in the provider ever looked at which environment it is.
 * Sandbox mode closes that: every recipient is replaced by one address, and who
 * the message was addressed to survives in headers and in the subject.
 *
 * POSTAL_SANDBOX is deliberately explicit, with no environment sniffing behind
 * it. NODE_ENV cannot stand in: the platform's backend image sets
 * NODE_ENV=production in its runtime stage, so staging, preview and production
 * are all "production" to this process and the value carries no signal at all.
 *
 * Nor does it default to on when POSTAL_TEST_TO happens to be set. Production
 * sets that too - it is the recipient of the admin's "send test email" button -
 * so such a default would turn one forgotten variable in production into every
 * customer's order confirmation being delivered to an internal test inbox
 * instead. Silently swallowing real mail is a worse failure than the one this
 * fixes, so the switch fails closed and non-production environments opt in.
 *
 * The recipient comes from the module's immutable boot snapshot when the admin
 * saved one, with POSTAL_TEST_TO as the environment fallback. The provider does
 * not read the database on each send, and request-path saves still take effect
 * only after a restart.
 */
export const resolvePostalSandbox = (
  bootRecipient?: string | null
): PostalSandboxConfig => {
  const flag = String(process.env.POSTAL_SANDBOX || "").trim().toLowerCase()
  const savedRecipient = String(bootRecipient || "").trim()

  return {
    enabled: TRUTHY.has(flag),
    recipient:
      savedRecipient || String(process.env.POSTAL_TEST_TO || "").trim(),
  }
}

export class PostalNotificationService extends AbstractNotificationProviderService {
  static readonly identifier = "notification-postal"

  protected config_: {
    authType: PostalAuthType
    baseUrl: string
    apiKey: string
    from: string
    requestTimeoutOption?: number | string
  }
  protected settingsService_?: PostalPluginModuleService
  protected settingsAcknowledgment_?: Promise<boolean>
  protected logger_: Pick<Logger, "info"> & Partial<Pick<Logger, "warn">>

  constructor(
    container: { logger: Pick<Logger, "info"> & Partial<Pick<Logger, "warn">>; postalPlugin?: PostalPluginModuleService },
    options: PostalOptions
  ) {
    super()
    const { logger } = container

    const authType = (options.auth_type || "smtp-api").trim() as PostalAuthType
    const baseUrl = (options.base_url || "").trim().replace(/\/$/, "")
    const apiKey = (options.api_key || "").trim()
    const from = (options.from || "").trim()

    if (authType !== "smtp-api") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal notification provider only supports API auth mode."
      )
    }

    if (!from) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal notification provider requires 'from'"
      )
    }

    if (!baseUrl) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal API mode requires 'base_url'"
      )
    }

    let parsedBaseUrl: URL
    try {
      parsedBaseUrl = new URL(baseUrl)
    } catch {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal 'base_url' must be a valid absolute URL"
      )
    }
    if (!isSafePostalBaseUrl(baseUrl)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal 'base_url' must use http/https without credentials, query, fragment or control characters"
      )
    }

    if (!apiKey) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal API mode requires 'api_key'"
      )
    }

    this.config_ = {
      authType,
      baseUrl,
      apiKey,
      from,
      requestTimeoutOption: options.request_timeout_ms,
    }
    this.logger_ = logger
    try { this.settingsService_ = container.postalPlugin } catch {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Postal provider requires Notification dependencies: ['postalPlugin'] when using persisted settings")
    }
    const snapshot = this.settingsService_?.bootSettings
    if (snapshot && "unavailable" in snapshot) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Postal persisted settings are unavailable")
    }
    if (snapshot) {
      const savedBase = snapshot.base_url.trim().replace(/\/$/, "")
      let matches = !savedBase
      try { matches ||= new URL(savedBase).href === parsedBaseUrl.href } catch { matches = false }
      if (!matches) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Saved Postal destination must match the operator-approved provider base_url; restart acknowledgment remains pending")
      }
      if (snapshot.auth_type !== "smtp-api") {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Saved Postal auth mode is unsupported")
      }
      if (snapshot.from_address && !isSingleEmailAddress(snapshot.from_address)) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Saved Postal sender must be one plain ASCII email address")
      }
      this.config_.from = snapshot.from_address || from
    }
  }

  static validateOptions(options: Record<string, unknown>) {
    const from = String(options?.from || "").trim()

    if (!from) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Option `from` is required in the provider's options."
      )
    }

    if (!String(options?.base_url || "").trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Option `base_url` is required."
      )
    }

    if (!String(options?.api_key || "").trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Option `api_key` is required."
      )
    }
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    if (!notification) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "No notification information provided"
      )
    }

    if (this.settingsService_) {
      this.settingsAcknowledgment_ ??= this.settingsService_.acknowledgeBootSettings()
      try { await this.settingsAcknowledgment_ } catch (error) { this.settingsAcknowledgment_ = undefined; throw error }
    }
    const providerData = this.resolveProviderData(notification)
    const content = notification.content || {}
    const contentHtml = content?.html || providerData.html
    if (
      typeof contentHtml === "string" &&
      Buffer.byteLength(contentHtml, "utf8") > POSTAL_MAX_HTML_LENGTH
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal notification HTML exceeds the 2 MiB limit"
      )
    }
    const to = this.normalizeEmails(notification.to)
    const cc = this.normalizeEmails(providerData.cc)
    const bcc = this.normalizeEmails(providerData.bcc)

    if (!to.length && !cc.length && !bcc.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal notification requires at least one recipient"
      )
    }

    const sender = resolvePostalSender(
      {
        from: providerData.from || notification.from || undefined,
        from_name: providerData.from_name,
        reply_to: providerData.reply_to,
      },
      this.config_.from
    )

    // A Reply-To that is not one plain address is dropped, never sent and
    // never thrown on: callers that pass a customer-supplied address (a
    // contact form, a quote request) keep sending, just without the reply
    // path. The warning names no address, because the value is personal data.
    if (sender.reply_to && !isSingleEmailAddress(sender.reply_to)) {
      sender.reply_to = undefined
      this.logWarning(
        `Postal notification reply_to is not a single plain email address and was dropped template=${
          notification.template || "default"
        } run_id=${providerData.workflow_run_id || "none"}`
      )
    }

    if (!sender.from) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal notification requires a from address"
      )
    }

    const template = resolvePostalTemplate(notification.template, {
      subject: content?.subject || providerData.subject,
      html: contentHtml,
      text: content?.text || providerData.text,
    })

    const sandbox = this.applySandbox({ to, cc, bcc })

    const payload = this.buildSendPayload({
      to: sandbox.to,
      cc: sandbox.cc,
      bcc: sandbox.bcc,
      sender,
      template: sandbox.subjectPrefix
        ? { ...template, subject: `${sandbox.subjectPrefix} ${template.subject}` }
        : template,
      attachments: notification.attachments,
      providerData,
      sandboxHeaders: sandbox.headers,
    })

    this.logger_.info(
      `Postal notification send started template=${
        template.template_name || "default"
      } recipients=${payload.to.length} event=${
        providerData.workflow_event || "none"
      } run_id=${providerData.workflow_run_id || "none"}`
    )

    return await this.sendViaApi(payload)
  }

  async getMessageDetails(id: string | number) {
    return await this.fetchPostalApi("messages/message", {
      id: this.normalizePostalLookupId(id),
      _expansions: true,
    })
  }

  async getMessageDeliveries(id: string | number) {
    return await this.requestPostalApi("messages/deliveries", {
      id: this.normalizePostalLookupId(id),
    }, isPostalApiList)
  }

  async inspectMessage(id: string | number): Promise<PostalMessageInspection> {
    const numericId = this.normalizePostalLookupId(id)
    const message = await this.getMessageDetails(numericId)
    const status = asPostalApiObject(message.status)
    const details = asPostalApiObject(message.details)
    const tag = inspectionString(details?.tag)

    // A local notification mapping is checked by the route before this call.
    // Requiring the provider-side tag as well keeps a stale or corrupted local
    // external id from authorizing another application message.
    if (!tag?.startsWith(POSTAL_WEBHOOK_TAG_PREFIX)) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Postal message not found"
      )
    }

    const deliveries = await this.getMessageDeliveries(numericId)

    return {
      message: {
        status: status
          ? {
              status: inspectionString(status.status),
            }
          : null,
        details: details
          ? {
              rcpt_to: inspectionString(details.rcpt_to),
              mail_from: inspectionString(details.mail_from),
              subject: inspectionString(details.subject),
              message_id: inspectionString(details.message_id),
              timestamp: inspectionNumber(details.timestamp),
              tag,
            }
          : null,
      },
      deliveries: deliveries.flatMap((delivery) => {
        const deliveryId = inspectionNumber(delivery.id)
        return deliveryId === null
          ? []
          : [{
              id: deliveryId,
              status: inspectionString(delivery.status),
              details: inspectionString(delivery.details),
              output: inspectionString(delivery.output),
              timestamp: inspectionNumber(delivery.timestamp),
            }]
      }),
    }
  }

  private async sendViaApi(payload: PostalSendPayload): Promise<{ id: string }> {
    try {
      const body = await this.fetchPostalApi("send/message", payload)
      const rawMessageId = body?.message_id
      const messageId = typeof rawMessageId === "string" || typeof rawMessageId === "number" ? String(rawMessageId) : ""
      const recipientMessage = this.getFirstRecipientMessage(body?.messages)
      const externalId = recipientMessage?.id || messageId

      this.logger_.info(
        `Postal notification send succeeded auth=api message_id=${
          messageId || "unknown"
        } postal_id=${recipientMessage?.id || "unknown"}`
      )

      return {
        id: externalId,
      }
    } catch (error: unknown) {
      if (error instanceof MedusaError) {
        throw error
      }

      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Failed to send email with Postal API: ${
          error instanceof Error ? error.message : "unknown error"
        }`
      )
    }
  }

  private async fetchPostalApi(
    path: string,
    payload: Record<string, unknown> | PostalSendPayload
  ): Promise<PostalApiData> {
    return await this.requestPostalApi(path, payload, isPostalApiObject)
  }

  private async requestPostalApi<T>(
    path: string,
    payload: Record<string, unknown> | PostalSendPayload,
    accepts: (data: unknown) => data is T
  ): Promise<T> {
    // The origin is trusted operator configuration captured at provider boot.
    // Internal self-hosted Postal origins are supported; callbacks and request
    // bodies cannot supply destinations. Redirects must never forward the key.
    if (isBlockedPostalBaseUrl(this.config_.baseUrl)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Postal 'base_url' cannot use localhost or a private, loopback or link-local IP address")
    }
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Postal API request timed out"))
      }, resolveRequestTimeoutMs(this.config_.requestTimeoutOption))
    })
    try {
      return await Promise.race([expired, (async () => {
        const response = await fetch(`${this.config_.baseUrl}/api/v1/${path}`, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            "X-Server-API-Key": this.config_.apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify(payload),
        })
        const reader = response.body?.getReader()
        let body: PostalApiResult | null
        if (reader) {
          const chunks: Uint8Array[] = []
          let bytes = 0
          try {
            while (true) {
              const chunk = await reader.read()
              if (chunk.done) break
              bytes += chunk.value.byteLength
              if (bytes > 1024 * 1024) {
                controller.abort()
                throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Postal API response exceeded 1 MiB")
              }
              chunks.push(chunk.value)
            }
            body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as PostalApiResult
          } finally {
            if (controller.signal.aborted) void reader.cancel().catch(() => undefined)
            reader.releaseLock()
          }
        } else {
          body = await response.json() as PostalApiResult
        }
        const data = body?.data
        if (!response.ok || body?.status === "error" || !accepts(data)) {
          throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Postal API request failed (HTTP ${response.status})`)
        }
        return data
      })()])
    } catch (error) {
      if (error instanceof MedusaError) throw error
      // Provider bodies, URLs and transport errors may contain addresses or keys.
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Postal API request failed")
    } finally {
      clearTimeout(timer!)
    }
  }

  private resolveProviderData(
    notification: ProviderSendNotificationDTO
  ): PostalNotificationProviderData {
    return (
      (notification.provider_data as PostalNotificationProviderData) ||
      (notification.data as PostalNotificationProviderData) ||
      {}
    ) as PostalNotificationProviderData
  }

  // Allowed header name prefixes/exact names forwarded to Postal.
  // Anything not on this list is silently dropped to prevent header smuggling.
  private static readonly ALLOWED_HEADER_PREFIXES = [
    "x-",
    "reply-to",
    "list-unsubscribe",
    "list-unsubscribe-post",
    "message-id",
    "in-reply-to",
    "references",
    "mime-version",
  ]

  private static isAllowedHeader(name: string): boolean {
    const lower = name.toLowerCase()
    // Reject any value containing CR or LF regardless of name
    return PostalNotificationService.ALLOWED_HEADER_PREFIXES.some((prefix) =>
      lower.startsWith(prefix)
    )
  }

  private logWarning(message: string): void {
    const warn = this.logger_.warn ?? this.logger_.info
    warn.call(this.logger_, message)
  }

  /*
    A caller can also set Reply-To through provider_data.headers, which is how
    some stores pass a contact-form enquirer's address. That header gets the
    same rule as reply_to: it is kept only when it is one plain address, and
    otherwise dropped with a warning that names no address, and the send goes
    on. A valid reply_to wins over any caller Reply-To header, and at most one
    Reply-To is kept, whatever the letter case of the header name.
  */
  private checkReplyToHeaders(
    headers: Record<string, string>,
    replyTo: string | undefined,
    context: string
  ): { headers: Record<string, string>; replyTo: string | undefined } {
    const result: Record<string, string> = {}
    let kept = Boolean(replyTo)
    let keptHeaderValue: string | undefined

    for (const [name, value] of Object.entries(headers)) {
      if (name.toLowerCase() !== "reply-to") {
        result[name] = value
        continue
      }

      if (kept) {
        continue
      }

      if (isSingleEmailAddress(value)) {
        result[name] = value
        kept = true
        keptHeaderValue = value.trim()
        continue
      }

      this.logWarning(
        `Postal notification Reply-To header is not a single plain email address and was dropped ${context}`
      )
    }

    return { headers: result, replyTo: keptHeaderValue }
  }

  private filterHeaders(
    raw: Record<string, string> | undefined
  ): Record<string, string> {
    if (!raw || typeof raw !== "object") {
      return {}
    }
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(raw)) {
      const name = String(key).trim()
      const val = String(value ?? "").trim()
      // Reject headers with CRLF injection characters in name or value
      if (CRLF_REGEX.test(name) || CRLF_REGEX.test(val)) {
        continue
      }
      if (!PostalNotificationService.isAllowedHeader(name)) {
        continue
      }
      result[name] = val
    }
    return result
  }

  /*
    Replaces every recipient with the sandbox address when this process is not
    allowed to mail real people.

    The original addresses are not discarded: they go into X- headers, and the
    first one into the subject. One test inbox receives mail that was addressed
    to many different people, and the subject line is the only part of that
    visible in a mailbox list, so it has to carry who the message was for.

    The originals are checked for CR/LF here rather than relying on
    buildSendPayload, which from this point on only ever sees the sandbox
    address - a header or subject built from an unchecked recipient would be
    exactly the injection that check exists to prevent.
  */
  private applySandbox(recipients: {
    to: string[]
    cc: string[]
    bcc: string[]
  }): {
    to: string[]
    cc: string[]
    bcc: string[]
    headers: Record<string, string>
    subjectPrefix: string
  } {
    const passthrough = { ...recipients, headers: {}, subjectPrefix: "" }
    const bootSettings = this.settingsService_?.bootSettings
    const bootRecipient =
      bootSettings && !("unavailable" in bootSettings)
        ? bootSettings.test_to
        : undefined
    const sandbox = resolvePostalSandbox(bootRecipient)

    if (!sandbox.enabled) {
      return passthrough
    }

    if (!isSingleEmailAddress(sandbox.recipient)) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Postal sandbox requires one plain ASCII test recipient"
      )
    }

    for (const recipient of [
      ...recipients.to,
      ...recipients.cc,
      ...recipients.bcc,
    ]) {
      PostalNotificationService.assertNoHeaderInjection(
        recipient,
        "recipient address"
      )
    }

    const headers: Record<string, string> = { [SANDBOX_HEADER]: "true" }
    if (recipients.to.length) {
      headers[SANDBOX_ORIGINAL_TO_HEADER] = recipients.to.join(", ")
    }
    if (recipients.cc.length) {
      headers[SANDBOX_ORIGINAL_CC_HEADER] = recipients.cc.join(", ")
    }
    if (recipients.bcc.length) {
      headers[SANDBOX_ORIGINAL_BCC_HEADER] = recipients.bcc.join(", ")
    }

    const addressed = [...recipients.to, ...recipients.cc, ...recipients.bcc]
    const others = addressed.length - 1
    const subjectPrefix = `[sandbox: ${addressed[0]}${
      others > 0 ? ` +${others}` : ""
    }]`

    this.logger_.info(
      `Postal sandbox redirected ${addressed.length} recipient(s) to ${sandbox.recipient}`
    )

    return {
      to: [sandbox.recipient],
      cc: [],
      bcc: [],
      headers,
      subjectPrefix,
    }
  }

  private static assertNoHeaderInjection(value: string, field: string): void {
    if (CRLF_REGEX.test(value)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Postal ${field} must not contain CR/LF characters`
      )
    }
  }

  private buildSendPayload(input: {
    to: string[]
    cc: string[]
    bcc: string[]
    sender: { from: string; reply_to?: string }
    template: { template_name?: string; subject: string; html?: string; text?: string }
    attachments: Attachment[] | null | undefined
    providerData: PostalNotificationProviderData
    sandboxHeaders?: Record<string, string>
  }): PostalSendPayload {
    PostalNotificationService.assertNoHeaderInjection(input.sender.from, "sender address")
    PostalNotificationService.assertNoHeaderInjection(input.template.subject, "subject")
    for (const recipient of [...input.to, ...input.cc, ...input.bcc]) {
      PostalNotificationService.assertNoHeaderInjection(recipient, "recipient address")
    }

    const htmlBody = input.template.html || ""
    const plainBody = input.template.text || (htmlBody ? stripPostalHtml(htmlBody) : "")
    const customArgHeaders = normalizePostalCustomArgs(input.providerData.custom_args)
    const checkedInput = this.checkReplyToHeaders(
      this.filterHeaders(input.providerData.headers),
      input.sender.reply_to,
      `template=${input.template.template_name || "default"} run_id=${
        input.providerData.workflow_run_id || "none"
      }`
    )
    const effectiveReplyTo = input.sender.reply_to ?? checkedInput.replyTo
    const filteredInputHeaders = withoutReservedSandboxHeaders(checkedInput.headers)
    const filteredCustomArgHeaders = this.filterHeaders(customArgHeaders)
    const replyToHeader: Record<string, string> =
      input.sender.reply_to && !CRLF_REGEX.test(input.sender.reply_to)
        ? { "Reply-To": input.sender.reply_to }
        : {}
    // Sandbox headers are merged last: they record where the message would
    // have gone, so nothing in the caller's own headers may overwrite them.
    const headers: Record<string, string> = {
      ...filteredInputHeaders,
      ...replyToHeader,
      ...filteredCustomArgHeaders,
      ...this.filterHeaders(input.sandboxHeaders),
    }

    return {
      to: input.to,
      cc: input.cc.length ? input.cc : undefined,
      bcc: input.bcc.length ? input.bcc : undefined,
      from: input.sender.from,
      reply_to: effectiveReplyTo,
      subject: input.template.subject,
      html_body: htmlBody || undefined,
      plain_body: plainBody || undefined,
      tag: input.template.template_name
        ? `${POSTAL_WEBHOOK_TAG_PREFIX}${input.template.template_name}`
        : undefined,
      headers: Object.keys(headers).length ? headers : undefined,
      attachments: this.normalizeAttachments(input.attachments),
    }
  }

  private getFirstRecipientMessage(messages: unknown) {
    if (!messages || typeof messages !== "object") {
      return null
    }

    const entries = Object.entries(messages as Record<string, PostalRecipientMessage>)
    for (const [recipient, message] of entries) {
      const id = message?.id
      if (id === undefined || id === null || id === "" || (typeof id !== "string" && typeof id !== "number")) {
        continue
      }

      return {
        recipient,
        id: String(id),
        token: typeof message?.token === "string" ? message.token : undefined,
      }
    }

    return null
  }

  private normalizePostalLookupId(id: string | number) {
    const normalized = Number.parseInt(String(id), 10)
    if (!Number.isFinite(normalized) || String(normalized) !== String(id).trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Postal message lookup requires the numeric per-recipient message id stored by API sends"
      )
    }

    return normalized
  }

  protected normalizeEmails(value: unknown): string[] {
    if (!value) {
      return []
    }

    const values = Array.isArray(value) ? value : [value]

    return values
      .map((entry) => (typeof entry === "string" ? entry : entry?.email || ""))
      .map((entry) => entry.trim())
      .filter(Boolean)
  }

  protected normalizeAttachments(
    attachments: Attachment[] | null | undefined
  ): PostalSendPayload["attachments"] | undefined {
    if (!Array.isArray(attachments) || !attachments.length) {
      return undefined
    }

    return attachments
      .map((attachment) => {
        if (!attachment?.filename || !attachment?.content) {
          return null
        }

        return {
          name: attachment.filename,
          content_type: attachment.content_type || "application/octet-stream",
          data: attachment.content,
        }
      })
      .filter(Boolean) as NonNullable<PostalSendPayload["attachments"]>
  }

  getHealthSnapshot() {
    return {
      auth_type: this.config_.authType,
      mode: "api",
    }
  }}
