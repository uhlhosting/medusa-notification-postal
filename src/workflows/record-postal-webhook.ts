import {
  createWorkflow,
  ReturnWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { recordPostalWebhookEventStep } from "./steps/record-postal-webhook"
import type { PreparedPostalWebhook, RecordedPostalWebhookEvent } from "../modules/postal/webhooks"

export type RecordPostalWebhookWorkflowInput = PreparedPostalWebhook

export const recordPostalWebhookWorkflow: ReturnWorkflow<
  RecordPostalWebhookWorkflowInput,
  RecordedPostalWebhookEvent | null,
  []
> = createWorkflow(
  "record-postal-webhook",
  function (payload: RecordPostalWebhookWorkflowInput) {
    const event = recordPostalWebhookEventStep(payload)

    return new WorkflowResponse(event)
  })
