import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import type { CreateNotificationDTO } from "@medusajs/framework/types"

export type PostalEmailProviderData = {
  from?: string
  from_name?: string
  reply_to?: string
  subject: string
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

export type BuildPostalNotificationsStepInput = {
  to: string | string[]
  from?: string
  from_name?: string
  reply_to?: string
  template?: string
  /** Stored on the core notification row; never sent to Postal. */
  resource_type?: string
  /** Stored on the core notification row; never sent to Postal. */
  resource_id?: string
  provider_data: PostalEmailProviderData
}

export const normalizeRecipients = (value: string | string[]): string[] => {
  const list = Array.isArray(value) ? value : [value]
  const result: string[] = []
  for (const entry of list) {
    const trimmed = entry.trim()
    if (trimmed) {
      result.push(trimmed)
    }
  }
  return result
}

export const buildProviderData = (
  input: BuildPostalNotificationsStepInput,
  workflowRunId?: string
): PostalEmailProviderData => ({
  from: input.provider_data.from || input.from,
  from_name: input.provider_data.from_name || input.from_name,
  reply_to: input.provider_data.reply_to || input.reply_to,
  subject: input.provider_data.subject,
  html: input.provider_data.html,
  text: input.provider_data.text,
  cc: input.provider_data.cc,
  bcc: input.provider_data.bcc,
  headers: input.provider_data.headers,
  custom_args: input.provider_data.custom_args,
  metadata: input.provider_data.metadata,
  workflow_event: input.provider_data.workflow_event,
  workflow_run_id: workflowRunId ?? input.provider_data.workflow_run_id,
})

/**
 * One core notification per recipient. Content travels in `content`, the
 * transport input in `provider_data` (invariant 2); `data` is left empty
 * because it holds template variables that Medusa shows to Admin users. The
 * trigger is recorded natively in `trigger_type`.
 */
export const buildPostalNotificationInput = (
  input: BuildPostalNotificationsStepInput,
  to: string,
  template: string,
  providerData: PostalEmailProviderData
) => {
  // The same run + template + recipient dedupes at the notification module,
  // so a retried or replayed run does not send twice (invariant 16).
  const workflowRunId = providerData.workflow_run_id

  return {
    to,
    from: providerData.from,
    channel: "email",
    template,
    ...(workflowRunId
      ? { idempotency_key: `postal:${workflowRunId}:${template}:${to}` }
      : {}),
    ...(providerData.workflow_event
      ? { trigger_type: providerData.workflow_event }
      : {}),
    ...(input.resource_type ? { resource_type: input.resource_type } : {}),
    ...(input.resource_id ? { resource_id: input.resource_id } : {}),
    content: {
      subject: providerData.subject,
      html: providerData.html,
      text: providerData.text,
    },
    provider_data: providerData,
  } satisfies CreateNotificationDTO
}

export const buildPostalNotificationsStepHandler = (
  input: BuildPostalNotificationsStepInput,
  { context }: { context: { transactionId?: string } }
) => {
  const recipients = normalizeRecipients(input.to)
  if (!recipients.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal notification requires at least one recipient"
    )
  }

  const template = input.template || "default"
  // Without a caller run id, the workflow transaction id keys the send, so a
  // replay of the same transaction is deduplicated. A fresh run of the
  // workflow gets a new transaction id and is a new send by design.
  const providerData = buildProviderData(
    input,
    input.provider_data.workflow_run_id || context.transactionId
  )

  return new StepResponse(
    recipients.map((to) =>
      buildPostalNotificationInput(input, to, template, providerData)
    )
  )
}

export const buildPostalNotificationsStep = createStep(
  "build-postal-notifications",
  buildPostalNotificationsStepHandler
)
