import { MedusaError } from "@medusajs/framework/utils"
import {
  getPostalTemplateExample,
  isPostalTemplateName,
  type PostalTemplateName,
} from "../lib/postal-template-examples"
import type { BuildPostalNotificationsStepInput } from "./steps/build-postal-notifications"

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
  metadata?: Record<string, unknown>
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
 * The send-postal-email input for a test send. The provider never substitutes
 * content, so a test carries a complete message: the selected template's
 * example when the operator supplied no body, otherwise exactly the
 * operator's html and/or text (the provider derives text from html when only
 * html is given). The subject falls back on its own.
 *
 * Throws INVALID_DATA for a template name that is not registered; it runs
 * inside a workflow step, never inside transform().
 */
export const buildPostalAdminTestEmailInput = ({
  body,
  from,
  to,
  run_id,
}: {
  body: PostalAdminTestBody
  from: string | null
  to: string[]
  run_id: string
}): BuildPostalNotificationsStepInput => {
  const requestedTemplate: string =
    normalizeString(body.template) || DEFAULT_TEST_TEMPLATE

  if (!isPostalTemplateName(requestedTemplate)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unknown Postal template: ${requestedTemplate}`
    )
  }

  const example = getPostalTemplateExample(requestedTemplate)
  const html = normalizeString(body.html)
  const text = normalizeString(body.text)
  const hasCustomBody = Boolean(html || text)
  const sender = normalizeString(from)

  return {
    to,
    from: sender,
    template: requestedTemplate,
    provider_data: {
      from: sender,
      from_name: normalizeString(body.from_name),
      reply_to: normalizeString(body.reply_to),
      subject: normalizeString(body.subject) || example.subject,
      html: hasCustomBody ? html : example.html || undefined,
      text: hasCustomBody ? text : example.text || undefined,
      cc: normalizeEmailList(body.cc),
      bcc: normalizeEmailList(body.bcc),
      headers: { ...(body.headers || {}) },
      custom_args: { ...(body.custom_args || {}) },
      metadata: { ...(body.metadata || {}) },
      workflow_event: POSTAL_ADMIN_TEST_EVENT,
      workflow_run_id: run_id,
    },
  }
}
