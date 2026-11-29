import { MedusaError } from "@medusajs/framework/utils"
import type { CreateNotificationDTO } from "@medusajs/framework/types"
import {
  getPostalTemplateExample,
  isPostalTemplateName,
  type PostalTemplateName,
} from "../lib/postal-template-examples"

/**
 * The operator-supplied part of a test send. The sender is always the
 * configured one: a test proves the effective configuration, so it takes no
 * `from` of its own.
 */
export type PostalAdminTestBody = {
  to?: string | string[]
  from_name?: string
  reply_to?: string
  template?: PostalTemplateName
  subject?: string
  text?: string
  html?: string
  cc?: string | string[]
  bcc?: string | string[]
  headers?: Record<string, string>
  custom_args?: Record<string, unknown>
}

export const POSTAL_ADMIN_TEST_EVENT = "postal.admin.test_send"

const DEFAULT_TEST_TEMPLATE: PostalTemplateName = "postal-admin-test"

const normalizeEmailList = (value?: string | string[]) => {
  if (Array.isArray(value)) {
    return value.map((entry) => entry.trim()).filter(Boolean)
  }

  if (typeof value === "string") {
    return value.trim() || undefined
  }

  return undefined
}

const normalizeString = (value?: string | null) => value?.trim() || undefined

/**
 * The notifications of a test send, one per recipient, in Medusa's own
 * `CreateNotificationDTO` shape. The provider never substitutes content, so a
 * test carries a complete message: the selected template's example when the
 * operator supplied no body, otherwise exactly the operator's html and/or
 * text (the provider derives text from html when only html is given). The
 * subject falls back on its own. No `from` is set, so the provider uses the
 * configured sender (invariant 5).
 *
 * Throws INVALID_DATA for a template name that is not registered; it runs
 * inside a workflow step, never inside transform().
 */
export const buildPostalTestNotifications = ({
  body,
  to,
  run_id,
}: {
  body: PostalAdminTestBody
  to: string[]
  run_id: string
}): CreateNotificationDTO[] => {
  const template: string =
    normalizeString(body.template) || DEFAULT_TEST_TEMPLATE

  if (!isPostalTemplateName(template)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unknown Postal template: ${template}`
    )
  }

  const example = getPostalTemplateExample(template)
  const html = normalizeString(body.html)
  const text = normalizeString(body.text)
  const hasCustomBody = Boolean(html || text)

  const content = {
    subject: normalizeString(body.subject) || example.subject,
    html: hasCustomBody ? html : example.html || undefined,
    text: hasCustomBody ? text : example.text || undefined,
  }
  const providerData = {
    from_name: normalizeString(body.from_name),
    reply_to: normalizeString(body.reply_to),
    cc: normalizeEmailList(body.cc),
    bcc: normalizeEmailList(body.bcc),
    headers: { ...(body.headers || {}) },
    custom_args: { ...(body.custom_args || {}) },
  }

  // One notification per `to` recipient, and the provider sends each one's
  // cc/bcc: attach the copies to the first only, or every cc/bcc address
  // receives one copy per recipient.
  const withoutCopies = { ...providerData, cc: undefined, bcc: undefined }

  return to.map((recipient, index) => ({
    to: recipient,
    channel: "email",
    template,
    trigger_type: POSTAL_ADMIN_TEST_EVENT,
    // One key per run, template and recipient: a retried step of the same
    // run does not send twice, a new test always does (invariant 16).
    idempotency_key: `postal:test:${run_id}:${template}:${recipient}`,
    content,
    provider_data: index === 0 ? providerData : withoutCopies,
  }))
}
